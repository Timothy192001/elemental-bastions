// Demolished Earth Kingdom buildings on the open ground (MASTER_PLAN 8.8, the Ruined Plain). Pure: where
// each ruin stands and what lies there, as plain pieces in world coordinates, plus the colliders. The
// drawing (ruin-visuals.ts) and the colliders both come from the same pieces, so what you see is what
// you bump into. Everything is seeded: the same map always lays out the same ruins.
//
// A site is a fallen building: broken wall stubs with jagged tops (what is left standing), wall slabs
// lying flat, a roof that came down whole or in halves and lies tilted on the ground, toppled pillars,
// charred beams, rubble heaps and roof tiles scattered round it. Kinds: a house, a big hall (rows of
// fallen pillars), a run of old defensive wall, a watchtower stump and a fallen gate arch.

import { BASE_POS, FIELD_LIMIT, ORDER_IDS, ROAD_LIST } from './elements.ts'
import { CITY } from './base-plan.ts'
import { CONQUEST_POSTS } from './conquest.ts'
import type { MapDef } from './map-defs.ts'
import { arenaParts, ruinSpot } from './arena.ts'
import { HAZARDS, LAGOON, RIDGES, slopeAt } from './terrain.ts'

export const RUIN = {
  /** Kinds and how often each is picked. */
  mix: { house: 0.56, hall: 0.12, wall: 0.16, tower: 0.09, gate: 0.07 } as Record<RuinKind, number>,
  /** Clear ground kept between a ruin and a city's wall (m; the gate towers stand 5.5 m out). */
  cityGap: 11,
  /** Clear ground either side of a road's middle line (m). */
  roadGap: 4.5,
  /** Clear ground round a Conquest post's ring (m). */
  postGap: 7,
  /** Clear ground between two ruins (m). */
  siteGap: 3.5,
  /** Steepest ground a ruin stands on (rise per metre). */
  maxSlope: 0.22,
  /** A standing piece this tall or more blocks fighters (m). */
  blockAt: 1.1,
}

export type RuinKind = 'house' | 'hall' | 'wall' | 'tower' | 'gate'
/** A site's kind: a fallen building, or a piece of the arena's walls (arena.ts). */
export type SiteKind = RuinKind | 'arena'

/** A piece of a ruin, in world coordinates (y is added from the ground when it is drawn). */
export type RuinPiece =
  /** what is left of a wall standing: a line `len` long, up to `h` tall, broken into columns `cols` high */
  | { t: 'stub'; x: number; z: number; yaw: number; len: number; th: number; h: number; cols: number[]; lean: number; plaster: number }
  /** a stretch of wall lying on the ground, tipped over by `tilt` (rad) */
  | { t: 'slab'; x: number; z: number; yaw: number; len: number; th: number; h: number; tilt: number }
  /** a roof lying on the ground: `w` × `d` with its ridge along x, tipped `tilt` about x and `roll` about z */
  | { t: 'roof'; x: number; z: number; yaw: number; w: number; d: number; h: number; tilt: number; roll: number; sink: number }
  /** a column, standing (`up`) and broken off at `len`, or lying along `yaw` */
  | { t: 'pillar'; x: number; z: number; yaw: number; len: number; r: number; up: boolean }
  /** a charred beam, one end on the ground, propped at `tilt` */
  | { t: 'beam'; x: number; z: number; yaw: number; len: number; tilt: number; burnt: number }
  /** a heap of broken stone `r` across, `h` high */
  | { t: 'rubble'; x: number; z: number; r: number; h: number; n: number }
  /** loose roof tiles spread over a disc */
  | { t: 'tiles'; x: number; z: number; r: number; n: number }
  /** the foundation platform, cracked and partly gone */
  | { t: 'base'; x: number; z: number; yaw: number; w: number; d: number; h: number }
  /** a section of the arena's curtain wall: columns `cols` high, each on its own ground, merlons on top when whole */
  | { t: 'rampart'; x: number; z: number; yaw: number; len: number; th: number; h: number; cols: number[]; merlons: boolean; seed: number }
  /** a square tower of the arena (corner keep, gatehouse), its top battered by `broken` (0 = whole) */
  | { t: 'keep'; x: number; z: number; yaw: number; w: number; h: number; broken: number; seed: number }

export interface RuinSite {
  kind: SiteKind
  x: number
  z: number
  yaw: number
  /** radius of the ground it covers (m) */
  r: number
  pieces: RuinPiece[]
  colliders: { x: number; z: number; r: number }[]
  /** look plan Step 42: low walls and heaps (0.4 m up to `RUIN.blockAt` tall) the player vaults over; not colliders */
  low: { x: number; z: number; r: number; h: number }[]
}

