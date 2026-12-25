// Raises the outer city from its plan in the faction's own stone, timber and tiles: one mesh a material in each of four
// quarters, so what lies behind the camera costs nothing, and one more for the windows, lit at nightfall.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import type { CityThemeKit, SurfaceId } from '../../bases/city-details/theme-kits/index.ts'
import type { StreetPropLibrary } from '../../bases/city-details/street-props/index.ts'
import { Mason } from '../../bases/integration/city-details/architecture.ts'
import type { CityQuality } from '../../bases/integration/city-details/plan.ts'
import { planSkyline, type Quarter, type SkylineBuilding } from './skyline-plan.ts'


const LIT: Readonly<Record<FactionId, number>> = { flame: 0xff8a3a, tide: 0xffd59a, stone: 0xffb45e, gale: 0xffcf86 }

/** Distance on the faction's own materials: what is far off is a little darker or paler, and never as red, as what stands
 *  in the yard. */
const AWAY: Readonly<Record<FactionId, number>> = { flame: 0x9a8f98, tide: 0xb9c9d6, stone: 0xb0a49a, gale: 0xc9cfd0 }

/** Four sloping faces to a ridge or a point, flat-shaded: `over` is what is left of it at the top (0..1). */
function hip(w: number, h: number, d: number, over = 0): THREE.BufferGeometry {
  const [a, b, c, e] = [w / 2, d / 2, (w / 2) * over, (d / 2) * over]
  const foot = [[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b]]
  const top = over ? [[-c, h, e], [c, h, e], [c, h, -e], [-c, h, -e]] : null
  const pos: number[] = []
  for (let i = 0; i < 4; i++) {
    const [p, q] = [foot[i], foot[(i + 1) % 4]]
    if (top) pos.push(...p, ...q, ...top[(i + 1) % 4], ...p, ...top[(i + 1) % 4], ...top[i])
    else pos.push(...p, ...q, 0, h, 0)
  }
  if (top) pos.push(...top[0], ...top[1], ...top[2], ...top[0], ...top[2], ...top[3])
  // (the eaves are looked at from below)
  pos.push(...foot[0], ...foot[2], ...foot[1], ...foot[0], ...foot[3], ...foot[2])
  return flat(pos)
}

/** A gabled roof, its ridge along x (or z). */
function gable(w: number, h: number, d: number, alongX: boolean): THREE.BufferGeometry {
  const [a, b] = [w / 2, d / 2]
  const A = [-a, 0, b], B = [a, 0, b], C = [a, 0, -b], D = [-a, 0, -b]
  const [E, F] = alongX ? [[-a, h, 0], [a, h, 0]] : [[0, h, b], [0, h, -b]]
  const under = [...A, ...C, ...B, ...A, ...D, ...C]
  return flat(alongX
    ? [...under, ...A, ...B, ...F, ...A, ...F, ...E, ...C, ...D, ...E, ...C, ...E, ...F, ...B, ...C, ...F, ...D, ...A, ...E]
    : [...under, ...A, ...B, ...E, ...C, ...D, ...F, ...B, ...C, ...F, ...B, ...F, ...E, ...D, ...A, ...E, ...D, ...E, ...F])
}

function flat(pos: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  g.computeVertexNormals()
  return g
}

class Raiser {
  readonly m: Mason
  readonly panes: THREE.BufferGeometry[] = []
  private readonly faction: FactionId
  private readonly fine: boolean

  constructor(library: StreetPropLibrary, faction: FactionId, fine: boolean) {
    this.m = new Mason(library)
    this.faction = faction
    this.fine = fine
  }

  raise(b: SkylineBuilding): void {
    if (b.kind === 'rampart') this.rampart(b)
    else if (b.kind === 'tower') this.tower(b.x, b.z, b.w / 2, b.h, b.roll, b.face)
    else if (b.kind === 'keep') this.keep(b)
    else this.house(b)
  }

  private block(s: SurfaceId, x: number, y0: number, z: number, w: number, h: number, d: number): void {
    this.m.block(s, x, y0 + h / 2, z, w, h, d)
  }

  /** A framed window on the side of a building that looks at the yard: `u` metres along that side. */
  private pane(b: Pick<SkylineBuilding, 'x' | 'z' | 'face'>, off: number, u: number, y: number, w: number, h: number): void {
    const [fx, fz] = b.face
    const x = b.x + fx * off - fz * u
    const z = b.z + fz * off + fx * u
    if (this.fine) this.m.block('basalt', x, y, z, fx ? 0.24 : w + 0.4, h + 0.4, fx ? w + 0.4 : 0.24)
    const g = new THREE.PlaneGeometry(w, h).rotateY(Math.atan2(fx, fz)).translate(x + fx * 0.15, y, z + fz * 0.15)
    this.panes.push(g)
  }

