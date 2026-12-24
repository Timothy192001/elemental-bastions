// The siege on screen: the field's roads and rocks, the walled base, and everything the worker modules draw, each fed
// from the match (match.ts). Decides nothing. All of it is built before the match is first drawn, so the loading screen
// compiles it and nothing new is compiled while it is fought.
import * as THREE from 'three'
import { box, clean, Parts, place, roof, tint } from '../../../game/city-geo.ts'
import { plasterLook, roofLook, woodLook } from '../../../game/city-look.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { rockGeometry, rockMaterial, spikeGeometry, type EarthVisuals } from '../../../game/earth-visuals.ts'
import { waterMaterial } from '../../../game/water-visuals.ts'
import type { FxBus } from '../../../game/fx.ts'
import { makeRng, type FactionId } from '../../core/index.ts'
import { LAYOUT } from '../../layout/index.ts'
import { shotAt } from '../../siege/counter-fire/index.ts'
import { BARRIER, BARRIERS } from '../../siege/defense/stances/index.ts'
import { TRAPS, showTraps, type Trap, type TrapLook } from '../../siege/defense/traps/index.ts'
import { BreachVisuals, type BreachEvent } from '../../siege/breach-visuals/index.ts'
import { loadGaleBreachVisuals, type GaleAir, type GaleBreachEvent, type GaleBreachVisuals } from '../../siege/breach/gale/index.ts'
import { INNER, INNER_ZONE_IDS, zoneState } from '../../siege/inner/index.ts'
import { ShieldMarchVisuals, type ShieldView } from '../../siege/shield-march-visuals/index.ts'
import { SiegeTurretVisuals, type TurretFxEvent, type TurretView } from '../../siege/turrets-visuals/index.ts'
import { FACE, WINGS, boxCircles, buildingBoxes, turned, type Circle } from './ground.ts'
import type { SiegeMatch } from './match.ts'
import type { Happened } from './types.ts'

export type Tier = 'low' | 'medium' | 'high'

export interface WorldDeps {
  scene: THREE.Scene
  /** Height of the ground, and of its drawn triangles. */
  heightAt: (x: number, z: number) => number
  surfaceAt: (x: number, z: number) => number
  fx: FxBus
  smoke: FxBus
  earth: EarthVisuals
  air: GaleAir
  tier: Tier
}

interface Tone { wall: number; cap: number; roof: number; wood: number; plaster: number; cloth: number; glow: number }

const TONES: Readonly<Record<FactionId, Tone>> = {
  stone: { wall: 0xa9aa9c, cap: 0x66706a, roof: 0x3f5a4c, wood: 0x5a4632, plaster: 0xc9c0a4, cloth: 0x4f8a4e, glow: 0x8dff78 },
  tide: { wall: 0xdfe9ee, cap: 0x9fc4d8, roof: 0x2d5f8c, wood: 0x6a5a48, plaster: 0xe9eef0, cloth: 0x2f86c4, glow: 0x8ee7ff },
  flame: { wall: 0x6a605e, cap: 0x3a3032, roof: 0x4a1f1f, wood: 0x3e2a22, plaster: 0xa8917c, cloth: 0xc23326, glow: 0xff7a3c },
  gale: { wall: 0xe4dfd0, cap: 0xb7a98c, roof: 0x6a8296, wood: 0x8a6a48, plaster: 0xf0ead8, cloth: 0xd9a23a, glow: 0xf3f7fb },
}

export const WORLD = {
  /** Merlons along the wall: how wide, how far apart, how high. */
  merlon: { w: 1.1, gap: 1.0, h: 0.9, d: 0.7 },
  /** Walls go this far into the ground, which rolls a little. */
  sunk: 0.8,
  road: { edge: 0.35, lift: 0.05 },
  /** Volleys in the air that are drawn. */
  bolts: 48,
  traps: 12,
} as const

let stone: { map: THREE.Texture; normal: THREE.Texture } | null = null
function stoneMaterial(rough: number): THREE.MeshStandardMaterial {
  if (!stone) {
    const loader = new THREE.TextureLoader()
    const map = loader.load('./textures/japanese_stone_wall_col.jpg')
    map.colorSpace = THREE.SRGBColorSpace
    const normal = loader.load('./textures/japanese_stone_wall_nor.jpg')
    for (const t of [map, normal]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 4
    }
    stone = { map, normal }
  }
  return new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normal, roughness: rough, metalness: 0, vertexColors: true })
}

