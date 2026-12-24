// Puts a Stone city together: the plan's places, the masonry's shapes, the kit's materials.
import * as THREE from 'three'
import { makeRng, type Rng } from '../../core/index.ts'
import type { Rect } from '../../layout/index.ts'
import { makeStoneAir, type StoneAir } from './air.ts'
import { archRing, bush, floor, fuse, hanging, hewn, mound, plate, put, shaft, weatherFoot, type Hewn } from './masonry.ts'
import { defaultTextureSize, makeStoneKit, type StoneMaterialId, type StoneMaterials } from './materials.ts'
import { PLAN, planStoneCity, type CornerBed, type Hall, type StoneCollider, type StonePlan, type WallRun } from './plan.ts'
import {
  STONE_ATMOSPHERE,
  STONE_MODULES,
  TIER_LOOKS,
  resolveStoneTheme,
  type StoneAtmosphere,
  type StoneCityConfig,
  type StoneModuleId,
  type StoneTheme,
} from './theme.ts'

export interface StoneCitySkin {
  /** Named `stone-city`; one child group per module. Move and turn it as one. */
  group: THREE.Group
  modules: Readonly<Partial<Record<StoneModuleId, THREE.Group>>>
  materials: StoneMaterials
  theme: Readonly<StoneTheme>
  plan: StonePlan
  /** What stands in the way beyond the blueprint's own solids and walls, for the modules that were built. */
  colliders: readonly StoneCollider[]
  /** Light and fog that suit it; nothing here sets them. */
  atmosphere: Readonly<StoneAtmosphere>
  /**
   * Wind, dust, smoke and the kilns' glow. `dt` in seconds. Given the camera, it also leaves the back and side
   * ramparts out of the drawing while the walls hide them.
   */
  update(dt: number, camera?: THREE.Camera): void
  /** Takes the city off its parent and frees everything it made. */
  dispose(): void
}

type Geo = THREE.BufferGeometry

/** What a module collects before it becomes meshes: loose parts merged per material, and shapes stood many times. */
class Yard {
  private parts = new Map<StoneMaterialId, Geo[]>()
  private stamps = new Map<string, { shapes: [StoneMaterialId, Geo][]; at: THREE.Matrix4[]; shade: THREE.Color[] }>()

  add(material: StoneMaterialId, ...geos: Geo[]): void {
    const list = this.parts.get(material)
    if (list) list.push(...geos)
    else this.parts.set(material, [...geos])
  }

  /** A stone, cut and put in place in one go. */
  stone(w: number, h: number, d: number, x: number, y: number, z: number, o: Hewn, yaw = 0): void {
    this.add(o.material, put(hewn(w, h, d, o), x, y, z, yaw))
  }

  /** A shape that will be stood in many places. */
  cut(id: string, make: () => [StoneMaterialId, Geo][]): void {
    if (!this.stamps.has(id)) this.stamps.set(id, { shapes: make(), at: [], shade: [] })
  }

  stand(id: string, x: number, y: number, z: number, yaw = 0, scale: number | [number, number, number] = 1, shade = 1, warm = 0): void {
    const s = this.stamps.get(id)
    if (!s) throw new Error(`Nothing cut for ${id}`)
    const k = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale
    s.at.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(...k)))
    s.shade.push(new THREE.Color(shade * (1 + warm), shade, shade * (1 - warm)))
  }

  build(name: string, materials: StoneMaterials): THREE.Group {
    const group = new THREE.Group()
    group.name = `stone-${name}`
    const finish = (mesh: THREE.Mesh, id: StoneMaterialId): void => {
      mesh.name = `${group.name}-${id}`
      mesh.userData.surface = id
      mesh.receiveShadow = true
      mesh.castShadow = id !== 'paving' && id !== 'soil' && id !== 'ember' && id !== 'shadow' && id !== 'inlay'
      group.add(mesh)
    }
    for (const [id, list] of this.parts) finish(new THREE.Mesh(fuse(list), materials[id]), id)
    for (const { shapes, at, shade } of this.stamps.values()) {
      for (const [id, geo] of shapes) {
        if (at.length === 0) {
          geo.dispose()
          continue
        }
        const mesh = new THREE.InstancedMesh(geo, materials[id], at.length)
        at.forEach((m, i) => {
          mesh.setMatrixAt(i, m)
          mesh.setColorAt(i, shade[i])
        })
        mesh.computeBoundingSphere()
        finish(mesh, id)
      }
    }
    return group
  }
}

const UP = new THREE.Vector3(0, 1, 0)

interface Job {
  theme: StoneTheme
  plan: StonePlan
  rnd: Rng
  /** Plants to be stood by the greenery module: bushes on the ground or a bed, and curtains down a wall. */
  green: { kind: 'bush' | 'low' | 'ivy'; x: number; y: number; z: number; yaw: number; scale: number }[]
  flues: THREE.Vector3[]
  config: StoneCityConfig
}

/** Along a run (or any wall): `s` metres sideways, `o` metres out; +z turned by `yaw` is out. */
const side = (x: number, z: number, yaw: number, s: number, o: number): [number, number] => [
  x + Math.cos(yaw) * s + Math.sin(yaw) * o,
  z - Math.sin(yaw) * s + Math.cos(yaw) * o,
]

const wide = (r: Rect): number => r.maxX - r.minX
const deep = (r: Rect): number => r.maxZ - r.minZ
const midX = (r: Rect): number => (r.minX + r.maxX) / 2
const midZ = (r: Rect): number => (r.minZ + r.maxZ) / 2

function paving(y: Yard, j: Job): void {
  const { layout } = j.plan
  const { inner, gateOpening } = layout.walls
  // Every piece shares one tiling, so where a road meets a plaza the slabs run on.
  y.add('soil', floor([{ x: inner.minX, z: inner.minZ }, { x: inner.maxX, z: inner.minZ }, { x: inner.maxX, z: inner.maxZ }, { x: inner.minX, z: inner.maxZ }], 0.005, 'soil', 0.16))
  for (const z of layout.zones) y.add('paving', floor(z.area, 0.05, 'paving', 0.12))
  for (const p of layout.paths) {
    const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
    const nx = ((p.end.z - p.start.z) / len) * (p.width / 2)
    const nz = ((p.start.x - p.end.x) / len) * (p.width / 2)
    const area = [
      { x: p.start.x - nx, z: p.start.z - nz },
      { x: p.end.x - nx, z: p.end.z - nz },
      { x: p.end.x + nx, z: p.end.z + nz },
      { x: p.start.x + nx, z: p.start.z + nz },
    ]
    y.add('paving', floor(area, 0.035, 'paving', 0.12))
    // Kerb stones, sunk to walking height.
    y.cut('kerb', () => [['monolith', hewn(1.2, 0.2, 0.3, { material: 'monolith', bevel: 0.04, rough: 0.02, moss: 0.35, seed: 5 })]])
    const yaw = Math.atan2(-(p.end.z - p.start.z), p.end.x - p.start.x)
    for (let s = 0.6; s < len - 0.3; s += 1.24) {
      for (const k of [-1, 1]) {
        const [x, z] = side(p.start.x, p.start.z, yaw, s, k * (p.width / 2 + 0.05))
        const inZone = layout.zones.some((zn) => x > zn.bounds.minX && x < zn.bounds.maxX && z > zn.bounds.minZ && z < zn.bounds.maxZ)
        const onPath = layout.paths.some((q) => q !== p && Math.abs(z - q.start.z) < q.width / 2 && q.id.startsWith('street-') && Math.sign(x) === Math.sign(q.end.x))
        if (!inZone && !onPath) y.stand('kerb', x, -0.01, z, yaw, 1, 0.9 + j.rnd() * 0.2)
      }
    }
  }
  const g = gateOpening
  y.add('paving', floor([{ x: g.minX, z: g.minZ - 1 }, { x: g.maxX, z: g.minZ - 1 }, { x: g.maxX, z: g.maxZ + 3 }, { x: g.minX, z: g.maxZ + 3 }], 0.042, 'paving', 0.12))
}