/** The ruins on the map being played (the same array all game long; a map switch refills it). */
export const RUINS: RuinSite[] = []

function mulberry32(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function segDist(x: number, z: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1
  const dz = z2 - z1
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t))
}

/** Is a disc at (x, z) of radius r clear of cities, roads, posts, pools, the moat, ridges and the field edge? */
export function groundClear(x: number, z: number, r: number, arena = false): boolean {
  if (Math.abs(x) + r > FIELD_LIMIT - 6 || Math.abs(z) + r > FIELD_LIMIT - 6) return false
  if (!arena) for (const id of ORDER_IDS) {
    const b = BASE_POS[id]
    if (Math.hypot(x - b.x, z - b.z) < CITY.wallR + RUIN.cityGap + r) return false
  }
  if (!arena) for (const s of ROAD_LIST) if (segDist(x, z, s.x1, s.z1, s.x2, s.z2) < RUIN.roadGap + r) return false
  if (!arena) for (const p of CONQUEST_POSTS) if (Math.hypot(x - p.x, z - p.z) < p.radius + RUIN.postGap + r) return false
  for (const h of HAZARDS) if (Math.hypot(x - h.x, z - h.z) < h.r + 4 + r) return false
  if (LAGOON.r > 0 && Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r + 4 + r) return false
  for (const g of RIDGES) if (segDist(x, z, g.ax, g.az, g.bx, g.bz) < g.width + 3 + r) return false
  return true
}

function pickKind(rand: () => number): RuinKind {
  let u = rand()
  for (const k of Object.keys(RUIN.mix) as RuinKind[]) {
    u -= RUIN.mix[k]
    if (u <= 0) return k
  }
  return 'house'
}

/** Ground a kind covers (radius, m) for a roll. */
function siteRadius(kind: RuinKind, u: number): number {
  switch (kind) {
    case 'house':
      return 5 + u * 2.5
    case 'hall':
      return 9 + u * 2.5
    case 'wall':
      return 8 + u * 3
    case 'tower':
      return 5 + u * 1.5
    case 'gate':
      return 6.5 + u * 1.5
  }
}

