// Shapes laid into one sheet of triangles per surface, so a whole building is a handful of draw calls.
// Everything is written facing +Z in its own frame; `at` moves and turns the frame.
import * as THREE from 'three'
import { TILE, windowCell } from './surfaces.ts'

export type Slot = 'stone' | 'plaster' | 'wood' | 'roof' | 'cloth' | 'metal' | 'glow'
export const SLOTS: readonly Slot[] = ['stone', 'plaster', 'wood', 'roof', 'cloth', 'metal', 'glow']

export type V3 = readonly [x: number, y: number, z: number]
export type V2 = readonly [x: number, y: number]

/** What a surface's texture does to its colour on average (linear), for the far model that has no textures. */
const FAR_TONE: Readonly<Record<Slot, number>> = { stone: 0.62, plaster: 0.79, wood: 0.72, roof: 0.6, cloth: 0.68, metal: 0.45, glow: 1 }

class Sheet {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly uv: number[] = []
  readonly col: number[] = []
  readonly idx: number[] = []
  /** cloth: 0 where it is held to 1 where it hangs free */
  readonly sway: number[] = []
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

export interface BoxOptions {
  /** Width of the cut-off edges. */
  bevel?: number
  /** Draw the underside too (for what hangs in the air). */
  under?: boolean
  /** It lies against a wall: leave out its back (the side to -Z). */
  flat?: boolean
}

export interface BarOptions {
  /** Width of the cut-off long edges. */
  bevel?: number
  /** Close the ends. */
  ends?: boolean
}

export class MeshKit {
  /** 0 full, 1 mid, 2 far. */
  readonly level: number
  readonly far: boolean
  /** Darkens by height in the building's frame: soot under eaves, damp at the foot. */
  shade: ((y: number) => number) | null = null
  /** How freely the cloth drawn now hangs at a point of the current frame, 0 (held) to 1. */
  sway: ((q: V3) => number) | null = null
  /** Which way wood grain runs on flat faces: along x, y or z of the frame, or as the face lies. */
  grain: 0 | 1 | 2 | null = null
  private readonly sheets = new Map<Slot, Sheet>()
  private readonly frame = new THREE.Matrix4()
  private readonly colour = new THREE.Color()
  private readonly p = new THREE.Vector3()

  constructor(level = 0) {
    this.level = level
    this.far = level === 2
  }

  /** Too slight to be seen at this level: `a` and `b` are its two smaller sizes. */
  private slight(a: number, b: number): boolean {
    return this.level > 0 && a < (this.far ? 0.1 : 0.04) && b < 0.1 * this.level
  }

  /** The cut-off edge a piece of this size gets: none on small pieces, or away from the eye. */
  private cut(bevel: number | undefined, least: number, most: number): number {
    return this.level || !bevel || least < 0.12 ? 0 : Math.min(bevel, most)
  }

