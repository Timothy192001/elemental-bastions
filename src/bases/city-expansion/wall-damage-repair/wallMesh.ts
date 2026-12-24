// The walls and the War Gate as they stand at each stage of damage: battlements knocked off, bites out of the top, broken
// faces, cracks that run and gape, soot, fresh stone where they were mended, a gap with ragged edges.
//
// All masonry is one mesh. Every part keeps its own fixed run of vertices, written again only while its look changes, so
// a wall of 25 parts costs one draw call and a wall at rest costs nothing.
import * as THREE from 'three'
import { clamp, makeRng } from '../../core/index.ts'
import type { WallBox, WallPart } from '../../siege/walls/index.ts'
import { SURFACE_TILE } from '../../city-details/theme-kits/index.ts'

export interface WallShape {
  /** 0 sound, 1 scarred, 2 cracked, 3 crumbling, 4 breached; anything between while it changes. */
  level: number
  patched: number
  soot: number
}

/** The door's opening in the gate (m): what is left of the box is jambs and the lintel over it. */
export const DOOR = { half: 4.6, high: 5.1 } as const
const MERLON = { wide: 0.95, high: 0.95, deep: 0.7, every: 1.7 }
const TILE = SURFACE_TILE.masonry
/** How wide the stones are that a gap's edges are stepped by (m). */
const STEP = 0.52
const CRACKS = 5
const CRACK_STEPS = 9

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** A number in [0, 1) that belongs to a place. */
function hash(a: number, b: number, seed: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453
  return s - Math.floor(s)
}

/** One part's own geometry: where it was struck, what has gone at which level. Pure but for its arithmetic. */
export class PartForm {
  readonly x: number
  readonly z: number
  readonly half: number
  readonly thick: number
  readonly gapHalf: number
  readonly seed: number
  /** Where it is worst hit, m along it. */
  readonly seat: number
  readonly part: WallPart
  readonly height: number

  constructor(part: WallPart, index: number, height: number, gapHalf: number) {
    const { minX, maxX, minZ, maxZ } = part.box
    this.part = part
    this.height = height
    this.gapHalf = gapHalf
    this.x = (minX + maxX) / 2
    this.z = (minZ + maxZ) / 2
    this.half = (part.outZ ? maxX - minX : maxZ - minZ) / 2
    this.thick = part.outZ ? maxZ - minZ : maxX - minX
    this.seed = index + 1
    // (it falls in its middle, so that is where most of it goes)
    this.seat = (hash(index, 3, 1) - 0.5) * this.half * 0.35
  }

  /** `u` m along, `w` m out from the middle, to the walls' ground. */
  px(u: number, w: number): number {
    return this.x + u * this.part.outZ + w * this.part.outX
  }

  pz(u: number, w: number): number {
    return this.z - u * this.part.outX + w * this.part.outZ
  }

  /** Height of the masonry's top at `u`. */
  top(u: number, level: number): number {
    const H = this.height
    const gate = this.part.kind === 'gate'
    // three bites, each opening later than the last; broken off course by course
    let bite = 0
    const at = [this.seat, this.seat - this.half * 0.55, this.seat + this.half * 0.6]
    for (let i = 0; i < 3; i++) {
      const deep = (i ? 1.3 : 2.5) * smooth(1.1 + i * 0.5, 3.1, level)
      const wide = (i ? 1.3 : 2.4) * (0.6 + 0.4 * smooth(1, 3, level))
      bite = Math.max(bite, deep * Math.max(0, 1 - ((u - at[i]) / wide) ** 2))
    }
    if (bite > 0) bite = Math.max(0, bite + (hash(Math.round(u * 2), i32(bite), this.seed) - 0.5) * 0.7 * Math.min(1, bite))
    let y = H - Math.min(bite, gate ? 1.1 : 4)
    if (level > 3 && !gate) {
      // the gap: down to nothing in the middle, up again in steps on either side
      const out = Math.abs(u) - this.gapHalf, n = Math.floor(out / STEP + 1e-6)
      const edge = out <= 0 ? 0.02 : Math.min(H, 0.9 + n * 1.65 + hash(n, u < 0 ? 9 : 10, this.seed) * 1.3)
      const k = level - 3
      // (it goes from the middle outwards, and is filled again from the ground up)
      y = Math.min(y, edge + (y - edge) * (1 - smooth(0, 1, k)))
    }
    return Math.max(0.02, y)
  }

