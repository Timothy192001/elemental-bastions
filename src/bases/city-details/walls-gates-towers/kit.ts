// The mason's kit: writes bevelled, textured pieces straight into one mesh per material, and counts repeated
// pieces (merlons, blocks, studs) into instanced meshes. Everything is seeded and in metres; y = 0 is the yard.
import * as THREE from 'three'
import type { FortressStats } from './types.ts'
import type { FortressMaterials, SlotId } from './materials.ts'
import { TILE } from './textures.ts'

export type V3 = readonly [number, number, number]
export type V2 = readonly [number, number]

export interface Brush {
  slot: SlotId
  /** Multiplies the surface's own colour. */
  color?: number
  /** Which way timber's grain runs. */
  grain?: 'x' | 'y' | 'z'
}

/** Moves a point, and shades it, before it is written: battered stone, soot. Must depend on the point alone. */
export type Warp = (x: number, y: number, z: number, out: { x: number; y: number; z: number; shade: number }) => void

export type PieceId = 'merlon' | 'loophole' | 'merlon-cap' | 'block' | 'quoin' | 'corbel' | 'stud' | 'flame'

export interface Piece {
  slot: SlotId
  draw: (kit: Kit) => void
}

class Sheet {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  col: number[] = []
  idx: number[] = []
}

interface Copies {
  at: THREE.Matrix4[]
  tint: THREE.Color[]
}

/** Slots drawn as one mesh per chunk, so what is behind the camera is skipped. The rest is too small to be worth it. */
const CHUNKED: readonly SlotId[] = ['masonry', 'dressed']
const SHADOWS: readonly SlotId[] = ['masonry', 'dressed', 'cap', 'timber', 'roof', 'cloth']
const WEATHERED: readonly SlotId[] = ['masonry', 'dressed', 'cap', 'roof', 'timber']

/** Cheap repeatable noise in space, 0..1. */
function hash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function spaceNoise(x: number, y: number, z: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const z0 = Math.floor(z)
  const s = (t: number): number => t * t * (3 - 2 * t)
  const fx = s(x - x0)
  const fy = s(y - y0)
  const fz = s(z - z0)
  let sum = 0
  for (let i = 0; i < 8; i++) {
    const a = i & 1
    const b = (i >> 1) & 1
    const c = i >> 2
    sum += hash(x0 + a, y0 + b, z0 + c) * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz)
  }
  return sum
}

const TAU = Math.PI * 2
const V = new THREE.Vector3()
const C = new THREE.Color()

