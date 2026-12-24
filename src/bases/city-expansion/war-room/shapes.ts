// The War Room's masonry and joinery: blocks with worn edges, turned work, bronze lines and cloth, as geometry whose
// texture is laid out in metres and whose tone sits in the vertices. `Builder` merges everything of one material into one mesh;
// things that stand about in numbers are drawn as instances (`Props`).

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type Rng } from '../../core/index.ts'

export type MatId = 'wood' | 'stone' | 'metal' | 'banner' | 'gem' | 'glow'

/** Metres one repeat of a surface covers. */
const TILE = 1

/** On phones round things have fewer sides and small boards no worn edge. Set by the `Builder` at work. */
let coarse = false
const sidesOf = (n: number): number => (coarse && n > 5 ? Math.max(5, Math.round(n * 0.62)) : n)
const stepsOf = (n: number): number => (coarse && n > 3 ? Math.max(3, Math.round(n * 0.5)) : n)

type V3 = readonly [number, number, number]

/** A box whose edges are worn round. Grain (the picture's v) runs along `grain`, the longest side by itself. */
export function block(w: number, h: number, d: number, o: { bevel?: number; grain?: 0 | 1 | 2; rng?: Rng } = {}): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2]
  const least = Math.min(...half)
  const asked = Math.min(o.bevel ?? 0.012, least * 0.6)
  const bevel = asked < (coarse ? 0.02 : 0.0085) ? 0 : asked
  const grain = o.grain ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2)
  const ou = o.rng?.() ?? 0, ov = o.rng?.() ?? 0
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = []
  /** The corner `s` as the face of `axis` has it: out at that face, in by the bevel at the other two. */
  const point = (axis: number, s: V3): V3 => [0, 1, 2].map((i) => s[i] * (i === axis ? half[i] : half[i] - bevel)) as unknown as V3
  const vert = (axis: number, s: V3, face: number): number => {
    const p = point(axis, s)
    pos.push(...p)
    for (let i = 0; i < 3; i++) nor.push(i === axis ? s[i] : 0)
    const v = face === grain ? (grain + 1) % 3 : grain
    const u = 3 - face - v
    uv.push(p[u] / TILE + ou + face * 0.37, p[v] / TILE + ov)
    return pos.length / 3 - 1
  }
  const tri = (a: number, b: number, c: number): void => {
    // (wound so that it faces out)
    const P = (i: number): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
    const [p, q, r] = [P(a), P(b), P(c)]
    const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    const out = n[0] * (nor[a * 3] + nor[b * 3] + nor[c * 3]) + n[1] * (nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1]) + n[2] * (nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2])
    if (out >= 0) index.push(a, b, c)
    else index.push(a, c, b)
  }
  const sign = (axis: number, sa: number, b: number, sb: number, sc: number): V3 => {
    const s = [0, 0, 0]
    s[axis] = sa
    s[b] = sb
    s[3 - axis - b] = sc
    return s as unknown as V3
  }
  for (let a = 0; a < 3; a++) for (const sa of [-1, 1]) {
    const b = (a + 1) % 3
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sb, sc]) => vert(a, sign(a, sa, b, sb, sc), a))
    tri(q[0], q[1], q[2])
    tri(q[0], q[2], q[3])
    if (bevel <= 0) continue
    for (const sb of [-1, 1]) {
      const e = [vert(a, sign(a, sa, b, sb, -1), a), vert(a, sign(a, sa, b, sb, 1), a), vert(b, sign(a, sa, b, sb, 1), a), vert(b, sign(a, sa, b, sb, -1), a)]
      tri(e[0], e[1], e[2])
      tri(e[0], e[2], e[3])
    }
  }
  if (bevel > 0) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const s: V3 = [x, y, z]
    tri(vert(0, s, 0), vert(1, s, 0), vert(2, s, 0))
  }
  return make(pos, nor, uv, index)
}

function make(pos: number[], nor: number[] | null, uv: number[], index: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  else g.computeVertexNormals()
  return g
}

/** Turned round the upright axis; `profile` is [radius, height] from the foot up. Texture in metres, v up. */
export function turned(profile: readonly (readonly [number, number])[], sides = 14): THREE.BufferGeometry {
  sides = sidesOf(sides)
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y)), sides)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const most = Math.max(...profile.map((p) => p[0]))
  const round = Math.max(1, Math.round(most * Math.PI * 2 * 2)) / 2
  let along = 0
  const ys = profile.map(([r, y], i) => (i ? (along += Math.hypot(r - profile[i - 1][0], y - profile[i - 1][1])) : 0))
  const n = profile.length
  for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.floor(i / n) / sides * round, ys[i % n] / TILE)
  return g
}

