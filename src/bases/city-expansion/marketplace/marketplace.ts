// A Marketplace to walk through: five stalls, a square, a gate, and the merchants themselves. Everything that stands
// still is one mesh a material; what there is many of is instanced. No lights are added (lamps glow by themselves), so
// putting a market up or taking it down never makes the renderer rebuild a shader.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../walker/index.ts'
import type { MerchantId } from './goods.ts'
import type { MarketHost } from './host.ts'
import { HERE, PLAZA, marketColliders, marketLayout, marketPoints, merchantOfZone, placed, type MarketLayout, type Placement, type StallPlace } from './layout.ts'
import { robedMerchant, type MerchantFigure } from './merchant.ts'
import { MarketMaterials } from './materials.ts'
import { Builder, type MatId, type Part } from './shapes.ts'
import { buildSquare, paved } from './square.ts'
import { STALL, buildStall } from './stalls.ts'
import { MARKET_THEMES } from './theme.ts'
import { createMarketplaceUI, type MarketplaceUI } from './ui.ts'

export interface MarketplaceOptions {
  faction: FactionId
  /** The same seed gives the same market; another one a sister to it. Default 1. */
  seed?: number
  /** Where it stands in the city: its middle, and the way its gate faces (0: +z). */
  position?: { x: number; y?: number; z: number }
  yaw?: number
  /** 'low' for phones: smaller pictures, simpler merchants, no cloth or small things in the shadow map. */
  detail?: 'high' | 'low'
  /** The player's purse and save. Left out: a market to look at, with no trading screen. */
  host?: MarketHost
  /** Where the trading screen goes; the page's body by default. */
  uiParent?: HTMLElement
  onOpen?: (merchant: MerchantId) => void
  onClose?: () => void
  /** Who stands behind the counters: the faction's own fighters in robes by default. null: nobody. */
  merchant?: ((place: StallPlace, faction: FactionId, seed: number) => Promise<MerchantFigure | null>) | null
}

export interface MarketplaceInfo {
  readonly meshes: number
  readonly triangles: number
  readonly instances: number
  readonly merchants: number
}

/** A merchant is updated every frame within `near` metres of the visitor, then ever more rarely. */
const LIFE = { near: 8, far: 20, gone: 45, look: 7, greet: 3.6 } as const

/** What shows lamplight; the rest shines by itself or is clear. */
const LAMPLIT: ReadonlySet<MatId> = new Set<MatId>(['wood', 'stone', 'metal', 'cloth', 'ware', 'banner'])

interface Keeper { place: StallPlace; figure: MerchantFigure; waited: number; turn: number }

export class MarketplaceModule {
  /** Put this in the scene. */
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly seed: number
  readonly layout: MarketLayout
  readonly placement: Placement
  /** In the city's coordinates, for `BaseWalker`. */
  readonly colliders: readonly PolyCollider[]
  readonly interactions: readonly InteractionPoint[]
  /** null without a host, and outside a page. */
  readonly ui: MarketplaceUI | null
  /** When every merchant is behind their counter (or could not be had). */
  readonly ready: Promise<void>
  private readonly materials: MarketMaterials
  private readonly low: boolean
  private readonly keepers: Keeper[] = []
  private motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null
  private time = 0
  private frame = 0
  private hung: string | null = null
  private gone = false

  constructor(o: MarketplaceOptions) {
    this.faction = o.faction
    this.seed = (o.seed ?? 1) >>> 0
    this.low = o.detail === 'low'
    this.layout = marketLayout(this.faction, this.seed)
    this.placement = { ...HERE, x: o.position?.x ?? 0, z: o.position?.z ?? 0, yaw: o.yaw ?? 0 }
    this.colliders = marketColliders(this.layout, this.placement)
    this.interactions = marketPoints(this.layout, this.placement)
    this.group.name = `marketplace-${this.faction}-${this.seed}`
    this.group.position.set(this.placement.x, o.position?.y ?? 0, this.placement.z)
    this.group.rotation.y = this.placement.yaw
    this.materials = new MarketMaterials(this.faction, this.low)
    this.build()

    this.ui = o.host && typeof document !== 'undefined'
      ? createMarketplaceUI({
          host: o.host, faction: this.faction, seed: this.seed, parent: o.uiParent,
          onOpen: o.onOpen, onClose: o.onClose, onBanner: (id) => this.hangBanner(id),
        })
      : null
    const market = o.host?.read().market
    if (market) this.hangBanner(market.hung)
    const make = o.merchant === undefined ? (typeof document === 'undefined' ? null : robedMerchant) : o.merchant
    this.ready = make ? this.staff(make) : Promise.resolve()
  }