  /** Rows of windows over one front; some rooms are dark. */
  private windows(b: SkylineBuilding, off: number, wide: number, from: number, to: number, size = 1): void {
    const step = (this.fine ? 2.5 : 3.6) * size
    const n = Math.max(1, Math.floor((wide - 1.4) / step))
    let r = b.roll
    for (let y = from; y < to; y += 3.1 * size) for (let i = 0; i < n; i++) {
      r = (r * 7.13 + 0.37) % 1
      if (r < 0.26) continue
      this.pane(b, off, (i - (n - 1) / 2) * step, y, 0.85 * size, 1.35 * size)
    }
  }

  private roofOver(x: number, z: number, w: number, d: number, y: number, roll: number): void {
    const { m, faction } = this
    const short = Math.min(w, d)
    const alongX = w >= d
    switch (faction) {
      case 'flame': {
        // steep tiles with an iron spike at each end of the ridge
        const h = short * (0.62 + roll * 0.2)
        m.add('roofTile', gable(w + 1, h, d + 1, alongX), x, y, z)
        m.block('metal', x, y + h, z, alongX ? w + 1.2 : 0.3, 0.3, alongX ? 0.3 : d + 1.2)
        for (const s of [-1, 1]) m.add('metal', new THREE.ConeGeometry(0.26, 2.2, 5), x + (alongX ? (s * w) / 2 : 0), y + h + 1, z + (alongX ? 0 : (s * d) / 2))
        break
      }
      case 'tide': {
        // a deep hipped roof, frozen along its crown
        const h = short * (0.55 + roll * 0.2)
        m.add('roofTile', hip(w + 1.1, h, d + 1.1, 0.3), x, y, z)
        m.add('paver', hip(w * 0.36, short * 0.28, d * 0.36, 0.1), x, y + h - 0.05, z)
        break
      }
      case 'stone': {
        // flat roofs stepped like the mesas, with a low parapet and a room on top
        m.block('basalt', x, y + 0.2, z, w + 0.7, 0.4, d + 0.7)
        for (const s of [-1, 1]) {
          m.block('masonry', x + (s * w) / 2, y + 0.85, z, 0.4, 0.9, d + 0.4)
          m.block('masonry', x, y + 0.85, z + (s * d) / 2, w + 0.4, 0.9, 0.4)
        }
        const [tw, td] = [w * (0.4 + roll * 0.2), d * 0.55]
        this.block('masonry', x + (roll - 0.5) * w * 0.3, y, z, tw, 3, td)
        m.add('roofTile', hip(tw + 0.9, 1.7, td + 0.9, 0.15), x + (roll - 0.5) * w * 0.3, y + 3, z)
        break
      }
      default: {
        // two tiers whose eaves reach far out and turn up at the last
        const h = short * 0.34
        m.add('roofTile', hip(w + 2.6, h * 0.35, d + 2.6, 0.8), x, y - 0.2, z)
        m.add('roofTile', hip((w + 2.6) * 0.8, h * 0.9, (d + 2.6) * 0.8, 0.46), x, y - 0.2 + h * 0.35, z)
        this.block('timber', x, y + h, z, w * 0.4, 1.5, d * 0.4)
        m.add('roofTile', hip(w * 0.62, h * 0.9, d * 0.62), x, y + h + 1.5, z)
      }
    }
  }

  private house(b: SkylineBuilding): void {
    const { m, fine } = this
    const { x, z, w, d, h, face: [fx, fz] } = b
    const front = (fx ? w : d) / 2
    const wide = fx ? d : w
    const hall = b.kind === 'hall'
    // stone below, and a timbered storey on it that stands out a little
    const split = hall ? h : h * (0.5 + b.roll * 0.16)
    this.block('masonry', x, -0.4, z, w, split + 0.4, d)
    if (!hall) {
      this.block(this.faction === 'stone' || this.faction === 'tide' ? 'masonry' : 'cloth', x, split, z, w + 0.5, h - split, d + 0.5)
      m.block('timber', x, split, z, w + 0.8, 0.36, d + 0.8)
      if (fine) {
        // posts and a rail on the front that is seen
        const n = Math.max(2, Math.round(wide / 2.6))
        for (let i = 0; i <= n; i++) {
          const u = (i / n - 0.5) * (wide + 0.3)
          m.block('timber', x + fx * (front + 0.27) - fz * u, (split + h) / 2, z + fz * (front + 0.27) + fx * u, 0.26, h - split, 0.26)
        }
      }
    } else for (const s of [-1, 1]) {
      // buttresses
      const u = (s * wide) / 2
      m.block('basalt', x + fx * front - fz * u, h * 0.46, z + fz * front + fx * u, 1.1, h * 0.92, 1.1)
    }
    m.block('timber', x, h - 0.1, z, w + 0.9, 0.32, d + 0.9)
    this.windows(b, front + (hall ? 0 : 0.26), wide, Math.max(split + 1.3, h - 4.6), h - 0.6)
    this.roofOver(x, z, w, d, h, b.roll)
    if (fine && b.roll > 0.35) {
      const u = (b.roll - 0.65) * wide
      this.block('masonry', x - fz * u - fx * 1.6, h - 0.5, z + fx * u - fz * 1.6, 0.95, Math.min(w, d) * 0.6 + 1.9, 0.95)
    }
  }