export class Kit {
  /** Slides the masonry's courses along x, so modules side by side carry on the same bond. */
  phase = 0
  chunk = 'main'
  /** Lighter pieces for weak phones: no chamfers, fewer sides, no studs. */
  readonly lite: boolean
  private sheets = new Map<string, { slot: SlotId; sheet: Sheet }>()
  private copies = new Map<PieceId, Copies>()
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()]
  private warp: Warp | null = null
  private readonly bent = { x: 0, y: 0, z: 0, shade: 1 }

  constructor(lite = false) {
    this.lite = lite
  }

  // ---------- where the next pieces go ----------

  /** Runs `draw` with everything moved to x, y, z, turned by `yaw`, then tipped by `pitch` and rolled by `roll`. */
  at(x: number, y: number, z: number, yaw: number, draw: () => void, pitch = 0, roll = 0): void {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z)
    this.stack.push(new THREE.Matrix4().multiplyMatrices(this.matrix, m))
    draw()
    this.stack.pop()
  }

  battered(warp: Warp | null, draw: () => void): void {
    this.warp = warp
    draw()
    this.warp = null
  }

  private get matrix(): THREE.Matrix4 {
    return this.stack[this.stack.length - 1]
  }

  // ---------- the pen ----------

  private sheet(slot: SlotId): Sheet {
    const chunk = CHUNKED.includes(slot) ? this.chunk : 'all'
    const key = `${slot}:${chunk}`
    let s = this.sheets.get(key)
    if (!s) this.sheets.set(key, (s = { slot, sheet: new Sheet() }))
    return s.sheet
  }

  private vertex(s: Sheet, p: V3, n: V3, u: number, v: number): number {
    const k = this.warp ? this.bent.shade : 1
    V.set(p[0], p[1], p[2]).applyMatrix4(this.matrix)
    s.pos.push(V.x, V.y, V.z)
    V.set(n[0], n[1], n[2]).transformDirection(this.matrix)
    s.nor.push(V.x, V.y, V.z)
    s.uv.push(u, v)
    s.col.push(C.r * k, C.g * k, C.b * k)
    return s.pos.length / 3 - 1
  }

  /** Texture place from where a point lies on its face: flat onto the axis the face looks along. */
  private spot(b: Brush, p: V3, n: V3): V2 {
    const tile = b.slot in TILE ? TILE[b.slot as keyof typeof TILE] : 1
    const ax = Math.abs(n[0])
    const ay = Math.abs(n[1])
    const az = Math.abs(n[2])
    const x = p[0] + this.phase
    let u: number
    let v: number
    if (b.grain) {
      const all = { x, y: p[1], z: p[2] }
      const across = b.grain === 'x' ? (ay > az ? all.z : all.y) : b.grain === 'y' ? (ax > az ? all.z : all.x) : ax > ay ? all.y : all.x
      u = across + (b.grain === 'x' ? p[1] * 0.37 + p[2] * 0.21 : x * 0.13)
      v = all[b.grain]
    } else if (ay > ax && ay > az) {
      u = x
      v = p[2]
    } else if (ax > az) {
      u = p[2]
      v = p[1]
    } else {
      u = x
      v = p[1]
    }
    return [u / tile, v / tile]
  }

  /** A flat face through its corners in order, turned to look along `out`. */
  face(b: Brush, corners: readonly V3[], out: V3, uvs?: readonly V2[], normals?: readonly V3[]): void {
    let pts = corners
    let nx = 0
    let ny = 0
    let nz = 0
    if (this.warp) {
      const shades: number[] = []
      pts = corners.map((p) => {
        this.warp!(p[0], p[1], p[2], this.bent)
        shades.push(this.bent.shade)
        return [this.bent.x, this.bent.y, this.bent.z] as const
      })
      this.bent.shade = shades.reduce((x, y) => x + y, 0) / shades.length
    }
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      const q = pts[(i + 1) % pts.length]
      nx += (p[1] - q[1]) * (p[2] + q[2])
      ny += (p[2] - q[2]) * (p[0] + q[0])
      nz += (p[0] - q[0]) * (p[1] + q[1])
    }
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-9) return
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0
    const s = flip ? -1 / l : 1 / l
    const n: V3 = [nx * s, ny * s, nz * s]
    C.set(b.color ?? 0xffffff)
    const sheet = this.sheet(b.slot)
    let first = 0
    for (let i = 0; i < pts.length; i++) {
      const uv = uvs ? uvs[i] : this.spot(b, corners[i], n)
      const at = this.vertex(sheet, pts[i], normals ? normals[i] : n, uv[0], uv[1])
      if (i === 0) first = at
    }
    for (let i = 1; i < pts.length - 1; i++) {
      if (flip) sheet.idx.push(first, first + i + 1, first + i)
      else sheet.idx.push(first, first + i, first + i + 1)
    }
  }

  // ---------- shapes ----------

  /** A block with chamfered edges, standing on `y`, its middle over x, z. */
  block(b: Brush, x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.03): void {
    const c = this.lite ? 0 : Math.min(bevel, w * 0.3, h * 0.3, d * 0.3)
    const half = [w / 2, h / 2, d / 2]
    const mid = [x, y + h / 2, z]
    // corner points on each of the three faces meeting there
    const pt = (sx: number, sy: number, sz: number, axis: number): V3 => {
      const s = [sx, sy, sz]
      return [0, 1, 2].map((i) => mid[i] + s[i] * (half[i] - (i === axis ? 0 : c))) as unknown as V3
    }
    const S = [-1, 1]
    for (let axis = 0; axis < 3; axis++) {
      const j = (axis + 1) % 3
      const k = (axis + 2) % 3
      for (const s of S) {
        const corner = (a: number, e: number): V3 => {
          const v = [0, 0, 0]
          v[axis] = s
          v[j] = a
          v[k] = e
          return pt(v[0], v[1], v[2], axis)
        }
        const out = [0, 0, 0]
        out[axis] = s
        this.face(b, [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], out as unknown as V3)
      }
      if (c === 0) continue
      // the chamfers along this axis
      for (const a of S) {
        for (const e of S) {
          const edge = (s: number, face: number): V3 => {
            const v = [0, 0, 0]
            v[axis] = s
            v[j] = a
            v[k] = e
            return pt(v[0], v[1], v[2], face)
          }
          const out = [0, 0, 0]
          out[j] = a
          out[k] = e
          this.face(b, [edge(-1, j), edge(1, j), edge(1, k), edge(-1, k)], out as unknown as V3)
        }
      }
    }
    if (c > 0) for (const sx of S) for (const sy of S) for (const sz of S) this.face(b, [pt(sx, sy, sz, 0), pt(sx, sy, sz, 1), pt(sx, sy, sz, 2)], [sx, sy, sz])
  }

  /**
   * A cross-section (z, y), closed, run along x from x0 to x1 and capped. Faces are cut to about `cell` metres so
   * weather and battering have corners to work on. Edges lying on the ground are left out.
   */
  sweep(b: Brush, section: readonly V2[], x0: number, x1: number, cell = 1.3, caps = true): void {
    const area = signedArea(section)
    const nx = Math.max(1, Math.round((x1 - x0) / cell))
    for (let i = 0; i < section.length; i++) {
      const p = section[i]
      const q = section[(i + 1) % section.length]
      if (p[1] === 0 && q[1] === 0) continue
      const len = Math.hypot(q[0] - p[0], q[1] - p[1])
      const out: V3 = area > 0 ? [0, -(q[0] - p[0]), q[1] - p[1]] : [0, q[0] - p[0], -(q[1] - p[1])]
      const ny = Math.max(1, Math.round(len / cell))
      for (let j = 0; j < ny; j++) {
        const [za, ya] = [p[0] + ((q[0] - p[0]) * j) / ny, p[1] + ((q[1] - p[1]) * j) / ny]
        const [zb, yb] = [p[0] + ((q[0] - p[0]) * (j + 1)) / ny, p[1] + ((q[1] - p[1]) * (j + 1)) / ny]
        for (let k = 0; k < nx; k++) {
          const xa = x0 + ((x1 - x0) * k) / nx
          const xb = x0 + ((x1 - x0) * (k + 1)) / nx
          this.face(b, [[xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb]], out)
        }
      }
    }
    if (!caps) return
    const v = section.map(([z, y]) => new THREE.Vector2(z, y))
    for (const t of THREE.ShapeUtils.triangulateShape(v, [])) {
      for (const [x, s] of [[x0, -1], [x1, 1]]) this.face(b, t.map((i) => [x, section[i][1], section[i][0]] as const), [s, 0, 0])
    }
  }

  /** A flat outline (x, y) given depth from z0 to z1, with chamfered front and back edges. */
  slab(b: Brush, outline: readonly V2[], z0: number, z1: number, chamfer = 0.03, holes: readonly (readonly V2[])[] = [], back = true): void {
    const bevel = this.lite ? 0 : chamfer
    const rings = [outline, ...holes].map((r, i) => (signedArea(r) > 0 === (i === 0) ? r : [...r].reverse()))
    const small = rings.map((r) => inset(r, bevel))
    const pts = small.flat()
    const tris = THREE.ShapeUtils.triangulateShape(
      small[0].map((p) => new THREE.Vector2(p[0], p[1])),
      small.slice(1).map((r) => r.map((p) => new THREE.Vector2(p[0], p[1]))),
    )
    for (const t of tris) {
      this.face(b, t.map((i) => [pts[i][0], pts[i][1], z1] as const), [0, 0, 1])
      if (back) this.face(b, t.map((i) => [pts[i][0], pts[i][1], z0] as const), [0, 0, -1])
    }
    rings.forEach((r, k) => {
      for (let i = 0; i < r.length; i++) {
        const j = (i + 1) % r.length
        const [p, q, ps, qs] = [r[i], r[j], small[k][i], small[k][j]]
        const out: V3 = [q[1] - p[1], -(q[0] - p[0]), 0]
        const zb = back ? z0 + bevel : z0
        this.face(b, [[p[0], p[1], zb], [q[0], q[1], zb], [q[0], q[1], z1 - bevel], [p[0], p[1], z1 - bevel]], out)
        if (bevel > 0) {
          const l = Math.hypot(out[0], out[1]) || 1
          this.face(b, [[p[0], p[1], z1 - bevel], [q[0], q[1], z1 - bevel], [qs[0], qs[1], z1], [ps[0], ps[1], z1]], [out[0] / l, out[1] / l, 1])
          if (back) this.face(b, [[p[0], p[1], zb], [q[0], q[1], zb], [qs[0], qs[1], z0], [ps[0], ps[1], z0]], [out[0] / l, out[1] / l, -1])
        }
      }
    })
  }

  /**
   * An outline (radius, y) going up the outside, turned round the y axis. Eight sides or fewer are flat, their
   * faces square to the axes, and `radius` reaches the middle of a face; more sides are smooth and round.
   */
  drum(b: Brush, section: readonly V2[], around: number, cell = 1.6): void {
    const sides = this.lite && around > 8 ? Math.max(6, Math.round(around * 0.55)) : around
    const flat = around <= 8
    const grow = flat ? 1 / Math.cos(Math.PI / sides) : 1
    const tile = b.slot in TILE ? TILE[b.slot as keyof typeof TILE] : 1
    const widest = Math.max(...section.map((p) => p[0]))
    const turns = Math.max(1, Math.round((TAU * widest) / tile))
    let run = 0
    for (let i = 0; i < section.length - 1; i++) {
      const p = section[i]
      const q = section[i + 1]
      const dr = q[0] - p[0]
      const dy = q[1] - p[1]
      const len = Math.hypot(dr, dy)
      if (len < 1e-6) continue
      const level = Math.abs(dy) < 1e-6
      const rows = level ? 1 : Math.max(1, Math.round(len / cell))
      for (let j = 0; j < rows; j++) {
        const [ra, ya] = [p[0] + (dr * j) / rows, p[1] + (dy * j) / rows]
        const [rb, yb] = [p[0] + (dr * (j + 1)) / rows, p[1] + (dy * (j + 1)) / rows]
        const va = (level ? run : ya === yb ? run : run + (len * j) / rows) / tile
        const vb = (run + (len * (j + 1)) / rows) / tile
        for (let k = 0; k < sides; k++) {
          const a0 = ((k - 0.5) / sides) * TAU
          const a1 = ((k + 0.5) / sides) * TAU
          const on = (r: number, y: number, a: number): V3 => [Math.sin(a) * r * grow, y, Math.cos(a) * r * grow]
          const n = (a: number): V3 => [(Math.sin(a) * dy) / len, -dr / len, (Math.cos(a) * dy) / len]
          const mid = n((a0 + a1) / 2)
          const corners = [on(ra, ya, a0), on(ra, ya, a1), on(rb, yb, a1), on(rb, yb, a0)]
          const keep = rb < 1e-6 ? [0, 1, 2] : ra < 1e-6 ? [0, 2, 3] : [0, 1, 2, 3]
          const u0 = (k / sides) * turns
          const u1 = ((k + 1) / sides) * turns
          const uvs: V2[] | undefined = level ? undefined : [[u0, va], [u1, va], [u1, vb], [u0, vb]]
          const smooth = flat ? undefined : [n(a0), n(a1), n(a1), n(a0)]
          this.face(b, keep.map((c) => corners[c]), mid, uvs && keep.map((c) => uvs[c]), smooth && keep.map((c) => smooth[c]))
        }
      }
      run += len
    }
  }

  /** A bar with `sides` flat sides along a line of points, `radius` thick (one number, or one per point). */
  bar(b: Brush, line: readonly V3[], radius: number | readonly number[], around = 4): void {
    const sides = this.lite ? Math.max(3, around - 2) : around
    const rad = (i: number): number => (typeof radius === 'number' ? radius : radius[i])
    const rings: V3[][] = []
    // the bar's own sideways, carried along from ring to ring so it never twists
    let s: THREE.Vector3 | null = null
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)]
      const c = line[Math.min(line.length - 1, i + 1)]
      const dir = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize()
      const side: THREE.Vector3 = s
        ? s.clone().addScaledVector(dir, -s.dot(dir)).normalize()
        : new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize()
      s = side
      const t = new THREE.Vector3().crossVectors(side, dir)
      rings.push(
        Array.from({ length: sides }, (_, k) => {
          const g = ((k + 0.5) / sides) * TAU
          const x = Math.cos(g) * rad(i)
          const y = Math.sin(g) * rad(i)
          return [line[i][0] + side.x * x + t.x * y, line[i][1] + side.y * x + t.y * y, line[i][2] + side.z * x + t.z * y] as const
        }),
      )
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const m = [0, 1, 2].map((d) => (line[i][d] + line[i + 1][d]) / 2)
      for (let k = 0; k < sides; k++) {
        const q = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]]
        const out = [0, 1, 2].map((d) => (q[0][d] + q[1][d] + q[2][d] + q[3][d]) / 4 - m[d]) as unknown as V3
        this.face(b, q, out)
      }
    }
    for (const [i, o] of [[0, 1], [line.length - 1, line.length - 2]]) {
      if (rad(i) > 0.005) this.face(b, rings[i], [line[i][0] - line[o][0], line[i][1] - line[o][1], line[i][2] - line[o][2]])
    }
  }

  // ---------- repeated pieces ----------

  piece(id: PieceId, x: number, y: number, z: number, yaw = 0, scale: V3 = [1, 1, 1], tint = 0xffffff, pitch = 0, roll = 0): void {
    if (this.lite && id === 'stud') return
    let list = this.copies.get(id)
    if (!list) this.copies.set(id, (list = { at: [], tint: [] }))
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')),
      new THREE.Vector3(...scale),
    )
    list.at.push(m.premultiply(this.matrix))
    list.tint.push(new THREE.Color(tint))
  }

  // ---------- the finished thing ----------

  /** One geometry holding only what was drawn into `slot`. */
  geometry(slot: SlotId): THREE.BufferGeometry | null {
    const parts = [...this.sheets.values()].filter((s) => s.slot === slot)
    return parts.length ? toGeometry(parts[0].sheet, false) : null
  }

  finish(group: THREE.Group, materials: FortressMaterials, pieces: Readonly<Record<PieceId, Piece>>): Finished {
    const stats: FortressStats = { triangles: 0, drawCalls: 0 }
    const owned: { dispose(): void }[] = []
    let fires: Fires | null = null
    for (const [key, { slot, sheet }] of this.sheets) {
      if (!sheet.idx.length) continue
      const geo = toGeometry(sheet, WEATHERED.includes(slot))
      const mesh = new THREE.Mesh(geo, materials.slots[slot])
      mesh.name = `fort:${key}`
      mesh.castShadow = SHADOWS.includes(slot)
      mesh.receiveShadow = slot !== 'glow'
      group.add(mesh)
      owned.push(geo)
      stats.triangles += sheet.idx.length / 3
      stats.drawCalls++
    }
    for (const [id, { at, tint }] of this.copies) {
      const def = pieces[id]
      const own = new Kit(this.lite)
      def.draw(own)
      const geo = own.geometry(def.slot)
      if (!geo) throw new Error(`the ${id} piece drew nothing into ${def.slot}`)
      const mesh = new THREE.InstancedMesh(geo, materials.slots[def.slot], at.length)
      mesh.name = `fort:${id}`
      for (let i = 0; i < at.length; i++) {
        mesh.setMatrixAt(i, at[i])
        mesh.setColorAt(i, tint[i])
      }
      mesh.computeBoundingSphere()
      mesh.castShadow = SHADOWS.includes(def.slot) && id !== 'corbel'
      mesh.receiveShadow = id !== 'flame'
      group.add(mesh)
      owned.push(geo, mesh)
      stats.triangles += (at.length * (geo.index?.count ?? 0)) / 3
      stats.drawCalls++
      if (id === 'flame') fires = { mesh, at }
    }
    return { stats, owned, fires }
  }
}

