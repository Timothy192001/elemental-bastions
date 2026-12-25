// The ways a hero's face can move, worked out once from the drawn head itself (character-forge's fighters, after
// src/game/hero-face.ts has sculpted them). Those heads have no bones or morph targets for a face, and four or five
// different sets of proportions: so the opening of each eye and the line of the mouth are measured, never assumed.
//
// Each channel is a sparse list of offsets (places and normals), added up on the processor onto a copy of the vertices
// that belongs to one hero. Nothing here touches a bone, a material or a shader. Pure: no page, no renderer.
import type * as THREE from 'three'

/** `lid` 0..1: open to shut. `yaw`, `pitch`: the eyes' turn (radians, + to their left, + up). The rest 0..1. */
export const CHANNELS = ['lid', 'lower', 'knit', 'inner', 'smileL', 'smileR', 'press', 'jaw', 'stretch', 'yaw', 'pitch'] as const
export type Channel = (typeof CHANNELS)[number]
export type Weights = Record<Channel, number>
export const restWeights = (): Weights => Object.fromEntries(CHANNELS.map((c) => [c, 0])) as Weights

export type FacePart = 'Skin' | 'Eyes' | 'Brows' | 'Lashes'
const FACE_PARTS: readonly string[] = ['Skin', 'Eyes', 'Brows', 'Lashes'] satisfies FacePart[]

/** One mesh of a body: its vertices, its triangles and which part each vertex is of (`geometry.userData.parts`). */
export interface FaceSource {
  position: ArrayLike<number>
  index: ArrayLike<number>
  part(i: number): string
  has(part: FacePart): boolean
}