function walls(y: Yard, j: Job): void {
  const { theme, plan, rnd, config } = j
  const look = TIER_LOOKS[config.tier]
  const h = theme.wallHeight
  const thick = plan.layout.walls.thickness
  const foot = h * 0.56
  const bevel = 0.05 + theme.weathering * 0.09

  y.cut('coping', () => [['monolith', hewn(1.62, 0.34, thick - 0.1, { material: 'monolith', bevel, rough: 0.035, moss: 0.3, seed: 21 })]])
  y.cut('merlon', () => [
    ['sandstone', put(hewn(1.35, 1.15, 0.75, { material: 'sandstone', bevel: bevel * 1.2, rough: 0.03, batter: 0.06, seed: 22 }), 0, 0.57, 0)],
    ['monolith', put(hewn(1.5, 0.2, 0.92, { material: 'monolith', bevel: 0.06, rough: 0.02, moss: 0.4, seed: 23 }), 0, 1.22, 0)],
  ])
  y.cut('boulder', () => [['monolith', hewn(1.7, 1.15, 0.9, { material: 'monolith', bevel: 0.2, rough: 0.11, batter: 0.06, moss: 0.4, seed: 24 })]])
  y.cut('beam', () => beam(1.5))

  for (const run of plan.runs) {
    const yaw = run.yaw
    const { x: mx, z: mz } = run.middle
    const len = run.length
    // Granite below; sandstone above it, set back on both sides.
    y.add('granite', put(hewn(len, foot, thick, { material: 'granite', bevel: 0.08, rough: 0.05, batter: 0.14, grid: 2.6, seed: 30 }), mx, foot / 2, mz, yaw))
    y.add('sandstone', put(hewn(len - 0.1, h - foot + 0.1, thick - 0.42, { material: 'sandstone', bevel: 0.08, rough: 0.035, batter: 0.08, grid: 3, seed: 31 }), mx, (h + foot) / 2 - 0.05, mz, yaw))
    y.add('monolith', put(hewn(len, 0.24, thick - 0.16, { material: 'monolith', bevel: 0.07, rough: 0.02, grid: 5, moss: 0.35, seed: 32 }), mx, foot + 0.05, mz, yaw))
    if (look.frieze) {
      const band = hewn(len - 0.2, 0.8, thick - 0.36, { material: 'carved', bevel: 0.03 })
      y.add('carved', put(band, mx, foot + 0.17 + 0.4, mz, yaw))
      y.add('monolith', put(hewn(len - 0.1, 0.12, thick - 0.24, { material: 'monolith', bevel: 0.04, rough: 0.01, grid: 5, moss: 0.25, seed: 33 }), mx, foot + 1.02, mz, yaw))
    }
    const caps = Math.floor(len / 1.66)
    for (let i = 0; i < caps; i++) {
      const s = (i - (caps - 1) / 2) * (len / caps)
      const [x, z] = side(mx, mz, yaw, s, 0)
      y.stand('coping', x, h + 0.12 + rnd() * 0.03, z, yaw + (rnd() - 0.5) * 0.015 + (rnd() < 0.5 ? Math.PI : 0), [len / caps / 1.64, 1, 1], 0.88 + rnd() * 0.22, (rnd() - 0.5) * 0.04)
    }
    if (look.merlons) {
      const n = Math.floor(len / 2.7)
      for (let i = 0; i < n; i++) {
        // Here and there one has fallen.
        if (rnd() < theme.weathering * 0.12) continue
        const [x, z] = side(mx, mz, yaw, (i - (n - 1) / 2) * (len / n), thick / 2 - 0.55)
        y.stand('merlon', x, h + 0.27, z, yaw + (rnd() - 0.5) * 0.04, [1, 0.92 + rnd() * 0.12, 1], 0.9 + rnd() * 0.18, (rnd() - 0.5) * 0.05)
      }
    }
    // Piers against the inner face, a hand proud of it, each carrying a beam's end.
    const bays = Math.max(1, Math.round(len / 7.5))
    for (let i = 0; i <= bays; i++) {
      const s = -len / 2 + (len / bays) * i
      const inAt = Math.min(Math.max(s, -len / 2 + 0.55), len / 2 - 0.55)
      const [x, z] = side(mx, mz, yaw, inAt, -thick / 2 + 0.2)
      y.stone(1.1, h - 0.9, 0.8, x, (h - 0.9) / 2, z, { material: 'monolith', bevel: bevel * 1.2, rough: 0.05, batter: 0.09, seed: 40 + i }, yaw)
      y.stone(1.32, 0.42, 0.95, x, h - 0.72, z, { material: 'freestone', bevel: 0.08, rough: 0.02, seed: 41 }, yaw)
      if (i < bays) {
        for (const k of [0.3, 0.7]) {
          const [bx, bz] = side(mx, mz, yaw, s + (len / bays) * k, -thick / 2 + 0.05)
          y.stand('beam', bx, h - 0.5, bz, yaw + Math.PI, 1, 0.85 + rnd() * 0.3)
        }
        // A curtain of ivy where the damp sits.
        if (rnd() < 0.25 + theme.mossiness * 0.6) {
          const [ix, iz] = side(mx, mz, yaw, s + (len / bays) * (0.25 + rnd() * 0.5), -thick / 2 + 0.24)
          j.green.push({ kind: 'ivy', x: ix, y: h - 0.05, z: iz, yaw: yaw + Math.PI, scale: 0.8 + rnd() * 0.5 })
        }
        // Rough boulders bedded along the foot, half sunk; outside they are the footing in full.
        for (let b = 0; b < 3; b++) {
          const [gx, gz] = side(mx, mz, yaw, s + (len / bays) * ((b + 0.5) / 3) + (rnd() - 0.5) * 0.5, -thick / 2 + 0.28)
          y.stand('boulder', gx, 0.12 + rnd() * 0.22, gz, yaw + (rnd() - 0.5) * 0.06, [0.8 + rnd() * 0.5, 0.7 + rnd() * 0.4, 1], 0.85 + rnd() * 0.25, (rnd() - 0.5) * 0.06)
        }
      }
    }
  }
}

