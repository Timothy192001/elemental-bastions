// The ruined arcade round an arena, as geometry: runs of bays on stepped footings (piers with pilasters, round arches of
// voussoirs with a keystone, an entablature with a carved frieze and a dentilled cornice, an upper storey of windows, a
// crenellated parapet), fallen lower towards each run's broken ends; monumental fluted pillars at the ends; rubble below.
// Cut into sectors round the middle, so what is behind the camera is not drawn. Pure but for Three's buffers.
import type * as THREE from 'three'
import { Frame, KIND, Mason, type Rgb } from './mason.ts'
import { BAY, bayLevels, layRuns, rng, type Circle, type Opening, type Ring, type Stands, type Tier } from './rules.ts'

/** How finely each tier builds. */
export const DETAIL: Readonly<Record<Tier, { arch: number; window: number; round: number; flutes: number; back: boolean; voussoirs: boolean; rubble: number }>> = {
  low: { arch: 6, window: 4, round: 12, flutes: 0, back: false, voussoirs: false, rubble: 4 },
  medium: { arch: 9, window: 6, round: 20, flutes: 16, back: true, voussoirs: true, rubble: 7 },
  high: { arch: 12, window: 8, round: 32, flutes: 20, back: true, voussoirs: true, rubble: 11 },
}

/** Sectors round the middle, each its own mesh. */
export const SECTORS = 6

export interface Ground {
  heightAt(x: number, z: number): number
}

export interface Built {
  /** one geometry a sector (null where nothing stands) */
  readonly sectors: (THREE.BufferGeometry | null)[]
  readonly triangles: number
  /** every pillar's foot and every bay's two ends (for the tests: where it stands) */
  readonly spots: { x: number; z: number; r: number }[]
}

const mul = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]

export function buildArcade(ring: Ring, open: readonly Opening[], taken: readonly Circle[], ground: Ground, tier: Tier): Built {
  const d = DETAIL[tier]
  const runs = layRuns(ring, open, taken)
  const masons: Mason[] = []
  for (let s = 0; s < SECTORS; s++) masons.push(new Mason(rng(ring.seed + 17 * s)))
  const sectorOf = (a: number): number => {
    const t = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    return Math.min(SECTORS - 1, Math.floor((t / (Math.PI * 2)) * SECTORS))
  }
  const k = ring.scale
  const R = ring.r
  const wide = BAY.wide * k
  const n = Math.floor((Math.PI * 2 * R) / wide)
  const step = (Math.PI * 2) / n
  const spots: { x: number; z: number; r: number }[] = []
  const wall = ring.stone.wall
  const dressed = ring.stone.dressed
  const rnd = rng(ring.seed * 3 + 1)
  for (const run of runs) {
    // one floor for the whole run, on its highest ground along its line and on the court's side (piers over a dip stand
    // on a taller footing); ground rising behind it, towards the rim, buries the back of its footing instead
    let top = -Infinity
    let low = Infinity
    for (let i = 0; i <= run.bays; i++) {
      const a = run.from + i * step
      for (let o = 0; o < 3; o++) {
        const off = o === 0 ? -1.4 : o === 1 ? 0 : 1.4
        const h = ground.heightAt(Math.sin(a) * (R + off * k), Math.cos(a) * (R + off * k))
        if (o < 2) top = Math.max(top, h)
        low = Math.min(low, h)
      }
    }
    const floor = top + 0.32 * k
    const foot = low - BAY.under * k
    for (let i = 0; i < run.bays; i++) {
      const a0 = run.from + i * step
      const a1 = a0 + step
      const m = masons[sectorOf((a0 + a1) / 2)]
      const x0 = Math.sin(a0) * R
      const z0 = Math.cos(a0) * R
      const x1 = Math.sin(a1) * R
      const z1 = Math.cos(a1) * R
      const L = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0))
      const f = new Frame((x0 + x1) / 2, floor, (z0 + z1) / 2, (x1 - x0) / L, (z1 - z0) / L)
      const prev: Stands | -1 = i > 0 ? run.stands[i - 1] : -1
      const next: Stands | -1 = i + 1 < run.bays ? run.stands[i + 1] : -1
      bay(m, f, L, k, run.stands[i], prev, next, floor - foot, wall, dressed, d, rnd, ground)
      spots.push({ x: x0, z: z0, r: BAY.deep * k }, { x: x1, z: z1, r: BAY.deep * k })
    }
    // a monumental pillar at each end of the run, just beyond its last pier, and some before the piers of a long run
    const beyond = ((BAY.pier * 0.5 + 2.1) * k) / R
    const places: { a: number; inside: boolean }[] = [{ a: run.from - beyond, inside: false }, { a: run.from + run.bays * step + beyond, inside: false }]
    if (run.bays >= 9) for (let p = 1; p <= ring.pillars; p++) places.push({ a: run.from + Math.round((p * run.bays) / (ring.pillars + 1)) * step, inside: true })
    for (const { a, inside } of places) {
      const r = inside ? R - (BAY.deep * 0.5 + 2.4) * k : R
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      if (!inside && open.some((o) => Math.abs(Math.atan2(Math.sin(a - o.a), Math.cos(a - o.a))) < o.half * 0.55)) continue
      const g = ground.heightAt(x, z)
      pillar(masons[sectorOf(a)], x, g, z, a, k * (inside ? 0.82 : 1), dressed, wall, d, rnd, inside ? 1 : rnd() < 0.28 ? 0.45 + rnd() * 0.25 : 1)
      spots.push({ x, z, r: 1.3 * k })
    }
  }
  let triangles = 0
  const sectors = masons.map((m) => {
    triangles += m.triangles
    return m.triangles ? m.done() : null
  })
  return { sectors, triangles, spots }
}

