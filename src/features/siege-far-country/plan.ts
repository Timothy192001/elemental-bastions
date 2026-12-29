// The country round a base siege's field: the lie of the land and where its woods stand. Pure numbers, metres, the world of
// `stage3/ground.ts` (the attackers' camp at -z, the base round the middle). Nothing here is ever reached: the hero is held to
// `HELD`, soldiers to the roads.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { valueNoise } from '../../game/terrain.ts'

/** Where the hero can stand at all (`Stage3.update`, `ground.field.bounds`). */
export const HELD = { x: 60, minZ: -173.2, maxZ: 43 } as const

export const COUNTRY = {
  /** the valley's floor is left as it is: past this the land begins to rise */
  floor: { x: 84, minZ: -174, maxZ: 66 },
  /** towards the attackers' camp the sides come closer, to this half width */
  neck: { x: 67, from: -96, to: -158 },
  /** the field's own ground: half its side, and where its dike begins (`siegeMap`: `fieldLimit` 176 less `rimInset` 2) */
  half: 190,
  dike: 174,
  /** from this far out (m from the middle) the field's fog gives way to the far haze, so the hills are not lost in white */
  hazeFrom: 44,
  /** the valley's sides: how far they take to rise (at the camp's back: `south`), and how high */
  side: { reach: 96, south: 58, up: 16 },
  /** the hills behind them */
  hills: { from: 84, crest: 236, low: 17, high: 58, end: 300 },
  /** how far the new land starts under the old, and in how many metres it comes out */
  tuck: { by: 0.35, over: 5 },
  sectors: 12,
  /** steps of the land, outward and (per sector) round */
  rings: [0, 2, 4, 6, 8, 10, 12, 14, 17, 21, 26, 32, 39, 47, 56, 66, 77, 89, 102, 116, 131, 147, 164, 182, 200, 218, 236, 254, 276, 300],
  around: 16,
} as const

export interface Out {
  /** metres outside the valley's floor, 0 on it */
  e: number
  /** how much of that is towards the attackers' camp, 0-1: there the hill rises sooner */
  south: number
}

/** Half the width of the valley's floor. */
export const halfWidth = (z: number): number => COUNTRY.floor.x - (COUNTRY.floor.x - COUNTRY.neck.x) * smooth(COUNTRY.neck.from, COUNTRY.neck.to, z)

/** Where a point lies outside the floor. */
export function outside(x: number, z: number, out: Out = { e: 0, south: 0 }): Out {
  const F = COUNTRY.floor
  const dx = Math.max(0, Math.abs(x) - halfWidth(z))
  const s = Math.max(0, F.minZ - z)
  const dz = s || Math.max(0, z - F.maxZ)
  out.e = Math.sqrt(dx * dx + dz * dz)
  out.south = out.e > 0 ? s / out.e : 0
  return out
}

/** 0 at `a`, 1 at `b`, whichever is the greater. */
function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The hills' crest line, 0-1, at a point: broad backs with saddles between them. */
const back = (x: number, z: number): number => {
  const l = Math.sqrt(x * x + z * z) || 1
  const u = (x / l) * 2.3
  const v = (z / l) * 2.3
  return Math.min(1, Math.max(0, 0.5 + 0.55 * valueNoise(u + 4.7, v - 2.1) + 0.28 * valueNoise(u * 2.6 - 1.3, v * 2.6 + 8.2)))
}

const probe: Out = { e: 0, south: 0 }

/**
 * Height of the country at a point, given the field's own ground there (`ground`: `heightAt`). Just below the field's ground on the
 * valley's floor, above it from a few metres out. The field's dike is not in it: the drawn ground is sunk there (`sunk`).
 */