/** An oak beam's end sticking out along +z from the origin, shod and strapped in bronze. */
function beam(out: number): [StoneMaterialId, Geo][] {
  const straps = [out - 0.09, out * 0.45].map((z, i) => put(hewn(0.39, 0.39, i === 0 ? 0.22 : 0.1, { material: 'bronze', bevel: 0.025, seed: 51 + i }), 0, 0, z))
  return [
    ['oak', put(hewn(0.34, 0.34, out, { material: 'oak', bevel: 0.03, rough: 0.012, turn: 'z', seed: 50 }), 0, 0, out / 2)],
    ['bronze', fuse(straps)],
  ]
}

/** Raised beds in the yard's corners, and the front wall's steps, which show through the gate. */
function terraces(y: Yard, j: Job): void {
  outerSteps(y, j, (run) => run.id.startsWith('front'))
  for (const c of j.plan.corners) cornerBed(y, j, c)
}

/** The back and side walls' steps, planted: only ever seen from outside or above. */
function ramparts(y: Yard, j: Job): void {
  const own: Job = { ...j, green: [] }
  outerSteps(y, own, (run) => !run.id.startsWith('front'))
  plant(y, own)
}

/** Outside, broad planted steps climb to the wall like the sides of a quarry worked back into a garden. */
function outerSteps(y: Yard, j: Job, which: (run: WallRun) => boolean): void {
  const { theme, rnd, config } = j
  const look = TIER_LOOKS[config.tier]
  for (const run of j.plan.runs) if (which(run)) for (let k = 0; k < look.steps; k++) step(run, k)
  function step(run: WallRun, k: number): void {
    const top = theme.wallHeight * 0.56 * ((look.steps - k) / (look.steps + 1))
    const [lo, hi] = run.steps
    // The side runs' own steps stop at the wall's corner; the front and back ones go round it.
    const pull = Math.abs(run.yaw) > 0.1 && Math.abs(run.yaw) < 3 ? 0 : (look.steps - 1 - k) * PLAN.stepDepth
    const a = lo + (lo < -run.length / 2 ? pull : 0)
    const b = hi - (hi > run.length / 2 ? pull : 0)
    const len = b - a
    const near = 1.5 + k * PLAN.stepDepth
    const [x, z] = side(run.middle.x, run.middle.z, run.yaw, (a + b) / 2, near + PLAN.stepDepth / 2)
    bed(y, len, PLAN.stepDepth, top, x, z, run.yaw, 60 + k, true)
    const n = Math.round(len / 2.6)
    for (let i = 0; i < n; i++) {
      const [px, pz] = side(run.middle.x, run.middle.z, run.yaw, a + (len * (i + 0.2 + rnd() * 0.6)) / n, near + 0.6 + rnd() * 1.1)
      j.green.push({ kind: rnd() < 0.45 ? 'bush' : 'low', x: px, y: top - 0.05, z: pz, yaw: rnd() * 6.3, scale: 0.75 + rnd() * 0.55 })
      if (rnd() < 0.3 * theme.mossiness + 0.1) {
        const [ix, iz] = side(run.middle.x, run.middle.z, run.yaw, a + (len * (i + rnd())) / n, near + PLAN.stepDepth + 0.04)
        j.green.push({ kind: 'ivy', x: ix, y: top + 0.05, z: iz, yaw: run.yaw, scale: Math.min(0.9, top * 0.45) })
      }
    }
  }
}

/** One bed: battered retaining walls, a coping round the edge and earth inside it. */
function bed(y: Yard, w: number, d: number, top: number, x: number, z: number, yaw: number, seed: number, stepped = false): void {
  y.add('sandstone', put(hewn(w, top, d, { material: 'sandstone', bevel: 0.08, rough: 0.045, batter: 0.05, grid: 3, seed }), x, top / 2 - 0.1, z, yaw))
  y.add('soil', put(mound(w - 0.6, d - 0.6, 1.5, 0.16, seed + 1), x, top + 0.02, z, yaw))
  const rim = 0.42
  const o: Hewn = { material: 'monolith', bevel: 0.07, rough: 0.03, grid: 3, moss: 0.4, seed: seed + 2 }
  for (const s of [-1, 1]) {
    const [ax, az] = side(x, z, yaw, 0, s * (d / 2 - rim / 2 + 0.02))
    // The back edge lies under the next step or against the wall.
    if (s > 0 || !stepped) y.add('monolith', put(hewn(w + 0.04, 0.24, rim, o), ax, top + 0.02, az, yaw))
    const [bx, bz] = side(x, z, yaw, s * (w / 2 - rim / 2 + 0.02), 0)
    y.add('monolith', put(hewn(rim, 0.24, d - rim * 2 + 0.06, o), bx, top + 0.02, bz, yaw))
  }
}

function cornerBed(y: Yard, j: Job, c: CornerBed): void {
  const { rnd } = j
  c.levels.forEach((l, i) => {
    const r = l.rect
    bed(y, wide(r), deep(r), l.top, midX(r), midZ(r), 0, 70 + i)
    const next = c.levels[i + 1]?.rect
    // Plant only what the next level leaves open.
    for (let k = 0, n = 0; k < 60 && n < (next ? 7 : 5); k++) {
      const x = r.minX + 0.7 + rnd() * (wide(r) - 1.4)
      const z = r.minZ + 0.7 + rnd() * (deep(r) - 1.4)
      if (next && x > next.minX - 0.5 && x < next.maxX + 0.5 && z > next.minZ - 0.5 && z < next.maxZ + 0.5) continue
      n++
      j.green.push({ kind: rnd() < 0.55 ? 'bush' : 'low', x, y: l.top, z, yaw: rnd() * 6.3, scale: 0.75 + rnd() * 0.6 })
    }
    if (i === 0 && rnd() < 0.9) {
      const z = r.maxZ < 0 ? r.maxZ + 0.05 : r.minZ - 0.05
      j.green.push({ kind: 'ivy', x: midX(r) + (rnd() - 0.5) * wide(r) * 0.6, y: l.top + 0.12, z, yaw: r.maxZ < 0 ? 0 : Math.PI, scale: 0.36 })
    }
  })
}

