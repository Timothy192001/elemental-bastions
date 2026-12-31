// The lashing's one geometry: every cord of a junction swept as a round tube round its centre line (rules.ts), with what
// the straw shader needs (material.ts). Built once per quality tier and shared by all 20 instances.
//
// Each ring of a cord is framed by the post: its first direction is straight out from the post's axis (squared to the
// cord), so a loop round the post closes on itself with no twist left over and no seam in its strands. Attributes:
// - uv: (metres along / the strand's lay, the way round the cord 0..1): the shader twists three strands out of it
// - aRing: the angle round the post of the ring's centre (the shader fits it to the post's seven flats per instance)
// - aTail: which junction's tail this is, or -1 for the cords every junction has (the shader keeps only its own tail)
// - color: the straw's own shade: pressed against the wood and under a crossing it is in shadow, a little paler on top
import * as THREE from 'three'
import { CORD, DETAIL, TAIL, layFor, pointsFor, crossLoop, wrapRadius, tailLooks, tailPath, turn, turnHeights, type CordPoint, type Seat, type TailLook, type Tier } from './rules.ts'

/** The straw (linear colour; the great rope is 0xc9b27a): a touch more golden and fresher. */
export const STRAW = 0xcfb67c
/** The cut end of a tail: the pale inside of the straw. */
export const CUT = 0xe3cf98

/** The parts of one junction's lashing, in the order they are laid in the geometry. */
export interface Built {
  geometry: THREE.BufferGeometry
  /** each part's first vertex and vertex count: 'cross+', 'cross-', 'turn0', 'turn1', then 'tail0'.. */
  parts: { name: string; from: number; count: number }[]
  /** the centre lines as laid (before the per-instance fit to the post's flats), for the tests and the README's numbers */
  lines: { name: string; points: CordPoint[]; radius: number[]; closed: boolean }[]
  turns: [number, number]
  tails: TailLook[]
  triangles: number
}

class Buffers {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly uv: number[] = []
  readonly col: number[] = []
  readonly ring: number[] = []
  readonly tail: number[] = []
  readonly idx: number[] = []
  /** the first splayed radius of a cut end's ring (its seam vertex repeats it) */
  ringRadius = 0
  get count(): number {
    return this.ring.length
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: THREE.Color, k: number, a: number, tail: number): void {
    this.pos.push(x, y, z)
    this.nor.push(nx, ny, nz)
    this.uv.push(u, v)
    this.col.push(c.r * k, c.g * k, c.b * k)
    this.ring.push(a)
    this.tail.push(tail)
  }
}

/** How dark a vertex of a cord is: `cosOut` is how much its normal faces away from the post (−1: against the wood). */
export type Shade = (i: number, cosOut: number, ny: number) => number

/** A small smooth rise and fall along a cord (sun-bleached and weathered patches), the same each time for a seed. */
function patches(seed: number): (s: number) => number {
  const p1 = seed * 1.37
  const p2 = seed * 2.71
  return (s) => 0.95 + 0.035 * Math.sin(s * 23 + p1) + 0.025 * Math.sin(s * 57 + p2)
}

/**
 * Sweep one cord round its centre line into `b`. A closed cord gets one more ring at its end, where it started, so the
 * strands run on unbroken; an open one gets a cap at each end (the tail's root, hidden under the turns, and its cut end).
 */
