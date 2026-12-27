// Every number of the daylight, the hills, the turf and the impacts. Pure: no DOM, no three.js, nothing of the game's state.
import type { FactionId } from '../../bases/core/types.ts'
import type { Grade } from '../../game/grade.ts'
import type { SkyLook } from '../../game/sky.ts'

type RGB = [number, number, number]

/** One-on-one arenas: they get the clear day. (A siege runs from sunset into the night on purpose, and keeps its hours.) */
export const ARENAS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
/** Screens with no fight in them. */
export const QUIET: ReadonlySet<string> = new Set(['menu', 'base', 'visit', 'city'])
/** Hours a player picks on purpose, and which stay as they were picked. */
const CHOSEN: ReadonlySet<string> = new Set(['dawn', 'dusk', 'night'])

/** Whether an arena is played in the clear day. */
export const wantsDay = (mode: string, hour: string, weather: string): boolean =>
  ARENAS.has(mode) && !CHOSEN.has(hour) && weather === 'clear'

/** The clear day. Sky colours are display values (`sky.ts`), light colours are sRGB hex. */
export const DAY: SkyLook = {
  name: 'Bright meadow day',
  // from the side and high enough that shadows stay short, low enough that stone keeps a lit and a shaded face
  sunElevation: 48, sunAzimuth: 62, sunColor: 0xfff1d4, sunIntensity: 4.5,
  hemiSky: 0xd2e8ff, hemiGround: 0xa3ab82, hemiIntensity: 1.28,
  envIntensity: 0.52, exposure: 1.02, bladeGlow: 0.58, farDim: 2.4,
  fogColor: 0xcde6f6, fogNear: 210, fogFar: 980, haze: 0.04,
  horizon: [0.74, 0.89, 0.97], mid: [0.43, 0.69, 0.97], zenith: [0.15, 0.39, 0.87],
  glow: [1, 0.96, 0.82], cloudLit: [1, 1, 1], cloudShade: [0.84, 0.91, 0.98],
  // thin high cloud only: the round ones are drawn by backdrop.ts
  cloudCover: 0.4, cloudEdge: 0.3, cloudAlpha: 0.5,
}

/** The picture's own colours in it: full and clean, with hardly a dark corner. */
export const DAY_GRADE: Grade = { saturation: 1.12, contrast: 1.07, tint: [1, 1, 1], shadow: [0.98, 1, 1.03], high: [1.02, 1.01, 0.99], vignette: 0.07, lut: 0 }

/** What the base's sky and light go to by day; the hour's own warmth is left in the sun. */
export const CITY_DAY = {
  sun: 0xfff0d2, sky: 0xdcebff, bounce: 0xc4b592, rim: 0xe6f2ff, fog: 0xc6e2f4,
  /** how far each is brought there at full day */
  lean: { sun: 0.6, sky: 0.8, bounce: 0.6, rim: 0.6, fog: 0.9 },
  /** what is left of the haze */
  thin: 0.42,
  /** the open land outside the walls and the hills behind it */
  land: 0x6f9a48, hills: 0x6a9a50,
} as const
/** Stone and Gale live in green country; Flame's ash and Tide's snow stay in sight. */
export const GREEN: Readonly<Record<FactionId, number>> = { stone: 0.9, gale: 0.9, flame: 0.6, tide: 0.55 }

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 0..1: how much of the clear day the base's hour takes: all of it by day, none from twilight on. */
export function dayShare(sunElevation: number, moon: number): number {
  const up = 0.82 * smooth(6, 14, sunElevation) + 0.18 * smooth(14, 40, sunElevation)
  return up * (1 - Math.min(1, Math.max(0, moon)))
}

export type Tier = 'low' | 'medium' | 'high'
export const tierOf = (t: string | undefined): Tier => (t === 'low' || t === 'medium' ? t : 'high')