function gate(y: Yard, j: Job): void {
  const { gateOpening: g, thickness } = j.plan.layout.walls
  const half = (g.maxX - g.minX) / 2
  const z = midZ(g)
  const spring = 3.1
  const ring = 0.95
  const crown = spring + half + ring
  const top = Math.max(crown + 1.1, j.theme.wallHeight + 2.2)
  const body = thickness + 0.36
  const out = half + 2.6
  // The gatehouse: a block of sandstone the arch goes through, standing over the wall.
  const s = new THREE.Shape()
  s.moveTo(-out, 0)
  s.lineTo(-half - ring * 0.8, 0)
  s.lineTo(-half - ring * 0.8, spring)
  s.absarc(0, spring, half + ring * 0.8, Math.PI, 0, true)
  s.lineTo(half + ring * 0.8, 0)
  s.lineTo(out, 0)
  s.lineTo(out - 0.25, top)
  s.lineTo(-out + 0.25, top)
  s.closePath()
  y.add('sandstone', put(plate(s, body - 0.3, 'sandstone'), 0, 0, z))
  y.add('monolith', put(archRing(half - 0.02, spring, ring, body + 0.1, 17, { material: 'monolith', bevel: 0.09, rough: 0.05, grid: 1.6, moss: 0.22, seed: 80 }), 0, 0, z))
  for (const k of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      y.stone(ring + 0.08, spring / 3 - 0.02, body + 0.12, k * (half + ring / 2), (spring / 3) * (i + 0.5), z, { material: 'monolith', bevel: 0.1, rough: 0.05, grid: 0.8, seed: 90 + i + k })
    }
    y.stone(ring + 0.4, 0.3, body + 0.3, k * (half + ring / 2 + 0.05), spring, z, { material: 'monolith', bevel: 0.07, rough: 0.02, moss: 0.3, seed: 95 })
    // Corner piers.
    y.stone(1.2, top + 0.1, body + 0.2, k * (out - 0.5), top / 2, z, { material: 'monolith', bevel: 0.14, rough: 0.06, batter: 0.15, grid: 1.2, seed: 97 + k })
    // Bosses either side of the keystone, in bronze settings.
    for (const f of [-1, 1]) {
      const fz = z + f * (body / 2 - 0.12)
      const turn = f > 0 ? Math.PI / 2 : -Math.PI / 2
      y.add('bronze', put(shaft([[0, 0.62], [0.12, 0.6], [0.16, 0.5], [0.1, 0.42], [0.1, 0]], { material: 'bronze', sides: 24 }).rotateX(turn), k * (half - 0.35), crown - 0.55, fz))
      y.add('inlay', put(shaft([[0.08, 0.42, 0.7], [0.2, 0.34], [0.27, 0.18], [0.29, 0]], { material: 'inlay', sides: 8 }).rotateX(turn), k * (half - 0.35), crown - 0.55, fz))
    }
  }
  y.add('carved', put(hewn(out * 2 - 1.8, 0.8, body - 0.08, { material: 'carved', bevel: 0.04 }), 0, top - 0.55, z))
  y.stone(out * 2 + 0.35, 0.4, body + 0.5, 0, top + 0.12, z, { material: 'monolith', bevel: 0.12, rough: 0.04, grid: 1.1, moss: 0.35, seed: 101 })
  y.cut('gate-merlon', () => [['sandstone', put(hewn(1.3, 1.15, 0.8, { material: 'sandstone', bevel: 0.14, rough: 0.04, batter: 0.08, moss: 0.12, seed: 102 }), 0, 0.57, 0)]])
  for (let i = 0; i < 6; i++) for (const f of [-1, 1]) y.stand('gate-merlon', (i - 2.5) * 2.6, top + 0.3, z + f * (body / 2 - 0.2), 0, 1, 0.9 + j.rnd() * 0.2)
  y.cut('gate-beam', () => beam(1.7))
  for (let i = 0; i < 5; i++) for (const f of [-1, 1]) y.stand('gate-beam', (i - 2) * 2.7, top - 1.22, z + f * (body / 2 - 0.2), f > 0 ? 0 : Math.PI, 1, 0.9 + j.rnd() * 0.2)
  for (const k of [-1, 1]) for (const f of [-1, 1]) j.green.push({ kind: 'ivy', x: k * (out - 1.2), y: top - 0.1, z: z + f * (body / 2 + 0.05), yaw: f > 0 ? 0 : Math.PI, scale: 1.1 + j.rnd() * 0.4 })
}

function arches(y: Yard, j: Job): void {
  const { pier } = PLAN
  for (const [n, a] of j.plan.arches.entries()) {
    const seed = 120 + n * 13
    const parts: Geo[] = []
    const thick = pier * 2 - 0.1
    for (const s of [-1, 1]) {
      const x = s * (a.half + pier)
      // Each pier is three great stones, no two alike.
      const cuts = [0, 0.42 + j.rnd() * 0.08, 0.76 + j.rnd() * 0.06, 1]
      for (let i = 0; i < 3; i++) {
        const lo = cuts[i] * a.spring
        const hi = cuts[i + 1] * a.spring
        const w = pier * 2 - i * 0.05
        parts.push(put(hewn(w, hi - lo + 0.02, w, { material: 'monolith', bevel: 0.15, rough: 0.09, grid: 0.8, moss: 0.24, seed: seed + i * 3 + s }), x, (lo + hi) / 2, 0, (j.rnd() - 0.5) * 0.05))
      }
      y.add('freestone', placed(put(hewn(pier * 2 + 0.3, 0.32, pier * 2 + 0.3, { material: 'freestone', bevel: 0.08, rough: 0.02, moss: 0.3, seed: seed + 9 }), x, a.spring + 0.1, 0), a))
      j.green.push(at(a, x + s * 0.2, a.spring + a.half * 0.55, 0, { kind: 'low', scale: 0.75 }))
      if (j.rnd() < 0.5 + j.theme.mossiness * 0.5) j.green.push(at(a, x + s * 0.1, a.spring + a.half * 0.62, 0.66, { kind: 'ivy', scale: 0.62 }))
      if (j.rnd() < j.theme.mossiness) j.green.push(at(a, x + s * 0.1, a.spring + a.half * 0.5, -0.66, { kind: 'ivy', scale: 0.5, turn: Math.PI }))
    }
    parts.push(archRing(a.half - 0.04, a.spring + 0.24, thick * 0.85, thick, 9, { material: 'monolith', bevel: 0.14, rough: 0.08, grid: 1, moss: 0.26, seed }))
    y.add('monolith', placed(fuse(parts), a))
    for (const f of [-1, 1]) {
      const boss = shaft([[0, 0.34], [0.1, 0.33], [0.13, 0.26], [0.08, 0.22], [0.08, 0]], { material: 'bronze', sides: 18 }).rotateX((f * Math.PI) / 2)
      y.add('bronze', placed(put(boss, 0, a.spring + 0.24 + a.half + thick * 0.44, f * (thick * 0.54 - 0.02)), a))
      const gem = shaft([[0.06, 0.22, 0.7], [0.15, 0.17], [0.19, 0]], { material: 'inlay', sides: 8 }).rotateX((f * Math.PI) / 2)
      y.add('inlay', placed(put(gem, 0, a.spring + 0.24 + a.half + thick * 0.44, f * (thick * 0.54 - 0.02)), a))
    }
  }
  function placed(g: Geo, a: { x: number; z: number; yaw: number }): Geo {
    return put(g, a.x, 0, a.z, a.yaw)
  }
  function at(a: { x: number; z: number; yaw: number }, s: number, h: number, o: number, g: { kind: 'low' | 'ivy'; scale: number; turn?: number }): Job['green'][number] {
    const [x, z] = side(a.x, a.z, a.yaw, s, o)
    return { kind: g.kind, x, y: h, z, yaw: a.yaw + (g.turn ?? 0), scale: g.scale }
  }
}