/** Sheets of flame or wind: the Ember Rampart, the Squall Line and the Wind Mine's whirl. One program for both. */
function sheetMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...OVER_AND_GLOW,
    side: THREE.DoubleSide,
    uniforms: { uNoise: noiseUniform(), uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aLife; attribute float aWind;
      varying vec2 vUv2; varying float vLife; varying float vWind; varying float vSeed;
      void main() {
        vUv2 = uv; vLife = aLife; vWind = aWind;
        vSeed = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FLOW_GLSL}
      uniform float uTime;
      varying vec2 vUv2; varying float vLife; varying float vWind; varying float vSeed;
      void main() {
        float y = vUv2.y;
        float side = smoothstep(0.0, 0.08, vUv2.x) * smoothstep(1.0, 0.92, vUv2.x);
        vec3 col; float a;
        if (vWind > 0.5) {
          vec2 s = ebStreak(vec2(vUv2.x * 0.4 + vSeed - uTime * 0.5, 0.0), vec2(y * 0.55, vSeed));
          float edge = smoothstep(0.0, 0.12, y) * smoothstep(1.0, 0.6, y);
          a = (0.2 + 0.62 * s.x) * edge * vLife * mix(side, 1.0, 0.5);
          col = ebWind(s.y) * a * 0.95;
        } else {
          float n = ebNoise(vec2(vUv2.x * 0.3 + vSeed, y * 0.35 - uTime * 0.55)).r;
          float m = ebNoise(vec2(vUv2.x * 0.7 - vSeed, y * 0.6 - uTime * 0.9)).g;
          float heat = clamp((n * 0.7 + m * 0.5) * 1.35 - y * (1.05 - 0.25 * vLife) + 0.16, 0.0, 1.0);
          a = smoothstep(0.02, 0.3, heat) * vLife * mix(side, 1.0, 0.6);
          col = ebFire(heat) * a;
        }
        gl_FragColor = vec4(col, a * 0.8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** A wall's box with its merlons on the sides asked for. */
function wallParts(P: Parts, b: { minX: number; maxX: number; minZ: number; maxZ: number }, h: number, t: Tone, outX: number, outZ: number): void {
  const w = b.maxX - b.minX
  const d = b.maxZ - b.minZ
  const x = (b.minX + b.maxX) / 2
  const z = (b.minZ + b.maxZ) / 2
  const S = WORLD.sunk
  P.add(place(tint(box(w, h + S, d), t.wall), x, (h - S) / 2, z))
  // a band under the walk, and the battlements over it
  P.add(place(tint(box(w + (outX ? 0.24 : 0), 0.35, d + (outZ ? 0.24 : 0)), t.cap), x, h - 0.2, z))
  const M = WORLD.merlon
  const along = outZ ? w : d
  const n = Math.max(1, Math.round(along / (M.w + M.gap)))
  for (let i = 0; i < n; i++) {
    const u = -along / 2 + ((i + 0.5) * along) / n
    const mx = outZ ? x + u : outX > 0 ? b.maxX - M.d / 2 : b.minX + M.d / 2
    const mz = outZ ? (outZ > 0 ? b.maxZ - M.d / 2 : b.minZ + M.d / 2) : z + u
    P.add(place(tint(box(outZ ? M.w : M.d, M.h, outZ ? M.d : M.w), t.cap), mx, h + M.h / 2, mz))
  }
}

export class SiegeWorld {
  readonly root = new THREE.Group()
  readonly turrets: SiegeTurretVisuals
  private readonly shields: ShieldMarchVisuals
  private readonly breaches: BreachVisuals
  private gale: GaleBreachVisuals | null = null
  readonly ready: Promise<void>
  private readonly front = new Map<string, THREE.Object3D>()
  private readonly own: { dispose(): void }[] = []
  private readonly shieldViews = new Map<string, ShieldView>()
  private readonly turretViews: TurretView[] = []
  private readonly fxEvents: TurretFxEvent[] = []
  private readonly sheet = sheetMaterial()
  private readonly sheets: THREE.InstancedMesh
  private readonly solids: THREE.InstancedMesh
  private readonly bolts: THREE.InstancedMesh
  private readonly plates: THREE.InstancedMesh
  private readonly spikes: THREE.InstancedMesh
  private readonly rings: { fill: THREE.Mesh; id: string }[] = []
  private readonly core: THREE.Mesh
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly col = new THREE.Color()
  private time = 0
  private nSheets = 0
  private nSpikes = 0
  private nPlates = 0
  private readonly match: SiegeMatch
  private readonly d: WorldDeps

  constructor(match: SiegeMatch, d: WorldDeps) {
    this.match = match
    this.d = d
    this.root.name = 'siege'
    d.scene.add(this.root)
    const def = match.o.defender
    const t = TONES[def]

    this.buildWalls(t)
    this.buildTowers(t)
    this.buildField(t)
    this.buildTown(t)

    this.turrets = new SiegeTurretVisuals(d.scene, {
      ground: d.surfaceAt,
      surface: (_x, _y, z, out) => {
        if (z < FACE - 0.6 || z > FACE + 4) return false
        out.set(0, 0, -1)
        return true
      },
    })
    this.shields = new ShieldMarchVisuals(d.scene, { groundAt: d.surfaceAt, fx: { fx: d.fx, smoke: d.smoke } })
    this.breaches = new BreachVisuals(d.scene, { height: LAYOUT.wallHeight, ground: d.heightAt, wallColor: t.wall })
    this.breaches.begin(match.walls.parts, match.walls.openings)
    this.ready = match.o.attacker !== 'gale' ? Promise.resolve() : loadGaleBreachVisuals().then((m) => {
      if (!this.gone) this.gale = new m.GaleBreachVisuals(d.scene, d.air, d.heightAt)
    })

    // the barrier, the traps, the volleys: one instanced mesh each, always in the scene
    const sheetGeo = new THREE.PlaneGeometry(1, 1, 6, 6).translate(0, 0.5, 0)
    const n = BARRIER.sections * 2 + WORLD.traps * 2
    sheetGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(new Float32Array(n), 1))
    sheetGeo.setAttribute('aWind', new THREE.InstancedBufferAttribute(new Float32Array(n), 1))
    this.sheets = this.inst(sheetGeo, this.sheet, n, false)
    this.sheets.renderOrder = 6
    const slab = def === 'tide' ? new THREE.IcosahedronGeometry(1, 1) : rockGeometry(1, 11, 2)
    this.solids = this.inst(slab, def === 'tide' ? waterMaterial('ice', false, false, 0.86) : rockMaterial(), BARRIER.sections * 5, true)
    const bolt = new THREE.SphereGeometry(1, 8, 6)
    this.bolts = this.inst(bolt, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), WORLD.bolts * 3, false)
    this.col.set(0xffffff)
    this.bolts.setColorAt(0, this.col)
    const plate = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)
    this.plates = this.inst(plate, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), WORLD.traps * 2, false)
    this.plates.setColorAt(0, this.col)
    this.plates.renderOrder = 2
    this.spikes = this.inst(spikeGeometry(), rockMaterial(), WORLD.traps * 7, true)

    const zones = new THREE.MeshBasicMaterial({ color: t.glow, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    this.own.push(zones)
    for (const z of match.ground.layout.zones) {
      const id = ({ 'spawn-plaza': 'plaza', 'training-ground': 'barracks', workshop: 'forge', 'war-gate': 'gate-court', citadel: 'citadel' } as Record<string, string>)[z.id]
      if (!id) continue
      const g = new THREE.RingGeometry(2.7, 3.15, 48, 1)
      g.rotateX(-Math.PI / 2)
      this.own.push(g)
      const fill = new THREE.Mesh(g, zones)
      fill.visible = false
      this.root.add(fill)
      this.rings.push({ fill, id })
    }
    // the Citadel's core
    const coreGeo = new THREE.OctahedronGeometry(1.15, 0).scale(0.8, 1.35, 0.8)
    const coreMat = new THREE.MeshStandardMaterial({ color: t.glow, emissive: t.glow, emissiveIntensity: 0.9, roughness: 0.25 })
    this.own.push(coreGeo, coreMat)
    this.core = new THREE.Mesh(coreGeo, coreMat)
    this.core.castShadow = true
    this.core.position.set(0, d.heightAt(0, 26) + 5.6, 27.2)
    this.root.add(this.core)
    this.setTier(d.tier)
  }

  private gone = false
  /** How far the gate's doors are drawn up into the span, 0-1. */
  private doors = 0
  private sallied = false
  private doorMesh: THREE.Mesh | null = null

  private inst(g: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow: boolean): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(g, mat, n)
    m.count = 0
    m.frustumCulled = false
    m.castShadow = shadow
    m.receiveShadow = shadow
    this.own.push(g, m)
    if (mat !== rockMaterial()) this.own.push(mat)
    this.root.add(m)
    return m
  }

  private keep(o: THREE.Mesh | null): THREE.Mesh | null {
    if (!o) return null
    this.own.push(o.geometry, o.material as THREE.Material)
    this.root.add(o)
    return o
  }

  // ---- what stands ----

  private stoneMat!: THREE.MeshStandardMaterial
  private woodMat!: THREE.MeshStandardMaterial

  private buildWalls(t: Tone): void {
    const def = this.match.o.defender
    this.stoneMat = stoneMaterial(def === 'tide' ? 0.55 : 0.92)
    this.woodMat = woodLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }))
    this.own.push(this.stoneMat, this.woodMat)
    const h = LAYOUT.wallHeight
    const still = new Parts()
    for (const p of this.match.walls.parts) {
      const P = p.outZ === -1 ? new Parts() : still
      if (p.kind === 'gate') {
        this.front.set(p.id, this.gate(p.box, t))
        continue
      }
      wallParts(P, p.box, h, t, p.outX, p.outZ)
      if (P === still) continue
      const m = P.mesh(this.stoneMat)!
      this.own.push(m.geometry)
      this.root.add(m)
      this.front.set(p.id, m)
    }
    // the corners, and the wall's wings to the field's edge
    const { halfWidth: w, halfDepth: d, wallThickness: k } = LAYOUT
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const b = { minX: Math.min(x * w, x * (w + k)), maxX: Math.max(x * w, x * (w + k)), minZ: Math.min(z * d, z * (d + k)), maxZ: Math.max(z * d, z * (d + k)) }
      const g = new THREE.CylinderGeometry(2.7, 3, h + 2.6, 12)
      still.add(place(tint(g, t.wall), (b.minX + b.maxX) / 2, h / 2 + 0.5, (b.minZ + b.maxZ) / 2))
    }
    for (const b of WINGS) wallParts(still, b, h, t, 0, -1)
    this.keep(still.mesh(this.stoneMat))
  }

  private gate(b: { minX: number; maxX: number; minZ: number; maxZ: number }, t: Tone): THREE.Object3D {
    const g = new THREE.Group()
    const w = b.maxX - b.minX
    const x = (b.minX + b.maxX) / 2
    const z = (b.minZ + b.maxZ) / 2
    const h = LAYOUT.wallHeight
    const W = new Parts()
    const n = Math.max(6, Math.round(w / 0.9))
    for (let i = 0; i < n; i++) W.add(place(tint(box(w / n - 0.04, h - 1.5, 0.5), i % 2 ? t.wood : new THREE.Color(t.wood).multiplyScalar(0.85).getHex()), b.minX + ((i + 0.5) * w) / n, (h - 1.5) / 2 - 0.2, z - 0.5))
    for (const y of [1.2, 3, 4.8]) W.add(place(tint(box(w, 0.34, 0.68), t.cap), x, y, z - 0.52))
    const S = new Parts()
    // the span over the doors, with its battlements
    S.add(place(tint(box(w, 1.9, b.maxZ - b.minZ), t.wall), x, h - 0.75, z))
    for (let i = 0; i < 5; i++) S.add(place(tint(box(1.1, 0.9, 0.7), t.cap), b.minX + ((i + 0.5) * w) / 5, h + 0.65, b.minZ + 0.35))
    for (const [P, mat] of [[W, this.woodMat], [S, this.stoneMat]] as const) {
      const m = P.mesh(mat)!
      this.own.push(m.geometry)
      if (P === W) this.doorMesh = m
      g.add(m)
    }
    this.root.add(g)
    return g
  }

  private buildTowers(t: Tone): void {
    const P = new Parts()
    const F = this.match.ground.field
    for (const s of F.turrets) {
      const y = s.height - 1
      // a drum before and behind the wall, its platform as wide as the machine and its crew need
      P.add(place(tint(new THREE.CylinderGeometry(2.7, 3.1, y + WORLD.sunk, 14), t.wall), s.x, (y - WORLD.sunk) / 2, s.z))
      P.add(place(tint(new THREE.CylinderGeometry(3.05, 2.8, 0.5, 14), t.cap), s.x, y - 0.25, s.z))
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        P.add(place(tint(box(0.9, 0.55, 0.35), t.cap), s.x + Math.sin(a) * 2.85, y + 0.25, s.z + Math.cos(a) * 2.85, a))
      }
    }
    // the turrets inside stand on low stone rounds
    for (const s of [[-6, 3], [6, 3], [-8, 23], [8, 23]]) P.add(place(tint(new THREE.CylinderGeometry(1.5, 1.8, 3.1 + WORLD.sunk, 10), t.wall), s[0], (3.1 - WORLD.sunk) / 2, s[1]))
    this.keep(P.mesh(this.stoneMat))
  }

  private buildField(t: Tone): void {
    const F = this.match.ground.field
    const rng = makeRng(this.match.o.seed + 5)
    const at = this.d.heightAt
    // roads: strips laid on the ground, worn away toward their edges
    const pos: number[] = []
    const col: number[] = []
    const idx: number[] = []
    const mud = new THREE.Color(({ stone: 0x8a7552, tide: 0x8d8064, flame: 0x5c4a3e, gale: 0xa48f66 } as const)[this.match.o.defender])
    for (const lane of Object.values(F.lanes)) {
      const pts: { x: number; z: number }[] = []
      lane.line.forEach((p, i) => {
        if (!i) return void pts.push(p)
        const a = lane.line[i - 1]
        const n = Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 2)
        for (let k = 1; k <= n; k++) pts.push({ x: a.x + ((p.x - a.x) * k) / n, z: a.z + ((p.z - a.z) * k) / n })
      })
      const w = Math.min(4.2, lane.halfWidth * 0.8)
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)]
        const b = pts[Math.min(pts.length - 1, i + 1)]
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const nx = (b.z - a.z) / l
        const nz = -(b.x - a.x) / l
        const end = Math.min(1, i / 3)
        for (const u of [-1, -0.55, 0, 0.55, 1]) {
          const out = Math.abs(u) === 1 ? 1 + (rng() - 0.5) * WORLD.road.edge : 1
          const x = p.x + nx * u * w * out
          const z = p.z + nz * u * w * out
          pos.push(x, this.d.surfaceAt(x, z) + WORLD.road.lift, z)
          const k = 0.86 + 0.22 * rng()
          col.push(mud.r * k, mud.g * k, mud.b * k, (Math.abs(u) === 1 ? 0 : Math.abs(u) > 0.5 ? 0.72 : 0.85) * end)
        }
        if (!i) return
        const o = pos.length / 3 - 10
        for (let k = 0; k < 4; k++) idx.push(o + k, o + k + 5, o + k + 1, o + k + 1, o + k + 5, o + k + 6)
      })
    }
    const road = new THREE.BufferGeometry()
    road.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    road.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
    road.setIndex(idx)
    road.computeVertexNormals()
    const roadMesh = this.keep(new THREE.Mesh(road, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })))!
    roadMesh.receiveShadow = true
    roadMesh.renderOrder = 1

    // rocks and ridges
    const list: { x: number; z: number; r: number; h: number }[] = []
    for (const o of F.obstacles) {
      if (o.kind === 'tower') continue
      const len = Math.hypot(o.b.x - o.a.x, o.b.z - o.a.z)
      const n = Math.max(1, Math.ceil(len / (o.radius * 0.85)) + (len > 0 ? 1 : 0))
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 0
        list.push({ x: o.a.x + (o.b.x - o.a.x) * u, z: o.a.z + (o.b.z - o.a.z) * u, r: o.radius, h: o.height * (0.82 + 0.3 * rng()) })
      }
    }
    for (const seed of [3, 8]) {
      const mine = list.filter((_, i) => i % 2 === (seed === 3 ? 0 : 1))
      const m = new THREE.InstancedMesh(rockGeometry(1, seed, 3), rockMaterial(), Math.max(1, mine.length))
      mine.forEach((r, i) => {
        this.q.setFromAxisAngle(this.up, rng() * 6.28)
        m.setMatrixAt(i, this.m.compose(this.v.set(r.x, at(r.x, r.z) + r.h * 0.22, r.z), this.q, this.s.set(r.r * 1.12, r.h * 0.8, r.r * 1.12)))
      })
      m.count = mine.length
      m.castShadow = m.receiveShadow = true
      m.computeBoundingSphere()
      this.own.push(m.geometry, m)
      this.root.add(m)
    }

    // the attackers' camp: tents and banners
    const own = TONES[this.match.o.attacker]
    const cloth = new Parts()
    const wood = new Parts()
    for (let i = 0; i < 7; i++) {
      const x = -36 + i * 12 + (rng() - 0.5) * 3
      const z = F.camp.minZ + 1.5 + (rng() - 0.5) * 2
      const y = at(x, z)
      cloth.add(place(tint(roof(2.6, 2.7, 0.05), i % 2 ? 0xd8ccb0 : own.cloth), x, y, z, rng() * 3))
      wood.add(place(tint(new THREE.CylinderGeometry(0.07, 0.09, 6, 6), own.wood), x + 4, y + 3, z + 3))
      cloth.add(place(tint(box(0.9, 3, 0.04), own.cloth), x + 4.5, y + 4.4, z + 3))
    }
    // the base's own banners, on the towers by the gate and along the wall
    const dyed = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })
    for (const x of [-30, -20, 20, 30]) {
      const flag = new Parts()
      flag.add(place(tint(box(1.6, 4, 0.06), t.cloth), x, 4, FACE - 0.1))
      flag.add(place(tint(box(1.0, 1.0, 0.07), t.glow), x, 4.6, FACE - 0.12, 0))
      const m = flag.mesh(dyed)
      this.keep(m)
      if (m) this.flags.push({ x, m })
    }
    this.keep(cloth.mesh(dyed))
    this.keep(wood.mesh(this.woodMat))
  }

  private buildTown(t: Tone): void {
    const S = new Parts()
    const W = new Parts()
    const L = new Parts()
    const R = new Parts()
    for (const b of buildingBoxes(this.match.ground.layout)) {
      const w = b.maxX - b.minX
      const d = b.maxZ - b.minZ
      const x = (b.minX + b.maxX) / 2
      const z = (b.minZ + b.maxZ) / 2
      const h = b.height
      if (b.id === 'keep') {
        S.add(place(tint(box(w, h * 0.5 + WORLD.sunk, d), t.wall), x, (h * 0.5 - WORLD.sunk) / 2, z))
        S.add(place(tint(box(w + 0.6, 0.4, d + 0.6), t.cap), x, h * 0.5, z))
        L.add(place(tint(box(w * 0.72, h * 0.3, d * 0.72), t.plaster), x, h * 0.65, z))
        R.add(place(roof(w * 0.78, 2.6).clone(), x, h * 0.55, z))
        R.add(place(roof(w * 0.6, 4), x, h * 0.82, z))
        W.add(place(tint(box(3, 4, 0.3), t.wood), x, 1.8, b.minZ - 0.1))
      } else if (b.id.startsWith('gate-tower')) {
        S.add(place(tint(box(w, h + WORLD.sunk, d), t.wall), x, (h - WORLD.sunk) / 2, z))
        S.add(place(tint(box(w + 0.5, 0.4, d + 0.5), t.cap), x, h, z))
        R.add(place(roof(w * 0.95, 2.4), x, h + 0.2, z))
      } else if (h >= 4) {
        S.add(place(tint(box(w, 1 + WORLD.sunk, d), t.wall), x, (1 - WORLD.sunk) / 2, z))
        L.add(place(tint(box(w - 0.5, h - 1, d - 0.5), t.plaster), x, 1 + (h - 1) / 2, z))
        const g = roof(1, 0.36, 0.05)
        g.scale(w * 0.74, 7, d * 0.74)
        R.add(place(g, x, h - 0.1, z))
        W.add(place(tint(box(0.2, 2.6, 2.2), t.wood), x > 0 ? b.minX + 0.1 : b.maxX - 0.1, 1.9, z))
      } else if (b.id.startsWith('stall')) {
        W.add(place(tint(box(w, h + WORLD.sunk, d), t.wood), x, (h - WORLD.sunk) / 2, z))
        for (const k of [-1, 1]) W.add(place(tint(new THREE.CylinderGeometry(0.07, 0.07, 2.8, 6), t.wood), x, 1.4, z + k * (d / 2 - 0.1)))
        R.add(place(new THREE.BoxGeometry(w + 1.4, 0.1, d + 0.6), x, 2.8, z))
      } else if (b.id.startsWith('rail')) {
        // (the rails lie on their own lines: the arena is an eight-sided ring)
        const a = this.match.ground.layout.solids.find((s) => s.id === b.id)!.area
        const e = [0, 1].map((i) => ({ x: turned(a[i].x + a[(i + 1) % 4].x) / 2, z: turned(a[i].z + a[(i + 1) % 4].z) / 2, l: Math.hypot(a[(i + 1) % 4].x - a[i].x, a[(i + 1) % 4].z - a[i].z), yaw: Math.atan2(turned(a[(i + 1) % 4].x - a[i].x), turned(a[(i + 1) % 4].z - a[i].z)) })).sort((p, q) => q.l - p.l)[0]
        const cx = turned(a.reduce((n, p) => n + p.x, 0) / a.length)
        const cz = turned(a.reduce((n, p) => n + p.z, 0) / a.length)
        for (const y of [0.55, 1.05]) W.add(place(tint(box(0.16, 0.16, e.l), t.wood), cx, y, cz, e.yaw))
        for (const k of [-1, 0, 1]) W.add(place(tint(box(0.22, 1.7, 0.22), t.wood), cx + Math.sin(e.yaw) * k * e.l * 0.46, 0.5, cz + Math.cos(e.yaw) * k * e.l * 0.46))
      } else if (b.id.startsWith('dummy')) {
        W.add(place(tint(new THREE.CylinderGeometry(0.16, 0.2, h + 0.6, 7), t.wood), x, h / 2 - 0.2, z))
        W.add(place(tint(box(1.3, 0.14, 0.14), t.wood), x, h * 0.72, z))
        W.add(place(tint(new THREE.CylinderGeometry(0.34, 0.3, 0.9, 9), 0xb89a5c), x, h * 0.6, z))
      } else S.add(place(tint(box(w, h + 0.3, d), 0x55585c), x, (h - 0.3) / 2, z))
    }
    // the core hangs over the keep's door
    S.add(place(tint(box(2.2, 0.35, 1.6), t.cap), 0, 4.2, 27.3))
    const tiles = R.geometry()
    this.keep(S.mesh(this.stoneMat))
    this.keep(W.mesh(this.woodMat))
    this.keep(L.mesh(plasterLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }))))
    if (tiles) {
      const m = new THREE.Mesh(tint(clean(tiles), t.roof), roofLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, side: THREE.DoubleSide })))
      m.castShadow = m.receiveShadow = true
      this.keep(m)
    }
  }

  // ---- every frame ----

  setTier(tier: Tier): void {
    this.turrets.setTier(tier)
    this.shields.setTier(tier)
    this.breaches.setTier(tier)
  }

  /** A blow on a part of the wall, before its events. */
  wallHit(part: string, element: FactionId | null): void {
    this.breaches.hit(part, element)
  }

  /** Something that happened in the match since the last frame. */
  show(h: Happened): void {
    const e = h.e as unknown as Record<string, unknown> & { type: string; x: number; y: number; z: number; id: string }
    if (h.from === 'walls') {
      this.breaches.apply([e as unknown as BreachEvent])
      if (e.type === 'breach') this.open(e.id)
    } else if (h.from === 'turrets') this.fxEvents.push(e as unknown as TurretFxEvent)
    else if (h.from === 'counter-fire' && e.type === 'hit') this.turrets.impact(this.match.o.attacker, e.x, e.y, e.z, 0.7, 0, 0, -1)
    else if (h.from === 'gale') this.gale?.event(e as unknown as GaleBreachEvent)
    else if (h.from === 'shield' && e.type === 'hit') {
      const v = this.shieldViews.get(e.squad as string)
      if (v) this.shields.hit(v.id, v.x + Math.sin(v.yaw) * 3, v.y + 1.6, v.z + Math.cos(v.yaw) * 3, 0.6)
    } else if (h.from === 'traps' && e.type === 'burst') {
      const kind = TRAPS[e.kind as keyof typeof TRAPS]?.faction
      if (kind) this.turrets.impact(kind, e.x, this.d.surfaceAt(e.x, e.z), e.z, 1.6)
    } else if (h.from === 'inner' && e.type === 'turret-fired' && e.tx !== undefined) {
      this.throwBolt(e.x, 4, e.z, e.tx as number, 1, e.tz as number, this.match.o.defender)
      this.d.fx.trail(toEl(this.match.o.defender), e.x, 4, e.z, 0, 0, 0)
    } else if (h.from === 'siege' && e.type === 'thrown') {
      if (Math.random() < 0.6) this.throwBolt(e.x, e.y + this.d.heightAt(e.x, e.z), e.z, e.tx as number, (e.ty as number) + 1 + this.d.heightAt(e.tx as number, e.tz as number), e.tz as number, e.faction as FactionId)
    } else if (h.from === 'tide') {
      const y = this.d.heightAt(e.x, e.z)
      const n = e.type === 'shatter' || e.type === 'surge' ? 26 : 8
      for (let i = 0; i < n; i++) {
        const x = e.x + (Math.random() - 0.5) * 7
        this.d.fx.droplet(x, y + Math.random() * 5, FACE - 0.4, (Math.random() - 0.5) * 5, 2 + Math.random() * 5, -2 - Math.random() * 4, y)
        if (i % 3 === 0) this.d.fx.spray(x, y + 1 + Math.random() * 3, FACE - 0.6, 0, 1.5, -1.5, 0.7, 1.6)
      }
    }
  }

  private readonly flying: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; t: number; time: number; f: FactionId }[] = []

  private throwBolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, f: FactionId): void {
    if (this.flying.length < WORLD.bolts) this.flying.push({ ax, ay, az, bx, by, bz, f, t: 0, time: Math.max(0.15, Math.hypot(bx - ax, bz - az) / 24) })
  }

  /** The base's banners on the front wall: one falls with the part it hangs on. */
  private readonly flags: { x: number; m: THREE.Object3D }[] = []

  /** A part of the wall is down: what is left of it are the stubs beside the gap. */
  private open(id: string): void {
    const m = this.front.get(id)
    if (m) m.visible = false
    const part = this.match.walls.parts.find((p) => p.id === id)
    const gap = this.match.walls.openings.find((o) => o.id === id)
    if (part) for (const f of this.flags) if (f.x > part.box.minX - 0.8 && f.x < part.box.maxX + 0.8) f.m.visible = false
    if (!part || !gap || part.kind === 'gate') return
    const P = new Parts()
    const b = part.box
    for (const s of [{ ...b, maxX: gap.area.minX }, { ...b, minX: gap.area.maxX }]) if (s.maxX - s.minX > 0.2) wallParts(P, s, LAYOUT.wallHeight, TONES[this.match.o.defender], part.outX, part.outZ)
    const stub = P.mesh(this.stoneMat)
    if (!stub) return
    this.own.push(stub.geometry)
    this.root.add(stub)
  }

  /** `gate`: somebody of the base's own side comes through it. */
  update(dt: number, camera: THREE.Camera, gate = false): void {
    this.time += dt
    const stances = this.match.stances
    if (stances.phase === 'sortie') this.sallied = true
    const lift = gate || (this.match.stage === 'outer' && (stances.phase === 'sortie' || (stances.phase === 'withdraw' && this.sallied))) ? 1 : 0
    this.doors += (lift - this.doors) * (1 - Math.exp(-3 * dt))
    if (this.doorMesh) {
      this.doorMesh.scale.y = 1 - this.doors * 0.8
      this.doorMesh.position.y = this.doors * 0.8 * (LAYOUT.wallHeight - 1.7)
    }
    this.sheet.uniforms.uTime.value = this.time
    const M = this.match
    const at = this.d.heightAt

    // turrets on the wall, and those inside with the same crews and machines
    const T = this.turretViews
    T.length = 0
    T.push(...M.turrets.turrets)
    if (M.inner && M.stage !== 'outer') for (const t of M.inner.turrets) {
      T.push({ id: t.id, kind: M.o.defender, x: turned(t.x), y: t.y, z: turned(t.z), yaw: Math.PI, phase: t.hp <= 0 ? 'destroyed' : t.wait > 0 ? 'reload' : 'ready', timer: Math.max(0, t.wait) })
    } else for (const s of [[-6, 3], [6, 3], [-8, 23], [8, 23]]) T.push({ id: `inside-${s[0]}`, kind: M.o.defender, x: s[0], y: INNER.turret.y, z: s[1], yaw: Math.PI, phase: 'ready', timer: 0 })
    this.turrets.update(T, M.turrets.shots, this.fxEvents, dt)
    this.fxEvents.length = 0

    // shields
    const views: ShieldView[] = []
    for (const b of M.bands.values()) {
      if (b.q.side !== 'attack') continue
      let v = this.shieldViews.get(b.id)
      if (!v) this.shieldViews.set(b.id, (v = { id: this.shieldViews.size + 1, faction: M.o.attacker, x: 0, y: 0, z: 0, yaw: 0, troops: 1, strength: 1, up: false }))
      const m = b.march
      Object.assign(v, { x: m.x, z: m.z, y: at(m.x, m.z), yaw: m.yaw, troops: Math.max(1, b.q.members.length), strength: b.broken ? 0 : Math.max(0.02, b.pool / Math.max(1, b.poolMax)), up: m.up && m.phase !== 'lower', mine: M.o.player === 'attacker' })
      views.push(v)
    }
    this.shields.update(dt, views, camera)
    this.breaches.update(dt)
    this.gale?.update(M.gale, dt, this.time)

    this.barrier()
    this.showTraps()
    this.volleys(dt)
    this.zones()
  }

  private sheetAt(x: number, y: number, z: number, yaw: number, w: number, h: number, life: number, wind: boolean): void {
    const i = this.nSheets
    if (i >= this.sheets.instanceMatrix.count) return
    this.nSheets++
    this.q.setFromAxisAngle(this.up, yaw)
    this.sheets.setMatrixAt(i, this.m.compose(this.v.set(x, y, z), this.q, this.s.set(w, h, 1)))
    ;(this.sheets.geometry.getAttribute('aLife') as THREE.InstancedBufferAttribute).setX(i, life)
    ;(this.sheets.geometry.getAttribute('aWind') as THREE.InstancedBufferAttribute).setX(i, wind ? 1 : 0)
  }

  private barrier(): void {
    const B = this.match.stances.barrier
    const def = this.match.o.defender
    const H = BARRIERS[def].height
    this.nSheets = 0
    let n = 0
    if (B.phase !== 'down') B.sections.forEach((s, k) => {
      if (s.rise <= 0 || s.hp <= 0) return
      const x = (s.ax + s.bx) / 2
      const z = (s.az + s.bz) / 2
      const y = this.d.heightAt(x, z)
      const w = Math.hypot(s.bx - s.ax, s.bz - s.az)
      const yaw = Math.atan2(s.nx, s.nz)
      const left = s.hp / s.maxHp
      if (def === 'flame' || def === 'gale') {
        for (const o of [-0.25, 0.3]) this.sheetAt(x + s.nx * o, y - 0.1, z + s.nz * o, yaw, w * 1.12, H * 1.35 * s.rise, 0.45 + 0.55 * left, def === 'gale')
        return
      }
      const rng = makeRng(k + 3)
      for (let i = 0; i < 5; i++) {
        const u = (i + 0.5) / 5
        const h = H * (0.8 + 0.4 * rng()) * (0.6 + 0.4 * left)
        this.q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.25, yaw + (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.3))
        this.solids.setMatrixAt(n++, this.m.compose(this.v.set(s.ax + (s.bx - s.ax) * u, y + h * (s.rise - 1) * 1.1 + h * 0.42 * s.rise, s.az + (s.bz - s.az) * u), this.q, this.s.set((w / 5) * 0.75, h * 0.62, 0.65)))
      }
    })
    this.solids.count = n
    this.solids.instanceMatrix.needsUpdate = true
  }

  private showTraps(): void {
    this.nPlates = this.nSpikes = 0
    // (a foe's traps are only seen by who looks closely, until they go off)
    const mine = this.match.o.player !== 'attacker'
    showTraps(this.match.traps, [], { draw: (t: Trap, look: Readonly<TrapLook>) => this.trap(t, look, mine) })
    this.plates.count = this.nPlates
    this.spikes.count = this.nSpikes
    this.sheets.count = this.nSheets
    for (const m of [this.plates, this.spikes, this.sheets]) m.instanceMatrix.needsUpdate = true
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true
    for (const k of ['aLife', 'aWind']) this.sheets.geometry.getAttribute(k).needsUpdate = true
  }

  private plate(x: number, z: number, r: number, hex: number, k: number): void {
    if (this.nPlates >= this.plates.instanceMatrix.count) return
    this.q.identity()
    this.plates.setMatrixAt(this.nPlates, this.m.compose(this.v.set(x, this.d.surfaceAt(x, z) + 0.07 + this.nPlates * 0.001, z), this.q, this.s.set(r, 1, r)))
    this.plates.setColorAt(this.nPlates++, this.col.set(hex).multiplyScalar(k))
  }

  private trap(t: Trap, look: Readonly<TrapLook>, mine: boolean): void {
    const f = TRAPS[t.kind].faction
    const lit = look.open > 0
    const r = look.radius
    const o = look.opacity
    this.plate(t.x, t.z, r * o, ({ flame: 0x2a1a14, stone: 0x5a5040, tide: 0x8fb8c8, gale: 0x9aa08c } as const)[f], lit ? 1 : 0.8)
    if (mine || lit) this.plate(t.x, t.z, (lit ? r * 0.88 : r * 0.42) * o, TONES[f].glow, lit ? 0.6 + 0.6 * look.glow : 0.35 + look.glow)
    const y = this.d.surfaceAt(t.x, t.z)
    if (f === 'stone') for (let i = 0; i < 7 && this.nSpikes < this.spikes.instanceMatrix.count; i++) {
      const a = i * 0.9
      const d = i ? r * 0.55 : 0
      this.q.setFromAxisAngle(this.up, a * 2)
      this.spikes.setMatrixAt(this.nSpikes++, this.m.compose(this.v.set(t.x + Math.sin(a) * d, y - 0.4, t.z + Math.cos(a) * d), this.q, this.s.set(0.55, Math.max(0.02, look.open * o) * 1.25, 0.55)))
    }
    if (lit && (f === 'flame' || f === 'gale')) for (const a of [0, Math.PI / 2]) this.sheetAt(t.x, y, t.z, a + this.time * (f === 'gale' ? 5 : 0), r * 1.7, (f === 'gale' ? 3.2 : 1.5) * look.open, o * look.open, f === 'gale')
    if (lit && f === 'tide' && Math.random() < 0.3) this.d.smoke.mist(t.x + (Math.random() - 0.5) * r, y + 0.3, t.z + (Math.random() - 0.5) * r, 0, 0.3, 0, 1, 1.2)
  }

  private volleys(dt: number): void {
    let n = 0
    const p = { x: 0, y: 0, z: 0 }
    const put = (x: number, y: number, z: number, r: number, f: FactionId): void => {
      if (n >= this.bolts.instanceMatrix.count) return
      this.q.identity()
      this.bolts.setMatrixAt(n, this.m.compose(this.v.set(x, y, z), this.q, this.s.setScalar(r)))
      this.bolts.setColorAt(n++, this.col.set(TONES[f].glow))
    }
    for (const s of this.match.counter.shots) {
      shotAt(s, p)
      for (let i = 0; i < Math.min(3, s.count); i++) put(p.x + Math.sin(i * 2.4 + s.left) * 0.5, p.y + Math.cos(i * 2.4) * 0.4 + 0.6, p.z - i * 0.5, 0.16, s.faction)
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const b = this.flying[i]
      b.t += dt
      const u = b.t / b.time
      if (u >= 1) {
        this.flying.splice(i, 1)
        continue
      }
      put(b.ax + (b.bx - b.ax) * u, b.ay + (b.by - b.ay) * u + Math.sin(u * Math.PI) * 0.9, b.az + (b.bz - b.az) * u, 0.13, b.f)
    }
    this.bolts.count = n
    this.bolts.instanceMatrix.needsUpdate = true
    if (this.bolts.instanceColor) this.bolts.instanceColor.needsUpdate = true
  }

  private zones(): void {
    const s = this.match.inner
    const on = !!s && this.match.phase === 'stage2_inner_citadel'
    for (const r of this.rings) {
      if (!s || !on || !INNER_ZONE_IDS.includes(r.id as never)) {
        r.fill.visible = false
        continue
      }
      const z = zoneState(s, r.id as (typeof INNER_ZONE_IDS)[number])
      r.fill.visible = z.open && !z.taken
      const x = turned(z.x)
      const zz = turned(z.z)
      r.fill.position.set(x, this.d.heightAt(x, zz) + 0.12, zz)
      // (the ring closes as the place is taken)
      r.fill.scale.setScalar(1 - 0.55 * z.progress)
    }
    this.core.visible = !s || s.core.hp > 0
    this.core.rotation.y = this.time * 0.6
    if (s) this.core.scale.setScalar(0.7 + 0.3 * (s.core.hp / s.core.maxHp))
  }

  info(): Record<string, unknown> {
    return { turrets: this.turrets.info(), shields: this.shields.info(), breach: this.breaches.info(), tornado: this.gale?.info() ?? null, sheets: this.sheets.count, solids: this.solids.count, traps: this.plates.count }
  }

  dispose(): void {
    this.gone = true
    this.turrets.dispose()
    this.shields.dispose()
    this.breaches.dispose()
    this.gale?.dispose()
    this.d.scene.remove(this.root)
    for (const o of new Set(this.own)) o.dispose()
  }
}

const toEl = (f: FactionId): 'earth' | 'water' | 'fire' | 'air' => (({ stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }) as const)[f]

/** Every solid thing of the siege now, for the game's movement. `player`: whom the barrier stops. */
export function siegeCircles(m: SiegeMatch, fixed: readonly Circle[], player: 'attacker' | 'defender' | null, gateOpen = false): Circle[] {
  const out = [...fixed]
  for (const b of m.walls.solids) {
    // (the gate in its place in the wall: from side to side of it, at the front)
    if (gateOpen && b.maxZ < 0 && b.minX > -7 && b.maxX < 7) continue
    boxCircles(b, out)
  }
  for (const s of [[-6, 3], [6, 3], [-8, 23], [8, 23]]) out.push({ x: s[0], z: s[1], r: 1.6 })
  if (player === 'attacker') m.stances.barrier.sections.forEach((s, i) => {
    if (!m.stances.barrier.isSolid(i)) return
    for (let k = 0; k < 6; k++) out.push({ x: s.ax + ((s.bx - s.ax) * (k + 0.5)) / 6, z: s.az + ((s.bz - s.az) * (k + 0.5)) / 6, r: 0.9 })
  })
  return out
}
