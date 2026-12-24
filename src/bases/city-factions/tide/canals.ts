// The ground and its canals: paving with snow lying off the paths, running water, and channels frozen over.
import * as THREE from 'three'
import type { Rect } from '../../layout/index.ts'
import { context } from './architecture.ts'
import type { TideTheme } from './config.ts'
import { Builder, block, hexa, metricUvs, pillow, slab, type P3 } from './geo.ts'
import type { TideMaterials } from './materials.ts'
import { CANAL, untrodden, type CanalRun, type TidePlan } from './plan.ts'
import { TILE } from './textures.ts'

const SHADE = 0x4c5b68

/** Holes the ground needs, one for each canal, out to the middle of its banks. */
export function canalCuts(plan: TidePlan): Rect[] {
  const o = CANAL.bank / 2
  return plan.canals.map(({ rect: r }) => ({ minX: r.minX - o, maxX: r.maxX + o, minZ: r.minZ - o, maxZ: r.maxZ + o }))
}

/** The city's floor, level where people walk, drifted up to a hand's height where they do not. */
export function buildGround(theme: TideTheme, plan: TidePlan, material: THREE.Material): THREE.Mesh {
  const { outer } = plan.layout.walls
  const cuts = canalCuts(plan)
  const step = theme.quality === 'phone' ? 2.2 : 1.4
  const lines = (lo: number, hi: number, at: number[]): number[] => {
    const must = [...new Set([lo, hi, ...at.filter((v) => v > lo && v < hi)])].sort((a, b) => a - b)
    return must.flatMap((v, i) => {
      if (i === must.length - 1) return [v]
      const n = Math.max(1, Math.round((must[i + 1] - v) / step))
      return Array.from({ length: n }, (_, k) => v + ((must[i + 1] - v) * k) / n)
    })
  }
  const xs = lines(outer.minX, outer.maxX, cuts.flatMap((c) => [c.minX, c.maxX]))
  const zs = lines(outer.minZ, outer.maxZ, cuts.flatMap((c) => [c.minZ, c.maxZ]))
  const pos: number[] = []
  const snow: number[] = []
  for (const z of zs) {
    for (const x of xs) {
      const k = untrodden(plan.layout, x, z)
      const bank = plan.canals.some(({ rect: r }) => x > r.minX - 0.7 && x < r.maxX + 0.7 && z > r.minZ - 0.7 && z < r.maxZ + 0.7)
      const drift = bank ? 0 : Math.max(0, k - 0.4) * theme.snow * 0.16 * (1 + 0.6 * Math.sin(x * 1.7 + z * 0.9) * Math.cos(z * 1.3 - x * 0.6))
      pos.push(x, drift, z)
      snow.push(bank ? k * 0.6 : k)
    }
  }
  const index: number[] = []
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const x = (xs[i] + xs[i + 1]) / 2
      const z = (zs[j] + zs[j + 1]) / 2
      if (cuts.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ)) continue
      const o = j * xs.length + i
      index.push(o, o + xs.length, o + 1, o + 1, o + xs.length, o + xs.length + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i] / TILE.paving, pos[i + 2] / TILE.paving] : [])), 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3))
  g.setAttribute('aSnow', new THREE.Float32BufferAttribute(snow, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, material)
  mesh.name = 'tide-ground'
  mesh.receiveShadow = true
  return mesh
}