/** Builds the pieces of one site. Local frame: +x along the building, +z across; `L` puts a local point in the world. */
function buildSite(kind: RuinKind, x: number, z: number, yaw: number, r: number, rand: () => number): RuinPiece[] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const L = (lx: number, lz: number) => ({ x: x + lx * c + lz * s, z: z - lx * s + lz * c })
  const out: RuinPiece[] = []
  const jag = (len: number, h: number, low: number): number[] => {
    // column heights along a broken wall: high in places, knocked down to stubs in others
    const n = Math.max(2, Math.round(len / (0.55 + rand() * 0.35)))
    const cols: number[] = []
    let v = h * (0.5 + rand() * 0.5)
    for (let i = 0; i < n; i++) {
      v += (rand() - 0.5) * h * 0.55
      if (rand() < 0.18) v = h * low * rand() // a gap knocked in it
      v = Math.max(h * 0.08, Math.min(h, v))
      cols.push(+v.toFixed(3))
    }
    return cols
  }
  const stub = (lx: number, lz: number, a: number, len: number, h: number, th = 0.55) => {
    const p = L(lx, lz)
    out.push({ t: 'stub', x: p.x, z: p.z, yaw: yaw + a, len, th, h, cols: jag(len, h, 0.25), lean: (rand() - 0.5) * 0.08, plaster: rand() })
  }
  const rubble = (lx: number, lz: number, rr: number) => {
    const p = L(lx, lz)
    out.push({ t: 'rubble', x: p.x, z: p.z, r: rr, h: rr * (0.35 + rand() * 0.25), n: Math.round(6 + rr * 6) })
  }
  const tiles = (lx: number, lz: number, rr: number, n: number) => {
    const p = L(lx, lz)
    out.push({ t: 'tiles', x: p.x, z: p.z, r: rr, n })
  }
  const beam = (lx: number, lz: number, a: number, len: number) => {
    const p = L(lx, lz)
    out.push({ t: 'beam', x: p.x, z: p.z, yaw: yaw + a, len, tilt: 0.05 + rand() * 0.45, burnt: rand() })
  }

  if (kind === 'house' || kind === 'hall') {
    const big = kind === 'hall'
    const w = (r * 2) / 1.45
    const d = w * (0.62 + rand() * 0.2)
    const h = big ? 4.6 + rand() * 1.2 : 3.2 + rand() * 0.9
    out.push({ t: 'base', x, z, yaw, w: w + 0.8, d: d + 0.8, h: 0.45 + rand() * 0.25 })
    // the walls: each side kept (as a broken stub), knocked flat (a slab), or gone
    const sides = [
      { lx: 0, lz: -d / 2, a: 0, len: w },
      { lx: 0, lz: d / 2, a: 0, len: w },
      { lx: -w / 2, lz: 0, a: Math.PI / 2, len: d },
      { lx: w / 2, lz: 0, a: Math.PI / 2, len: d },
    ]
    const fallDir = rand() < 0.5 ? -1 : 1
    for (let i = 0; i < sides.length; i++) {
      const sd = sides[i]
      const u = rand()
      if (u < 0.55) stub(sd.lx, sd.lz, sd.a, sd.len, h * (0.45 + rand() * 0.55))
      else if (u < 0.8) {
        // fallen outward: lying beside where it stood
        const out_ = i < 2 ? (i === 0 ? -1 : 1) : i === 2 ? -1 : 1
        const lh = h * (0.5 + rand() * 0.4)
        const p = L(sd.a === 0 ? sd.lx + (rand() - 0.5) * 0.6 : sd.lx + out_ * lh * 0.45, sd.a === 0 ? sd.lz + out_ * lh * 0.45 : sd.lz + (rand() - 0.5) * 0.6)
        out.push({ t: 'slab', x: p.x, z: p.z, yaw: yaw + sd.a, len: sd.len * (0.55 + rand() * 0.4), th: 0.5, h: lh, tilt: (Math.PI / 2 - 0.12 - rand() * 0.25) * out_ })
      } else rubble(sd.lx * 0.9, sd.lz * 0.9, 1.1 + rand() * 0.8)
    }
    // the roof came down: whole and tipped, or broken in two halves
    const rw = w + 1.6
    const rd = d + 1.6
    const rh = 1.5 + w * 0.08
    if (rand() < 0.55) {
      const p = L((rand() - 0.5) * w * 0.3, fallDir * d * 0.15)
      out.push({ t: 'roof', x: p.x, z: p.z, yaw: yaw + (rand() - 0.5) * 0.3, w: rw, d: rd, h: rh, tilt: fallDir * (0.22 + rand() * 0.3), roll: (rand() - 0.5) * 0.25, sink: 0.25 + rand() * 0.3 })
    } else {
      for (const side of [-1, 1]) {
        const p = L(side * rw * 0.27 + (rand() - 0.5), (rand() - 0.5) * d * 0.4)
        out.push({ t: 'roof', x: p.x, z: p.z, yaw: yaw + (rand() - 0.5) * 0.5, w: rw * 0.5, d: rd * (0.8 + rand() * 0.2), h: rh * 0.9, tilt: (rand() - 0.5) * 0.6, roll: side * (0.15 + rand() * 0.3), sink: 0.3 + rand() * 0.4 })
      }
    }
    // inside and round it: beams, pillars (a hall has rows of them), rubble, tiles
    const beams = big ? 5 : 2 + Math.floor(rand() * 3)
    for (let i = 0; i < beams; i++) beam((rand() - 0.5) * w * 0.8, (rand() - 0.5) * d * 0.8, rand() * Math.PI, 3 + rand() * (big ? 5 : 3))
    if (big) {
      for (const row of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const lx = (i / 3 - 0.5) * w * 0.75
          const up = rand() < 0.3
          const len = up ? 1.2 + rand() * 2.6 : 3.4 + rand() * 1.4
          const p = L(lx + (up ? 0 : (rand() - 0.5) * 1.4), row * d * 0.27 + (up ? 0 : row * 1.2))
          out.push({ t: 'pillar', x: p.x, z: p.z, yaw: yaw + (up ? 0 : Math.PI / 2 + (rand() - 0.5) * 0.7), len, r: 0.34, up })
        }
      }
    }
    for (let i = 0; i < (big ? 4 : 2); i++) rubble((rand() - 0.5) * w * 0.9, (rand() - 0.5) * d * 0.9, 0.7 + rand() * 1.1)
    tiles(0, fallDir * d * 0.2, r * 1.05, big ? 60 : 34)
  } else if (kind === 'wall') {
    // a run of old defensive wall: thick, with towers of rubble, broken through in places
    const len = r * 1.8
    const h = 3.6 + rand() * 1.8
    const n = 2 + Math.floor(rand() * 2)
    let at = -len / 2
    for (let i = 0; i < n; i++) {
      const part = (len / n) * (0.75 + rand() * 0.2)
      stub(at + part / 2, (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.08, part, h, 1.3)
      at += len / n
      if (i < n - 1) rubble(at - (len / n) * 0.08, (rand() < 0.5 ? -1 : 1) * 1.4, 1.4 + rand() * 0.8)
    }
    const fall = rand() < 0.5 ? -1 : 1
    const p = L((rand() - 0.5) * len * 0.4, fall * 2.4)
    out.push({ t: 'slab', x: p.x, z: p.z, yaw, len: len * 0.28, th: 1.2, h: h * 0.7, tilt: fall * (Math.PI / 2 - 0.1) })
    tiles(0, fall * 2.5, r * 0.7, 14)
  } else if (kind === 'tower') {
    // a square watchtower knocked down to its lower storey, its top fallen beside it
    const w = 4.2 + rand() * 1.4
    const h = 4.5 + rand() * 3
    out.push({ t: 'base', x, z, yaw, w: w + 1.2, d: w + 1.2, h: 0.6 })
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      stub(Math.sin(a) * w * 0.5, Math.cos(a) * w * 0.5, a + Math.PI / 2, w, h * (0.35 + rand() * 0.65), 0.8)
    }
    const fall = rand() * Math.PI * 2
    const p = { x: x + Math.sin(fall) * (w + 1.5), z: z + Math.cos(fall) * (w + 1.5) }
    out.push({ t: 'roof', x: p.x, z: p.z, yaw: fall, w: w + 2.2, d: w + 2.2, h: 2.2, tilt: 0.4 + rand() * 0.3, roll: (rand() - 0.5) * 0.4, sink: 0.4 })
    out.push({ t: 'rubble', x: p.x * 0.5 + x * 0.5, z: p.z * 0.5 + z * 0.5, r: 1.6, h: 0.8, n: 14 })
    beam(0, 0, rand() * Math.PI, 4.5)
    tiles(0, 0, r, 26)
  } else {
    // a fallen gate arch: two pillars, one still standing, the lintel and its little roof on the ground
    const span = 6 + rand() * 2
    const h = 5.5
    const p1 = L(-span / 2, 0)
    out.push({ t: 'pillar', x: p1.x, z: p1.z, yaw, len: h * (0.6 + rand() * 0.4), r: 0.5, up: true })
    const p2 = L(span / 2 + 2, 1.5)
    out.push({ t: 'pillar', x: p2.x, z: p2.z, yaw: yaw + 0.9, len: h, r: 0.5, up: false })
    const p3 = L(0.6, 2.6)
    out.push({ t: 'roof', x: p3.x, z: p3.z, yaw: yaw + 0.25, w: span + 2.5, d: 2.6, h: 1.1, tilt: 0.35, roll: 0.12, sink: 0.15 })
    beam(0, 1.6, 0.2, span + 1)
    rubble(-span / 2 + 0.8, 0.8, 1)
    tiles(0.5, 2, r * 0.8, 18)
  }
  return out
}