  at(x: number, y: number, z: number, yaw: number, draw: () => void): void {
    const kept = this.frame.clone()
    this.frame.multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z))
    draw()
    this.frame.copy(kept)
  }

  /** A point of the current frame in the building's own. */
  toBuilding(x: number, y: number, z: number): V3 {
    const p = this.p.set(x, y, z).applyMatrix4(this.frame)
    return [p.x, p.y, p.z]
  }

  private sheet(slot: Slot): Sheet {
    let s = this.sheets.get(slot)
    if (!s) this.sheets.set(slot, (s = new Sheet()))
    return s
  }

  private vertex(slot: Slot, q: V3, n: V3, u: number, v: number, tint: number, k = 1): number {
    const s = this.sheet(slot)
    const p = this.p.set(q[0], q[1], q[2]).applyMatrix4(this.frame)
    s.pos.push(p.x, p.y, p.z)
    const dim = this.shade && slot !== 'glow' ? this.shade(p.y) * k : k
    p.set(n[0], n[1], n[2]).transformDirection(this.frame)
    s.nor.push(p.x, p.y, p.z)
    s.uv.push(u, v)
    s.sway.push(this.sway && slot === 'cloth' ? Math.min(1, Math.max(0, this.sway(q))) : 0)
    const c = this.colour.set(tint)
    s.col.push(c.r * dim, c.g * dim, c.b * dim)
    return s.pos.length / 3 - 1
  }

  /** A flat convex face, turned so that it looks along `out`. Texture laid on in metres. */
  face(slot: Slot, pts: readonly V3[], out: V3, tint: number, k = 1): void {
    let n: V3 = [0, 0, 0]
    for (let i = 2; i < pts.length; i++) {
      const c = cross(sub(pts[i - 1], pts[0]), sub(pts[i], pts[0]))
      n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]
    }
    if (Math.hypot(n[0], n[1], n[2]) < 1e-7) return
    n = unit(n)
    const ring = dot(n, out) < 0 ? [...pts].reverse() : pts
    if (ring !== pts) n = [-n[0], -n[1], -n[2]]
    const ax = Math.abs(n[0])
    const ay = Math.abs(n[1])
    const az = Math.abs(n[2])
    const t = TILE[slot]
    const first = this.sheet(slot).pos.length / 3
    for (const q of ring) {
      const level = ay >= ax && ay >= az
      let u = level ? q[0] : ax > az ? q[2] : q[0]
      let v = level ? q[2] : q[1]
      if (slot === 'wood' && (level ? this.grain === 2 : this.grain === 1)) [u, v] = [v, u]
      this.vertex(slot, q, n, u / t, v / t, tint, k)
    }
    const { idx } = this.sheet(slot)
    for (let i = 2; i < ring.length; i++) idx.push(first, first + i - 1, first + i)
  }

  /** A pane showing one cell of the window sheet, filling `w` by `h` round (cx, cy) at depth z. */
  pane(outline: readonly V2[], cx: number, cy: number, w: number, h: number, z: number, cell: number, tint = 0xffffff): void {
    const c = windowCell(cell)
    const first = this.sheet('glow').pos.length / 3
    for (const [x, y] of outline) {
      const u = c.u + c.w * (0.03 + 0.94 * (x / w + 0.5))
      const v = c.v + c.h * (0.03 + 0.94 * (y / h + 0.5))
      this.vertex('glow', [cx + x, cy + y, z], [0, 0, 1], u, v, tint)
    }
    const { idx } = this.sheet('glow')
    for (let i = 2; i < outline.length; i++) idx.push(first, first + i - 1, first + i)
  }

  /** A box round (x, z) standing on y. */
  box(slot: Slot, x: number, y: number, z: number, w: number, h: number, d: number, tint: number, o: BoxOptions = {}): void {
    const hx = w / 2
    const hy = h / 2
    const hz = d / 2
    const cy = y + hy
    const least = Math.min(w, h, d)
    if (this.slight(least, w + h + d - least - Math.max(w, h, d))) return
    const b = this.cut(o.bevel, least, least * 0.4)
    const p = (sx: number, sy: number, sz: number, ix: number, iy: number, iz: number): V3 => [
      x + sx * (hx - (ix ? b : 0)),
      cy + sy * (hy - (iy && (sy > 0 || o.under) ? b : 0)),
      z + sz * (hz - (iz ? b : 0)),
    ]
    const S = [-1, 1]
    const kept = this.grain
    this.grain = h >= w && h >= d ? 1 : d > w ? 2 : 0
    this.boxFaces(slot, p, S, tint, b, o)
    this.grain = kept
  }

  private boxFaces(slot: Slot, p: (sx: number, sy: number, sz: number, ix: number, iy: number, iz: number) => V3, S: readonly number[], tint: number, b: number, o: BoxOptions): void {
    for (const s of S) {
      this.face(slot, [p(s, -1, -1, 0, 1, 1), p(s, 1, -1, 0, 1, 1), p(s, 1, 1, 0, 1, 1), p(s, -1, 1, 0, 1, 1)], [s, 0, 0], tint)
      if (s > 0 || !o.flat) this.face(slot, [p(-1, -1, s, 1, 1, 0), p(-1, 1, s, 1, 1, 0), p(1, 1, s, 1, 1, 0), p(1, -1, s, 1, 1, 0)], [0, 0, s], tint)
      if (s > 0 || o.under) this.face(slot, [p(-1, s, -1, 1, 0, 1), p(1, s, -1, 1, 0, 1), p(1, s, 1, 1, 0, 1), p(-1, s, 1, 1, 0, 1)], [0, s, 0], tint)
    }
    if (!b) return
    for (const s of S) {
      for (const t of S) {
        if (t > 0 || !o.flat) this.face(slot, [p(s, -1, t, 0, 1, 1), p(s, 1, t, 0, 1, 1), p(s, 1, t, 1, 1, 0), p(s, -1, t, 1, 1, 0)], [s, 0, t], tint, 1.12)
        if (t < 0 && !o.under) continue
        this.face(slot, [p(s, t, -1, 0, 1, 1), p(s, t, 1, 0, 1, 1), p(s, t, 1, 1, 0, 1), p(s, t, -1, 1, 0, 1)], [s, t, 0], tint, 1.12)
        if (s > 0 || !o.flat) this.face(slot, [p(-1, t, s, 1, 1, 0), p(1, t, s, 1, 1, 0), p(1, t, s, 1, 0, 1), p(-1, t, s, 1, 0, 1)], [0, t, s], tint, 1.12)
        for (const r of S) if (r > 0 || !o.flat) this.face(slot, [p(s, t, r, 0, 1, 1), p(s, t, r, 1, 0, 1), p(s, t, r, 1, 1, 0)], [s, t, r], tint, 1.12)
      }
    }
  }

  /** A timber (or rail, or moulding) through a run of points, `w` wide and `h` high. Grain runs along it. */
  bar(slot: Slot, pts: readonly V3[], w: number, h: number, tint: number, o: BarOptions = {}): void {
    if (this.slight(Math.min(w, h), Math.max(w, h))) return
    const b = this.cut(o.bevel, Math.min(w, h), Math.min(w, h) * 0.4)
    const hw = w / 2
    const hh = h / 2
    const ring: V2[] = b
      ? [[hw, -hh + b], [hw, hh - b], [hw - b, hh], [-hw + b, hh], [-hw, hh - b], [-hw, -hh + b], [-hw + b, -hh], [hw - b, -hh]]
      : [[hw, -hh], [hw, hh], [-hw, hh], [-hw, -hh]]
    const dirs = pts.map((_, i) => unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])))
    const upright = Math.abs(dirs[0][1]) > 0.95
    let side = unit(cross(upright ? [0, 0, 1] : [0, 1, 0], dirs[0]))
    const cut = pts.map((c, i) => {
      // Carried along from point to point, so a ring does not turn over at its top.
      const up = unit(cross(dirs[i], side))
      side = cross(up, dirs[i])
      const across = side
      return ring.map((r): V3 => [
        c[0] + across[0] * r[0] + up[0] * r[1],
        c[1] + across[1] * r[0] + up[1] * r[1],
        c[2] + across[2] * r[0] + up[2] * r[1],
      ])
    })
    const t = TILE[slot]
    const { idx } = this.sheet(slot)
    let run = pts[0][0] * 0.37 + pts[0][2] * 0.61
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(...sub(pts[i], pts[i - 1]))
      let round = pts[0][1] * 0.43 + pts[0][0] * 0.29
      for (let j = 0; j < ring.length; j++) {
        const m = (j + 1) % ring.length
        const wide = Math.hypot(ring[m][0] - ring[j][0], ring[m][1] - ring[j][1])
        const quad = [cut[i - 1][j], cut[i - 1][m], cut[i][m], cut[i][j]]
        const n = unit(cross(sub(quad[1], quad[0]), sub(quad[3], quad[0])))
        const k = b && j % 2 ? 1.1 : 1
        const a = this.vertex(slot, quad[0], n, run / t, round / t, tint, k)
        this.vertex(slot, quad[1], n, run / t, (round + wide) / t, tint, k)
        this.vertex(slot, quad[2], n, (run + len) / t, (round + wide) / t, tint, k)
        this.vertex(slot, quad[3], n, (run + len) / t, round / t, tint, k)
        idx.push(a, a + 1, a + 2, a, a + 2, a + 3)
        round += wide
      }
      run += len
    }
    if (o.ends) {
      const last = pts.length - 1
      const d0 = dirs[0]
      this.face(slot, cut[0], [-d0[0], -d0[1], -d0[2]], tint, 0.85)
      this.face(slot, cut[last], dirs[last], tint, 0.85)
    }
  }

  /** A smooth sheet of nu by nv cells. `f` gives the point, `uv` the texture in metres, `out` roughly where it faces. */
  grid(slot: Slot, nu: number, nv: number, f: (u: number, v: number) => V3, uv: (u: number, v: number, p: V3) => V2, out: V3, tint: number, k?: (u: number, v: number) => number): void {
    const { idx } = this.sheet(slot)
    const first = this.sheet(slot).pos.length / 3
    const t = TILE[slot]
    const e = 1e-3
    let flip: boolean | null = null
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu
        const v = j / nv
        const p = f(u, v)
        const du = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v))
        const vv = Math.min(1 - e * 2, Math.max(e * 2, v))
        const dv = sub(f(u, vv + e), f(u, vv - e))
        let n = unit(cross(du, dv))
        if (flip === null) flip = dot(unit(cross(sub(f(1, 0.5), f(0, 0.5)), sub(f(0.5, 1), f(0.5, 0)))), out) < 0
        if (flip) n = [-n[0], -n[1], -n[2]]
        const [tu, tv] = uv(u, v, p)
        this.vertex(slot, p, n, tu / t, tv / t, tint, k ? k(u, v) : 1)
      }
    }
    const w = nu + 1
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = first + j * w + i
        if (flip) idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
        else idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w)
      }
    }
  }

  /** Something turned: `profile` is radius and height from the bottom up. */
  lathe(slot: Slot, x: number, y: number, z: number, profile: readonly V2[], around: number, tint: number, cell?: number): void {
    const widest = Math.max(...profile.map((p) => p[0]))
    if (this.slight(widest, widest)) return
    const seg = this.level === 1 ? Math.min(around, 6) : around
    const { idx } = this.sheet(slot)
    const c = cell === undefined ? null : windowCell(cell)
    const t = TILE[slot]
    const n = profile.length
    const height = profile[n - 1][1] - profile[0][1] || 1
    // The way each stretch of the profile faces. Rings are smooth along the bend, unless it is a sharp one.
    const faces = profile.slice(1).map((b, j): V2 => {
      const l = Math.hypot(b[0] - profile[j][0], b[1] - profile[j][1]) || 1
      return [(b[1] - profile[j][1]) / l, (profile[j][0] - b[0]) / l]
    })
    const ring = (j: number, nr: number, ny: number): number => {
      const at = this.sheet(slot).pos.length / 3
      const [r, h] = profile[j]
      const l = Math.hypot(nr, ny) || 1
      for (let i = 0; i <= seg; i++) {
        const w = (i / seg) * Math.PI * 2
        const s = Math.sin(w)
        const o = Math.cos(w)
        const u = c ? c.u + c.w * (0.1 + (0.8 * i) / seg) : ((i / seg) * Math.PI * 2 * Math.max(0.1, profile[n >> 1][0])) / t
        const v = c ? c.v + c.h * (0.05 + (0.9 * (h - profile[0][1])) / height) : h / t
        this.vertex(slot, [x + s * r, y + h, z + o * r], [(s * nr) / l, ny / l, (o * nr) / l], u, v, tint)
      }
      return at
    }
    let low = ring(0, ...faces[0])
    for (let j = 0; j < n - 1; j++) {
      const f = faces[j]
      const next = faces[j + 1]
      const sharp = !next || f[0] * next[0] + f[1] * next[1] < 0.5
      const high = sharp ? ring(j + 1, ...f) : ring(j + 1, f[0] + next[0], f[1] + next[1])
      for (let i = 0; i < seg; i++) {
        const a = low + i
        const b = high + i
        if (profile[j][0] > 1e-4) idx.push(a, a + 1, b + 1)
        if (profile[j + 1][0] > 1e-4) idx.push(a, b + 1, b)
      }
      low = sharp && next ? ring(j + 1, ...next) : high
    }
  }

  /** A cut-out board: `outline` in x and y, `thick` deep, its middle on z. */
  plate(slot: Slot, outline: readonly V2[], z: number, thick: number, tint: number): void {
    const pts = outline.map(([x, y]) => new THREE.Vector2(x, y))
    if (THREE.ShapeUtils.area(pts) < 0) pts.reverse()
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      for (const s of [1, -1]) {
        const at = (i: number): V3 => [pts[i].x, pts[i].y, z + (s * thick) / 2]
        this.face(slot, [at(a), at(b), at(c)], [0, 0, s], tint)
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const h = thick / 2
      this.face(slot, [[a.x, a.y, z + h], [a.x, a.y, z - h], [b.x, b.y, z - h], [b.x, b.y, z + h]], [b.y - a.y, a.x - b.x, 0], tint, 0.9)
    }
  }

  get triangles(): number {
    let n = 0
    for (const s of this.sheets.values()) n += s.idx.length / 3
    return n
  }

  /** One geometry per surface; the far model is everything in one ('far'), and the lights. */
  geometries(): Map<Slot | 'far', THREE.BufferGeometry> {
    const out = new Map<Slot | 'far', THREE.BufferGeometry>()
    if (!this.far) {
      for (const slot of SLOTS) {
        const s = this.sheets.get(slot)
        if (s?.idx.length) out.set(slot, toGeometry([s], [1], true))
      }
      return out
    }
    const solid = SLOTS.filter((s) => s !== 'glow' && this.sheets.has(s))
    out.set('far', toGeometry(solid.map((s) => this.sheet(s)), solid.map((s) => FAR_TONE[s]), false))
    const glow = this.sheets.get('glow')
    if (glow?.idx.length) out.set('glow', toGeometry([glow], [1], true))
    return out
  }
}

