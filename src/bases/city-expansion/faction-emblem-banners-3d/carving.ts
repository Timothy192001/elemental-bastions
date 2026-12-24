// The carver's tools: they write bevelled stones, swept horns and waves, mouldings, glassy shards and carved panels
// straight into one sheet per material. Metres, y up, +z towards whoever walks up to the gate. Runs in node.
import * as THREE from 'three'
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'
import type { Rng } from '../../core/index.ts'

export type V2 = readonly [number, number]
export type V3 = readonly [number, number, number]

/** What a piece is made of. Each slot in use is one mesh. */
export type SlotId = 'body' | 'accent' | 'metal' | 'glow' | 'timber'

export interface Finish {
  /** Multiplies the surface's own colour. */
  tint?: number
  /** 0..1: moss, rime, soot or lichen beyond what settles on every ledge. */
  growth?: number
}

interface Sheet {
  pos: number[]
  nor: number[]
  uv: number[]
  /** Shade in the hollows, growth, tint. */
  data: number[]
  idx: number[]
}

/** Fresh red cedar, over the city's own timber, which has weathered to silver. */
const CEDAR = [1.05, 0.66, 0.42] as const

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** A list of numbers read smoothly at t = 0..1. */
export function along(values: readonly number[], t: number): number {
  const f = clamp01(t) * (values.length - 1)
  const i = Math.min(values.length - 2, Math.floor(f))
  return values.length === 1 ? values[0] : mix(values[i], values[i + 1], f - i)
}

export interface SlabOptions extends Finish {
  bevel?: number
  /** How far the edges wander from straight. */
  wear?: number
}

export interface SweepOptions extends Finish {
  /** Half width across the path, and half depth towards the viewer, from start to end. */
  width: readonly number[]
  depth: readonly number[]
  /** Scales the section at angle `phi` (0 looks at the viewer) and share `s` of the way; 1 is a plain ellipse. */
  shape?: (phi: number, s: number) => number
  ring?: number
  steps?: number
  /** Flat faces, as cut glass. */
  facets?: boolean
}

export class Carver {
  readonly sheets = new Map<SlotId, Sheet>()
  private readonly rnd: Rng
  private matrix = new THREE.Matrix4()
  private normalMatrix = new THREE.Matrix3()
  private flipped = false
  private readonly p = new THREE.Vector3()
  private readonly n = new THREE.Vector3()
  /** Fewer steps round and along, for phones. */
  readonly lite: boolean

  constructor(rnd: Rng, lite: boolean) {
    this.rnd = rnd
    this.lite = lite
  }