/** Colliders for a site's pieces: tall standing wall stubs, roofs on the ground, standing pillars, big heaps. */
/** Step 42: the low parts of the ruins (a wall's stretches 0.4 m up to `RUIN.blockAt` tall, heaps from 0.4 m): circles
 *  with their height, for vaulting; they do not block (bots and the player walk through them as before). */
export function lowPieces(pieces: RuinPiece[]): { x: number; z: number; r: number; h: number }[] {
  const out: { x: number; z: number; r: number; h: number }[] = []
  for (const p of pieces) {
    if (p.t === 'stub') {
      const n = p.cols.length
      const step = p.len / n
      for (let i = 0; i < n; i++) {
        const h = p.cols[i]
        if (h < 0.4 || h >= RUIN.blockAt) continue
        const lx = -p.len / 2 + (i + 0.5) * step
        out.push({ x: p.x + Math.cos(p.yaw) * lx, z: p.z - Math.sin(p.yaw) * lx, r: Math.max(0.35, Math.min(0.6, Math.max(p.th * 0.75, step * 0.6))), h })
      }
    } else if (p.t === 'rubble' && p.h >= 0.4 && p.h < 0.6) out.push({ x: p.x, z: p.z, r: p.r * 0.6, h: p.h })
  }
  return out
}