/** A round bar between two points. */
export function bar(a: V3, b: V3, r: number, r2 = r, sides = 8): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A)
  const len = d.length()
  const g = turned([[0.0005, 0], [r, 0.002], [r2, len - 0.002], [0.0005, len]], sides)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)))
  return g.translate(...a)
}

/** A rope or bent rod through points. */
export function rope(points: readonly V3[], r: number, segments = points.length * 3, sides = 5): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  const g = new THREE.TubeGeometry(curve, stepsOf(segments), r, coarse ? 3 : sides)
  const len = curve.getLength()
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.2, uv.getX(i) * len)
  return g
}

/** A flat ring round the upright axis. */
export function hoop(r: number, thick: number, sides = 5, round = 18): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, thick, coarse ? 3 : sides, sidesOf(round)).rotateX(Math.PI / 2)
}

/** A sheet from `at(s, t)`, s and t 0-1; `loose(s, t)` says how freely it moves in the wind. Texture in metres. */
export function sheet(ns: number, nt: number, at: (s: number, t: number) => V3, size: readonly [number, number], loose: (s: number, t: number) => number, shift = 0): THREE.BufferGeometry {
  nt = stepsOf(nt)
  if (ns > 6) ns = stepsOf(ns)
  const pos: number[] = [], uv: number[] = [], free: number[] = [], index: number[] = []
  for (let j = 0; j <= nt; j++) for (let i = 0; i <= ns; i++) {
    const s = i / ns, t = j / nt
    pos.push(...at(s, t))
    uv.push(s * size[0] + shift, t * size[1])
    free.push(loose(s, t))
  }
  for (let j = 0; j < nt; j++) for (let i = 0; i < ns; i++) {
    const a = j * (ns + 1) + i
    index.push(a, a + 1, a + ns + 2, a, a + ns + 2, a + ns + 1)
  }
  const g = make(pos, null, uv, index)
  g.setAttribute('aLoose', new THREE.Float32BufferAttribute(free, 1))
  return g
}

/** A line cast in metal: flat at the back (z 0), `depth` proud in front with sloping sides, mitred at its corners. */
export function relief(points: readonly (readonly [number, number])[], closed: boolean, width: number, depth: number): THREE.BufferGeometry {
  const n = points.length
  const pos: number[] = [], uv: number[] = [], index: number[] = []
  const section = [[-0.5, 0], [-0.28, 1], [0.28, 1], [0.5, 0]] as const
  const dir = (i: number, j: number): [number, number] => {
    const a = points[i], b = points[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  }
  const ring = (i: number): [number, number, number][] => {
    const before = closed || i > 0 ? dir((i + n - 1) % n, i) : dir(0, 1)
    const after = closed || i < n - 1 ? dir(i, (i + 1) % n) : before
    const mx = -(before[1] + after[1]), my = before[0] + after[0]
    const l = Math.hypot(mx, my) || 1
    const k = Math.min(1.9, 1 / Math.max(0.2, (mx / l) * -after[1] + (my / l) * after[0]))
    return section.map(([s, d]) => [points[i][0] + (mx / l) * s * width * k, points[i][1] + (my / l) * s * width * k, d * depth])
  }
  const rings = points.map((_, i) => ring(i))
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => {
    const at = pos.length / 3
    for (const p of [a, b, c, d]) { pos.push(...p); uv.push(p[0], p[1]) }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3)
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = rings[i], b = rings[(i + 1) % n]
    for (let k = 0; k < 3; k++) quad(a[k + 1], a[k], b[k], b[k + 1])
  }
  if (!closed) {
    quad(rings[0][0], rings[0][1], rings[0][2], rings[0][3])
    const e = rings[n - 1]
    quad(e[3], e[2], e[1], e[0])
  }
  return make(pos, null, uv, index)
}

// ---- colour ----

const color = new THREE.Color()
/** 0xrrggbb as seen, a little lighter or darker by `k`, as the vertices hold it. */
export function tone(hex: number, k = 1): V3 {
  color.setHex(hex)
  return [color.r * k, color.g * k, color.b * k]
}