  private tower(x: number, z: number, r: number, h: number, roll: number, face: readonly [number, number]): void {
    const { m, faction, fine } = this
    const sides = fine ? 10 : 7
    const drum = (s: SurfaceId, base: number, top: number, y: number, tall: number, n = sides): void =>
      m.add(s, new THREE.CylinderGeometry(top, base, tall, n, 1, true), x, y + tall / 2, z)
    const square = faction === 'stone' || faction === 'flame'
    if (square) {
      // battered foot, shaft, and a head that stands out on corbels
      m.add('masonry', hip(r * 2.3, h * 0.4, r * 2.3, 0.86), x, -0.3, z)
      this.block('masonry', x, h * 0.35, z, r * 1.9, h * 0.65, r * 1.9)
      m.block('basalt', x, h - 0.2, z, r * 2.3, 0.7, r * 2.3)
      this.block('masonry', x, h, z, r * 2.2, 3, r * 2.2)
      m.block('basalt', x, h + 3, z, r * 2.45, 0.4, r * 2.45)
      if (faction === 'stone') {
        for (const s of [-1, 1]) for (const k of [-1, 0, 1]) {
          m.block('masonry', x + s * r * 1.02, h + 3.8, z + k * r * 0.85, 0.7, 1.4, 0.9)
          if (k) continue
          m.block('masonry', x, h + 3.8, z + s * r * 1.02, 0.9, 1.4, 0.7)
        }
        m.add('roofTile', hip(r * 1.6, 2.6, r * 1.6), x, h + 3.2, z)
      } else {
        m.add('roofTile', hip(r * 2.5, r * 2.1 + roll * 2, r * 2.5), x, h + 3.2, z)
        m.add('metal', new THREE.ConeGeometry(0.3, 3.2, 5), x, h + 3.2 + r * 2.1 + roll * 2 + 0.8, z)
        for (const s of [-1, 1]) for (const k of [-1, 1]) m.add('metal', new THREE.ConeGeometry(0.34, 2.4, 5), x + s * r * 1.1, h + 4.3, z + k * r * 1.1)
      }
    } else {
      drum('masonry', r * 1.12, r * 0.92, -0.4, h + 0.4)
      drum('basalt', r * 1.02, r * 1.02, h * 0.55, 0.5)
      drum('timber', r * 0.95, r * 1.2, h - 1, 1)
      drum('masonry', r * 1.18, r * 1.18, h, 2.8)
      if (faction === 'tide') {
        drum('roofTile', r * 1.35, 0, h + 2.8, r * 2.6, 8)
        m.add('paver', new THREE.OctahedronGeometry(1).scale(0.6, 2.4, 0.6), x, h + 2.8 + r * 2.6 + 0.9, z)
        for (const s of [-1, 1]) m.add('paver', new THREE.OctahedronGeometry(1).scale(0.45, 1.9, 0.45), x + s * r * 1.1, h + 3.6, z, 0, 0, -s * 0.16)
      } else {
        drum('roofTile', r * 1.75, r * 1.1, h + 2.7, r * 0.34)
        drum('roofTile', r * 1.1, 0, h + 2.7 + r * 0.34, r * 1.7)
        m.add('metal', new THREE.CylinderGeometry(0.06, 0.1, 3.4, 5), x, h + 2.7 + r * 2 + 1.5, z)
      }
    }
    const at = { x, z, face }
    for (const u of [-1, 1]) this.pane(at, r * (square ? 1.1 : 1.16), u * r * 0.42, h + 1.4, 0.8, 1.6)
    if (fine) this.pane(at, r * (square ? 0.96 : 1.0), 0, h * 0.72, 0.7, 1.7)
  }

