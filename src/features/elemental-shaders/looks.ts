// What each faction shows where: numbers only.
import type { FactionId } from '../../bases/core/index.ts'

export type Look =
  | 'emberVortex' | 'lavaImpact' | 'waterCaustics' | 'frostRefraction'
  | 'earthShockwave' | 'monolithDustRing' | 'windRibbon' | 'goldenLeafTrail'

/** `glow`: lies under a fighter. `centre`: round the plaza's centrepiece (stone's dust would be spent before it came out
 *  from under the plinth). `burst`: a blow or a shell lands. `muzzle`: a cannon fires. */
export const LOOKS: Readonly<Record<FactionId, { glow: Look; centre: Look; burst: Look; muzzle: Look }>> = {
  flame: { glow: 'emberVortex', centre: 'emberVortex', burst: 'lavaImpact', muzzle: 'emberVortex' },
  tide: { glow: 'waterCaustics', centre: 'waterCaustics', burst: 'frostRefraction', muzzle: 'waterCaustics' },
  stone: { glow: 'monolithDustRing', centre: 'earthShockwave', burst: 'earthShockwave', muzzle: 'monolithDustRing' },
  gale: { glow: 'goldenLeafTrail', centre: 'goldenLeafTrail', burst: 'windRibbon', muzzle: 'windRibbon' },
}

/** These run once from the middle outwards. Left to loop they would beat every second, so they come in slow waves:
 *  one lasts this long, the next begins this long after it did (s). */
export const WAVES: Readonly<Partial<Record<Look, { lasts: number; every: number }>>> = {
  lavaImpact: { lasts: 3.2, every: 6 },
  earthShockwave: { lasts: 3, every: 6 },
  monolithDustRing: { lasts: 2.6, every: 2.8 },
}

/** The pool fades a wave as it goes: it starts this much brighter. */
export const WAVE_LEVEL = 1.6

/** These have no edge that runs outwards: a burst of them grows as a whole. */
export const GROWS: ReadonlySet<Look> = new Set<Look>(['frostRefraction', 'windRibbon', 'waterCaustics', 'emberVortex'])

export const DUEL = {
  /** the match is looked at so often (s); in between, the glow glides after its fighter */
  every: 0.05,
  /** farther than this between two looks is a new round, not a run (m) */
  jump: 2,
  /** the glow under a fighter: how wide (m), how bright at rest and just after a blow of theirs, how fast that goes (1/s),
   *  and how closely it follows (1/s) */
  glow: { r: 1.25, rest: { high: 0.14, low: 0 }, flare: 0.75, fade: 1.1, after: 24 },
  /** less health than this lost at once is a burn (`match-view.ts` of combat-siege found the same) */
  blow: 1.5,
  /** a blow's burst: how wide (m) at the least, what a hard one adds, the share of all health that is a hard one */
  burst: { r: 1.1, more: 1.5, hard: 0.1, lasts: 0.65, level: 0.9 },
  bursts: 3,
} as const

export const CITY = {
  /** a landmark's own circle (m, brightness) */
  centre: { r: 5.4, level: 0.6 },
  gate: { x: 0, z: 35, r: 3.1, level: 0.55 },
  citadel: { x: 0, z: -23.6, r: 3.1, level: 0.55 },
  /** asked for less motion: no waves, and the rest this much fainter */
  calm: 0.6,
  /** where a shell comes down: its own radius times `k` */
  shell: { k: 1, lasts: 1.1, level: 1 },
  throw: { k: 0.9, lasts: 0.6, level: 0.7, every: 0.15 },
  muzzle: { r: 0.95, lasts: 0.28, level: 0.5 },
  bursts: { high: 6, low: 3 },
  muzzles: 2,
} as const