/**
 * One bay: `L` long in its frame, its floor at y = 0 and its footing `deep` below that. `prev` / `next`: how much of the
 * bays on either side stands (-1: none, the run ends there), so that a face is closed where a neighbour is lower.
 */
function bay(m: Mason, f: Frame, L: number, k: number, stands: Stands, prev: Stands | -1, next: Stands | -1, deep: number, wall: Rgb, dressed: Rgb, d: (typeof DETAIL)[Tier], rnd: () => number, ground: Ground): void {
  const lv = bayLevels(k)
  const D = BAY.deep * k
  const P = BAY.pier * k
  const h = L / 2 + 0.03 * k // (a hair long: the joint at the ring's turn is closed)
  const half = L / 2 - P / 2 // the arch's span
  const w0 = -D / 2
  const w1 = D / 2
  const crown = lv.spring + half
  const E = crown + 0.78 * k
  const F = E + BAY.architrave * k
  const C = F + BAY.frieze * k
  const lower = C + BAY.cornice * k
  const upper = lower + BAY.upper * k
  const par = upper + BAY.course * k
  // the footing: a battered plinth down into the ground and two steps on the court's side
  m.box(f, -h, h, w0 - 0.62 * k, w1 + 0.3 * k, -deep, -0.3 * k, mul(wall, 0.86), KIND.wall, { foot: 0.55, skip: 'left right' })
  m.box(f, -h, h, w0 - 0.31 * k, w1 + 0.15 * k, -0.3 * k, 0, mul(dressed, 0.95), KIND.dressed, { foot: 0.7, skip: 'left right' })
  if (prev < 0) m.box(f, -h, -h + 0.01, w0 - 0.62 * k, w1 + 0.3 * k, -deep, 0, wall, KIND.wall, { skip: 'front back top right' })
  if (next < 0) m.box(f, h - 0.01, h, w0 - 0.62 * k, w1 + 0.3 * k, -deep, 0, wall, KIND.wall, { skip: 'front back top left' })

  if (stands === 0) {
    // stumps of its two piers, broken off at a slant, and what fell
    for (const side of [-1, 1]) {
      const tall = (0.9 + rnd() * 2.8) * k
      const u0 = side < 0 ? -h : h - P / 2
      const u1 = side < 0 ? -h + P / 2 : h
      m.box(f, u0, u1, w0, w1, 0, tall, wall, KIND.wall, { topKind: KIND.rough, top: 0.92 })
    }
    rubble(m, f, L, D, k, d.rubble + 3, dressed, rnd, ground)
    return
  }

  // the lower storey: piers and the arch, up to the entablature (or a broken line short of it)
  const broken = stands === 1
  const wallTop = broken ? crown + (0.25 + rnd() * 0.55) * k : E
  m.archWall(f, -h, h, w0, w1, 0, wallTop, 0, half, 0, lv.spring, d.arch, wall, KIND.wall)
  if (broken) {
    // the broken top, rough
    m.box(f, -h, h, w0 + 0.02, w1 - 0.02, wallTop - 0.02, wallTop, wall, KIND.rough, { skip: 'front back left right', top: 0.9 })
    rubble(m, f, L, D, k, d.rubble, dressed, rnd, ground)
  }
  // close the wall's ends where the run ends
  if (prev < 0) m.box(f, -h, -h + 0.01, w0, w1, 0, wallTop, wall, KIND.wall, { skip: 'front back top right' })
  if (next < 0) m.box(f, h - 0.01, h, w0, w1, 0, wallTop, wall, KIND.wall, { skip: 'front back top left' })

  // impost mouldings where the arch springs, along each pier's face
  for (const s of [-1, 1]) {
    const ua = s < 0 ? -h + BAY.pilaster * k * 0.5 : half
    const ub = s < 0 ? -half : h - BAY.pilaster * k * 0.5
    m.sweep(f, ua, ub, [[w0, lv.spring - 0.3 * k, 0.8], [w0 - 0.06 * k, lv.spring - 0.24 * k], [w0 - 0.06 * k, lv.spring - 0.12 * k], [w0 - 0.12 * k, lv.spring - 0.06 * k], [w0 - 0.12 * k, lv.spring, 1.05], [w0, lv.spring]], dressed, KIND.dressed)
  }
  // voussoirs and the keystone, standing a little proud of the face
  if (d.voussoirs) {
    const nv = BAY.voussoirs
    const out = 0.66 * k
    for (const [w, side] of d.back ? [[w0, -1], [w1, 1]] as const : [[w0, -1]] as const) {
      for (let v = 0; v < nv; v++) {
        const key = v === (nv - 1) / 2
        if (broken && Math.abs(v - (nv - 1) / 2) < 1.5 && rnd() < 0.6) continue // (the crown has fallen out of some)
        const t0 = Math.PI - ((v + 0.06) / nv) * Math.PI
        const t1 = Math.PI - ((v + 0.94) / nv) * Math.PI
        const ro = half + out + (key ? 0.26 * k : 0)
        const proud = (key ? BAY.key : BAY.proud) * k * side
        const u = (r: number, t: number): number => Math.cos(t) * r
        const y = (r: number, t: number): number => lv.spring + Math.sin(t) * r
        const wf = w + proud
        const c = mul(dressed, key ? 1.06 : 0.97 + rnd() * 0.08)
        const sh = [1, 1, 1, 1]
        if (side < 0) {
          // its face, outer edge, and the two joints
          m.quad(f, [[u(half, t0), wf, y(half, t0)], [u(ro, t0), wf, y(ro, t0)], [u(ro, t1), wf, y(ro, t1)], [u(half, t1), wf, y(half, t1)]], [0, 0, 0, 1, 1, 1, 1, 0], c, sh, KIND.dressed)
          m.quad(f, [[u(ro, t0), wf, y(ro, t0)], [u(ro, t0), w, y(ro, t0)], [u(ro, t1), w, y(ro, t1)], [u(ro, t1), wf, y(ro, t1)]], [0, 0, 0, 1, 1, 1, 1, 0], c, [1.05, 1.05, 1.05, 1.05], KIND.dressed)
          m.quad(f, [[u(half, t0), w, y(half, t0)], [u(ro, t0), w, y(ro, t0)], [u(ro, t0), wf, y(ro, t0)], [u(half, t0), wf, y(half, t0)]], [0, 0, 0, 1, 1, 1, 1, 0], c, [0.7, 0.7, 0.7, 0.7], KIND.dressed)
          m.quad(f, [[u(half, t1), wf, y(half, t1)], [u(ro, t1), wf, y(ro, t1)], [u(ro, t1), w, y(ro, t1)], [u(half, t1), w, y(half, t1)]], [0, 0, 0, 1, 1, 1, 1, 0], c, [0.7, 0.7, 0.7, 0.7], KIND.dressed)
        } else {
          m.quad(f, [[u(half, t1), wf, y(half, t1)], [u(ro, t1), wf, y(ro, t1)], [u(ro, t0), wf, y(ro, t0)], [u(half, t0), wf, y(half, t0)]], [0, 0, 0, 1, 1, 1, 1, 0], c, sh, KIND.dressed)
          m.quad(f, [[u(ro, t1), wf, y(ro, t1)], [u(ro, t1), w, y(ro, t1)], [u(ro, t0), w, y(ro, t0)], [u(ro, t0), wf, y(ro, t0)]], [0, 0, 0, 1, 1, 1, 1, 0], c, [1.05, 1.05, 1.05, 1.05], KIND.dressed)
        }
      }
    }
  }
  // pilasters on both piers: a moulded foot, a fluted shaft, a carved head
  const pw = BAY.pilaster * k
  const ps = BAY.stand * k
  const capTop = broken ? Math.min(wallTop, E) : E
  for (const s of [-1, 1]) {
    const ua = s < 0 ? -h : h - pw / 2
    const ub = s < 0 ? -h + pw / 2 : h
    // (the half that meets the next bay's half is open)
    const sides = (s < 0 ? prev : next) >= 1 ? (s < 0 ? 'left' : 'right') : ''
    const shaftTop = capTop - BAY.capital * k
    m.box(f, ua - (s < 0 ? 0 : 0.08 * k), ub + (s < 0 ? 0.08 * k : 0), w0 - ps - 0.1 * k, w0, 0, BAY.base * k, mul(dressed, 0.96), KIND.dressed, { skip: `back ${sides}`, foot: 0.7 })
    m.box(f, ua, ub, w0 - ps, w0, BAY.base * k, shaftTop, mul(dressed, 1.02), KIND.fluted, { skip: `back ${sides}`, ends: KIND.dressed, foot: 0.9 })
    if (!broken || wallTop > lv.spring + 0.5 * k) {
      m.box(f, ua, ub, w0 - ps - 0.04 * k, w0, shaftTop, shaftTop + 0.12 * k, dressed, KIND.dressed, { skip: `back ${sides}` })
      m.box(f, ua - (s < 0 ? 0 : 0.11 * k), ub + (s < 0 ? 0.11 * k : 0), w0 - ps - 0.14 * k, w0, shaftTop + 0.12 * k, capTop, mul(dressed, 1.04), KIND.relief,
        { skip: `back ${sides}`, under: true, frontBand: [0, 1, 1, 0], ends: KIND.dressed })
    }
  }
  if (broken) return

  // the entablature: architrave in two faces, the carved frieze, the cornice with its dentils
  const ends = (prev < 2 ? 'L' : '') + (next < 2 ? 'R' : '')
  const skipEnds = `${ends.includes('L') ? '' : 'left'} ${ends.includes('R') ? '' : 'right'}`
  m.box(f, -h, h, w0 - 0.05 * k, w1 + 0.03 * k, E, E + BAY.architrave * k * 0.45, mul(dressed, 0.95), KIND.dressed, { skip: `${skipEnds} top`, foot: 0.85 })
  m.box(f, -h, h, w0 - 0.09 * k, w1 + 0.05 * k, E + BAY.architrave * k * 0.45, F, dressed, KIND.dressed, { skip: `${skipEnds} top`, foot: 0.95, under: true })
  m.box(f, -h, h, w0 - 0.04 * k, w1 + 0.03 * k, F, C, dressed, KIND.dressed, { skip: `${skipEnds} top`, front: KIND.relief, back: d.back ? KIND.relief : KIND.dressed, frontBand: [0, 1, 1, 0] })
  const r = BAY.reach * k
  const cornice: [number, number, number][] = [
    [w0 - 0.04 * k, C, 0.75], [w0 - 0.1 * k, C + 0.04 * k, 0.8], [w0 - 0.1 * k, C + 0.08 * k, 0.85],
    [w0 - 0.2 * k, C + 0.1 * k, 0.6], [w0 - 0.2 * k, C + 0.24 * k, 0.95], // the dentils' band
    [w0 - r, C + 0.27 * k, 0.45], [w0 - r, C + BAY.cornice * k * 0.82, 1.1], [w0 - r + 0.08 * k, lower, 1.05],
    [w1 + 0.06 * k, lower, 1.08],
  ]
  m.sweep(f, -h, h, cornice, dressed, KIND.dressed, ends.length > 0, w1, [KIND.dressed, KIND.dressed, KIND.dressed, KIND.dentil, KIND.dressed, KIND.dressed, KIND.dressed, KIND.dressed])
  if (d.back) m.box(f, -h, h, w1, w1 + 0.12 * k, C, C + 0.26 * k, dressed, KIND.dressed, { skip: `front ${skipEnds}`, under: true })
  if (stands === 2) {
    // a little of what stood on it
    if (rnd() < 0.55) m.box(f, -h * 0.3, h * (0.2 + rnd() * 0.6), w0 + 0.2 * k, w1 - 0.25 * k, lower, lower + (0.4 + rnd() * 0.9) * k, wall, KIND.wall, { topKind: KIND.rough })
    return
  }

  // the upper storey: a wall set back, a window in every bay, slim pilasters on the piers
  const uw0 = w0 + 0.16 * k
  const uw1 = w1 - 0.16 * k
  const ws = lower + BAY.windowSpring * k + 0.55 * k
  m.archWall(f, -h, h, uw0, uw1, lower, upper, 0, BAY.window * k, lower + 0.55 * k, ws, d.window, wall, KIND.wall)
  if (prev < 3) m.box(f, -h, -h + 0.01, uw0, uw1, lower, upper, wall, KIND.wall, { skip: 'front back top right' })
  if (next < 3) m.box(f, h - 0.01, h, uw0, uw1, lower, upper, wall, KIND.wall, { skip: 'front back top left' })
  // the window's frame: a sill and a hood moulding round its head
  m.box(f, -BAY.window * k - 0.14 * k, BAY.window * k + 0.14 * k, uw0 - 0.12 * k, uw0, lower + 0.45 * k, lower + 0.58 * k, dressed, KIND.dressed, { under: true })
  for (const s of [-1, 1]) {
    const ua = s < 0 ? -h : h - 0.3 * k
    const ub = s < 0 ? -h + 0.3 * k : h
    m.box(f, ua, ub, uw0 - 0.14 * k, uw0, lower, upper - 0.22 * k, mul(dressed, 0.98), KIND.fluted, { skip: `back ${s < 0 ? 'left' : 'right'}` })
    m.box(f, ua - (s < 0 ? 0 : 0.06 * k), ub + (s < 0 ? 0.06 * k : 0), uw0 - 0.2 * k, uw0, upper - 0.22 * k, upper, dressed, KIND.dressed, { skip: `back ${s < 0 ? 'left' : 'right'}`, under: true })
  }
  // the string course
  const sk = `${prev < 3 ? '' : 'left'} ${next < 3 ? '' : 'right'}`
  m.box(f, -h, h, uw0 - 0.14 * k, uw1 + 0.1 * k, upper, par, mul(dressed, 1.02), KIND.dressed, { skip: sk, under: true, top: 1.08 })
  if (stands === 3) {
    // the top broken off: a ragged course of blocks
    for (let b = -h; b < h - 0.2; ) {
      const bw = (0.6 + rnd() * 0.9) * k
      if (rnd() < 0.6) m.box(f, b, Math.min(h, b + bw), uw0 + 0.05, uw1 - 0.05, par, par + (0.25 + rnd() * 0.45) * k, wall, KIND.wall, { topKind: KIND.rough })
      b += bw
    }
    return
  }

  // the parapet and its merlons, on the court's face; a low wall on the back
  const pt = par + BAY.parapet * k
  const pw0 = uw0
  const pw1 = uw0 + 0.72 * k
  const ek = `${prev < 4 ? '' : 'left'} ${next < 4 ? '' : 'right'}`
  m.box(f, -h, h, pw0, pw1, par, pt, wall, KIND.wall, { skip: ek, topKind: KIND.dressed })
  m.box(f, -h, h, uw1 - 0.4 * k, uw1, par, pt - 0.12 * k, wall, KIND.wall, { skip: ek, topKind: KIND.dressed })
  const per = (BAY.merlon + 0.62) * k
  const count = Math.max(2, Math.round(L / per))
  const span = L / count
  for (let q = 0; q < count; q++) {
    const mid = -L / 2 + (q + 0.5) * span
    const mw = BAY.merlon * k * 0.5
    const top = pt + BAY.merlonHigh * k
    m.box(f, mid - mw, mid + mw, pw0, pw1, pt, top - 0.1 * k, wall, KIND.wall, { topKind: KIND.dressed })
    // its cap, chamfered: a slab a little wider, and a narrower one on it
    m.box(f, mid - mw - 0.04 * k, mid + mw + 0.04 * k, pw0 - 0.04 * k, pw1 + 0.04 * k, top - 0.1 * k, top - 0.02 * k, dressed, KIND.dressed, { under: true })
    m.box(f, mid - mw + 0.06 * k, mid + mw - 0.06 * k, pw0 + 0.06 * k, pw1 - 0.06 * k, top - 0.02 * k, top + 0.06 * k, dressed, KIND.dressed, { top: 1.1 })
  }
}