  private keep(b: SkylineBuilding): void {
    const { m } = this
    const { x, z, w, d, h, face: [fx, fz] } = b
    // terraces, each with its band of dark stone
    const steps = [[1, 0, 0.5], [0.76, 0.5, 0.8], [0.5, 0.8, 1]] as const
    for (const [k, a, c] of steps) {
      this.block('masonry', x, h * a - (a ? 0 : 0.4), z, w * k, h * (c - a) + (a ? 0 : 0.4), d * k)
      m.block('basalt', x, h * c - 0.3, z, w * k + 0.9, 0.7, d * k + 0.9)
      m.block('metal', x, h * c + 0.13, z, w * k + 1, 0.14, d * k + 1)
      const wide = (fx ? d : w) * k
      this.windows(b, ((fx ? w : d) * k) / 2, wide, h * a + (a ? 2.2 : h * 0.3), h * c - 1.4, 1.25)
    }
    for (const s of [-1, 1]) for (const k of [-1, 1]) this.tower(x + (s * w) / 2, z + (k * d) / 2, 2.5, h * (k * fz + s * fx > 0 ? 0.62 : 0.78), b.roll, b.face)
    this.roofOver(x, z, w * 0.5, d * 0.5, h, b.roll)
    this.tower(x, z, 2.6, h + 4, b.roll, b.face)
    // the faction's colours down its front
    const front = (fx ? w : d) / 2
    for (const u of [-0.26, 0.26]) {
      const v = u * (fx ? d : w)
      m.block('cloth', x + fx * (front + 0.14) - fz * v, h * 0.3, z + fz * (front + 0.14) + fx * v, fx ? 0.12 : 1.9, h * 0.32, fx ? 1.9 : 0.12)
    }
  }

  private rampart(b: SkylineBuilding): void {
    const { m, fine } = this
    const { x, z, w, d, h } = b
    this.block('masonry', x, -0.5, z, w, h + 0.5, d)
    m.block('basalt', x, h, z, w + 0.7, 0.5, d + 0.7)
    const long = Math.max(w, d)
    const alongX = w > d
    const teeth = Math.floor(long / (fine ? 4 : 8))
    for (let i = 0; i < teeth; i++) {
      const u = ((i + 0.5) / teeth - 0.5) * long
      m.block('masonry', x + (alongX ? u : 0), h + 0.9, z + (alongX ? 0 : u), alongX ? long / teeth / 2 : w + 0.3, 1.4, alongX ? d + 0.3 : long / teeth / 2)
    }
    const n = Math.round(long / 31)
    for (let i = 0; i <= n; i++) {
      const u = (i / n - 0.5) * long
      this.tower(x + (alongX ? u : 0), z + (alongX ? 0 : u), 3.6, h + 3.5, 0.4, b.face)
    }
  }
}

export class Skyline {
  readonly group = new THREE.Group()
  readonly glass: THREE.MeshStandardMaterial
  private readonly off: (() => void)[] = []
  private readonly worn = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  private readonly faction: FactionId
  private lit = -1

  constructor(o: { faction: FactionId; seed: number; quality: CityQuality; kit: CityThemeKit; library: StreetPropLibrary }) {
    const { faction, seed, quality, kit, library } = o
    this.faction = faction
    this.group.name = 'courtyard-skyline'
    this.glass = new THREE.MeshStandardMaterial({ name: 'courtyard-skyline-glass', color: 0x1c2026, roughness: 0.35, emissive: LIT[faction] ?? FACTION_COLORS[faction], emissiveIntensity: 0.2 })
    const plan = planSkyline(faction, seed, quality)
    for (const quarter of ['west', 'east', 'back', 'front'] as const satisfies readonly Quarter[]) {
      const r = new Raiser(library, faction, quality !== 'low')
      for (const b of plan) if (b.quarter === quarter) r.raise(b)
      // far past the sun's shadow map: it neither casts a shadow nor takes one
      const { root, dispose } = r.m.finish(kit, false)
      root.name = `courtyard-skyline-${quarter}`
      for (const mesh of root.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) {
        mesh.receiveShadow = false
        mesh.material = this.own(mesh.material)
      }
      const panes = mergeGeometries(r.panes)
      for (const g of r.panes) g.dispose()
      root.add(new THREE.Mesh(panes, this.glass))
      this.group.add(root)
      this.off.push(dispose, () => panes.dispose())
    }
    this.off.push(() => this.glass.dispose())
  }

  /** A copy that may have a tint of its own. By its name, a feature that dresses the city's stone dresses it too. */
  private own(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    let mine = this.worn.get(m)
    if (!mine) {
      mine = m.clone()
      mine.onBeforeCompile = m.onBeforeCompile
      mine.customProgramCacheKey = m.customProgramCacheKey
      this.worn.set(m, mine)
      this.off.push(() => mine!.dispose())
    }
    return mine
  }

  /** 0 day .. 1 night: the windows. */
  setNight(lamps: number): void {
    if (lamps === this.lit) return
    // the first time, when everybody has dressed the stone: only its colour, so nothing is compiled for it
    if (this.lit < 0) for (const m of this.worn.values()) m.color.multiply(new THREE.Color(AWAY[this.faction]))
    this.lit = lamps
    this.glass.emissiveIntensity = 0.18 + lamps * 1.5
  }

  dispose(): void {
    for (const f of this.off.splice(0)) f()
    this.group.removeFromParent()
  }
}