  /** How far the face is broken in at a place (m). */
  hollow(u: number, y: number, level: number, inner: boolean): number {
    let d = 0
    const n = inner ? 2 : 5
    for (let i = 0; i < n; i++) {
      const from = inner ? 2 + i * 0.5 : 0.35 + i * 0.5
      const open = smooth(from, from + 1.1, level)
      if (open <= 0) continue
      const cu = i ? (hash(i, inner ? 5 : 2, this.seed) * 2 - 1) * this.half * 0.85 : this.seat
      const cy = this.height * (i ? 0.18 + 0.62 * hash(i, inner ? 6 : 4, this.seed) : 0.45)
      const r = (i ? 0.8 + hash(i, 7, this.seed) * 0.7 : 1.7) * (0.55 + 0.45 * open)
      const q = Math.hypot(u - cu, (y - cy) * 1.15) / r
      if (q < 1) d = Math.max(d, (i ? 0.32 : 0.6) * open * (1 - q * q) * (0.7 + 0.6 * hash(Math.round(u * 2.2), Math.round(y * 2.4), this.seed)))
    }
    return d
  }
}

const i32 = (v: number): number => Math.round(v * 3)

/** Writes corners of quads into the shared arrays, with flat normals and true-size texture places. */
class Pen {
  readonly pos: Float32Array
  readonly nor: Float32Array
  readonly uv: Float32Array
  readonly col: Float32Array
  at = 0

  constructor(verts: number) {
    this.pos = new Float32Array(verts * 3)
    this.nor = new Float32Array(verts * 3)
    this.uv = new Float32Array(verts * 2)
    this.col = new Float32Array(verts * 3)
  }

  /** A corner is [x, y, z, u, v, r, g, b]. */
  tri(a: readonly number[], b: readonly number[], c: readonly number[]): void {
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2]
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l
    ny /= l
    nz /= l
    for (const p of [a, b, c]) {
      const i = this.at++
      this.pos.set([p[0], p[1], p[2]], i * 3)
      this.nor.set([nx, ny, nz], i * 3)
      this.uv.set([p[3], p[4]], i * 2)
      this.col.set([p[5], p[6], p[7]], i * 3)
    }
  }

  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]): void {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }

  /** Nothing up to `end`: triangles without area. */
  skip(end: number): void {
    this.pos.fill(0, this.at * 3, end * 3)
    this.at = end
  }
}

export interface WallMeshOptions {
  height: number
  /** Metres a face's squares are wide: smaller breaks finer. */
  cell: number
  ground: (x: number, z: number) => number
  /** Boxes of wall that nothing happens to (the corners). */
  still: readonly WallBox[]
}

/** How far into the ground it goes, so no slope shows daylight. */
const SUNK = 0.5

export class WallMesh {
  readonly mesh: THREE.Mesh
  readonly forms: readonly PartForm[]
  private readonly pen: Pen
  private readonly slot: number
  private readonly rows: number
  private readonly edges: readonly (readonly number[])[]
  private readonly geo = new THREE.BufferGeometry()
  private readonly ground: (x: number, z: number) => number