export function pieceColliders(pieces: RuinPiece[]): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = []
  for (const p of pieces) {
    if (p.t === 'stub') {
      // a circle along every stretch that stands tall
      const n = p.cols.length
      const step = p.len / n
      let run = -1
      const flush = (end: number) => {
        if (run < 0) return
        const a = -p.len / 2 + run * step
        const b = -p.len / 2 + end * step
        const k = Math.max(1, Math.ceil((b - a) / 1.4))
        for (let i = 0; i <= k; i++) {
          const lx = a + ((b - a) * i) / k
          out.push({ x: p.x + Math.cos(p.yaw) * lx, z: p.z - Math.sin(p.yaw) * lx, r: Math.max(0.5, p.th * 0.75) })
        }
        run = -1
      }
      for (let i = 0; i < n; i++) {
        if (p.cols[i] >= RUIN.blockAt) {
          if (run < 0) run = i
        } else flush(i)
      }
      flush(n)
    } else if (p.t === 'rampart') {
      // the curtain wall: overlapping circles all along it (every column blocks; a caved-in one still stands)
      const k = Math.max(1, Math.ceil(p.len / 1.3))
      for (let i = 0; i <= k; i++) {
        const lx = -p.len / 2 + (p.len * i) / k
        out.push({ x: p.x + Math.cos(p.yaw) * lx, z: p.z - Math.sin(p.yaw) * lx, r: p.th * 0.62 })
      }
    } else if (p.t === 'keep') {
      // a square: the middle and the four corners
      out.push({ x: p.x, z: p.z, r: p.w * 0.5 })
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push({ x: p.x + sx * p.w * 0.3, z: p.z + sz * p.w * 0.3, r: p.w * 0.24 })
    } else if (p.t === 'roof') out.push({ x: p.x, z: p.z, r: Math.min(p.w, p.d) * 0.38 })
    else if (p.t === 'pillar' && p.up && p.len >= RUIN.blockAt) out.push({ x: p.x, z: p.z, r: p.r + 0.2 })
    else if (p.t === 'rubble' && p.h >= 0.6) out.push({ x: p.x, z: p.z, r: p.r * 0.6 })
  }
  return out
}

/** Lay out a map's ruins (none when the map has no `ruins`). Pure and seeded. */
export function layRuins(def: MapDef): RuinSite[] {
  const cfg = def.ruins
  if (!cfg) return []
  const rand = mulberry32(cfg.seed * 7919 + 17)
  const sites: RuinSite[] = []
  const lim = def.fieldLimit
  const arena = def.arena ?? null
  // an arena's walls first: the houses are kept off them
  if (arena) {
    const wr = mulberry32(cfg.seed * 104729 + 3)
    for (const part of arenaParts(arena, wr)) sites.push({ kind: 'arena', x: part.x, z: part.z, yaw: 0, r: part.r, pieces: part.pieces, colliders: pieceColliders(part.pieces), low: lowPieces(part.pieces) })
  }
  const walls = sites.length
  for (let tries = 0; tries < cfg.sites * 60 && sites.length < cfg.sites + walls; tries++) {
    const kind = pickKind(rand)
    const r = siteRadius(kind, rand())
    const x = (rand() * 2 - 1) * lim
    const z = (rand() * 2 - 1) * lim
    // houses stand square to the walls in an arena (a town inside a fortress), any way on an open plain
    const yaw = arena ? Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.25 : rand() * Math.PI
    if (arena && !ruinSpot(arena, x, z, r, rand())) continue
    if (!groundClear(x, z, r, !!arena)) continue
    if (sites.some((o, i) => i >= walls && Math.hypot(o.x - x, o.z - z) < o.r + r + RUIN.siteGap)) continue
    if (slopeAt(x, z, 2) > RUIN.maxSlope) continue
    const pieces = buildSite(kind, x, z, yaw, r, rand)
    sites.push({ kind, x, z, yaw, r, pieces, colliders: pieceColliders(pieces), low: lowPieces(pieces) })
  }
  return sites
}

/** Fill RUINS for a map (maps.ts `useMap`, after the layout, ground and posts are switched). */
export function applyMapRuins(def: MapDef): void {
  RUINS.length = 0
  RUINS.push(...layRuins(def))
}

/** The ruin site at (x, z), if any (footsteps on stone, plants kept off). */
export function ruinAt(x: number, z: number, pad = 0): RuinSite | null {
  for (const s of RUINS) if (Math.hypot(x - s.x, z - s.z) < s.r + pad) return s
  return null
}