function sweep(b: Buffers, pts: readonly CordPoint[], radius: readonly number[], closed: boolean, around: number, lay: number, tail: number, shade: Shade, seed: number, fray: () => number): void {
  const n = pts.length
  const rings = closed ? n + 1 : n
  const base = b.count
  const straw = new THREE.Color(STRAW)
  const along = patches(seed)
  const t = new THREE.Vector3()
  const out = new THREE.Vector3()
  const nn = new THREE.Vector3()
  const bb = new THREE.Vector3()
  const firstT = new THREE.Vector3()
  let s = 0
  for (let i = 0; i < rings; i++) {
    const at = i % n
    const c = pts[at]
    if (i > 0) {
      const q = pts[(i - 1) % n]
      const dx = c.x - q.x
      const dy = c.y - q.y
      const dz = c.z - q.z
      s += Math.sqrt(dx * dx + dy * dy + dz * dz)
    }
    // the tangent: across the neighbours (wrapping round a closed cord)
    const prev = closed ? pts[(at - 1 + n) % n] : pts[Math.max(0, at - 1)]
    const next = closed ? pts[(at + 1) % n] : pts[Math.min(n - 1, at + 1)]
    t.set(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize()
    if (i === 0) firstT.copy(t)
    out.set(Math.sin(c.a), 0, Math.cos(c.a))
    nn.copy(out).addScaledVector(t, -out.dot(t)).normalize()
    bb.crossVectors(t, nn)
    const end = !closed && i === rings - 1
    for (let j = 0; j <= around; j++) {
      const f = (j / around) * Math.PI * 2
      const cf = Math.cos(f)
      const sf = Math.sin(f)
      const nx = nn.x * cf + bb.x * sf
      const ny = nn.y * cf + bb.y * sf
      const nz = nn.z * cf + bb.z * sf
      // (the seam's vertex is the first one again, so the cut end's splay closes)
      const r = radius[at] * (end && j < around ? fray() : 1)
      const rr = end && j === around ? b.ringRadius : r
      if (end && j === 0) b.ringRadius = r
      const cosOut = nx * out.x + nz * out.z
      const k = shade(at, cosOut, ny) * along(s)
      b.vertex(c.x + nx * rr, c.y + ny * rr, c.z + nz * rr, nx, ny, nz, s / lay, j / around, straw, k, c.a, tail)
    }
    if (i > 0) {
      const r0 = base + (i - 1) * (around + 1)
      const r1 = r0 + around + 1
      for (let j = 0; j < around; j++) b.idx.push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1)
    }
  }
  if (closed) return
  // the root (under the turns, never seen, but closed all the same) and the cut end
  cap(b, base, around, pts[0], firstT, -1, radius[0], tail, straw)
  cap(b, base + (rings - 1) * (around + 1), around, pts[n - 1], t, 1, radius[n - 1], tail, new THREE.Color(CUT))
}

/** Close an open cord's end: a fan from its last ring to a point a little past it (a cut, slightly domed straw end). */
function cap(b: Buffers, ringStart: number, around: number, c: CordPoint, t: THREE.Vector3, dir: 1 | -1, r: number, tail: number, color: THREE.Color): void {
  const first = b.count
  // a ring of its own (so the end is shaded as an end, not as the side of the cord), then the tip
  for (let j = 0; j <= around; j++) {
    const i = (ringStart + j) * 3
    const nx = b.nor[i] * 0.35 + t.x * dir
    const ny = b.nor[i + 1] * 0.35 + t.y * dir
    const nz = b.nor[i + 2] * 0.35 + t.z * dir
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz)
    b.vertex(b.pos[i], b.pos[i + 1], b.pos[i + 2], nx / l, ny / l, nz / l, b.uv[(ringStart + j) * 2], j / around, color, 0.92, c.a, tail)
  }
  const tip = b.count
  b.vertex(c.x + t.x * dir * r * 0.3, c.y + t.y * dir * r * 0.3, c.z + t.z * dir * r * 0.3, t.x * dir, t.y * dir, t.z * dir, b.uv[ringStart * 2], 0.5, color, 1, c.a, tail)
  for (let j = 0; j < around; j++) {
    if (dir === 1) b.idx.push(first + j, first + j + 1, tip)
    else b.idx.push(first + j + 1, first + j, tip)
  }
}