function toGeometry(sheets: readonly Sheet[], tones: readonly number[], uv: boolean): THREE.BufferGeometry {
  let count = 0
  let faces = 0
  for (const s of sheets) {
    count += s.pos.length / 3
    faces += s.idx.length
  }
  const pos = new Float32Array(count * 3)
  // Normals and colours packed small (and in whole words, as phone GPUs like them). Nothing here is see-through, so the
  // colour's alpha is free to say how still a vertex stays: 1, and less where cloth hangs loose (surfaces.ts).
  const nor = new Int8Array(count * 4)
  const col = new Uint16Array(count * 4).fill(65535)
  const tex = new Float32Array(uv ? count * 2 : 0)
  const idx = count > 65535 ? new Uint32Array(faces) : new Uint16Array(faces)
  let v = 0
  let f = 0
  sheets.forEach((s, k) => {
    pos.set(s.pos, v * 3)
    for (let i = 0; i < s.pos.length / 3; i++) {
      for (let c = 0; c < 3; c++) {
        nor[(v + i) * 4 + c] = Math.round(Math.max(-1, Math.min(1, s.nor[i * 3 + c])) * 127)
        col[(v + i) * 4 + c] = Math.round(Math.max(0, Math.min(1, s.col[i * 3 + c] * tones[k])) * 65535)
      }
    }
    if (uv) for (let i = 0; i < s.sway.length; i++) col[(v + i) * 4 + 3] = Math.round((1 - s.sway[i]) * 65535)
    if (uv) tex.set(s.uv, v * 2)
    for (let i = 0; i < s.idx.length; i++) idx[f + i] = s.idx[i] + v
    v += s.pos.length / 3
    f += s.idx.length
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true))
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true))
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(tex, 2))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}