/** Pieces of ice riding the current. */
class Floes {
  readonly mesh: THREE.InstancedMesh
  private readonly rides: { run: CanalRun; t: number; off: number; size: number; spin: number; pace: number }[] = []
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(runs: CanalRun[], count: number, material: THREE.Material, rnd: () => number) {
    const ring = (r: number, y: number): P3[] => [0.9, 1.1, 0.8, 1.05, 0.95, 0.75, 1].map((k, i) => [Math.sin((i / 7) * Math.PI * 2) * r * k, y, Math.cos((i / 7) * Math.PI * 2) * r * k] as const)
    const g = hexa(ring(0.8, -0.1), ring(1, 0.045))
    metricUvs(g, TILE.ice)
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3))
    this.mesh = new THREE.InstancedMesh(g, material, count)
    this.mesh.name = 'tide-floes'
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.receiveShadow = true
    // They move, so the sphere made for the first frame would soon be wrong.
    this.mesh.frustumCulled = false
    for (let i = 0; i < count; i++) {
      this.rides.push({ run: runs[i % runs.length], t: rnd(), off: (rnd() - 0.5) * 0.7, size: 0.14 + rnd() * 0.18, spin: rnd() * 6, pace: 0.7 + rnd() * 0.3 })
    }
    this.move(0, 0)
  }

  move(dt: number, flow: number): void {
    this.rides.forEach((f, i) => {
      const { rect: r } = f.run
      const dir = f.run.flow ?? { x: 0, z: 1 }
      const len = dir.x ? r.maxX - r.minX : r.maxZ - r.minZ
      f.t = (f.t + (dt * flow * f.pace) / len) % 1
      f.spin += dt * flow * 0.25 * (i % 2 ? 1 : -1)
      const along = (f.t - 0.5) * (len - 0.7)
      // Slipping under at either end, so they never pop in or out.
      const sunk = Math.max(0, 1 - Math.min(f.t, 1 - f.t) * 14)
      this.p.set((r.minX + r.maxX) / 2 + dir.x * along + dir.z * f.off, CANAL.water - sunk * 0.2, (r.minZ + r.maxZ) / 2 + dir.z * along + dir.x * f.off)
      this.q.setFromAxisAngle(this.up, f.spin)
      this.s.set(f.size, 0.8, f.size * 1.2)
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

export interface Canals {
  objects: THREE.Object3D[]
  icicles: Builder['icicles']
  update(dt: number): void
}

export function buildCanals(theme: TideTheme, plan: TidePlan, mats: TideMaterials): Canals {
  const c = context(theme, 6)
  const { b, rnd } = c
  const depth = CANAL.water - CANAL.bed
  const stones: THREE.Matrix4[] = []
  const lip = 0.13

  /** Bank stones from `a` to `b` along x or z, leaving out what `gap` covers. */
  const bank = (fixed: number, from: number, to: number, alongX: boolean, gap?: [number, number]): void => {
    const n = Math.round((to - from) / 1.05)
    const len = (to - from) / n
    for (let i = 0; i < n; i++) {
      let lo = from + i * len
      let hi = lo + len
      if (gap) {
        if (hi > gap[0] && lo < gap[0]) hi = gap[0]
        else if (lo < gap[1] && hi > gap[1]) lo = gap[1]
        else if (lo >= gap[0] && hi <= gap[1]) continue
      }
      if (hi - lo < 0.12) continue
      const mid = (lo + hi) / 2
      const m = new THREE.Matrix4()
      if (!alongX) m.makeRotationY(Math.PI / 2)
      m.scale(new THREE.Vector3(hi - lo - 0.015, 1 + (rnd() - 0.5) * 0.03, 1 + rnd() * 0.05))
      m.setPosition(alongX ? mid : fixed, CANAL.bed, alongX ? fixed : mid)
      stones.push(m)
    }
  }

  const water: { pos: number[]; uv: number[]; edge: number[]; index: number[] } = { pos: [], uv: [], edge: [], index: [] }
  const out = CANAL.bank / 2
  for (const run of plan.canals) {
    const { rect: r, flow } = run
    const alongX = r.maxX - r.minX > r.maxZ - r.minZ
    const len = alongX ? r.maxX - r.minX : r.maxZ - r.minZ
    const midX = (r.minX + r.maxX) / 2
    const midZ = (r.minZ + r.maxZ) / 2
    const cross = run.id.startsWith('cross')
    const avenue = run.id.startsWith('avenue')
    b.add('stone', slab(r.maxX - r.minX + (avenue ? 0 : 0.6), 0.1, r.maxZ - r.minZ + (avenue ? 0.6 : 0)), midX, CANAL.bed - 0.08, midZ, { tint: flow ? 0x7d97a6 : SHADE })

    if (alongX) {
      // The side canal opens into the avenue's: its banks stop there.
      const inner = r.maxX > 0 ? r.minX : r.maxX
      const near = inner + Math.sign(inner) * (cross ? CANAL.bank : 0)
      const [lo, hi] = near > 0 ? [near, r.maxX] : [r.minX, near]
      for (const z of [r.minZ - out, r.maxZ + out]) bank(z, lo, hi, true)
      const outer = Math.sign(midX) * Math.max(Math.abs(r.minX), Math.abs(r.maxX))
      bank(outer + Math.sign(outer) * out, r.minZ - CANAL.bank, r.maxZ + CANAL.bank, false)
      if (!cross) bank(inner - Math.sign(inner) * out, r.minZ - CANAL.bank, r.maxZ + CANAL.bank, false)
      else outfall(outer, midZ)
    } else {
      const s = Math.sign(midX)
      bank(midX - s * (CANAL.width / 2 + out), r.minZ, r.maxZ, false)
      bank(midX + s * (CANAL.width / 2 + out), r.minZ, r.maxZ, false, [CANAL.crossZ - CANAL.width / 2, CANAL.crossZ + CANAL.width / 2])
      for (const [z, k] of [[r.minZ, -1], [r.maxZ, 1]]) bank(z + k * out, r.minX - CANAL.bank, r.maxX + CANAL.bank, true)
    }

    if (flow) {
      const n = Math.max(1, Math.round(len / 3))
      const w = CANAL.width / 2 + 0.04
      const base = water.pos.length / 3
      for (let i = 0; i <= n; i++) {
        const t = (i / n - 0.5) * len
        for (const [k, e] of [[-1, 1], [-0.55, 0.12], [0.55, 0.12], [1, 1]]) {
          water.pos.push(midX + flow.x * t + flow.z * k * w, CANAL.water, midZ + flow.z * t - flow.x * k * w)
          // v runs with the current.
          water.uv.push((k * w) / TILE.water, t / TILE.water)
          water.edge.push(e, e, e)
        }
        if (i === n) continue
        for (let j = 0; j < 3; j++) {
          const o = base + i * 4 + j
          water.index.push(o, o + 4, o + 1, o + 1, o + 4, o + 5)
        }
      }
    } else {
      const y = -0.16
      b.add('ice', slab(r.maxX - r.minX + 0.1, 0.12, r.maxZ - r.minZ + 0.1), midX, y - 0.12, midZ, { tint: 0xd2ecfa })
      // Drifts blown against the banks, and slabs heaved up where the ice has buckled.
      if (theme.snow > 0.05) {
        for (let i = 0; i < 6; i++) {
          const s = i % 2 ? 1 : -1
          b.add('snow', pillow(1.6 + rnd() * 2.2, 0.5 + rnd() * 0.3, 0.1 + rnd() * 0.08, rnd), midX + ((i + rnd()) / 9 - 0.5) * len * 0.92, y - 0.02, midZ + s * (CANAL.width / 2 - 0.2))
        }
      }
      for (let i = 0; i < 5; i++) {
        const g = block(0.7 + rnd() * 0.5, 0.11, 0.5 + rnd() * 0.3, 0.03)
        g.rotateX((rnd() - 0.5) * 0.9)
        g.rotateZ((rnd() - 0.5) * 0.7)
        g.rotateY(rnd() * 6)
        b.add('ice', g, midX + ((i + rnd()) / 5 - 0.5) * len * 0.85, y + 0.06, midZ + (rnd() - 0.5) * 0.6, { tint: 0xe4f4ff })
      }
    }
  }

  /** Where the water comes in under the wall: a dark mouth, a grating, a lip of ice. */
  function outfall(x: number, z: number): void {
    const s = Math.sign(x)
    b.at(x + s * 0.3, 0, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      for (const k of [-1, 1]) b.add('stone', block(0.4, 1.3 - CANAL.bed, 0.7, 0.06), k * (CANAL.width / 2 + 0.2), CANAL.bed, 0)
      b.add('stone', block(CANAL.width + 1.1, 0.42, 0.85, 0.07), 0, 1.25, 0)
      b.add('ice', block(CANAL.width + 0.9, 0.14, 0.95, 0.04), 0, 1.64, 0, { tint: 0xe4f4ff })
      b.add('stone', slab(CANAL.width, 1.25 - CANAL.bed, 0.1), 0, CANAL.bed, -0.3, { tint: 0x1c242c })
      for (let i = 0; i < 5; i++) b.add('metal', slab(0.05, 1.25 - CANAL.water, 0.05), (i / 4 - 0.5) * (CANAL.width - 0.2), CANAL.water, 0.05)
      if (c.drip > 0) b.fringe([-CANAL.width / 2, 1.26, 0.36], [CANAL.width / 2, 1.26, 0.36], 0.8, c.drip * 1.5)
    })
  }

  for (const br of plan.bridges) bridge(br.x, br.z)
  /** A humped footbridge across a canal (along z), with a parapet each side. */
  function bridge(x: number, z: number): void {
    const half = CANAL.width / 2 + CANAL.bank + 0.35
    const w = 2.1
    const n = 8
    const y = (t: number): number => 0.62 * Math.cos((t * Math.PI) / 2) ** 0.8
    b.at(x, 0, z, 0, () => {
      for (let i = 0; i < n; i++) {
        const t0 = (i / n) * 2 - 1
        const t1 = ((i + 1) / n) * 2 - 1
        const piece = (x0: number, x1: number, under: number, over: number): THREE.BufferGeometry => {
          const f = (x: number): P3[] => [[x, y(t0) - under, t0 * half], [x, y(t1) - under, t1 * half], [x, y(t1) + over, t1 * half], [x, y(t0) + over, t0 * half]]
          return hexa(f(x0), f(x1))
        }
        b.add('stone', piece(-w / 2, w / 2, 0.26, 0.02), 0, 0, 0, { tint: i % 2 ? 0xffffff : 0xdce6ed })
        for (const s of [-1, 1]) {
          b.add('stone', piece(s * (w / 2 - 0.02), s * (w / 2 + 0.2), 0.3, 0.42), 0, 0, 0, { tint: i % 2 ? 0xe9f0f5 : 0xffffff })
          b.add('ice', piece(s * (w / 2 - 0.06), s * (w / 2 + 0.24), -0.42, 0.52), 0, 0, 0, { tint: 0xe4f4ff })
          if (c.drip > 0) b.fringe([s * (w / 2 + 0.2), y(t0) - 0.26, t0 * half], [s * (w / 2 + 0.2), y(t1) - 0.26, t1 * half], 0.32, c.drip)
        }
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        b.add('stone', block(0.38, 0.95, 0.38, 0.05), sx * (w / 2 + 0.09), 0, sz * (half + 0.12))
        if (theme.spires > 0) b.sprout(sx * (w / 2 + 0.09), 0.9, sz * (half + 0.12), 0.42, 3, 0.07)
      }
    })
  }

  const objects: THREE.Object3D[] = b.meshes(mats.slots)
  const wg = new THREE.BufferGeometry()
  wg.setAttribute('position', new THREE.Float32BufferAttribute(water.pos, 3))
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(water.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(water.uv, 2))
  wg.setAttribute('color', new THREE.Float32BufferAttribute(water.edge, 3))
  wg.setIndex(water.index)
  const waterMesh = new THREE.Mesh(wg, mats.slots.water)
  waterMesh.name = 'tide-water'
  waterMesh.receiveShadow = true
  waterMesh.renderOrder = 1
  objects.push(waterMesh)

  const stone = new Builder(rnd)
  stone.add('stone', block(1, depth - CANAL.water + lip, CANAL.bank, 0.035))
  const [proto] = stone.meshes(mats.slots)
  const banks = new THREE.InstancedMesh(proto.geometry, mats.slots.stone, stones.length)
  banks.name = 'tide-banks'
  stones.forEach((m, i) => banks.setMatrixAt(i, m))
  banks.receiveShadow = true
  objects.push(banks)

  const floes = new Floes(plan.canals.filter((r) => r.flow), theme.quality === 'phone' ? 14 : 26, mats.slots.ice, rnd)
  objects.push(floes.mesh)
  return { objects, icicles: b.icicles, update: (dt) => floes.move(dt, theme.flow) }
}