function pillars(y: Yard, j: Job): void {
  // One tall stone each: a stepped plinth, a battered shaft with two carved bands, a bronze collar, a heavy capital.
  y.cut('pillar', () => [
    ['monolith', fuse([
      put(hewn(1.6, 0.45, 1.6, { material: 'monolith', bevel: 0.1, rough: 0.04, moss: 0.4, seed: 140 }), 0, 0.2, 0),
      put(hewn(1.36, 0.3, 1.36, { material: 'monolith', bevel: 0.08, rough: 0.02, moss: 0.35, seed: 141 }), 0, 0.55, 0),
      put(hewn(1.12, 4.1, 1.12, { material: 'monolith', bevel: 0.13, rough: 0.045, batter: 0.1, grid: 0.9, moss: 0.08, seed: 142 }), 0, 2.7, 0),
      put(hewn(1.5, 0.3, 1.5, { material: 'monolith', bevel: 0.09, rough: 0.03, moss: 0.35, seed: 143 }), 0, 5.42, 0),
      put(shaft([[0, 0.62], [0.09, 0.6], [0.62, 0.1], [0.66, 0]], { material: 'monolith', square: 1, sides: 16, moss: 0.3 }), 0, 5.55, 0),
    ])],
    ['carved', fuse([
      put(hewn(1.18, 0.8, 1.18, { material: 'carved', bevel: 0.05 }), 0, 1.5, 0),
      put(hewn(1.06, 0.8, 1.06, { material: 'carved', bevel: 0.05 }), 0, 4.02, 0),
    ])],
    ['freestone', put(shaft([[0, 0.5], [0.12, 0.56], [0.42, 0.7], [0.52, 0.72], [0.52, 0]], { material: 'freestone', square: 0.8, sides: 32 }), 0, 4.76, 0)],
    ['bronze', put(shaft([[-0.11, 0.5], [-0.09, 0.57], [0.09, 0.57], [0.11, 0.5]], { material: 'bronze', square: 1, sides: 32 }), 0, 4.68, 0)],
  ])
  for (const p of j.plan.pillars) y.stand('pillar', p.x, 0, p.z, p.yaw, p.scale, 0.93 + j.rnd() * 0.14, (j.rnd() - 0.5) * 0.04)
}

