// Pure: where the arenas' masonry stands and how much of it is left, how dense the far woods are, and every number of it.
// No Three.js, no page. Metres; an angle is x = sin a, z = cos a (the game's).

export type Tier = 'low' | 'medium' | 'high'
export const tierOf = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** The one-on-one arenas (`isDuelMode` in src/game/modes.ts). */
export const ARENA_MODES: readonly string[] = ['duel', 'trial', 'trial2']

/** Drawn from the match's intro until its end screen is left. */
export const wanted = (mode: string, phase: string): boolean => phase !== 'menu' && ARENA_MODES.includes(mode)

/** Nothing of ours stands nearer the middle than this: the fighters are held inside 24 m (`DUEL.ring` + 2) and the camera
 *  stands up to ~8 m behind one at the edge. */
export const KEEP_CLEAR = 42

/** A stone palette: multipliers on the ashlar picture (as the coliseum's), its moss, and its rain streaks. */
export interface Stone {
  readonly wall: readonly [number, number, number]
  /** dressed parts: mouldings, voussoirs, pillars, carving */
  readonly dressed: readonly [number, number, number]
  readonly moss: number
  readonly streaks: number
}

/** One arena's ruined arcade. */
export interface Ring {
  /** the arcade's line (m from the middle) */
  readonly r: number
  /** 1 = a bay 5.4 m wide and the whole front ~14.5 m tall */
  readonly scale: number
  readonly stone: Stone
  /** how much of it still stands, 0..1 (the share of bays kept whole up to the parapet) */
  readonly whole: number
  readonly seed: number
  /** a monumental pillar at each end of a run, and this many more within long runs */
  readonly pillars: number
}

export const RINGS: Readonly<Record<string, Ring>> = {
  // the drowned shrine: grey granite, wet and green with moss, past its broken precinct and the four gates
  'drowned-field': {
    r: 72, scale: 1, whole: 0.42, seed: 913, pillars: 2,
    stone: { wall: [1.62, 1.6, 1.52], dressed: [1.78, 1.74, 1.64], moss: 0.85, streaks: 0.8 },
  },
  // the canyon's dry river bed: warm sandstone, larger and further off, past the stacks
  'tide-meadow': {
    r: 90, scale: 1.25, whole: 0.5, seed: 4271, pillars: 2,
    stone: { wall: [2.25, 1.72, 1.24], dressed: [2.4, 1.86, 1.36], moss: 0.12, streaks: 0.55 },
  },
}

/** The coliseum's crown (the Ruined Plain's Duel): merlons on the arcade's coping and a carved band under it. */
export const CROWN = {
  /** a merlon: wide, high, its share of the coping's depth, and the crenel between two */
  merlon: 0.82, high: 1.05, deep: 0.62, gap: 0.62,
  /** the low wall the merlons stand on */
  parapet: 0.42,
  /** the carved band between the capitals, under the coping */
  band: 0.5,
  /** the coliseum's own colours (bowl.ts STONE and WORN) */
  stone: [1.95, 1.7, 1.36] as const,
  worn: [2.15, 1.9, 1.54] as const,
} as const

/** A bay of the arcade at scale 1. Everything is measured from the arcade's floor `y0` (the top of its steps). */
export const BAY = {
  wide: 5.4,
  /** the wall's depth, a pier's width, the arch's spring over the floor */
  deep: 2.3, pier: 1.55, spring: 4.3,
  /** the pilaster on a pier's face: wide, how far it stands out, its foot and head */
  pilaster: 0.86, stand: 0.2, base: 0.38, capital: 0.46,
  /** the entablature: architrave, frieze, cornice (and how far the cornice reaches out) */
  architrave: 0.42, frieze: 0.86, cornice: 0.56, reach: 0.46,
  /** the upper storey: its height, its window's half width and spring, the string course on it */
  upper: 3.3, window: 0.72, windowSpring: 1.35, course: 0.24,
  /** the parapet's wall, and the merlons on it */
  parapet: 0.56, merlon: 0.84, merlonHigh: 1.0,
  /** voussoirs round the big arch, how far each stands out, the keystone's */
  voussoirs: 11, proud: 0.06, key: 0.16,
  /** steps under the floor, and how far down the foundation goes under the lowest ground */
  step: 0.3, under: 1.4,
} as const

/** The heights in a bay over its floor (scale 1), from the arch's spring up to the merlons' tops. */
export function bayLevels(scale: number) {
  const k = scale
  const spring = BAY.spring * k
  const arch = ((BAY.wide - BAY.pier) / 2) * k
  const crown = spring + arch
  const entablature = crown + 0.78 * k
  const frieze = entablature + BAY.architrave * k
  const cornice = frieze + BAY.frieze * k
  const lower = cornice + BAY.cornice * k
  const upper = lower + BAY.upper * k
  const parapet = upper + BAY.course * k
  const merlons = parapet + BAY.parapet * k
  const top = merlons + BAY.merlonHigh * k
  return { spring, arch, crown, entablature, frieze, cornice, lower, upper, parapet, merlons, top }
}

/** How much of a bay still stands: 0 stumps of its piers, 1 the lower arches with their entablature broken off, 2 the
 *  lower storey, 3 and the upper storey without its parapet, 4 all of it. */
export type Stands = 0 | 1 | 2 | 3 | 4

/** What the arcade has to keep clear of, as angles round the middle: half widths (rad). */
export interface Opening { readonly a: number; readonly half: number }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** True when angle `a` lies in an opening. */
export const inOpening = (a: number, open: readonly Opening[]): boolean => {
  for (let i = 0; i < open.length; i++) if (Math.abs(wrap(a - open[i].a)) < open[i].half) return true
  return false
}