export interface Morph {
  verts: Uint32Array
  move: Float32Array
  turn: Float32Array
  /** of the lids' skin (0..1 a vertex): how much of the shadow baked under the brow it leaves behind when it comes out */
  light: Float32Array | null
}
export type Morphs = Partial<Record<Channel, Morph>>

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))
const smooth = (v: number, a: number, b: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const bell = (d: number, w: number): number => Math.exp(-((d / w) ** 2))

// All below in millimetres from the midline and the line of the eyes, +Z forward (as hero-face.ts has it).
const CELL = 0.5
const WIDE = 26
const TALL = 14
const COLS = (2 * WIDE) / CELL
const ROWS = (2 * TALL) / CELL

/** The opening of one eye as it is seen from the front, column by column. */
export interface Opening {
  /** the eyeball's middle */
  x: number
  y: number
  z: number
  r: number
  /** the upper and the lower edge (y), and how far forward the skin is there (z); equal where the eye is shut */
  up: Float32Array
  lo: Float32Array
  upZ: Float32Array
  loZ: Float32Array
}

export interface FaceMarks {
  /** the line of the eyes in the mesh's own space (m) */
  eye: number
  eyes: readonly [Opening, Opening]
  /** where the lips meet */
  mouth: number
}

/** The nearest of some triangles in each cell of a grid round (cx, cy), as seen from the front. */
function depths(tris: readonly number[][], cx: number, cy: number): Float32Array {
  const out = new Float32Array(COLS * ROWS).fill(-Infinity)
  const x0 = cx - WIDE + CELL / 2
  const y0 = cy - TALL + CELL / 2
  for (const [ax, ay, az, bx, by, bz, qx, qy, qz] of tris) {
    const area = (bx - ax) * (qy - ay) - (qx - ax) * (by - ay)
    if (Math.abs(area) < 1e-6) continue
    const c0 = Math.max(0, Math.ceil((Math.min(ax, bx, qx) - x0) / CELL))
    const c1 = Math.min(COLS - 1, Math.floor((Math.max(ax, bx, qx) - x0) / CELL))
    const r0 = Math.max(0, Math.ceil((Math.min(ay, by, qy) - y0) / CELL))
    const r1 = Math.min(ROWS - 1, Math.floor((Math.max(ay, by, qy) - y0) / CELL))
    for (let r = r0; r <= r1; r++) {
      const y = y0 + r * CELL
      for (let c = c0; c <= c1; c++) {
        const x = x0 + c * CELL
        const u = ((x - ax) * (qy - ay) - (qx - ax) * (y - ay)) / area
        const v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
        const i = r * COLS + c
        out[i] = Math.max(out[i], az + u * (bz - az) + v * (qz - az))
      }
    }
  }
  return out
}

function soften(a: Float32Array): void {
  for (let pass = 0; pass < 3; pass++) {
    let was = a[0]
    for (let i = 1; i < a.length - 1; i++) {
      const now = a[i]
      a[i] = (was + 2 * now + a[i + 1]) / 4
      was = now
    }
  }
}

function opening(ball: Pick<Opening, 'x' | 'y' | 'z' | 'r'>, skin: Float32Array, eye: Float32Array): Opening | null {
  const at = (r: number): number => ball.y - TALL + (r + 0.5) * CELL
  const found: ([number, number] | null)[] = []
  for (let c = 0; c < COLS; c++) {
    let best: [number, number] | null = null
    for (let r = 0; r < ROWS; r++) {
      const from = r
      while (r < ROWS && eye[r * COLS + c] > skin[r * COLS + c]) r++
      if (r > from && (!best || r - from > best[1] - best[0])) best = [from, r]
    }
    found.push(best)
  }
  // the columns that hang together with the middle of the eye
  const mid = COLS / 2
  if (!found[mid]) return null
  let a = mid
  let b = mid
  while (a > 0 && found[a - 1]) a--
  while (b < COLS - 1 && found[b + 1]) b++
  if ((b - a) * CELL < 12) return null
  const o: Opening = { ...ball, up: new Float32Array(COLS), lo: new Float32Array(COLS), upZ: new Float32Array(COLS), loZ: new Float32Array(COLS) }
  const zAt = (r: number, c: number): number => {
    const z = skin[clamp(r, 0, ROWS - 1) * COLS + c]
    return Number.isFinite(z) ? z : ball.z + ball.r
  }
  for (let c = a; c <= b; c++) {
    const [r0, r1] = found[c]!
    o.lo[c] = at(r0) - CELL / 2
    o.up[c] = at(r1) - CELL / 2
    o.loZ[c] = zAt(r0 - 2, c)
    o.upZ[c] = zAt(r1 + 1, c)
  }
  for (const [end, step] of [[a, -1], [b, 1]] as const) {
    const y = (o.lo[end] + o.up[end]) / 2
    const z = (o.loZ[end] + o.upZ[end]) / 2
    for (let c = end + step; c >= 0 && c < COLS; c += step) {
      o.lo[c] = o.up[c] = y
      o.loZ[c] = o.upZ[c] = z
    }
  }
  // (softened, but never narrower than it is: the corners have to shut too)
  const seen = [o.up.slice(), o.lo.slice()]
  for (const k of [o.up, o.lo, o.upZ, o.loZ]) soften(k)
  for (let c = 0; c < COLS; c++) {
    o.up[c] = Math.max(o.up[c], seen[0][c])
    o.lo[c] = Math.min(o.lo[c], seen[1][c])
  }
  return o
}

const column = (o: Opening, a: Float32Array, x: number): number => {
  const c = clamp((x - o.x + WIDE) / CELL - 0.5, 0, COLS - 1)
  const i = Math.floor(c)
  return a[i] + (a[Math.min(COLS - 1, i + 1)] - a[i]) * (c - i)
}

/** Finds the eyes and the mouth; null when this is not a head of the kind this file knows. */
export function measureFace(sources: readonly FaceSource[]): FaceMarks | null {
  const balls: [number[], number[]] = [[], []]
  let low = Infinity
  let high = -Infinity
  for (const s of sources)
    for (let i = 0; i < s.position.length / 3; i++) {
      if (s.part(i) !== 'Eyes') continue
      const y = s.position[i * 3 + 1]
      low = Math.min(low, y)
      high = Math.max(high, y)
      balls[s.position[i * 3] < 0 ? 0 : 1].push(s.position[i * 3] * 1000, y * 1000, s.position[i * 3 + 2] * 1000)
    }
  if (Math.min(balls[0].length, balls[1].length) < 60) return null
  const eye = (low + high) / 2
  const fits = balls.map((b) => {
    const xs = b.filter((_, i) => i % 3 === 0)
    const ys = b.filter((_, i) => i % 3 === 1)
    const x = (Math.min(...xs) + Math.max(...xs)) / 2
    const y = (Math.min(...ys) + Math.max(...ys)) / 2
    // (only the front of an eyeball is there: r^2 = d^2 + (z - c)^2 is a straight line in z)
    const n = xs.length
    let sz = 0, sq = 0, szz = 0, szq = 0
    for (let i = 0; i < n; i++) {
      const z = b[i * 3 + 2]
      const q = (xs[i] - x) ** 2 + (ys[i] - y) ** 2 + z * z
      sz += z
      sq += q
      szz += z * z
      szq += z * q
    }
    const k = (n * szq - sz * sq) / (n * szz - sz * sz)
    const c = k / 2
    return { x, y: y - eye * 1000, z: c, r: Math.sqrt(Math.max(0, (sq - k * sz) / n + c * c)) }
  })
  if (fits.some((f) => !(f.r > 6 && f.r < 25 && Math.abs(f.x) > 15 && Math.abs(f.x) < 55))) return null

  const skin: number[][][] = [[], []]
  const ball: number[][][] = [[], []]
  const middle: [number, number][] = []
  for (const s of sources) {
    const p = s.position
    for (let t = 0; t + 2 < s.index.length; t += 3) {
      const part = s.part(s.index[t])
      if (part !== 'Skin' && part !== 'Eyes') continue
      const tri: number[] = []
      for (let k = 0; k < 3; k++) {
        const i = s.index[t + k] * 3
        tri.push(p[i] * 1000, (p[i + 1] - eye) * 1000, p[i + 2] * 1000)
      }
      if (tri[2] < 20 || Math.abs(tri[1]) > 45 || Math.abs(tri[0]) > 90) continue
      const side = tri[0] + tri[3] + tri[6] < 0 ? 0 : 1
      ;(part === 'Skin' ? skin : ball)[side].push(tri)
    }
    for (let i = 0; i < p.length / 3; i++) {
      const y = (p[i * 3 + 1] - eye) * 1000
      const z = p[i * 3 + 2] * 1000
      if (Math.abs(p[i * 3]) < 0.0035 && y < -56 && y > -88 && z > 50 && s.part(i) === 'Skin') middle.push([y, z])
    }
  }
  // the lips meet in the sharpest valley of the midline (the fold over the chin is a wider one)
  let mouth = 0
  let deepest = 2
  for (const [y, z] of middle) {
    if (y > -62 || y < -80) continue
    let over = -Infinity
    let under = -Infinity
    for (const [v, w] of middle) {
      if (v > y && v < y + 6) over = Math.max(over, w)
      if (v < y && v > y - 6) under = Math.max(under, w)
    }
    const deep = Math.min(over, under) - z
    if (deep <= deepest) continue
    deepest = deep
    mouth = y
  }
  if (!mouth) return null
  const eyes = fits.map((f, i) => opening(f, depths(skin[i], f.x, f.y), depths(ball[i], f.x, f.y)))
  return eyes[0] && eyes[1] ? { eye, eyes: [eyes[0], eyes[1]], mouth } : null
}

/** How far a point of the face goes when a channel is all the way on (mm; for the eyes' turn: per radian); `out[3]`: see `Morph.light`. */
export function displace(m: FaceMarks, channel: Channel, part: FacePart, x: number, y: number, z: number, out: number[]): void {
  out[0] = out[1] = out[2] = out[3] = 0
  const side = x < 0 ? 0 : 1
  const s = side ? 1 : -1
  const o = m.eyes[side]
  if (channel === 'yaw' || channel === 'pitch') {
    if (part !== 'Eyes') return
    if (channel === 'yaw') {
      out[0] = z - o.z
      out[2] = o.x - x
    } else {
      out[1] = z - o.z
      out[2] = o.y - y
    }
    return
  }
  if (part === 'Eyes') {
    // (a shut eye gives way a little, so that the few triangles of a lid can lie over it)
    if (channel === 'lid') out[2] = -2.4
    return
  }
  if (z < 20) return
  const ax = Math.abs(x)
  const front = smooth(z, 20, 60)
  const spot = (cx: number, cy: number, w: number, h: number): number => bell(ax - cx, w) * bell(y - cy, h)

  if (channel === 'lid' || channel === 'lower') {
    if (part === 'Brows' || Math.abs(x - o.x) > WIDE) return
    const up = column(o, o.up, x)
    const lo = column(o, o.lo, x)
    const gap = up - lo
    if (gap < 0.01) return
    const back = column(o, o.loZ, x) - column(o, o.upZ, x)
    if (y > (up + lo) / 2) {
      if (channel === 'lower') return
      // the edge comes down to just above the lower lid, the skin up to the fold is drawn after it over the eyeball
      const over = y - up
      const w = part === 'Lashes' ? 1 : 1 - smooth(over, 1, 8)
      out[1] = -(gap * 0.9 + 1.2 * smooth(gap, 0, 1.2)) * w - (part === 'Lashes' ? 1.45 * Math.max(0, over) : 0)
      out[2] = back * 0.9 * w + 1.3 * 4 * w * (1 - w) * smooth(gap, 0, 4)
      // (the skin above it is drawn out too, and shows what was folded away)
      out[3] = part === 'Skin' ? (1 - smooth(over, 3, 9)) * smooth(gap, 0, 3) : 0
    } else {
      const w = part === 'Lashes' ? 1 : 1 - smooth(lo - y, 1, 9)
      out[1] = gap * (channel === 'lid' ? 0.1 : 0.27) * w
      if (channel === 'lower') out[2] = 0.5 * w * smooth(gap, 0, 4)
    }
    return
  }
  if (part === 'Lashes') return
  // the lids and what is behind them stay with the eye; the brows' hairs move whole
  const above = part === 'Brows' ? 1 : smooth(y, 5, 12)
  const { mouth } = m
  switch (channel) {
    case 'knit': {
      const inner = spot(15, 17, 13, 10)
      out[0] = -s * (2.2 * inner + 0.7 * spot(30, 19, 12, 9)) * above * smooth(ax, 0, 8)
      out[1] = -(3.7 * inner + 1.3 * spot(38, 18, 14, 9)) * above
      out[2] = 1.1 * spot(9, 18, 7, 9) * above
      break
    }
    case 'inner':
      out[1] = (2.4 * spot(12, 18, 11, 11) - 0.8 * spot(46, 16, 11, 9)) * above
      break
    case 'smileL':
    case 'smileR': {
      // (their left is +X)
      const k = channel === 'smileL' ? smooth(x, -5, 13) : smooth(-x, -5, 13)
      const corner = spot(25, mouth, 13, 10)
      const cheek = spot(42, mouth + 28, 15, 15)
      out[0] = s * (2.3 * corner + 0.4 * cheek) * k * front
      out[1] = (3.7 * corner + 1.4 * cheek) * k * front
      out[2] = (1.3 * cheek - 0.9 * corner) * k * front
      break
    }
    case 'press': {
      const d = y - mouth
      const lips = bell(ax, 24) * bell(d, 9) * front
      out[1] = -clamp(d, -8, 8) * 0.13 * lips
      out[2] = -0.9 * lips
      break
    }
    case 'jaw':
      // the muscle at the corner of the jaw, and the chin a little up and forward
      out[0] = s * 1.3 * spot(55, mouth - 2, 13, 17)
      out[2] = 0.6 * spot(0, mouth - 28, 20, 13) * front
      out[1] = 0.5 * spot(0, mouth - 28, 20, 13) * front
      break
    case 'stretch': {
      const corner = spot(26, mouth - 1, 12, 9)
      out[0] = s * 2.1 * corner * front
      out[1] = (-1.1 * corner + 1.1 * spot(38, -22, 17, 11)) * front
      out[2] = -0.8 * corner * front
      break
    }
  }
}

/** Every vertex's normal from the triangles round it; vertices in one place (the seams of the picture) share theirs. */
function normals(at: Float32Array, index: ArrayLike<number>, weld: Uint32Array, near: Uint8Array): Float32Array {
  const n = new Float32Array(at.length)
  for (let t = 0; t + 2 < index.length; t += 3) {
    if (!near[weld[index[t]]] && !near[weld[index[t + 1]]] && !near[weld[index[t + 2]]]) continue
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
    const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2]
    const vx = at[c] - at[a], vy = at[c + 1] - at[a + 1], vz = at[c + 2] - at[a + 2]
    for (let k = 0; k < 3; k++) {
      const w = weld[index[t + k]] * 3
      n[w] += uy * vz - uz * vy
      n[w + 1] += uz * vx - ux * vz
      n[w + 2] += ux * vy - uy * vx
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] /= l
    n[i + 1] /= l
    n[i + 2] /= l
  }
  return n
}