export interface Fires {
  mesh: THREE.InstancedMesh
  at: readonly THREE.Matrix4[]
}

export interface Finished {
  stats: FortressStats
  owned: { dispose(): void }[]
  fires: Fires | null
}

const FM = new THREE.Matrix4()

/** Signal fires leap and lean, each at its own pace. */
export function stepFires(fires: Fires | null, time: number): void {
  if (!fires) return
  for (let i = 0; i < fires.at.length; i++) {
    const t = time + i * 7.31
    const up = 1 + 0.13 * Math.sin(t * 9.1) + 0.09 * Math.sin(t * 15.7 + 1)
    const wide = 1 - (up - 1) * 0.5
    const turn = Math.sin(t * 1.7) * 0.5
    const s = Math.sin(turn) * wide
    const c = Math.cos(turn) * wide
    // turned, stretched, and leaning with height
    FM.set(c, 0.09 * Math.sin(t * 4.3), s, 0, 0, up, 0, 0, -s, 0.07 * Math.cos(t * 3.7), c, 0, 0, 0, 0, 1)
    fires.mesh.setMatrixAt(i, FM.premultiply(fires.at[i]))
  }
  fires.mesh.instanceMatrix.needsUpdate = true
}

function toGeometry(s: Sheet, weather: boolean): THREE.BufferGeometry {
  const n = s.pos.length / 3
  const col = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    let k = 1
    let green = 0
    if (weather) {
      const x = s.pos[i * 3]
      const y = s.pos[i * 3 + 1]
      const z = s.pos[i * 3 + 2]
      // splashed and dark at the foot, streaked and blotched above
      k = 0.8 + 0.22 * spaceNoise(x * 0.31, y * 0.17, z * 0.31) + 0.1 * spaceNoise(x * 1.3, y * 0.4, z * 1.3) - 0.07
      const foot = Math.min(1, Math.max(0, y / 1.8))
      k *= 0.66 + 0.34 * foot * (2 - foot)
      if (s.nor[i * 3 + 1] < -0.4) k *= 0.62
      green = (1 - foot) * 0.09
    }
    col[i * 4] = Math.min(255, s.col[i * 3] * (k - green) * 255)
    col[i * 4 + 1] = Math.min(255, s.col[i * 3 + 1] * k * 255)
    col[i * 4 + 2] = Math.min(255, s.col[i * 3 + 2] * (k - green) * 255)
    col[i * 4 + 3] = 255
  }
  const nor = new Int8Array(n * 4)
  for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) nor[i * 4 + d] = Math.round(s.nor[i * 3 + d] * 127)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.pos), 3))
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(s.uv), 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true))
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(s.idx) : new Uint16Array(s.idx), 1))
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return g
}

export function signedArea(r: readonly V2[]): number {
  let a = 0
  for (let i = 0; i < r.length; i++) {
    const p = r[i]
    const q = r[(i + 1) % r.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return a / 2
}

/** An anticlockwise outline drawn in by `d` (a clockwise hole drawn wider), corners mitred. */
function inset(r: readonly V2[], d: number): V2[] {
  if (d === 0) return [...r]
  const n = r.length
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n]
    const c = r[(i + 1) % n]
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1
    const l2 = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1
    const n1 = [-(p[1] - a[1]) / l1, (p[0] - a[0]) / l1]
    const n2 = [-(c[1] - p[1]) / l2, (c[0] - p[0]) / l2]
    const k = Math.min(2.5, 1 / Math.max(0.2, 1 + n1[0] * n2[0] + n1[1] * n2[1]))
    return [p[0] + (n1[0] + n2[0]) * d * k, p[1] + (n1[1] + n2[1]) * d * k]
  })
}