/** Fallen blocks along a bay's foot, on both sides, half sunk. */
function rubble(m: Mason, f: Frame, L: number, D: number, k: number, count: number, c: Rgb, rnd: () => number, ground: Ground): void {
  for (let i = 0; i < count; i++) {
    const s = (0.32 + rnd() * 0.5) * k
    const u = (rnd() - 0.5) * L
    const side = rnd() < 0.6 ? -1 : 1
    const w = side * (D / 2 + (0.5 + rnd() * 2.6) * k)
    const tall = s * (0.5 + rnd() * 0.5)
    const lean = (rnd() - 0.5) * 0.5
    // (a block turned about its own middle: a small frame of its own)
    const t = lean + 0.3 * (rnd() - 0.5)
    const tx = f.tx * Math.cos(t) - f.tz * Math.sin(t)
    const tz = f.tx * Math.sin(t) + f.tz * Math.cos(t)
    const x = f.ox + f.tx * u + f.wx * w
    const z = f.oz + f.tz * u + f.wz * w
    const g = new Frame(x, ground.heightAt(x, z) - tall * 0.25 + Math.abs(lean) * 0.2, z, tx, tz)
    m.box(g, -s, s * (0.6 + rnd() * 0.6), -s * 0.6, s * 0.6, 0, tall, mul(c, 0.88 + rnd() * 0.12), KIND.dressed, { topKind: KIND.rough, foot: 0.6, ends: KIND.rough })
  }
}