/** Seeded random numbers (mulberry32). */
export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A run of bays without a break: the first bay's angle and how many. */
export interface Run { readonly from: number; readonly bays: number; readonly stands: readonly Stands[] }

/** Circles on the ground that the arcade must not stand on (pools, props, gates). */
export type Circle = { readonly x: number; readonly z: number; readonly r: number }

/**
 * The arcade's runs round a ring: bays one after another, leaving the openings, anything in `taken`, and gaps where it
 * has fallen altogether. Each bay is told how much of it stands: whole in the middle of a run, lower towards its broken
 * ends. The same every time for one ring.
 */
export function layRuns(ring: Ring, open: readonly Opening[], taken: readonly Circle[]): Run[] {
  const wide = BAY.wide * ring.scale
  const n = Math.floor((Math.PI * 2 * ring.r) / wide)
  const step = (Math.PI * 2) / n
  const rnd = rng(ring.seed)
  const free: boolean[] = []
  for (let i = 0; i < n; i++) {
    const a0 = i * step
    const a1 = a0 + step
    let ok = !inOpening(a0, open) && !inOpening(a1, open) && !inOpening(a0 + step / 2, open)
    for (let k = 0; ok && k < taken.length; k++) {
      const c = taken[k]
      for (const a of [a0, a0 + step / 2, a1]) {
        const dx = Math.sin(a) * ring.r - c.x
        const dz = Math.cos(a) * ring.r - c.z
        const room = c.r + BAY.deep * ring.scale + 1.2
        if (dx * dx + dz * dz < room * room) ok = false
      }
    }
    free.push(ok)
  }
  // where whole stretches have fallen: two or three short gaps in every long free stretch
  for (let i = 0; i < n; i++) if (free[i] && rnd() < 0.075) {
    const len = 1 + Math.floor(rnd() * 2.2)
    for (let k = 0; k < len; k++) free[(i + k) % n] = false
  }
  // start counting just after a break, so no run is cut in two at angle 0
  let start = free.indexOf(false)
  if (start < 0) start = 0
  const out: Run[] = []
  let i = 0
  while (i < n) {
    const at = (start + i) % n
    if (!free[at]) { i++; continue }
    let len = 0
    while (i + len < n && free[(start + i + len) % n]) len++
    if (len >= 2) {
      const stands: Stands[] = []
      for (let k = 0; k < len; k++) stands.push(standing(k, len, ring.whole, rnd))
      out.push({ from: at * step, bays: len, stands })
    }
    i += len
  }
  return out
}

/** How much of the `k`th of `len` bays still stands: lower towards the run's broken ends, now and then a bay more fallen. */
export function standing(k: number, len: number, whole: number, rnd: () => number): Stands {
  const end = Math.min(k, len - 1 - k)
  let s: number = end === 0 ? 1 : end === 1 ? 2 : end === 2 ? 3 : 4
  if (s === 4 && rnd() > whole + 0.32) s = 3
  if (s >= 3 && rnd() < 0.1) s = 2
  if (end === 0 && rnd() < 0.35) s = 0
  return s as Stands
}

// ---- the far woods ---------------------------------------------------------------------------------------------------

/** Clumps of trees on the field-day hills (`ref-vibrant-arena-atmosphere`), and a forested ridge behind every arena. */
export const WOODS = {
  /** rows of clumps out from the hills' first ring, and how far apart two are along a row (m, grows with distance) */
  rows: 64, spacing: 14, spacingFar: 0.004,
  /** a clump's height (m) near and how much it grows with distance; it is this many times as wide */
  tall: 12, tallFar: 0.013, wide: 1.55,
  /** the most clumps, and the share of them drawn on each tier */
  most: 5200,
  share: { low: 0.4, medium: 0.7, high: 1 } as Readonly<Record<Tier, number>>,
  /** how far into the hill a clump's foot is sunk (share of its height) */
  sink: 0.22,
} as const

/** The forested ridge: two bands of hills all round, far behind the arena's own country, crowned with trees. */
export const RIDGE = {
  /** angular steps round, and for each band: slope of its lowest and highest crest (tan of the angle over the horizon),
   *  how many waves go round, its far air share, its depth (as `behind`), and the treeline's height (slope) */
  round: { low: 160, medium: 240, high: 360 } as Readonly<Record<Tier, number>>,
  bands: [
    { lo: 0.05, hi: 0.115, waves: [5, 12, 26], seed: 3.7, haze: 0.62, at: 0.999988, trees: 0.0065 },
    { lo: 0.03, hi: 0.08, waves: [8, 19, 43], seed: 9.1, haze: 0.42, at: 0.999984, trees: 0.009 },
  ],
} as const

/** A soft ridge line, 0..1, closed all round (whole numbers of waves a turn), the same for both bands but for the seed. */
export function ridgeShape(a: number, waves: readonly number[], seed: number): number {
  const v = 0.5 + 0.28 * Math.sin(a * waves[0] + seed) + 0.14 * Math.sin(a * waves[1] + seed * 1.7) + 0.08 * Math.sin(a * waves[2] + seed * 2.9)
  return Math.min(1, Math.max(0, v))
}

/** A band's crest at angle a, as a slope over the horizon. */
export function ridgeCrest(band: number, a: number): number {
  const b = RIDGE.bands[band]
  return b.lo + (b.hi - b.lo) * ridgeShape(a, b.waves, b.seed)
}