  private build(): void {
    const th = MARKET_THEMES[this.faction]
    const b = new Builder(this.seed ^ 0x5bd1e995, this.low)
    for (const s of this.layout.stalls) buildStall(b, th, s)
    buildSquare(b, th, this.layout)

    const lamps = (b.props.get('lantern')?.at ?? []).map((m) => new THREE.Vector3().setFromMatrixPosition(m).add(new THREE.Vector3(0, -0.28, 0)))
    const { x: mx, z: mz } = this.layout.well
    if (th.centre === 'brazier') for (let i = 0; i < 6; i++) lamps.push(new THREE.Vector3(mx, 1.55, mz))
    /** Lamplight at a point; `n` is the way its surface faces. */
    const lit = (x: number, y: number, z: number, n: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null, i: number): number => {
      let sum = 0
      for (const l of lamps) {
        const dx = l.x - x, dy = l.y - y, dz = l.z - z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 > 30) continue
        const face = n ? (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz) / Math.sqrt(d2 + 0.01) : 0.5
        sum += (Math.max(0, face * 0.75 + 0.25) * (1 - d2 / 30) ** 2) / (d2 + 0.35)
      }
      return Math.min(2.4, sum * 0.95)
    }
    const lamplight = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      const p = g.getAttribute('position'), n = g.getAttribute('normal')
      const a = new Float32Array(p.count)
      for (let i = 0; i < p.count; i++) a[i] = lit(p.getX(i), p.getY(i), p.getZ(i), n, i)
      return g.setAttribute('aLamp', new THREE.BufferAttribute(a, 1))
    }

    const floor = new THREE.Mesh(lamplight(paved(b)), this.materials.paving)
    floor.name = 'paving'
    floor.position.y = 0.012
    floor.receiveShadow = true
    this.group.add(floor)

    const finish = (mesh: THREE.Mesh, mat: MatId, small: boolean): void => {
      mesh.castShadow = mat !== 'glass' && mat !== 'lamp' && mat !== 'liquid' && !(small && this.low)
      mesh.receiveShadow = mat !== 'glass' && mat !== 'lamp'
      mesh.matrixAutoUpdate = false
      if (mat === 'glass') mesh.renderOrder = 1
      this.group.add(mesh)
    }
    for (const [mat, g] of b.merged()) {
      const mesh = new THREE.Mesh(LAMPLIT.has(mat) ? lamplight(g) : g, this.materials.of[mat])
      mesh.name = `market-${mat}`
      finish(mesh, mat, false)
    }
    const color = new THREE.Color()
    for (const [name, p] of b.props) {
      const byMat = new Map<MatId, Part[]>()
      for (const q of p.parts) byMat.set(q[0], [...(byMat.get(q[0]) ?? []), q])
      for (const [mat, parts] of byMat) {
        const g = mergeGeometries(parts.map((q) => q[1]))
        for (const q of parts) q[1].dispose()
        if (!g) throw new Error(`marketplace: ${name} would not merge`)
        if (mat === 'cloth') g.setAttribute('aLoose', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1))
        if (LAMPLIT.has(mat)) g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(Float32Array.from(p.at, (m) => lit(m.elements[12], m.elements[13] + 0.1, m.elements[14], null, 0)), 1))
        const mesh = new THREE.InstancedMesh(g, this.materials.of[mat], p.at.length)
        mesh.name = `market-${name}-${mat}`
        for (let i = 0; i < p.at.length; i++) {
          mesh.setMatrixAt(i, p.at[i])
          mesh.setColorAt(i, color.setRGB(...p.tint[i], THREE.LinearSRGBColorSpace))
        }
        finish(mesh, mat, true)
      }
    }
    this.motes = this.makeMotes()
    this.group.add(this.motes)
  }

  /** Sparks over a brazier; elsewhere dust in the light. Moved on the graphics card. */
  private makeMotes(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const fire = MARKET_THEMES[this.faction].centre === 'brazier'
    const rng = makeRng(this.seed + 99)
    const n = this.low ? 40 : 90
    const at = new Float32Array(n * 3), dice = new Float32Array(n * 2)
    const { x, z } = this.layout.well
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, r = fire ? 0.5 * Math.sqrt(rng()) : 11 * Math.sqrt(rng())
      at.set([x + Math.cos(a) * r, fire ? 1.35 : 0.5 + rng() * 3, z + Math.sin(a) * r], i * 3)
      dice.set([rng(), rng()], i * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(at, 3))
    g.setAttribute('aDice', new THREE.BufferAttribute(dice, 2))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 14)
    const m = new THREE.ShaderMaterial({
      name: 'market-motes', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.materials.time, uFire: { value: fire ? 1 : 0 }, uDay: this.materials.daylight, uColor: { value: new THREE.Color(fire ? 0xff7a28 : 0xffe6b8) } },
      vertexShader: `attribute vec2 aDice; uniform float uTime, uFire, uDay; varying float vA;
void main() {
  float t = fract(uTime * mix(0.035, 0.28, uFire) * (0.7 + aDice.y * 0.6) + aDice.x);
  vec3 p = position;
  p.y += t * mix(0.7, 2.3, uFire);
  p.xz += vec2(sin(uTime * 0.9 + aDice.x * 40.0), cos(uTime * 0.7 + aDice.y * 40.0)) * mix(0.35, 0.12 + t * 0.35, uFire);
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  gl_PointSize = min(9.0, mix(16.0, 30.0, uFire) * (0.6 + aDice.y) / -v.z);
  vA = sin(t * 3.1416) * mix(0.1 * uDay, 0.9, uFire);
}`,
      fragmentShader: `uniform vec3 uColor; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(uColor * (1.0 - smoothstep(0.1, 1.0, d)) * vA, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    })
    const points = new THREE.Points(g, m)
    points.name = 'market-motes'
    return points
  }

  /** One after another, so that a phone is never busy with five bodies at once. */
  private async staff(make: NonNullable<MarketplaceOptions['merchant']>): Promise<void> {
    for (const place of this.layout.stalls) {
      if (this.gone) return
      const figure = await make(place, this.faction, place.seed).catch((e: unknown) => {
        console.warn('A merchant could not be made:', e)
        return null
      })
      if (!figure) continue
      if (this.gone) return figure.dispose()
      const p = placed(place, 0, PLAZA.keeper)
      figure.root.position.set(p.x, STALL.deck, p.z)
      figure.root.rotation.y = place.yaw
      this.group.add(figure.root)
      this.keepers.push({ place, figure, waited: 0, turn: 0 })
      figure.update(1 / 60, 0, this.low ? 2 : 1, false)
    }
  }

  /** Once a frame. `visitor`: where the player stands in the city; merchants near them look up. */
  update(dt: number, visitor?: { readonly x: number; readonly z: number }): void {
    if (this.gone || !(dt > 0)) return
    const step = Math.min(dt, 0.1)
    this.time += step
    this.frame++
    this.materials.update(this.time)
    this.ui?.update(dt)
    const { x, z, yaw } = this.placement
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const dx = (visitor?.x ?? x) - x, dz = (visitor?.z ?? z) - z
    const vx = dx * c - dz * s, vz = dx * s + dz * c
    this.keepers.forEach((k, i) => {
      const tx = vx - k.place.x, tz = vz - k.place.z
      const d = Math.hypot(tx, tz)
      k.figure.root.visible = d < LIFE.gone
      k.waited += step
      const every = d < LIFE.near ? 1 : d < LIFE.far ? 2 : 5
      if (d >= LIFE.gone || (this.frame + i) % every) return
      let look = 0
      if (visitor && d < LIFE.look) {
        const a = Math.atan2(tx, tz) - k.place.yaw
        look = Math.atan2(Math.sin(a), Math.cos(a))
        if (Math.abs(look) > 1.5) look = 0
      }
      k.turn += (look - k.turn) * (1 - Math.exp(-k.waited * 5))
      k.figure.update(k.waited, k.turn, Math.min(3, (d < 6 ? 1 : d < 13 ? 2 : 3) + (this.low ? 1 : 0)), !!visitor && d < LIFE.greet)
      k.waited = 0
    })
  }

  /** Opens a merchant's screen. False without a host. */
  openMerchant(id: MerchantId): boolean {
    if (this.gone || !this.ui) return false
    this.ui.open(id)
    return true
  }

  /** For the walker's `onInteract`: false if that place is not one of this market's. */
  interact(zoneId: string): boolean {
    const id = merchantOfZone(zoneId)
    return id !== null && this.openMerchant(id)
  }

  /** The cloth over the gate; null: the faction's own. */
  hangBanner(id: string | null): void {
    if (this.gone || id === this.hung) return
    this.hung = id
    this.materials.hang(this.faction, id)
  }

  /** 1 in full daylight, 0 at night: how much sun shows through the canopies. */
  setDaylight(k: number): void {
    this.materials.daylight.value = Math.min(1, Math.max(0, k))
  }

  /** The market's own meshes, without the merchants. */
  info(): MarketplaceInfo {
    let meshes = 0, triangles = 0, instances = 0
    for (const o of this.group.children) {
      const m = o as THREE.Mesh
      if (!m.isMesh) continue
      const g = m.geometry
      const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3
      const many = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1
      meshes++
      triangles += n * many
      if (many > 1) instances += many
    }
    return { meshes, triangles, instances, merchants: this.keepers.length }
  }

  /** Out of the scene and out of memory; the screen goes too. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.ui?.destroy()
    for (const k of this.keepers.splice(0)) k.figure.dispose()
    for (const o of [...this.group.children]) {
      const m = o as THREE.Mesh
      if (m.isMesh || (o as THREE.Points).isPoints) m.geometry.dispose()
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose()
    }
    this.motes?.material.dispose()
    this.materials.dispose()
    this.group.clear()
    this.group.removeFromParent()
  }
}

export function createMarketplace(options: MarketplaceOptions): MarketplaceModule {
  return new MarketplaceModule(options)
}
