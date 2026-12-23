// The arenas' stone floors and scenery, as plain numbers (no Three.js, tested in arena-set.test.ts):
// - the court: scanned paving or cracked earth laid over the ground in the middle of a map (`MapDef.court`), its worn
//   edge, the slabs that are gone, and how damp the ground is round standing water, baked into one small mask
//   texture (`courtMask`) that the ground shader reads (nature.ts `detailGround`)
// - the props that give an arena its own silhouette (`MapDef.dressing`): broken stone columns and temple walls (the
//   Drowned Field), sandstone stacks (the Tide Meadow), a ring of columns (the Ruined Plain), with one collider rule:
//   what stands is solid, and any gap between two props is wide enough to walk through (`PROP_GAP`).
// Drawn by arena-set-visuals.ts.
import type { MapDef } from './map-defs.ts'
import { CITY } from './base-plan.ts'
import { heightAt, surfaceAt, valueNoise } from './terrain.ts'
import { meadowRocks, mulberry, nearTouches, TRIAL, trialLayout } from './trial-field.ts'
import { ruinAt } from './ruins.ts'

type Circle = { x: number; z: number; r: number }

export type CourtStone = 'granite' | 'flagstone' | 'cracked'

export interface Court {
  stone: CourtStone
  /** the paved circle's radius (m; 0 = none in the middle) and how far its edge wanders in and out */
  r: number
  fray: number
  /** the floors of the four walled cities too */
  cities?: boolean
  /** a paved way out along z both ways: half width and how far from the centre it runs (m) */
  way?: { half: number; to: number }
  /** share of the floor where the paving is gone and the soil shows (0..1) */
  gone: number
  /** colour multiplier on the scan, metres one copy of it covers */
  tint: [number, number, number]
  tile: number
  /** 0..1: soil and dust lying in the joints, moss creeping out of them, how much of the painted map's hue stays */
  dust: number
  moss: number
  paint: number
}

/** The scans (public/textures/<file>_col.jpg, and _nh.jpg: the surface's tilt in red and green, its height in blue). */
export const COURT_FILE: Record<CourtStone, string> = {
  granite: 'rock_tile_floor',
  flagstone: 'monastery_stone_floor',
  cracked: 'mud_cracked_dry_03',
}