const crossShade = (k: 1 | -1, pts: readonly CordPoint[], r0: number): Shade => {
  // under the other cord at the crossing on the face it does not lie over
  const under = k === 1 ? Math.PI : 0
  return (i, cosOut, ny) => {
    const d = pts[i].a - under
    const g = r0 * Math.atan2(Math.sin(d), Math.cos(d))
    const hidden = 1 - 0.38 * Math.exp(-(g * g) / (CORD.riseBand * CORD.riseBand))
    return contact(cosOut, ny) * hidden
  }
}

/** Against the wood a cord is in its own shadow; its top catches a little more sky. */
function contact(cosOut: number, ny: number): number {
  const o = Math.min(1, Math.max(0, (cosOut + 0.75) / 1.5))
  return (0.5 + 0.5 * o * o * (3 - 2 * o)) * (1 + 0.06 * Math.max(0, ny))
}

/** Build the lashing every junction shares, on a tier: two crossed loops, two turns, and every junction's own tail. */
export function buildLashing(seat: Seat, tails: number, tier: Tier): Built {
  const d = DETAIL[tier]
  const b = new Buffers()
  const parts: Built['parts'] = []
  const lines: Built['lines'] = []
  const length = (pts: readonly CordPoint[], closed: boolean): number => {
    let l = 0
    for (let i = closed ? 0 : 1; i < pts.length; i++) {
      const p = pts[i]
      const q = pts[(i - 1 + pts.length) % pts.length]
      const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z
      l += Math.sqrt(dx * dx + dy * dy + dz * dz)
    }
    return l
  }
  const add = (name: string, pts: CordPoint[], radius: number[], closed: boolean, lay: number, tail: number, shade: Shade, seed: number, fray: () => number = () => 1): void => {
    const from = b.count
    sweep(b, pts, radius, closed, d.around, lay, tail, shade, seed, fray)
    parts.push({ name, from, count: b.count - from })
    lines.push({ name, points: pts, radius, closed })
  }
  // (a loop's own first guess at its length, then the points it needs on this tier)
  const r0 = wrapRadius(seat.c)
  for (const k of [1, -1] as const) {
    const guess = crossLoop(k, seat, 64)
    const n = pointsFor(length(guess, true), tier)
    const pts = crossLoop(k, seat, n)
    add(k === 1 ? 'cross+' : 'cross-', pts, pts.map(() => CORD.r), true, layFor(length(pts, true)), -1, crossShade(k, pts, r0), k === 1 ? 3 : 5)
  }
  const turns = turnHeights(seat)
  turns.forEach((h, j) => {
    const n = pointsFor(Math.PI * 2 * r0, tier)
    const pts = turn(h, n)
    // the two turns shade each other where they touch
    const shade: Shade = (_i, cosOut, ny) => contact(cosOut, ny) * (1 - 0.3 * Math.max(0, j === 0 ? -ny : ny))
    add(`turn${j}`, pts, pts.map(() => CORD.r), true, layFor(length(pts, true)), -1, shade, 7 + j)
  })
  const looks = tailLooks(tails)
  looks.forEach((look, i) => {
    const pts = tailPath(look, turns, d.tailRings)
    // the cut end splays a little: each vertex of the last ring its own length (seeded through the junction's index)
    let f = i * 7919 + 13
    const fray = (): number => {
      f = (f * 16807) % 2147483647
      return 0.88 + 0.24 * (f / 2147483647)
    }
    add(`tail${i}`, pts, pts.map((p) => p.r), false, CORD.lay * (TAIL.r / CORD.r), i, (_i, cosOut, ny) => contact(cosOut, ny) * 0.97, 11 + i, fray)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3))
  g.setAttribute('aRing', new THREE.Float32BufferAttribute(b.ring, 1))
  g.setAttribute('aTail', new THREE.Float32BufferAttribute(b.tail, 1))
  g.setIndex(b.idx)
  g.computeBoundingSphere()
  return { geometry: g, parts, lines, turns, tails: looks, triangles: b.idx.length / 3 }
}