const LEAST = 0.02

/** The offsets of one mesh for every channel that moves something of it (metres). */
export function buildMorphs(m: FaceMarks, s: FaceSource): Morphs {
  const p = Float32Array.from(s.position)
  const count = p.length / 3
  const spots = new Map<string, number>()
  const weld = Uint32Array.from({ length: count }, (_, i) => {
    const key = `${s.part(i)} ${Math.round(p[i * 3] * 1e5)} ${Math.round(p[i * 3 + 1] * 1e5)} ${Math.round(p[i * 3 + 2] * 1e5)}`
    const have = spots.get(key)
    if (have === undefined) spots.set(key, i)
    return have ?? i
  })
  const face: number[] = []
  for (let i = 0; i < count; i++) {
    const y = (p[i * 3 + 1] - m.eye) * 1000
    if (y > -125 && y < 60 && Math.abs(p[i * 3]) < 0.1 && FACE_PARTS.includes(s.part(i))) face.push(i)
  }
  const out: Morphs = {}
  const d = [0, 0, 0, 0]
  for (const channel of CHANNELS) {
    const moved = p.slice()
    const near = new Uint8Array(count)
    const lit = new Float32Array(count)
    let any = false
    for (const i of face) {
      displace(m, channel, s.part(i) as FacePart, p[i * 3] * 1000, (p[i * 3 + 1] - m.eye) * 1000, p[i * 3 + 2] * 1000, d)
      if (Math.hypot(d[0], d[1], d[2]) < LEAST) continue
      any = true
      near[weld[i]] = 1
      lit[i] = d[3]
      for (let k = 0; k < 3; k++) moved[i * 3 + k] += d[k] / 1000
    }
    if (!any) continue
    const was = normals(p, s.index, weld, near)
    const now = normals(moved, s.index, weld, near)
    const verts: number[] = []
    const move: number[] = []
    const turn: number[] = []
    for (const i of face) {
      const w = weld[i] * 3
      // (hair cards are lit by their own normals, not by their flat shape; an eyeball turned by a radian is no small turn)
      const skin = s.part(i) === 'Skin'
      const n = [0, 1, 2].map((k) => (skin ? now[w + k] - was[w + k] : 0))
      if (!near[weld[i]] && Math.hypot(n[0], n[1], n[2]) < 0.01) continue
      verts.push(i)
      for (let k = 0; k < 3; k++) {
        move.push(moved[i * 3 + k] - p[i * 3 + k])
        turn.push(n[k])
      }
    }
    out[channel] = { verts: Uint32Array.from(verts), move: Float32Array.from(move), turn: Float32Array.from(turn), light: channel === 'lid' && lit.some((v) => v > 0) ? Float32Array.from(verts, (i) => lit[i]) : null }
  }
  return out
}