export const COURT = {
  /** the mask covers this many metres past the paving and this many texels a side */
  margin: 12,
  size: 512,
  /** the ground is soaked this far above a pool's waterline (m), dry by `dry` */
  soaked: 0.04,
  dry: 0.32,
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Every paved circle of a map: the middle, and its cities' floors to just past the wall. */
export function courtDiscs(def: MapDef): Circle[] {
  const c = def.court
  if (!c) return []
  const out: Circle[] = c.r > 0 ? [{ x: 0, z: 0, r: c.r }] : []
  if (c.cities) for (const b of Object.values(def.bases)) out.push({ x: b.x, z: b.z, r: CITY.wallR + 1.5 })
  return out
}

/** How whole the paving is at (x, z): 1 paved, 0 open ground, between them loose and half-buried slabs. */
export function courtAt(c: Court, discs: readonly Circle[], x: number, z: number): number {
  let inside = -99
  for (const d of discs) inside = Math.max(inside, d.r - Math.hypot(x - d.x, z - d.z))
  if (c.way) inside = Math.max(inside, Math.min(c.way.half - Math.abs(x), c.way.to - Math.abs(z)))
  if (inside < -c.fray * 2) return 0
  const wander = valueNoise(x / 6.5 + 11.3, z / 6.5 - 4.7) * c.fray + valueNoise(x / 2.3 - 3.1, z / 2.3 + 8.9) * c.fray * 0.35
  const edge = smooth(-c.fray * 0.5, c.fray * 0.5, inside + wander)
  if (edge <= 0) return 0
  // broken stretches: a slow noise (about -1..1) over a line set by `gone`
  const worn = valueNoise(x / 5.2 + 40.7, z / 5.2 + 17.9)
  const line = 0.75 - c.gone * 1.5
  return edge * (1 - smooth(line, line + 0.35, worn) * 0.85)
}

export interface Pool {
  x: number
  z: number
  r: number
  /** the water's height in the world (m) */
  y: number
}

/** The standing water of a map (the Trial maps' flooded craters). */
export function arenaPools(def: MapDef): Pool[] {
  return def.trial ? trialLayout().craters.map((k) => ({ x: k.x, z: k.z, r: k.r, y: heightAt(k.x, k.z) + k.water })) : []
}

/** 0 dry .. 1 soaked: from the waterline up the bank. */
export function dampAt(pools: readonly Pool[], x: number, z: number): number {
  let best = 0
  for (const p of pools) {
    if (Math.hypot(x - p.x, z - p.z) > p.r * 1.5 + 0.5) continue
    // the edge of the damp is ragged
    const over = surfaceAt(x, z) - p.y + valueNoise(x / 0.9, z / 0.9) * 0.05
    best = Math.max(best, 1 - smooth(COURT.soaked, COURT.dry, over))
  }
  return best
}

/** Half the side (m) of the square the mask covers, centred on the map. */
export function maskHalf(c: Court, discs: readonly Circle[]): number {
  return Math.max(c.way?.to ?? 0, ...discs.map((d) => Math.max(Math.abs(d.x), Math.abs(d.z)) + d.r)) + COURT.margin
}

/** The mask, two bytes a texel: paving, damp. Its outermost texels are 0, so clamping past its edge is open ground. */
export function courtMask(c: Court, discs: readonly Circle[], pools: readonly Pool[], size: number = COURT.size): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 2)
  const half = maskHalf(c, discs)
  for (let j = 1; j < size - 1; j++) {
    for (let i = 1; i < size - 1; i++) {
      const x = ((i + 0.5) / size - 0.5) * 2 * half
      const z = ((j + 0.5) / size - 0.5) * 2 * half
      const o = (j * size + i) * 2
      out[o] = Math.round(courtAt(c, discs, x, z) * 255)
      out[o + 1] = Math.round(dampAt(pools, x, z) * 255)
    }
  }
  return out
}

// ---- the props ------------------------------------------------------------------------------------------------------

export type Dressing = 'shrine' | 'canyon' | 'columns'

export interface ArenaProp {
  /** a stone column, a run of temple wall (along its yaw), a sandstone stack */
  kind: 'column' | 'wall' | 'stack'
  x: number
  z: number
  yaw: number
  /** column / stack radius at the foot (m); a wall's half thickness */
  r: number
  /** height (m); a wall's when whole */
  h: number
  /** a wall's length (m) */
  len: number
  seed: number
}

/** Two props stand either together (touching) or at least this far apart (m): two fighters' width, never a trap. */
export const PROP_GAP = 2.2

/** A prop's solid circles. A wall is a row of circles that overlap, so nobody slips into it or through it. */
export function propCircles(p: ArenaProp): { x: number; z: number; r: number }[] {
  if (p.kind !== 'wall') return [{ x: p.x, z: p.z, r: p.r }]
  const n = Math.max(2, Math.ceil(p.len / p.r) + 1)
  const reach = p.len / 2 - p.r
  return Array.from({ length: n }, (_, i) => {
    const u = (i / (n - 1)) * 2 - 1
    return { x: p.x + Math.sin(p.yaw) * reach * u, z: p.z + Math.cos(p.yaw) * reach * u, r: p.r }
  })
}

const clear = (a: readonly Circle[], b: readonly Circle[], gap: number): boolean =>
  a.every((p) => b.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= p.r + q.r + gap))