  /** Draws in a frame of its own: moved, and turned about the viewer's axis. */
  at(x: number, y: number, z: number, turn: number, draw: () => void, scale = 1): void {
    const s = new THREE.Vector3(scale, scale, scale)
    this.within(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), turn), s), draw)
  }

  /** Draws on the right, and again mirrored on the left. */
  both(draw: () => void): void {
    draw()
    this.within(new THREE.Matrix4().makeScale(-1, 1, 1), draw)
  }

  private within(m: THREE.Matrix4, draw: () => void): void {
    const was = this.matrix
    this.set(was.clone().multiply(m))
    draw()
    this.set(was)
  }

  private set(m: THREE.Matrix4): void {
    this.matrix = m
    this.normalMatrix.getNormalMatrix(m)
    this.flipped = m.determinant() < 0
  }

  private sheet(slot: SlotId): Sheet {
    let s = this.sheets.get(slot)
    if (!s) this.sheets.set(slot, (s = { pos: [], nor: [], uv: [], data: [], idx: [] }))
    return s
  }

  private put(s: Sheet, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao: number, f: Finish): number {
    this.p.set(x, y, z).applyMatrix4(this.matrix)
    this.n.set(nx, ny, nz).applyMatrix3(this.normalMatrix).normalize()
    s.pos.push(this.p.x, this.p.y, this.p.z)
    s.nor.push(this.n.x, this.n.y, this.n.z)
    s.uv.push(u, v)
    s.data.push(ao, f.growth ?? 0, f.tint ?? 1)
    return s.pos.length / 3 - 1
  }

  private tri(s: Sheet, a: number, b: number, c: number): void {
    if (this.flipped) s.idx.push(a, c, b)
    else s.idx.push(a, b, c)
  }

  /** A stone cut to an outline: its back at z0 (left open, it is in the wall), its worn, rounded front at z1. */
  slab(slot: SlotId, outline: readonly V2[], z0: number, z1: number, o: SlabOptions = {}): void {
    const s = this.sheet(slot)
    const bevel = Math.min(o.bevel ?? 0.05, z1 - z0)
    const wear = o.wear ?? 0.012
    const pts = this.worn(area(outline) < 0 ? [...outline].reverse() : outline, wear)
    const n = pts.length
    const inset = (by: number): V2[] => pts.map((q, i) => {
      const [ax, ay] = edgeNormal(pts[(i + n - 1) % n], q)
      const [bx, by2] = edgeNormal(q, pts[(i + 1) % n])
      const k = by / Math.max(0.35, 1 + ax * bx + ay * by2)
      return [q[0] - (ax + bx) * k, q[1] - (ay + by2) * k]
    })
    const mid = inset(bevel * 0.3)
    const top = inset(bevel)
    const rings: [readonly V2[], number, number, number][] = [[pts, z0, 0, 0.35], [pts, z1 - bevel, 0, 0.72], [mid, z1 - bevel * 0.3, 0.7, 0.9], [top, z1, 1, 1]]
    let run = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const [ex, ey] = edgeNormal(pts[i], pts[j])
      const len = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1])
      let last: [number, number] | null = null
      for (const [ring, z, face, ao] of rings) {
        const side = Math.sqrt(1 - face * face)
        const a = this.put(s, ring[i][0], ring[i][1], z, ex * side, ey * side, face, run, z, ao, o)
        const b = this.put(s, ring[j][0], ring[j][1], z, ex * side, ey * side, face, run + len, z, ao, o)
        if (last) {
          this.tri(s, last[0], last[1], b)
          this.tri(s, last[0], b, a)
        }
        last = [a, b]
      }
      run += len
    }
    const at = top.map(([x, y]) => this.put(s, x, y, z1, 0, 0, 1, x, y, 1, o))
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(top.map(([x, y]) => new THREE.Vector2(x, y)), [])) this.tri(s, at[a], at[b], at[c])
  }

  /** An upright block, by its sides. */
  block(slot: SlotId, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: SlabOptions = {}): void {
    this.slab(slot, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, o)
  }

  private worn(outline: readonly V2[], wear: number): V2[] {
    if (wear <= 0) return [...outline]
    const step = this.lite ? 0.7 : 0.3
    const out: V2[] = []
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      const [nx, ny] = edgeNormal(a, b)
      const parts = Math.max(1, Math.round(len / step))
      for (let k = 0; k < parts; k++) {
        const t = k / parts
        // only ever inwards, so neighbours never meet
        const off = k === 0 ? 0 : -this.rnd() * wear
        out.push([mix(a[0], b[0], t) + nx * off, mix(a[1], b[1], t) + ny * off])
      }
    })
    return out
  }

  /** A tapering solid along a smooth line that runs mostly across the wall's face: a horn, a wave, a ribbon of wind. */
  sweep(slot: SlotId, line: readonly V3[], o: SweepOptions): void {
    const s = this.sheet(slot)
    const ring = o.facets ? (o.ring ?? 7) : Math.max(8, Math.round((o.ring ?? 24) * (this.lite ? 0.55 : 1)))
    const steps = Math.max(4, Math.round((o.steps ?? 40) * (this.lite ? 0.55 : 1)))
    const path = resample(line, steps)
    const grid: V3[][] = []
    const shade: number[][] = []
    let run = 0
    const runs: number[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const a = path[Math.max(0, i - 1)]
      const b = path[Math.min(steps, i + 1)]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const lx = (b[1] - a[1]) / l
      const ly = -(b[0] - a[0]) / l
      const w = along(o.width, t)
      const d = along(o.depth, t)
      const row: V3[] = []
      const dark: number[] = []
      for (let k = 0; k < ring; k++) {
        const phi = (k / ring) * Math.PI * 2
        const r = o.shape ? o.shape(phi, t) : 1
        const across = Math.sin(phi) * w * r
        row.push([path[i][0] + lx * across, path[i][1] + ly * across, path[i][2] + Math.cos(phi) * d * r])
        dark.push(clamp01(1 - (1 - r) * 2.6))
      }
      grid.push(row)
      shade.push(dark)
      if (i) run += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2])
      runs.push(run)
    }
    const cross = (i: number, k: number): V3 => {
      const u0 = grid[Math.max(0, i - 1)][k % ring]
      const u1 = grid[Math.min(steps, i + 1)][k % ring]
      const v0 = grid[i][(k + ring - 1) % ring]
      const v1 = grid[i][(k + 1) % ring]
      return cross3(sub(v1, v0), sub(u1, u0))
    }
    if (o.facets) {
      for (let i = 0; i < steps; i++) {
        for (let k = 0; k < ring; k++) {
          const q = [grid[i][k], grid[i][(k + 1) % ring], grid[i + 1][(k + 1) % ring], grid[i + 1][k]]
          this.flat(slot, [q[0], q[1], q[2]], o)
          this.flat(slot, [q[0], q[2], q[3]], o)
        }
      }
    } else {
      const at = grid.map((row, i) => Array.from({ length: ring + 1 }, (_, k) => {
        const [x, y, z] = row[k % ring]
        const [nx, ny, nz] = cross(i, k)
        return this.put(s, x, y, z, nx, ny, nz, (k / ring) * 2, runs[i], shade[i][k % ring], o)
      }))
      for (let i = 0; i < steps; i++) {
        for (let k = 0; k < ring; k++) {
          this.tri(s, at[i][k], at[i][k + 1], at[i + 1][k + 1])
          this.tri(s, at[i][k], at[i + 1][k + 1], at[i + 1][k])
        }
      }
    }
    for (const [row, way] of [[grid[0], -1], [grid[steps], 1]] as const) {
      const mid: V3 = [0, 1, 2].map((c) => row.reduce((sum, q) => sum + q[c], 0) / ring) as unknown as V3
      for (let k = 0; k < ring; k++) {
        const [a, b] = [row[k], row[(k + 1) % ring]]
        this.flat(slot, way > 0 ? [mid, a, b] : [mid, b, a], o)
      }
    }
  }

  /** One hard-edged triangle; one with no area is left out. */
  private flat(slot: SlotId, [a, b, c]: readonly [V3, V3, V3], o: Finish, ao = 1): void {
    const n = cross3(sub(b, a), sub(c, a))
    if (Math.hypot(...n) < 1e-7) return
    const s = this.sheet(slot)
    this.tri(s, ...([a, b, c].map((q) => this.put(s, q[0], q[1], q[2], n[0], n[1], n[2], q[0], q[1], ao, o)) as [number, number, number]))
  }

  /**
   * A moulding or a beam: hard-edged strips along a line. The profile is [across, out] pairs; across is to the right
   * of the way the line runs, out is towards the viewer. The profile goes round so that its outside is on its left.
   */
  moulding(slot: SlotId, line: readonly V2[], profile: readonly V2[], o: Finish & { ends?: boolean; shade?: (k: number) => number } = {}): void {
    const s = this.sheet(slot)
    const n = line.length
    const rows = line.map((q, i) => {
      const a = line[Math.max(0, i - 1)]
      const b = line[Math.min(n - 1, i + 1)]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return { x: q[0], y: q[1], rx: (b[1] - a[1]) / l, ry: -(b[0] - a[0]) / l }
    })
    const point = (i: number, k: number): V3 => {
      const r = rows[i]
      return [r.x + r.rx * profile[k][0], r.y + r.ry * profile[k][0], profile[k][1]]
    }
    let wide = 0
    for (let k = 0; k + 1 < profile.length; k++) {
      const da = profile[k + 1][0] - profile[k][0]
      const dz = profile[k + 1][1] - profile[k][1]
      const len = Math.hypot(da, dz)
      const ao = o.shade?.(k) ?? 1
      let run = 0
      let last: [number, number] | null = null
      for (let i = 0; i < n; i++) {
        if (i) run += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
        const r = rows[i]
        const nl = -dz / len
        const pair = [k, k + 1].map((c, e) => {
          const [x, y, z] = point(i, c)
          return this.put(s, x, y, z, r.rx * nl, r.ry * nl, da / len, wide + e * len, run, ao, o)
        }) as [number, number]
        if (last) {
          this.tri(s, last[0], last[1], pair[1])
          this.tri(s, last[0], pair[1], pair[0])
        }
        last = pair
      }
      wide += len
    }
    if (!o.ends) return
    const faces = THREE.ShapeUtils.triangulateShape(profile.map(([x, y]) => new THREE.Vector2(x, y)), [])
    for (const [a, b, c] of faces) {
      // the end grain may be wound either way: turn it to look along the line
      for (const i of [0, n - 1]) {
        const t = [point(i, a), point(i, b), point(i, c)] as const
        const q = cross3(sub(t[1], t[0]), sub(t[2], t[0]))
        const ahead = -rows[i].ry * q[0] + rows[i].rx * q[1]
        this.flat(slot, ahead > 0 === i > 0 ? t : [t[0], t[2], t[1]], o, 0.8)
      }
    }
  }

  /** A split stone: the tightest flat-faced skin round some points. */
  shard(slot: SlotId, points: readonly V3[], o: Finish = {}): void {
    const g = new ConvexGeometry(points.map((q) => new THREE.Vector3(...q)))
    const p = g.getAttribute('position')
    const at = (i: number): V3 => [p.getX(i), p.getY(i), p.getZ(i)]
    for (let i = 0; i < p.count; i += 3) this.flat(slot, [at(i), at(i + 1), at(i + 2)], o)
    g.dispose()
  }

  /** A panel carved in relief, lying at z = 0 with its lower left corner at the origin. `height` is in metres. */
  relief(slot: SlotId, w: number, h: number, height: (x: number, y: number) => number, o: Finish = {}): void {
    const s = this.sheet(slot)
    const cell = this.lite ? 0.04 : 0.0165
    const nx = Math.ceil(w / cell)
    const ny = Math.ceil(h / cell)
    // each corner is the mean of a few readings round it, so no edge is sharper than the grid can carry
    const taps = [-0.33, 0, 0.33]
    const z = Float32Array.from({ length: (nx + 1) * (ny + 1) }, (_, k) => {
      let sum = 0
      for (const dx of taps) for (const dy of taps) sum += height((((k % (nx + 1)) + dx) / nx) * w, ((Math.floor(k / (nx + 1)) + dy) / ny) * h)
      return sum / 9
    })
    const read = (i: number, j: number): number => z[Math.min(ny, Math.max(0, j)) * (nx + 1) + Math.min(nx, Math.max(0, i))]
    const reach = Math.max(1, Math.round(0.05 / cell))
    const at: number[] = []
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const here = read(i, j)
        const gx = (read(i + 1, j) - read(i - 1, j)) / ((2 * w) / nx)
        const gy = (read(i, j + 1) - read(i, j - 1)) / ((2 * h) / ny)
        let above = 0
        for (const [di, dj] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach]]) above += Math.max(0, read(i + di, j + dj) - here)
        at.push(this.put(s, (i / nx) * w, (j / ny) * h, here, -gx, -gy, 1, (i / nx) * w, (j / ny) * h, Math.max(0.3, 1 - above * 4.5), o))
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i
        this.tri(s, at[a], at[a + 1], at[a + nx + 2])
        this.tri(s, at[a], at[a + nx + 2], at[a + nx + 1])
      }
    }
  }

  /** Any ready geometry (cast emblems). */
  add(slot: SlotId, g: THREE.BufferGeometry, o: Finish = {}): void {
    const s = this.sheet(slot)
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const at = Array.from({ length: p.count }, (_, i) => this.put(s, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), p.getX(i), p.getY(i), 1, o))
    const count = g.index ? g.index.count : p.count
    const of = (i: number): number => at[g.index ? g.index.getX(i) : i]
    for (let i = 0; i < count; i += 3) this.tri(s, of(i), of(i + 1), of(i + 2))
    g.dispose()
  }

  /** The finished geometry of a slot. `warp` fits it to the gate it hangs on. */
  geometry(slot: SlotId, warp: (p: THREE.Vector3, n: THREE.Vector3) => void): THREE.BufferGeometry {
    const s = this.sheet(slot)
    for (let i = 0; i < s.pos.length; i += 3) {
      this.p.fromArray(s.pos, i)
      this.n.fromArray(s.nor, i)
      warp(this.p, this.n)
      this.p.toArray(s.pos, i)
      this.n.normalize().toArray(s.nor, i)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3))
    if (slot === 'timber') {
      // wears the city's own timber, which wants true-size UVs and a colour
      g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2))
      const c = new Float32Array(s.data.length)
      for (let i = 0; i < c.length; i += 3) c.set(CEDAR.map((k) => k * s.data[i] * s.data[i + 2]), i)
      g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    } else g.setAttribute('aCarved', new THREE.Float32BufferAttribute(s.data, 3))
    g.setIndex(s.idx)
    return g
  }
}

function area(p: readonly V2[]): number {
  return p.reduce((sum, [x, y], i) => {
    const [a, b] = p[(i + 1) % p.length]
    return sum + x * b - a * y
  }, 0)
}

function edgeNormal(a: V2, b: V2): V2 {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Even steps along a smooth curve through the points. */
function resample(line: readonly V3[], steps: number): V3[] {
  const curve = new THREE.CatmullRomCurve3(line.map((q) => new THREE.Vector3(...q)), false, 'centripetal')
  return curve.getSpacedPoints(steps).map((q) => [q.x, q.y, q.z])
}