/** `base` + the channels at their weights, written over `to` (both attributes' plain arrays). Allocates nothing. */
export function applyMorphs(morphs: Morphs, w: Readonly<Weights>, base: Float32Array, baseN: Float32Array, to: Float32Array, toN: Float32Array): void {
  for (const c of CHANNELS) {
    const m = morphs[c]
    if (!m) continue
    for (let j = 0; j < m.verts.length; j++) {
      const i = m.verts[j] * 3
      for (let k = 0; k < 3; k++) {
        to[i + k] = base[i + k]
        toN[i + k] = baseN[i + k]
      }
    }
  }
  for (const c of CHANNELS) {
    const m = morphs[c]
    const k = w[c]
    if (!m || k === 0) continue
    for (let j = 0; j < m.verts.length; j++) {
      const i = m.verts[j] * 3
      const a = j * 3
      to[i] += m.move[a] * k
      to[i + 1] += m.move[a + 1] * k
      to[i + 2] += m.move[a + 2] * k
      toN[i] += m.turn[a] * k
      toN[i + 1] += m.turn[a + 1] * k
      toN[i + 2] += m.turn[a + 2] * k
    }
  }
}

/** A geometry as this file reads one; null when nothing of a face is in it. `parts`: `BodyParts` of body-parts.ts; `index`: the triangles of full detail. */
export function sourceOf(g: THREE.BufferGeometry, parts: unknown, index = g.index): FaceSource | null {
  const p = parts as { names: readonly string[]; of: ArrayLike<number> } | undefined
  const position = g.getAttribute('position')
  if (!p || !index || !position || p.of.length !== position.count || !p.names) return null
  const there = new Set<string>()
  const at = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    at[i * 3] = position.getX(i)
    at[i * 3 + 1] = position.getY(i)
    at[i * 3 + 2] = position.getZ(i)
    there.add(p.names[p.of[i]])
  }
  if (!FACE_PARTS.some((n) => there.has(n))) return null
  return { position: at, index: index.array, part: (i) => p.names[p.of[i]], has: (n) => there.has(n) }
}