function paint(g: THREE.BufferGeometry, c: V3): THREE.BufferGeometry {
  const n = g.getAttribute('position').count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set(c, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

export type Part = readonly [mat: MatId, geometry: THREE.BufferGeometry, color: V3]

/** Everything of the court that stands still, by material. Coordinates are those of `at`, which `within` moves. */
export class Builder {
  readonly rng: Rng
  readonly props = new Map<string, { parts: Part[]; at: THREE.Matrix4[]; tint: V3[] }>()
  private readonly parts = new Map<MatId, THREE.BufferGeometry[]>()
  private at = new THREE.Matrix4()

  constructor(seed: number, low = false) {
    this.rng = makeRng(seed)
    coarse = low
  }

  /** Between `a` and `b`. */
  between(a: number, b: number): number {
    return a + (b - a) * this.rng()
  }

  within(m: THREE.Matrix4, build: () => void): void {
    const was = this.at
    this.at = was.clone().multiply(m)
    build()
    this.at = was
  }

  /** One more piece; no two of a kind have quite the same tone. */
  add(mat: MatId, g: THREE.BufferGeometry, hex: number, m?: THREE.Matrix4, vary = 0.08): void {
    paint(g, tone(hex, 1 + (this.rng() * 2 - 1) * vary))
    if (m) g.applyMatrix4(m)
    g.applyMatrix4(this.at)
    if (mat === 'banner' && !g.hasAttribute('aLoose')) {
      g.setAttribute('aLoose', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1))
    }
    const list = this.parts.get(mat)
    if (list) list.push(g)
    else this.parts.set(mat, [g])
  }

  /** A beam or board in the usual worn wood, by its middle. */
  beam(w: number, h: number, d: number, hex: number, x: number, y: number, z: number, turn?: THREE.Euler, mat: MatId = 'wood', bevel?: number): void {
    this.add(mat, block(w, h, d, { rng: this.rng, bevel }), hex, pose(x, y, z, turn))
  }

  /** One of many: `parts` is asked for the first time only. */
  prop(name: string, parts: () => Part[], m: THREE.Matrix4, tint: V3 = [1, 1, 1]): void {
    let p = this.props.get(name)
    if (!p) this.props.set(name, (p = { parts: parts(), at: [], tint: [] }))
    p.at.push(this.at.clone().multiply(m))
    p.tint.push(tint)
  }

  /** One geometry a material. Darker near the ground, where dirt gathers and little sky reaches. */
  merged(): Map<MatId, THREE.BufferGeometry> {
    const out = new Map<MatId, THREE.BufferGeometry>()
    for (const [mat, list] of this.parts) {
      const g = mergeGeometries(list)
      for (const x of list) x.dispose()
      if (!g) throw new Error(`war room: ${mat} would not merge`)
      if (mat !== 'glow' && mat !== 'gem') {
        const p = g.getAttribute('position'), c = g.getAttribute('color') as THREE.BufferAttribute
        for (let i = 0; i < p.count; i++) {
          const k = 0.66 + 0.34 * Math.min(1, Math.max(0, p.getY(i) / 0.55))
          c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
        }
      }
      out.set(mat, g)
    }
    this.parts.clear()
    return out
  }
}

const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
export function pose(x: number, y: number, z: number, turn?: THREE.Euler, scale?: number): THREE.Matrix4 {
  const s = scale === undefined ? one : new THREE.Vector3(scale, scale, scale)
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), turn ? q.setFromEuler(turn) : q.identity(), s)
}
export const turn = (x: number, y = 0, z = 0): THREE.Euler => new THREE.Euler(x, y, z)

/** A part of a prop, painted, for `Builder.prop`. */
export const part = (mat: MatId, g: THREE.BufferGeometry, hex: number, m?: THREE.Matrix4): Part => {
  if (m) g.applyMatrix4(m)
  return [mat, paint(g, tone(hex)), tone(hex)]
}

/** A prop's parts as one geometry a material. */
export function mergedParts(parts: readonly Part[]): Map<MatId, THREE.BufferGeometry> {
  const by = new Map<MatId, THREE.BufferGeometry[]>()
  for (const [mat, g] of parts) by.set(mat, [...(by.get(mat) ?? []), g])
  const out = new Map<MatId, THREE.BufferGeometry>()
  for (const [mat, list] of by) {
    const g = mergeGeometries(list)
    for (const x of list) x.dispose()
    if (!g) throw new Error(`war room: a prop's ${mat} would not merge`)
    out.set(mat, g)
  }
  return out
}