/** The torii's pillars (trial-visuals.ts draws them 2.6 m either side of the middle), solid. */
export const toriiPosts = (): Circle[] =>
  TRIAL.torii.flatMap((t) => [-2.6, 2.6].map((s) => ({ x: t.x + Math.cos(t.yaw) * s, z: t.z - Math.sin(t.yaw) * s, r: 0.42 })))

/** The meadow's outcrops, solid: each a cluster of rocks, so no gap inside one is wide enough to slip into. */
export const meadowSolids = (): Circle[] => meadowRocks().map((r) => ({ x: r.x, z: r.z, r: r.r * 0.86 }))

/** A map's props: the same every time. Whatever would stand in water, on another prop or in a way is left out. */
export function arenaProps(def: MapDef): ArenaProp[] {
  if (!def.dressing) return []
  const rnd = mulberry(7411)
  const out: ArenaProp[] = []
  const taken: Circle[] = arenaPools(def).map((p) => ({ x: p.x, z: p.z, r: p.r * 0.9 }))
  const add = (p: ArenaProp, gap = PROP_GAP): boolean => {
    const c = propCircles(p)
    if (c.some((k) => ruinAt(k.x, k.z, k.r + 1.2)) || !clear(c, taken, gap)) return false
    out.push(p)
    taken.push(...c)
    return true
  }
  if (def.dressing === 'shrine') {
    // the kit's trees and fences keep their places (trial-field.ts); its farmhouses gave way to the temple's walls
    for (const p of trialLayout().props) if (!p.kind.startsWith('ruin')) taken.push({ x: p.x, z: p.z, r: p.kind === 'fence' ? 1.6 : 0.5 })
    // what is left of the precinct wall, right round the court
    // (broken by the shell craters: a run that would stand in one is tried a little to the side, then shorter)
    for (let i = 0; i < 12; i++) {
      if (i % 6 === 0) continue // the torii's ways in and out
      const seed = rnd() * 100
      tries: for (const len of [15.5, 11, 7.5]) {
        for (const off of [0, 0.07, -0.07, 0.13, -0.13]) {
          const a = (i / 12) * Math.PI * 2 + off
          if (add({ kind: 'wall', x: Math.sin(a) * 38.5, z: Math.cos(a) * 38.5, yaw: a + Math.PI / 2, r: 0.6, h: 4.3, len, seed })) break tries
        }
      }
    }
    // the colonnade round the court, open towards the torii at both ends
    for (let i = 0; i < 18; i++) {
      const a = ((i + 0.5) / 18) * Math.PI * 2
      const x = Math.sin(a) * 32.5
      const z = Math.cos(a) * 32.5
      const h = rnd() < 0.4 ? 5.2 : 1.3 + rnd() * 2.6
      const seed = rnd() * 100
      if (nearTouches(x, z, 1.2)) continue
      add({ kind: 'column', x, z, yaw: a, r: 0.62, h, len: 0, seed })
    }
  } else if (def.dressing === 'canyon') {
    // sandstone stacks at the foot of the canyon's walls, past the end of Trial 2's field (`bending-world.ts` FIELD)
    for (let i = 0; i < 90 && out.length < 13; i++) {
      const a = rnd() * Math.PI * 2
      const d = 66 + rnd() * 16
      const h = 5 + rnd() * 11
      add({ kind: 'stack', x: Math.sin(a) * d, z: Math.cos(a) * d, yaw: rnd() * 6.28, r: 1.2 + h * 0.16, h, len: 0, seed: rnd() * 100 }, 5)
    }
  } else {
    // eight columns round the fort's court, in pairs between the four ways in
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 4 + Math.floor(i / 2) * (Math.PI / 2) + (i % 2 ? 0.27 : -0.27)
      const h = rnd() < 0.5 ? 5.6 : 1.6 + rnd() * 2.6
      add({ kind: 'column', x: Math.sin(a) * 29, z: Math.cos(a) * 29, yaw: a, r: 0.68, h, len: 0, seed: rnd() * 100 })
    }
  }
  return out
}
