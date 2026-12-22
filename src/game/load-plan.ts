// The loading screen's plan (Tim 16 Dec: "when you first log on ... a loading screen ... the characters fighting in
// the background ... it loads everything up ... when you start a match ... a visual ... and in the background it's
// loading everything up ... for every mode ... really fast loading and not glitchy"), pure: no DOM, no Three.
//
// One screen (`#boot` in index.html, driven by `loading-screen.ts`) covers both the page's first load and every match
// start. Its art moves on CSS alone (opacity and transform), so it keeps moving while the page is busy building.
// This file holds what the bar shows (each stage's share of the bar), the tips, and when the screen may lift.

export type BootStage = 'script' | 'field' | 'captains' | 'shaders' | 'moves' | 'crowd' | 'done'
export type MatchStage = 'field' | 'captains' | 'warm' | 'muster' | 'shaders' | 'settle' | 'done'

export const LOAD = {
  /** where each stage starts on the bar (0..1); a stage fills up to the next one */
  boot: { script: 0.04, field: 0.12, captains: 0.4, shaders: 0.62, moves: 0.74, crowd: 0.88, done: 1 } as Record<BootStage, number>,
  match: { field: 0.05, captains: 0.4, warm: 0.55, muster: 0.65, shaders: 0.72, settle: 0.9, done: 1 } as Record<MatchStage, number>,
  /** what the line under the bar says in each stage */
  bootText: {
    script: 'Opening the gates',
    field: 'Raising the field',
    captains: 'Gathering the captains',
    shaders: 'Tempering the armour',
    crowd: 'Mustering the armies',
    moves: 'Readying the elements',
    done: 'Ready',
  } as Record<BootStage, string>,
  matchText: {
    field: 'Raising the field',
    captains: 'Gathering the captains',
    warm: 'Readying the elements',
    muster: 'Mustering the armies',
    shaders: 'Tempering the armour',
    settle: 'Taking the field',
    done: 'Hajime',
  } as Record<MatchStage, string>,
  /** the page's first load lifts once the menu is usable and warm, or this long after the menu was usable (s) */
  bootCap: 20,
  /** a match start lifts at the latest this long after it began (s), ready or not */
  matchCap: 30,
  /** waiting for the warm-up to finish before a match: at most this long (s) */
  warmCap: 18,
  /** frames drawn under the screen once everything is in (the first frames upload textures and settle) */
  settleFrames: 4,
  /** a frame slower than this (ms) under the screen means the first frames are still catching up */
  smoothMs: 120,
  /** the most frames waited for the frame time to calm down */
  settleMax: 30,
  /** once every captain is in, lift after this many seconds even if the frames are still slow (a slow device
   *  never gets smooth frames; more waiting only costs it time) */
  settleQuiet: 3,
  /** fade out (s) */
  fade: 0.45,
}

/** The bar's share for a stage, `inner` (0..1) through it. */
export function stageShare<S extends string>(plan: Record<S, number>, order: readonly S[], stage: S, inner = 0): number {
  const i = order.indexOf(stage)
  if (i < 0) return 0
  const from = plan[stage]
  const to = i + 1 < order.length ? plan[order[i + 1]] : 1
  return from + (to - from) * Math.max(0, Math.min(1, inner))
}

export const BOOT_ORDER: readonly BootStage[] = ['script', 'field', 'captains', 'shaders', 'moves', 'crowd', 'done']
export const MATCH_ORDER: readonly MatchStage[] = ['field', 'captains', 'warm', 'muster', 'shaders', 'settle', 'done']

/** The bar never runs backwards: the share shown is the most reached so far. */
export function barShare(shown: number, next: number): number {
  return Math.max(shown, Math.min(1, next))
}

export interface SettleView {
  /** captain models still loading or being built for fighters on the field */
  pending: number
  /** frames drawn under the screen since the match was set up */
  frames: number
  /** the last frame's time (ms) */
  lastMs: number
  /** seconds since the match start began */
  waited: number
  /** seconds since every captain was in (0 while any is pending) */
  quiet?: number
}

/** May the screen lift? Every captain in, a few frames drawn and running smoothly, or the cap reached. */
export function settled(v: SettleView): boolean {
  if (v.waited >= LOAD.matchCap) return true
  if (v.pending > 0) return false
  if (v.frames < LOAD.settleFrames) return false
  return v.lastMs <= LOAD.smoothMs || v.frames >= LOAD.settleMax || (v.quiet ?? 0) >= LOAD.settleQuiet
}

/**
 * `waited` for a match, from its whole loading time and the time since it began to settle (seconds): however long the
 * downloads before took, the first frames keep a few seconds of their own.
 */
export function settleWaited(total: number, since: number): number {
  return Math.min(total, LOAD.matchCap - LOAD.settleQuiet - 1 + since)
}

/** Elements whose captains a match needs before it starts: one on one, the two fighters; otherwise all four. */
export function captainsFor(duelish: boolean, player: string, foe: string | null, all: readonly string[]): string[] {
  if (duelish) return foe && foe !== player ? [player, foe] : [player]
  return [...all]
}

/** Tips shown while loading (one at random). Plain hints about the game, no franchise names. */
export const LOAD_TIPS: readonly string[] = [
  'Sprint and dodge: the Element Charge bursts through foes and knocks their attacks away.',
  'Hold the element button to charge a bigger shot.',
  'A timed block parries: the attacker staggers.',
  'Lock on with Tab (or tap the foe) to circle them.',
  'Gates open for your side and shut when foes come near.',
  'Low walls and rubble can be vaulted at a run.',
  'Fire burns longer on dry grass; water puts it out.',
  'Your Energy comes back when you stop spending it.',
  'In the Trial, read your foe: it steps in, strikes, and steps back out. Punish the gap.',
  'Swing and miss up close, and a good foe will make you pay for it.',
  'Swipe the element button to change moves on a phone.',
]

/** A tip by a 0..1 roll. */
export function pickTip(roll: number): string {
  return LOAD_TIPS[Math.min(LOAD_TIPS.length - 1, Math.floor(roll * LOAD_TIPS.length))]
}