function halls(y: Yard, j: Job): void {
  y.cut('hall-beam', () => beam(0.85))
  y.cut('hall-cap', () => [['monolith', hewn(1.2, 0.26, 0.56, { material: 'monolith', bevel: 0.08, rough: 0.025, moss: 0.35, seed: 160 })]])
  y.cut('window', window)
  for (const h of j.plan.halls) hall(h)
  counters()

  function hall(h: Hall): void {
    const { rect: r, id } = h
    const [cx, cz] = [midX(r), midZ(r)]
    const levels = h.height >= 11 ? 3 : h.height >= 8 ? 2 : 1
    let foot = 0
    for (let i = 0; i < levels; i++) {
      const inset = i * (levels === 3 ? 1.35 : 0.3)
      const w = wide(r) - inset * 2
      const d = deep(r) - inset * 2
      const tall = (h.height * (levels === 3 ? [0.46, 0.31, 0.23][i] : levels === 2 ? [0.62, 0.38][i] : 1)) - 0.1
      const base = i === 0 ? Math.min(1.5, tall * 0.32) : 0
      if (base) y.stone(w, base, d, cx, base / 2, cz, { material: 'granite', bevel: 0.12, rough: 0.06, batter: 0.08, grid: 2, seed: 170 })
      y.stone(w - 0.24, tall - base + 0.05, d - 0.24, cx, foot + base + (tall - base) / 2, cz, { material: 'sandstone', bevel: 0.09, rough: 0.035, batter: 0.1, grid: 2.2, moss: 0.04, seed: 171 + i })
      // Quoins: great corner stones, long and short by turns.
      const rows = Math.round((tall - base) / 0.62)
      y.cut('quoin', () => [['monolith', hewn(0.92, 0.58, 0.6, { material: 'monolith', bevel: 0.08, rough: 0.025, seed: 175 })]])
      for (let k = 0; k < rows; k++) {
        const hgt = (tall - base) / rows
        const lean = 0.1 * ((k + 0.5) / rows)
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const long = k % 2 === 0
            y.stand('quoin', cx + sx * (w / 2 - 0.08 - lean - (long ? 0.46 : 0.3)), foot + base + hgt * (k + 0.5), cz + sz * (d / 2 - 0.08 - lean - (long ? 0.3 : 0.46)), long ? 0 : Math.PI / 2, [1, (hgt - 0.02) / 0.58, 1], 0.88 + j.rnd() * 0.2)
          }
        }
      }
      const top = foot + tall
      const last = i === levels - 1
      if (levels > 1 || w > 6) y.add('carved', put(hewn(w - 0.26, 0.8, d - 0.26, { material: 'carved', bevel: 0.03 }), cx, top - 0.52, cz))
      // The roof terrace: a slab, a parapet of capping stones, earth and green inside it.
      y.stone(w + 0.02, 0.26, d + 0.02, cx, top, cz, { material: 'monolith', bevel: 0.08, rough: 0.025, grid: 3, moss: 0.3, seed: 180 + i })
      const rail = 0.34
      for (const [len, yaw, off] of [[w, 0, d / 2], [w, Math.PI, d / 2], [d, Math.PI / 2, w / 2], [d, -Math.PI / 2, w / 2]] as const) {
        const n = Math.max(2, Math.round(len / 1.2))
        for (let k = 0; k < n; k++) {
          const s = (k - (n - 1) / 2) * (len / n)
          const [x, z] = side(cx, cz, yaw, s, off - 0.3)
          y.stand('hall-cap', x, top + rail, z, yaw, [len / n / 1.21, last && k % 2 === 0 ? 2.1 : 1, 1], 0.88 + j.rnd() * 0.22)
          if (k > 0 && w > 4 && k % 2 === 1) {
            const [bx, bz] = side(cx, cz, yaw, s, off - 0.3)
            y.stand('hall-beam', bx, top - 1.12, bz, yaw, 1, 0.85 + j.rnd() * 0.3)
          }
        }
        const next = levels === 3 && !last
        if (w > 4 && (next || j.rnd() < 0.5)) {
          const plants = next ? Math.round(len / 2) : 1
          for (let k = 0; k < plants; k++) {
            const [x, z] = side(cx, cz, yaw, ((k + 0.5) / plants - 0.5) * (len - 1.4) + (j.rnd() - 0.5) * 0.6, off - 0.85)
            j.green.push({ kind: j.rnd() < 0.5 ? 'bush' : 'low', x, y: top + 0.1, z, yaw: j.rnd() * 6.3, scale: 0.6 + j.rnd() * 0.3 })
          }
          if (j.rnd() < 0.35 + j.theme.mossiness * 0.4) {
            const [x, z] = side(cx, cz, yaw, (j.rnd() < 0.5 ? -1 : 1) * len * 0.36, off + 0.02)
            j.green.push({ kind: 'ivy', x, y: top + rail + 0.05, z, yaw, scale: 0.65 + j.rnd() * 0.3 })
          }
        }
        // Windows clear of the doorway.
        const sill = foot + (i === 0 ? tall * 0.56 : tall * 0.36)
        const count = len > 7 ? 3 : len > 5 ? 2 : 1
        for (let k = 0; k < count; k++) {
          const s = (k - (count - 1) / 2) * (len / (count + 0.4))
          if (i === 0 && h.door !== null && Math.abs(Math.sin((yaw - h.door) / 2)) < 0.1 && Math.abs(s) < 2.4) continue
          const [x, z] = side(cx, cz, yaw, s, off - 0.17)
          y.stand('window', x, sill, z, yaw, tall < 3 ? 0.72 : 0.92)
        }
      }
      foot = top
    }
    if (levels === 1) {
      // A forge flue at the back of the smithy.
      const back = h.door ?? 0
      const [x, z] = side(cx, cz, back, 2.4, -1.6)
      y.stone(1.5, 2.6, 1.5, x, foot + 1.2, z, { material: 'clay', bevel: 0.12, rough: 0.05, batter: 0.16, grid: 0.5, seed: 190 })
      y.stone(1.45, 0.24, 1.45, x, foot + 2.5, z, { material: 'monolith', bevel: 0.07, rough: 0.02, seed: 191 })
      y.stone(0.7, 0.3, 0.7, x, foot + 2.72, z, { material: 'shadow', bevel: 0.05 })
      j.flues.push(new THREE.Vector3(x, foot + 2.9, z))
    }
    if (h.door !== null) door(h, id === 'keep' ? 1 : 0.84)
  }

  function door(h: Hall, k: number): void {
    const yaw = h.door ?? 0
    const r = h.rect
    const off = (Math.abs(Math.sin(yaw)) > 0.5 ? wide(r) : deep(r)) / 2
    const [ox, oz] = [midX(r), midZ(r)]
    const w = 2.3 * k
    const tall = 3.1 * k
    const parts: [StoneMaterialId, Geo][] = [['shadow', put(hewn(w + 0.1, tall, 0.3, { material: 'shadow', bevel: 0.01 }), 0, tall / 2, off - 0.1)]]
    for (const s of [-1, 1]) {
      parts.push(['monolith', put(hewn(0.5, tall + 0.1, 0.62, { material: 'monolith', bevel: 0.09, rough: 0.04, batter: 0.03, moss: 0.1, seed: 200 + s }), s * (w / 2 + 0.23), tall / 2, off - 0.05)])
      // A leaf of upright planks.
      for (let p = 0; p < 4; p++) {
        const pw = w / 8
        parts.push(['oak', put(hewn(pw - 0.012, tall - 0.06, 0.12, { material: 'oak', bevel: 0.02, rough: 0.006, turn: 'y', shade: 0.82 + ((p * 7) % 4) * 0.09, seed: 210 + p }), s * (pw * (p + 0.5) + 0.01), tall / 2, off + 0.08)])
      }
      for (const b of [0.16, 0.5, 0.84]) {
        parts.push(['bronze', put(hewn(w / 2 - 0.04, 0.16, 0.05, { material: 'bronze', bevel: 0.02 }), (s * w) / 4, tall * b, off + 0.155)])
        for (let n = 0; n < 4; n++) parts.push(['bronze', put(shaft([[0, 0.045], [0.03, 0.03], [0.045, 0]], { material: 'bronze', sides: 6 }).rotateX(Math.PI / 2), s * (w / 8) * (n + 0.5), tall * b, off + 0.17)])
      }
      const ring = new THREE.TorusGeometry(0.13, 0.024, 8, 18)
      parts.push(['bronze', put(ring, s * 0.24, tall * 0.42, off + 0.2)])
    }
    parts.push(['monolith', put(hewn(w + 1.5, 0.62, 0.8, { material: 'monolith', bevel: 0.12, rough: 0.05, grid: 0.6, moss: 0.3, seed: 205 }), 0, tall + 0.3, off - 0.05)])
    parts.push(['paving', put(hewn(w + 0.9, 0.14, 0.5, { material: 'paving', bevel: 0.04, rough: 0.01 }), 0, 0.05, off + 0.12)])
    for (const [id, g] of parts) y.add(id, put(g, ox, 0, oz, yaw))
  }

  /** The market's stone counters and the arena's rail. */
  function counters(): void {
    for (const s of j.plan.layout.solids) {
      if (s.id.startsWith('stall-')) {
        const xs = s.area.map((p) => p.x)
        const zs = s.area.map((p) => p.z)
        const [w, d] = [Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)]
        const [x, z] = [Math.min(...xs) + w / 2, Math.min(...zs) + d / 2]
        y.stone(w - 0.2, s.height - 0.16, d - 0.2, x, s.height / 2 - 0.08, z, { material: 'sandstone', bevel: 0.07, rough: 0.03, seed: 220 })
        y.stone(w + 0.06, 0.2, d + 0.06, x, s.height - 0.08, z, { material: 'monolith', bevel: 0.05, rough: 0.015, seed: 221 })
      } else if (s.id.startsWith('rail-')) {
        const [a, b, , e] = s.area
        const len = Math.hypot(b.x - a.x, b.z - a.z)
        const yaw = Math.atan2(-(b.z - a.z), b.x - a.x)
        const [x, z] = [(b.x + e.x) / 2, (b.z + e.z) / 2]
        y.stone(len - 0.2, s.height - 0.2, 0.3, x, s.height / 2 - 0.1, z, { material: 'sandstone', bevel: 0.05, rough: 0.025, seed: 222 }, yaw)
        y.stone(len, 0.22, 0.44, x, s.height - 0.1, z, { material: 'monolith', bevel: 0.06, rough: 0.02, moss: 0.2, seed: 223 }, yaw)
        y.stone(0.62, s.height + 0.25, 0.62, (a.x + s.area[3].x) / 2, (s.height + 0.25) / 2, (a.z + s.area[3].z) / 2, { material: 'monolith', bevel: 0.1, rough: 0.03, moss: 0.15, seed: 224 }, yaw)
      }
    }
  }
}