export function landHeight(x: number, z: number, ground: number): number {
  const C = COUNTRY
  const { e, south } = outside(x, z, probe)
  const tuck = C.tuck.by * (1 - smooth(0, C.tuck.over, e))
  // (the field's swells run out into the slope; at its edge there is only the dike to ask for)
  const swell = Math.max(Math.abs(x), Math.abs(z)) < C.dike ? ground * (1 - smooth(10, 60, e)) : 0
  if (e === 0) return swell - tuck
  const knoll = valueNoise(x / 47 + 3.1, z / 47 - 8.4) * 3.4 * smooth(10, 70, e) + valueNoise(x / 17, z / 17 + 5.5) * 0.8 * smooth(8, 40, e)
  const H = C.hills
  const crest = H.low + (H.high - H.low) * back(x, z)
  const over = smooth(H.crest, H.end, e) * 0.45
  return swell - tuck + C.side.up * smooth(0, C.side.reach + (C.side.south - C.side.reach) * south, e) + knoll + crest * smooth(H.from, H.crest, e) * (1 - over)
}

/**
 * Where the field's own ground is drawn once the country lies over it: under it, from where that has come out; and level where its
 * dike would begin before that. `null`: as it was.
 */
export function sunk(x: number, z: number, ground: number): number | null {
  const { e } = outside(x, z, probe)
  const land = landHeight(x, z, ground)
  if (e > COUNTRY.tuck.over + 1.5) return Math.min(ground, land) - 2.5
  return Math.max(Math.abs(x), Math.abs(z)) > COUNTRY.dike ? land + 0.04 : null
}

/** Height of the ground as it is drawn at a point, for whoever stands or walks out there (in the walk-up the last ranks do). */
export function standsAt(x: number, z: number, own: (x: number, z: number) => number): number {
  const far = Math.max(Math.abs(x), Math.abs(z))
  const y = own(x, z)
  if (far < COUNTRY.dike && Math.abs(x) < COUNTRY.neck.x) return y
  return far > COUNTRY.dike || outside(x, z, probe).e > COUNTRY.tuck.over ? landHeight(x, z, y) : y
}

export interface Tree {
  x: number
  z: number
  /** height, m, and how wide its crown is */
  tall: number
  wide: number
  turn: number
  /** a pointed tree, or a round one */
  pointed: boolean
  /** which of the faction's leaves, 0-1 */
  hue: number
  /** near the field: drawn with leaves */
  near: boolean
  /** so far off that a crown is a few pixels */
  far: boolean
}

export const WOODS = {
  /** the first trees stand this far up the slope; the camp's back is on the wood's edge */
  from: 12,
  /** up to here they are drawn with the game's own leaves */
  leafy: 58,
  /** from here on they are drawn with the fewest triangles */
  outline: 118,
  /** m between trees, on the slopes and in the woods on the hills */
  gap: { slope: 9, wood: 7.1 },
  /** nothing stands behind the crest */
  to: 250,
  most: 5200,
} as const

/** How likely a spot is wooded, 0-1: groves on the valley's sides, woods with clearings on the hills. */
export function wooded(x: number, z: number, o: Readonly<Out>): number {
  if (o.e < WOODS.from || o.e > WOODS.to) return 0
  const n = 0.5 + 0.5 * valueNoise(x / 41 + 11.3, z / 41 + 2.7)
  const fine = 0.5 + 0.5 * valueNoise(x / 15 - 6.1, z / 15 + 9.9)
  const grove = smooth(0.5, 0.72, n * 0.7 + fine * 0.3)
  const hills = smooth(70, 150, o.e) * smooth(0.12, 0.34, n)
  // the wood at the camp's back comes down over the brow (not where the hero's camera can be)
  const camp = o.south > 0.6 ? 0.7 + 0.3 * fine : 0
  if (o.e < 16 && !camp) return 0
  return Math.max(grove * 0.8, hills * 0.95, camp)
}