/** The impacts: at most `slots` at once, `chunks` pieces each. */
export const IMPACT = {
  slots: 12,
  chunks: 14,
  share: { low: 0.45, medium: 0.75, high: 1 } as Readonly<Record<Tier, number>>,
  /** with Reduce Motion: a few pieces, and a ring that does not run */
  calm: 0.3,
  /** seconds a ring glows, and a piece lies about */
  ring: 1.25,
  debris: 1.1,
  /** a second one this soon and this near (share of its radius) is the same impact told twice */
  same: 0.22,
  near: 0.7,
  /** how high over the ground a burst may be and still reach it (m); a fist's flash only if it is on the ground itself */
  high: 1.6,
  low: 0.4,
  /** the smallest burst that counts, of either kind */
  burst: 0.65,
  flash: 0.55,
} as const

/** Happenings of the player's moves that shake the ground, and from what size on. */
const GROUND: Readonly<Record<string, number>> = { slam: 0.9, stomp: 1.1, burst: 1.2 }
/** Size of the impact a happening makes, or 0. */
export const happening = (type: string, size: number): number => (size >= (GROUND[type] ?? Infinity) ? size * 0.9 : 0)

/** Size of the impact a burst of the game's makes `up` metres over the ground, or 0: blows at chest height make none. */
export function burstSize(size: number, up: number, small: boolean): number {
  if (small) return up <= IMPACT.low && size >= IMPACT.flash ? size : 0
  return up <= IMPACT.high && size >= IMPACT.burst ? size : 0
}

/** The ring's radius (m). */
export const ringRadius = (size: number): number => Math.min(5.4, Math.max(1.7, 1 + size * 1.55))

/** How many pieces fly. */
export const pieces = (tier: Tier, load: number, calm: boolean, size: number): number =>
  Math.max(2, Math.round(IMPACT.chunks * IMPACT.share[tier] * Math.min(1, Math.max(0.3, load)) * (calm ? IMPACT.calm : 1) * Math.min(1, 0.55 + size * 0.3)))

/** Each faction's impact: the ring's rim and heart, its pieces and what glows in them (linear light). */
export const DRESS: Readonly<Record<FactionId, { rim: RGB; heart: RGB; rock: RGB; spark: RGB; long: number }>> = {
  flame: { rim: [1.35, 0.26, 0.02], heart: [1.5, 0.78, 0.14], rock: [0.1, 0.075, 0.07], spark: [1.9, 0.62, 0.1], long: 1 },
  tide: { rim: [0.02, 0.42, 1.15], heart: [0.4, 1.05, 1.4], rock: [0.24, 0.52, 0.76], spark: [0.5, 1.2, 1.6], long: 1.9 },
  stone: { rim: [0.1, 0.72, 0.06], heart: [0.72, 1.05, 0.16], rock: [0.3, 0.25, 0.19], spark: [0.85, 1.25, 0.32], long: 1.1 },
  gale: { rim: [0.2, 0.74, 0.86], heart: [0.95, 1.25, 1.25], rock: [0.55, 0.53, 0.48], spark: [1.1, 1.4, 1.35], long: 1.35 },
}
export const ORDER: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

/** The rolling hills: rings of a heightfield round the eye, near to far (m), and how high they roll. */
export const HILLS = { from: 260, to: 1500, eye: 15, near: 58, far: 270, rings: { low: 14, medium: 20, high: 24 }, round: { low: 96, medium: 144, high: 192 } } as const
export const CLOUDS = { low: 7, medium: 11, high: 14 } as const

/** Turf round an arena: patches between these distances from its middle (m), by map. */
export const TURF: Readonly<Record<string, { from: number; to: number; n: number; size: readonly [number, number] }>> = {
  'ruined-plain': { from: 13, to: 29, n: 30, size: [1.6, 3.4] },
  'drowned-field': { from: 14, to: 70, n: 60, size: [1.8, 5] },
  'tide-meadow': { from: 12, to: 92, n: 120, size: [2.4, 7.5] },
}
/** In a base's yard. */
export const YARD = { tries: 420, n: 44, size: [1.3, 2.7] } as const