/** A deep-set window: dark slot, warm light low in it, a frame of four stones. Faces +z. */
function window(): [StoneMaterialId, Geo][] {
  const o: Hewn = { material: 'monolith', bevel: 0.045, rough: 0.015, moss: 0.1, seed: 230 }
  return [
    ['shadow', put(hewn(0.72, 1.3, 0.1, { material: 'shadow', bevel: 0.01 }), 0, 0, 0.02)],
    ['ember', fan([[-0.34, -0.62], [-0.34, 0.5], [0.34, 0.5], [0.34, -0.62]], [0, -0.42], 0.08, 0.6)],
    ['monolith', fuse([
      put(hewn(0.2, 1.36, 0.34, o), -0.42, 0, 0.06),
      put(hewn(0.2, 1.36, 0.34, o), 0.42, 0, 0.06),
      put(hewn(1.3, 0.26, 0.4, o), 0, 0.76, 0.06),
      put(hewn(1.2, 0.2, 0.46, { ...o, moss: 0.35 }), 0, -0.74, 0.08),
    ])],
    ['oak', fuse([put(hewn(0.07, 1.3, 0.07, { material: 'oak', bevel: 0.01, turn: 'y' }), 0, 0, 0.12), put(hewn(0.7, 0.07, 0.07, { material: 'oak', bevel: 0.01, turn: 'x' }), 0, 0.12, 0.12)])],
  ]
}

/** A glow filling an outline (x, y; clockwise) that faces +z: bright at `heart`, all but out along its edge. */
function fan(rim: readonly [number, number][], heart: readonly [number, number], z: number, bright = 1): Geo {
  const pos: number[] = []
  const color: number[] = []
  const spot = (at: readonly [number, number], k: number): void => {
    pos.push(at[0], at[1], z)
    color.push(k * bright, k * k * bright, k * k * k * bright)
  }
  const inner = rim.map(([x, y]): [number, number] => [heart[0] + (x - heart[0]) * 0.55, heart[1] + (y - heart[1]) * 0.55])
  for (let i = 0; i < rim.length; i++) {
    const n = (i + 1) % rim.length
    spot(heart, 1.15)
    for (const [at, k] of [[inner[n], 0.62], [inner[i], 0.62], [inner[i], 0.62], [inner[n], 0.62], [rim[n], 0.06], [inner[i], 0.62], [rim[n], 0.06], [rim[i], 0.06]] as const) spot(at, k)
  }
  const n = pos.length / 3
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 ? 1 : 0)), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setAttribute('aMoss', new THREE.Float32BufferAttribute(new Float32Array(n), 1))
  return g
}

function planters(y: Yard, j: Job): void {
  // Three squared basins, one inside the next, each holding earth.
  const tiers = [
    { r: 1.36, y: 0, h: 0.52 },
    { r: 0.92, y: 0.42, h: 0.5 },
    { r: 0.5, y: 0.84, h: 0.5 },
  ]
  y.cut('planter', () => [
    ['sandstone', fuse(tiers.map((t, i) => put(shaft([[0, t.r - 0.02], [t.h - 0.16, t.r - 0.07]], { material: 'sandstone', square: 0.9, sides: 20, rough: 0.05, moss: 0.2, seed: 240 + i }), 0, t.y, 0)))],
    ['monolith', fuse(tiers.map((t, i) => put(shaft([[-0.16, t.r - 0.08], [-0.13, t.r + 0.03], [-0.02, t.r + 0.03], [0.02, t.r - 0.03], [0.02, t.r - 0.13], [-0.1, t.r - 0.17]], { material: 'monolith', square: 0.9, sides: 20, rough: 0.04, moss: 0.38, seed: 243 + i }), 0, t.y + t.h, 0)))],
    ['soil', fuse(tiers.map((t) => put(shaft([[0, t.r - 0.12], [0.05, 0]], { material: 'soil', square: 0.9, sides: 20, moss: 0.4 }), 0, t.y + t.h - 0.08, 0)))],
  ])
  for (const p of j.plan.planters) {
    y.stand('planter', p.x, 0, p.z, p.yaw, p.scale, 0.92 + j.rnd() * 0.16, (j.rnd() - 0.5) * 0.05)
    j.green.push({ kind: 'bush', x: p.x, y: 1.26 * p.scale, z: p.z, yaw: j.rnd() * 6.3, scale: 0.8 })
    for (const [n, r, h] of [[5, 0.72, 0.86], [9, 1.12, 0.46]]) {
      const turn = j.rnd() * 6.3
      for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * Math.PI * 2
        j.green.push({ kind: 'low', x: p.x + Math.cos(a) * r * p.scale, y: h * p.scale, z: p.z + Math.sin(a) * r * p.scale, yaw: j.rnd() * 6.3, scale: 0.4 + j.rnd() * 0.22 })
      }
    }
  }
}

function kilns(y: Yard, j: Job): void {
  // A bottle kiln of hand-laid clay on a granite ring: bronze hoops, a stoke hole, a sooted lip.
  y.cut('kiln', () => {
    const body = shaft(
      [[0.4, 1.42], [1.1, 1.46], [1.9, 1.38], [2.6, 1.12], [3.2, 0.82], [3.9, 0.62], [4.8, 0.52, 0.8], [5.5, 0.5, 0.5], [5.62, 0.56, 0.4], [5.8, 0.56, 0.32], [5.84, 0.44, 0.25], [5.3, 0.38, 0.12]],
      { material: 'clay', sides: 28, rough: 0.07, moss: 0.04, seed: 250 },
    )
    const hoop = (at: number, r: number): Geo => put(shaft([[-0.07, r], [-0.05, r + 0.035], [0.05, r + 0.035], [0.07, r]], { material: 'bronze', sides: 28 }), 0, at, 0)
    const stones: Geo[] = []
    for (let i = 0; i < 13; i++) {
      const a = ((i + 0.5) / 13) * Math.PI * 2
      if (Math.abs(Math.sin((a - Math.PI / 2) / 2)) < 0.2) continue
      stones.push(put(hewn(0.72, 0.56, 0.44, { material: 'monolith', bevel: 0.1, rough: 0.05, moss: 0.35, seed: 260 + i }), Math.cos(a) * 1.48, 0.24, Math.sin(a) * 1.48, Math.PI / 2 - a))
    }
    stones.push(put(archRing(0.36, 0.55, 0.26, 0.5, 7, { material: 'monolith', bevel: 0.05, rough: 0.02, seed: 252 }), 0, 0, 1.42))
    for (const s of [-1, 1]) stones.push(put(hewn(0.27, 0.56, 0.5, { material: 'monolith', bevel: 0.05, rough: 0.02, seed: 253 }), s * 0.49, 0.28, 1.42))
    // Hottest at the bed, dark under the crown.
    const rim: [number, number][] = [[-0.36, 0], [-0.36, 0.55]]
    for (let i = 1; i < 10; i++) rim.push([-Math.cos((i / 10) * Math.PI) * 0.36, 0.55 + Math.sin((i / 10) * Math.PI) * 0.36])
    rim.push([0.36, 0.55], [0.36, 0])
    const glow = fan(rim, [0, 0.16], 1.5)
    return [
      ['clay', body],
      ['monolith', fuse(stones)],
      ['bronze', fuse([hoop(2.12, 1.32), hoop(3.32, 0.79), hoop(4.62, 0.55)])],
      ['ember', glow],
      ['oak', fuse([0, 1, 2, 3, 4].map((i) => put(shaft([[-0.36, 0], [-0.35, 0.075], [0.35, 0.075], [0.36, 0]], { material: 'oak', sides: 8 }).rotateX(Math.PI / 2), 0.86 + (i % 3) * 0.16 + (i > 2 ? 0.08 : 0), 0.08 + (i > 2 ? 0.14 : 0), 1.5)))],
    ]
  })
  for (const k of j.plan.kilns) {
    // The mouth looks at the road in from the gate.
    const yaw = Math.atan2(-k.x, 0.001) + (j.rnd() - 0.5) * 0.4
    y.stand('kiln', k.x, 0, k.z, yaw, k.scale, 0.93 + j.rnd() * 0.14, (j.rnd() - 0.5) * 0.05)
    j.flues.push(new THREE.Vector3(k.x, 5.8 * k.scale, k.z))
  }
}