/** Every tree of a siege's country, the same for the same faction. In no order: the first half of them is half of every wood. */
export function plantWoods(faction: FactionId): Tree[] {
  const rng = makeRng(`far-country ${faction}`.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7))
  const out: Tree[] = []
  const o: Out = { e: 0, south: 0 }
  const pointed = TREES[faction].pointed
  const reach = COUNTRY.floor.x + WOODS.to
  const step = WOODS.gap.wood
  for (let gz = COUNTRY.floor.minZ - WOODS.to; gz < COUNTRY.floor.maxZ + WOODS.to; gz += step) {
    for (let gx = -reach; gx < reach; gx += step) {
      const x = gx + rng() * step
      const z = gz + rng() * step
      const pick = rng()
      const size = rng()
      const turn = rng() * Math.PI * 2
      const hue = rng()
      const kind = rng()
      outside(x, z, o)
      const w = wooded(x, z, o)
      if (pick >= w * (o.e < 90 ? (step / WOODS.gap.slope) ** 2 : 1)) continue
      // woods of a kind stand together
      const p = kind * 0.5 + (0.5 + 0.5 * valueNoise(x / 60 - 2.2, z / 60 + 7.7)) * 0.5 < pointed
      const tall = (p ? 9.5 : 6.4) * (0.72 + size * 0.6)
      out.push({ x, z, tall, wide: tall * (p ? 0.27 : 0.44) * (0.9 + hue * 0.25), turn, pointed: p, hue, near: o.e < WOODS.leafy, far: o.e > WOODS.outline })
    }
  }
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(rng() * (i + 1))
    const t = out[i]
    out[i] = out[k]
    out[k] = t
  }
  return out.length > WOODS.most ? out.slice(0, WOODS.most) : out
}

export type Rgb = readonly [number, number, number]
/** Leaves (sRGB hex), how much of the wood is pointed, and the tint of the land on the hills, per faction defending. */
export const TREES: Readonly<Record<FactionId, { round: readonly number[]; needles: readonly number[]; pointed: number; meadow: Rgb; floor: Rgb }>> = {
  stone: { round: [0x5f6630, 0x77702f, 0x8a5a2c, 0x4f5f2c, 0x6b6a30], needles: [0x3d5230, 0x475c34], pointed: 0.42, meadow: [1.04, 1.02, 0.9], floor: [0.62, 0.6, 0.48] },
  tide: { round: [0x4d7350, 0x5b8258, 0x6a8c62], needles: [0x2e4f47, 0x385c50, 0x456a5c], pointed: 0.72, meadow: [0.95, 1.04, 1.04], floor: [0.55, 0.64, 0.6] },
  flame: { round: [0x74382a, 0x86492b, 0x5a3426, 0x8a5e32], needles: [0x3a3a2a, 0x46402c], pointed: 0.36, meadow: [1.05, 0.95, 0.85], floor: [0.58, 0.5, 0.44] },
  gale: { round: [0x748444, 0x8a8e4a, 0x9c8344, 0x5f7a42], needles: [0x4d6b45, 0x587850], pointed: 0.34, meadow: [1.08, 1.08, 0.94], floor: [0.66, 0.68, 0.54] },
}

/** Share of the trees drawn, by picture quality. */
export const SHARE = { low: 0.5, medium: 0.8, high: 1 } as const

/** Which sector (0 .. sectors - 1) a point belongs to, round the middle of the valley's floor. */
export function sectorOf(x: number, z: number): number {
  const F = COUNTRY.floor
  const a = Math.atan2(x, z - (F.minZ + F.maxZ) / 2) / (Math.PI * 2)
  return Math.min(COUNTRY.sectors - 1, Math.floor((a - Math.floor(a)) * COUNTRY.sectors))
}

/** A point of the land: `u` round it (0-1), `e` metres outside the floor. */
export function rimPoint(u: number, e: number): [number, number] {
  const F = COUNTRY.floor
  const cz = (F.minZ + F.maxZ) / 2
  const hz = (F.maxZ - F.minZ) / 2
  const a = u * Math.PI * 2
  const s = Math.sin(a)
  const c = Math.cos(a)
  // the ray from the middle meets the floor's edge here, then goes on to the rounded outline `e` metres out
  const inner = Math.min(F.x / Math.max(1e-9, Math.abs(s)), hz / Math.max(1e-9, Math.abs(c)))
  let lo = inner * 0.7
  let hi = inner + e * 2.5 + 0.001
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2
    if (outside(s * m, cz + c * m, probe).e <= e) lo = m
    else hi = m
  }
  return [s * lo, cz + c * lo]
}