/**
 * A monumental pillar at (x, g, z), facing the middle from angle `a`: a stepped pedestal with carved panels, a moulded foot,
 * a fluted shaft with entasis and a carved collar, a capital with its abacus and a finial. `share` < 1: broken off there.
 */
function pillar(m: Mason, x: number, g: number, z: number, a: number, k: number, dressed: Rgb, wall: Rgb, d: (typeof DETAIL)[Tier], rnd: () => number, share: number): void {
  const f = new Frame(x, g, z, Math.cos(a), -Math.sin(a))
  // the pedestal: a footing in the ground, a plinth, a die with a carved panel on every face, its cornice
  m.box(f, -1.35 * k, 1.35 * k, -1.35 * k, 1.35 * k, -1.2 * k, 0.4 * k, mul(wall, 0.9), KIND.wall, { foot: 0.55 })
  m.box(f, -1.15 * k, 1.15 * k, -1.15 * k, 1.15 * k, 0.4 * k, 0.62 * k, dressed, KIND.dressed)
  m.box(f, -1.0 * k, 1.0 * k, -1.0 * k, 1.0 * k, 0.62 * k, 1.9 * k, dressed, KIND.relief, { frontBand: [0, 1, 1, 0], top: 1 })
  m.box(f, -1.12 * k, 1.12 * k, -1.12 * k, 1.12 * k, 1.9 * k, 2.12 * k, dressed, KIND.dressed, { under: true })
  const y = 2.12 * k
  const H = 8.6 * k
  const R0 = 0.72 * k
  // the moulded foot: a torus over a plinth disc
  const foot: [number, number, number?][] = [[0.95 * k, 0, 0.75], [0.95 * k, 0.16 * k], [0.88 * k, 0.24 * k], [0.9 * k, 0.32 * k, 1.05], [0.82 * k, 0.4 * k, 0.9], [R0 * 1.02, 0.46 * k]]
  m.lathe(x, g + y, z, foot, d.round, dressed, KIND.dressed)
  // the shaft, swelling a little a third of the way up and narrowing to the top; a carved collar on it
  const top = H * share
  const rows: [number, number, number][] = []
  const kinds: number[] = []
  const collar0 = H * 0.3
  const collar1 = collar0 + 0.62 * k
  const at = (h: number): number => {
    const u = h / H
    return R0 * (1 + 0.035 * Math.sin(Math.min(1, u * 1.5) * Math.PI) - 0.1 * u * u)
  }
  for (const hh of [0.46 * k, H * 0.12, collar0 - 0.08 * k, collar0, collar1, collar1 + 0.08 * k, H * 0.55, H * 0.8, H]) {
    const hgt = Math.min(hh, top)
    const coll = hgt >= collar0 && hgt <= collar1
    rows.push([at(hgt) * (coll ? 1.07 : 1), hgt, coll ? 1 : 0.98])
    kinds.push(coll && hgt < collar1 ? KIND.relief : KIND.dressed)
    if (hh >= top) break
  }
  m.lathe(x, g + y, z, rows, d.round, dressed, KIND.dressed, d.flutes, 0.07, kinds, a)
  if (share < 1) {
    // broken: a rough top, and its drums lying in the grass
    m.lathe(x, g + y + top, z, [[at(top), 0, 0.9], [at(top) * 0.6, 0.18 * k, 0.85], [0, 0.05 * k, 0.8]], Math.max(8, d.round / 2), wall, KIND.rough)
    for (let i = 0; i < 2; i++) {
      const ang = a + Math.PI + (rnd() - 0.5) * 1.6
      const dist = (2.4 + rnd() * 2.6) * k
      const dx = x + Math.sin(ang) * dist
      const dz = z + Math.cos(ang) * dist
      const lie = new Frame(dx, g - 0.12 * k, dz, Math.cos(ang + 0.7), -Math.sin(ang + 0.7))
      m.box(lie, -0.7 * k, 0.7 * k, -0.62 * k, 0.62 * k, 0, 1.15 * k, mul(dressed, 0.92), KIND.dressed, { foot: 0.6, ends: KIND.rough })
    }
    return
  }
  // the capital: a necking, a swelling echinus with a carved band, a square abacus, a stepped crown and a ball
  const cap: [number, number, number?][] = [[at(H), 0, 0.9], [at(H) * 1.05, 0.08 * k], [at(H) * 1.05, 0.16 * k, 0.85], [0.92 * k, 0.32 * k, 0.75], [1.12 * k, 0.6 * k, 1.05], [1.16 * k, 0.66 * k, 1.1], [0.9 * k, 0.68 * k, 1.1]]
  m.lathe(x, g + y + H, z, cap, d.round, dressed, KIND.dressed, 0, 0, [KIND.dressed, KIND.relief, KIND.relief, KIND.dressed, KIND.dressed, KIND.dressed, KIND.dressed], a)
  const yc = y + H + 0.68 * k
  m.box(f, -1.22 * k, 1.22 * k, -1.22 * k, 1.22 * k, yc, yc + 0.34 * k, dressed, KIND.relief, { under: true, frontBand: [0, 1, 1, 0], back: KIND.relief, ends: KIND.relief })
  m.box(f, -0.82 * k, 0.82 * k, -0.82 * k, 0.82 * k, yc + 0.34 * k, yc + 0.6 * k, mul(dressed, 0.97), KIND.dressed)
  m.box(f, -0.5 * k, 0.5 * k, -0.5 * k, 0.5 * k, yc + 0.6 * k, yc + 0.9 * k, dressed, KIND.dressed)
  const ball: [number, number, number][] = []
  for (let i = 0; i <= 6; i++) {
    const t = (i / 6) * Math.PI
    ball.push([Math.max(0.001, Math.sin(t) * 0.42 * k), (1 - Math.cos(t)) * 0.42 * k, 0.8 + 0.3 * (i / 6)])
  }
  m.lathe(x, g + yc + 0.9 * k, z, ball, Math.max(8, d.round / 2), dressed, KIND.dressed)
}