function plant(y: Yard, j: Job): void {
  y.cut('bush', () => [['leaves', bush(26, 0.75, 1.05, 0.78, 300)]])
  y.cut('low', () => [['leaves', bush(12, 0.55, 0.5, 0.62, 301)]])
  y.cut('ivy', () => [['leaves', hanging(1.5, 2.3, 302)]])
  for (const g of j.green) y.stand(g.kind, g.x, g.y, g.z, g.yaw, g.scale, 0.78 + j.rnd() * 0.44, (j.rnd() - 0.5) * 0.22)
}

function greenery(y: Yard, j: Job): void {
  plant(y, j)
  // Mossed rocks lie about the open ground.
  y.cut('rock', () => [['monolith', hewn(1, 0.62, 0.8, { material: 'monolith', bevel: 0.24, rough: 0.2, grid: 0.4, moss: 0.5, seed: 303 })]])
  for (const s of [...j.plan.planters, ...j.plan.kilns, ...j.plan.pillars.filter((_, i) => i % 3 === 0)]) {
    const a = j.rnd() * 6.3
    const r = s.scale * (j.plan.pillars.includes(s) ? 0.85 : 1.6)
    y.stand('rock', s.x + Math.cos(a) * r, 0.04, s.z + Math.sin(a) * r, j.rnd() * 6.3, 0.22 + j.rnd() * 0.24, 0.85 + j.rnd() * 0.3)
  }
}

const BUILD: Readonly<Record<Exclude<StoneModuleId, 'atmosphere'>, (y: Yard, j: Job) => void>> = {
  paving,
  walls,
  terraces,
  ramparts,
  gate,
  arches,
  pillars,
  halls,
  planters,
  kilns,
  greenery,
}

/** Which module a collider belongs to, by the start of its id. */
const OWNER: Readonly<Record<string, StoneModuleId>> = { corner: 'terraces', arch: 'arches', pillar: 'pillars', planter: 'planters', kiln: 'kilns' }

/** Builds a Stone city on the starter base's blueprint. The same config always gives the same city. */
export function buildStoneCitySkin(config: StoneCityConfig): StoneCitySkin {
  const theme = resolveStoneTheme(config)
  const plan = planStoneCity(config.seed, config.tier, config.faction)
  const kit = makeStoneKit(theme, config.textureSize ?? defaultTextureSize())
  const wanted = new Set<StoneModuleId>(config.variations?.modules ?? STONE_MODULES)
  const group = new THREE.Group()
  group.name = 'stone-city'
  const modules: Partial<Record<StoneModuleId, THREE.Group>> = {}
  const job: Job = { theme, plan, rnd: makeRng(0), green: [], flues: [], config }

  for (const id of STONE_MODULES) {
    if (!wanted.has(id) || id === 'atmosphere') continue
    // Every module draws its own numbers, so leaving one out never changes another.
    job.rnd = makeRng(Math.imul(config.seed + 1, 2654435) + STONE_MODULES.indexOf(id) * 977)
    const yard = new Yard()
    BUILD[id](yard, job)
    const built = yard.build(id, kit.materials)
    built.traverse((o) => {
      // Loose masonry stands on the ground; stamps carry their own feet.
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && id !== 'paving') weatherFoot(o.geometry)
    })
    modules[id] = built
    group.add(built)
  }

  let air: StoneAir | null = null
  if (wanted.has('atmosphere')) {
    const { inner } = plan.layout.walls
    air = makeStoneAir(theme, config.seed, TIER_LOOKS[config.tier].motes, [wide(inner), 9, deep(inner)], job.flues)
    air.group.name = 'stone-atmosphere'
    modules.atmosphere = air.group
    group.add(air.group)
  }

  // Nothing in the city moves about: its matrices are worked out once, and again only when the whole is moved.
  group.traverse((o) => {
    if (o === group) return
    o.updateMatrix()
    o.matrixAutoUpdate = false
  })

  const ember = kit.materials.ember
  const glow = ember.emissiveIntensity
  const eye = new THREE.Vector3()
  let time = 0
  let open = true
  return {
    group,
    modules,
    materials: kit.materials,
    theme,
    plan,
    colliders: plan.colliders.filter((c) => wanted.has(OWNER[c.id.split('-')[0]])),
    atmosphere: STONE_ATMOSPHERE,
    update(dt, camera) {
      if (!open) return
      if (camera && modules.ramparts) {
        const { inner } = plan.layout.walls
        const at = group.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
        modules.ramparts.visible = !(modules.walls && at.y < theme.wallHeight && at.x > inner.minX && at.x < inner.maxX && at.z > inner.minZ && at.z < inner.maxZ)
      }
      if (!(dt > 0)) return
      time = (time + Math.min(dt, 0.1)) % 3600
      kit.time.value = time
      air?.update(time)
      ember.emissiveIntensity = glow * (0.9 + 0.1 * Math.sin(time * 7.3) * Math.sin(time * 3.1) + 0.06 * Math.sin(time * 17))
    },
    dispose() {
      if (!open) return
      open = false
      group.removeFromParent()
      group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose()
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      group.clear()
      air?.dispose()
      kit.dispose()
    },
  }
}