  constructor(forms: readonly PartForm[], material: THREE.Material, o: WallMeshOptions) {
    this.forms = forms
    this.ground = o.ground
    this.rows = Math.max(4, Math.round(o.height / o.cell))
    this.edges = forms.map((f) => columns(f, o.cell))
    const most = Math.max(...this.edges.map((e) => e.length - 1))
    const merlons = Math.max(...forms.map((f) => Math.floor((f.half * 2) / MERLON.every)))
    // both faces, top and underside, the ends and the gate's reveals; battlements; cracks on both faces
    this.slot = (most * (this.rows * 2 + 2) + 8) * 6 + merlons * 5 * 6 + CRACKS * CRACK_STEPS * 2 * 6
    const total = this.slot * forms.length + o.still.length * 30
    this.pen = new Pen(total)
    const attr = (a: Float32Array, n: number): THREE.BufferAttribute => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage)
    this.geo.setAttribute('position', attr(this.pen.pos, 3))
    this.geo.setAttribute('normal', attr(this.pen.nor, 3))
    this.geo.setAttribute('uv', attr(this.pen.uv, 2))
    this.geo.setAttribute('color', attr(this.pen.col, 3))
    forms.forEach((_, i) => this.write(i, { level: 0, patched: 0, soot: 0 }))
    this.pen.at = this.slot * forms.length
    for (const b of o.still) this.box(b, o.height + 0.9)
    this.geo.computeBoundingSphere()
    this.geo.clearGroups()
    this.mesh = new THREE.Mesh(this.geo, material)
    this.mesh.name = 'city-walls'
    this.mesh.castShadow = this.mesh.receiveShadow = true
  }

  get triangles(): number {
    return this.pen.pos.length / 9
  }

  /** Writes one part as it looks now. */
  write(index: number, s: WallShape): void {
    const f = this.forms[index], { pen, rows } = this
    const start = index * this.slot, end = start + this.slot
    pen.at = start
    const cols = this.edges[index], L = s.level, T = f.thick / 2
    const gate = f.part.kind === 'gate'
    const tone = (u: number, y: number, hollow: number, k = 1): [number, number, number] => {
      // darker at the foot, black in the breaks, pale where the new stone is
      let v = (0.84 + 0.16 * smooth(0, 2.2, y)) * (0.94 + 0.12 * hash(Math.round(u * 1.3), Math.round(y * 1.6), f.seed)) * k
      const deep = Math.min(1, hollow / 0.4)
      v *= 1 - deep * (0.3 + 0.45 * hash(Math.round(u * 2.6), Math.round(y * 2.8), f.seed + 3))
      const mended = s.patched * smooth(f.half * 0.75, f.half * 0.35, Math.abs(u - f.seat)) * smooth(0.25, 0.4, s.patched + hash(Math.round(u * 1.1), Math.round(y * 1.7), f.seed + 5) * 0.4)
      v *= 1 + 0.42 * mended
      const soot = s.soot * smooth(1.05, 0.25, Math.abs(u - f.seat) / f.half + (hash(Math.round(u), Math.round(y), f.seed + 9) - 0.5) * 0.25) * smooth(-1.5, 3, y)
      v *= 1 - 0.78 * soot
      return [v * (1 + 0.05 * mended), v, v * (1 - 0.06 * mended)]
    }
    const corner = (u: number, y: number, side: 1 | -1, top: number): number[] => {
      const d = y >= top - 0.01 ? Math.min(0.25, f.hollow(u, y, L, side < 0)) : y < 0.01 ? 0 : f.hollow(u, y, L, side < 0)
      const w = side * (T - d), x = f.px(u, w), z = f.pz(u, w)
      return [x, this.ground(x, z) + (y < 0.01 ? -SUNK : y), z, u / TILE, y / TILE, ...tone(u, y, d)]
    }
    const tops = cols.map((u) => f.top(u, L))
    let run = 0
    for (let c = 0; c + 1 < cols.length; c++) {
      const u0 = cols[c], u1 = cols[c + 1], mid = (u0 + u1) / 2
      const low = gate && Math.abs(mid) < DOOR.half ? DOOR.high : 0
      const y = (r: number, top: number): number => low + (Math.max(low + 0.02, top) - low) * (r / rows)
      for (const side of [1, -1] as const)
        for (let r = 0; r < rows; r++) {
          const a = corner(u0, y(r, tops[c]), side, tops[c]), b = corner(u1, y(r, tops[c + 1]), side, tops[c + 1])
          const d = corner(u0, y(r + 1, tops[c]), side, tops[c]), e = corner(u1, y(r + 1, tops[c + 1]), side, tops[c + 1])
          if (side > 0) pen.quad(a, b, e, d)
          else pen.quad(b, a, d, e)
        }
      // (the stone's picture runs on along the top, up and down its breaks)
      const flat = (u: number, y: number, side: 1 | -1, k: number, along = u): number[] => {
        const p = corner(u, y, side, y)
        const t = tone(u, y, 0, k)
        return [p[0], p[1], p[2], (side * T) / TILE, along / TILE, t[0], t[1], t[2]]
      }
      // a broken top is rubble-dark, a whole one is worn pale
      const k0 = tops[c] < f.height - 0.05 ? 0.62 : 1.05, k1 = tops[c + 1] < f.height - 0.05 ? 0.62 : 1.05
      const next = run + Math.hypot(u1 - u0, tops[c + 1] - tops[c])
      pen.quad(flat(u0, tops[c], 1, k0, run), flat(u1, tops[c + 1], 1, k1, next), flat(u1, tops[c + 1], -1, k1, next), flat(u0, tops[c], -1, k0, run))
      run = next
      if (low) pen.quad(flat(u1, low, 1, 0.4), flat(u0, low, 1, 0.4), flat(u0, low, -1, 0.4), flat(u1, low, -1, 0.4))
    }
    const wall = (u: number, y0: number, y1: number, faces: 1 | -1, k: number): void => {
      const p = (y: number, side: number): number[] => {
        const x = f.px(u, side * T), z = f.pz(u, side * T)
        const t = tone(u, y, 0, k)
        return [x, this.ground(x, z) + (y < 0.01 ? -SUNK : y), z, (side * T) / TILE, y / TILE, t[0], t[1], t[2]]
      }
      if (faces > 0) pen.quad(p(y0, 1), p(y0, -1), p(y1, -1), p(y1, 1))
      else pen.quad(p(y0, -1), p(y0, 1), p(y1, 1), p(y1, -1))
    }
    wall(f.half, 0, tops[cols.length - 1], 1, 0.9)
    wall(-f.half, 0, tops[0], -1, 0.9)
    if (gate) {
      wall(-DOOR.half, 0, DOOR.high, 1, 0.7)
      wall(DOOR.half, 0, DOOR.high, -1, 0.7)
    }
    this.battlements(f, L, tone)
    // (over the door there is no room for them, and its boards show it)
    if (!gate) this.cracks(f, L)
    if (pen.at > end) throw new Error('wall mesh: a part outgrew its place')
    pen.skip(end)
    for (const a of Object.values(this.geo.attributes) as THREE.BufferAttribute[]) {
      a.addUpdateRange(start * a.itemSize, this.slot * a.itemSize)
      a.needsUpdate = true
    }
  }

  dispose(): void {
    this.geo.dispose()
  }

  private battlements(f: PartForm, L: number, tone: (u: number, y: number, hollow: number, k?: number) => number[]): void {
    const n = Math.floor((f.half * 2) / MERLON.every), T = f.thick / 2
    for (let i = 0; i < n; i++) {
      const u = -f.half + ((i + 0.5) / n) * f.half * 2
      // each goes in its turn, and at the latest when the wall goes from under it
      const goes = 0.55 + hash(i, 11, f.seed) * 2.3
      const under = Math.min(f.top(u - MERLON.wide / 2, L), f.top(u, L), f.top(u + MERLON.wide / 2, L))
      const left = (1 - smooth(goes, goes + 0.3, L) * (0.72 + 0.28 * hash(i, 12, f.seed))) * (1 - smooth(0.15, 0.6, f.height - under))
      if (left < 0.06) continue
      const h = MERLON.high * left, y0 = under - 0.05
      const at = (du: number, w: number, y: number, su: number, sv: number, k: number): number[] => {
        const x = f.px(u + du, w), z = f.pz(u + du, w)
        return [x, this.ground(x, z) + y, z, su / TILE, sv / TILE, ...tone(u + du, y, 0, k)]
      }
      const a = MERLON.wide / 2, w1 = T + 0.06, w0 = T - MERLON.deep, y1 = y0 + h
      const slope = left < 0.98 ? (hash(i, 13, f.seed) - 0.5) * h * 0.9 : 0
      const yl = y1 - Math.max(0, slope), yr = y1 + Math.min(0, slope)
      this.pen.quad(at(-a, w1, y0, u - a, y0, 1), at(a, w1, y0, u + a, y0, 1), at(a, w1, yr, u + a, yr, 1), at(-a, w1, yl, u - a, yl, 1))
      this.pen.quad(at(a, w0, y0, u + a, y0, 1), at(-a, w0, y0, u - a, y0, 1), at(-a, w0, yl, u - a, yl, 1), at(a, w0, yr, u + a, yr, 1))
      this.pen.quad(at(a, w1, y0, w1, y0, 1), at(a, w0, y0, w0, y0, 1), at(a, w0, yr, w0, yr, 1), at(a, w1, yr, w1, yr, 1))
      this.pen.quad(at(-a, w0, y0, w0, y0, 1), at(-a, w1, y0, w1, y0, 1), at(-a, w1, yl, w1, yl, 1), at(-a, w0, yl, w0, yl, 1))
      this.pen.quad(at(-a, w1, yl, u - a, w1, 1.12), at(a, w1, yr, u + a, w1, 1.12), at(a, w0, yr, u + a, w0, 1.12), at(-a, w0, yl, u - a, w0, 1.12))
    }
  }

  /** Cracks run out from where it was struck, each a string of dark slivers lying on the face. */
  private cracks(f: PartForm, L: number): void {
    if (L < 0.7) return
    for (const side of [1, -1] as const)
      for (let i = 0; i < CRACKS; i++) {
        const open = smooth(0.7 + i * 0.32 + (side < 0 ? 0.9 : 0), 2 + i * 0.32 + (side < 0 ? 0.9 : 0), L)
        if (open <= 0) continue
        const rnd = makeRng(f.seed * 97 + i * 13 + (side < 0 ? 7 : 0))
        let a = (i / CRACKS) * Math.PI * 2 + rnd() * 0.9
        let u = f.seat * side + (rnd() - 0.5) * 0.8, y = f.height * 0.45 + (rnd() - 0.5) * 0.8
        const far = open * CRACK_STEPS
        let last: { u: number; y: number; w: number; a: number } | null = null
        for (let s = 0; s <= CRACK_STEPS && s <= far + 1; s++) {
          const w = 0.13 * open * (1 - s / (CRACK_STEPS + 1)) * (0.6 + rnd() * 0.8) * clamp(far - s + 1, 0, 1)
          const now = { u, y, w, a }
          const on = Math.abs(u) < f.half - 0.1 && y > 0.05 && y < Math.min(f.top(u, L), f.top(u + 0.4, L), f.top(u - 0.4, L)) - 0.15
          if (on && last) {
            const p = (q: { u: number; y: number; w: number; a: number }, k: number): number[] => {
              const uu = q.u - Math.sin(q.a) * q.w * k, yy = Math.max(0.02, q.y + Math.cos(q.a) * q.w * k)
              const out = side * (f.thick / 2 - f.hollow(uu, yy, L, side < 0) + 0.05)
              const x = f.px(uu, out), z = f.pz(uu, out)
              return [x, this.ground(x, z) + yy, z, 0.37, 0.41, 0.05, 0.045, 0.04]
            }
            if (side > 0) this.pen.quad(p(last, -1), p(now, -1), p(now, 1), p(last, 1))
            else this.pen.quad(p(last, 1), p(now, 1), p(now, -1), p(last, -1))
          }
          last = on ? now : null
          a += (rnd() - 0.5) * 1.3
          const step = 0.45 + rnd() * 0.35
          u += Math.cos(a) * step
          y += Math.sin(a) * step
        }
      }
  }

  private box(b: WallBox, h: number): void {
    const g = this.ground((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)
    const c = (x: number, y: number, z: number, u: number): number[] => {
      const v = 0.86 + 0.14 * smooth(0, 2.2, y)
      return [x, g + (y < 0.01 ? -SUNK : y), z, u / TILE, y / TILE, v, v, v]
    }
    const side = (x0: number, z0: number, x1: number, z1: number): void => {
      const w = Math.hypot(x1 - x0, z1 - z0)
      this.pen.quad(c(x0, 0, z0, 0), c(x1, 0, z1, w), c(x1, h, z1, w), c(x0, h, z0, 0))
    }
    side(b.minX, b.maxZ, b.maxX, b.maxZ)
    side(b.maxX, b.maxZ, b.maxX, b.minZ)
    side(b.maxX, b.minZ, b.minX, b.minZ)
    side(b.minX, b.minZ, b.minX, b.maxZ)
    const t = (x: number, z: number): number[] => [x, g + h, z, x / TILE, z / TILE, 1.05, 1.05, 1.05]
    this.pen.quad(t(b.minX, b.maxZ), t(b.maxX, b.maxZ), t(b.maxX, b.minZ), t(b.minX, b.minZ))
  }
}

/** Where a part's columns begin and end: a little uneven, with one exactly at every edge that matters. */
function columns(f: PartForm, cell: number): number[] {
  const marks = [-f.half, f.half]
  if (f.part.kind === 'gate') marks.push(-DOOR.half, DOOR.half)
  else marks.push(-f.gapHalf, f.gapHalf)
  marks.sort((a, b) => a - b)
  const out: number[] = [marks[0]]
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1], b = marks[i], n = Math.max(1, Math.round((b - a) / cell))
    for (let k = 1; k <= n; k++) out.push(a + ((b - a) * (k + (k < n ? (hash(k, i, f.seed) - 0.5) * 0.45 : 0))) / n)
  }
  if (f.part.kind === 'gate') return out
  // risers in the gap's edges: two columns close together, a step apart in height
  for (const side of [-1, 1])
    for (let n = 1; f.gapHalf + n * STEP < f.half - 0.1; n++) for (const d of [-0.04, 0.01]) out.push(side * (f.gapHalf + n * STEP + d))
  for (const side of [-1, 1]) out.push(side * (f.gapHalf + 0.05))
  return out.sort((a, b) => a - b).filter((u, i, all) => !i || u - all[i - 1] > 0.02)
}
