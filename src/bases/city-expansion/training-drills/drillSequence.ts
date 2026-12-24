// The Training Yard's drills as rules (pure: no DOM, no three.js): which presses each drill asks for and when, and how
// well each one was met. The combo's beats are the game's own blows (combo.ts), the flip's are its three jumps (move.ts),
// the ability drill's are the buttons of the player's first move page. Tests in training-drills.test.ts.
import { COMBOS, blowGap } from '../../../game/combo.ts'
import type { ElementId } from '../../../game/elements.ts'
import type { FlipDir } from '../../../game/flip-arc.ts'
import { makeRng } from '../../core/index.ts'

export type DrillId = 'combo' | 'abilities' | 'flips'
export const DRILL_IDS: readonly DrillId[] = ['combo', 'abilities', 'flips']
export type DrillLevel = 'novice' | 'adept' | 'master'
export const DRILL_LEVELS: readonly DrillLevel[] = ['novice', 'adept', 'master']

export interface LevelTuning {
  /** seconds off the beat that are still perfect, and still good */
  perfect: number
  good: number
  /** the combo's speed against a real fight's, and how many whole chains */
  pace: number
  chains: number
  /** ability targets, and seconds from one to the next */
  targets: number
  every: number
  /** flips, and seconds from one take-off to the next */
  flips: number
  rest: number
}

export const DRILL = {
  /** seconds of count-in before the first beat */
  lead: 3,
  /** a press this far ahead of its beat (s) spoils it; further ahead it is no answer to it at all */
  early: 0.4,
  /** seconds from a chain's last blow (its own rest over) to the next chain */
  breath: 0.7,
  /** seconds after the last beat until the drill is over: the last blow, or flip, is still seen */
  tail: 1.5,
  /** the boost comes this long after the take-off, the flip this long after the boost: near the top of each rise */
  boost: 0.34,
  flip: 0.36,
  /** how many places the ability targets have */
  lanes: 3,
  /** what a beat met well is worth against a perfect one */
  goodShare: 0.6,
  levels: {
    novice: { perfect: 0.09, good: 0.19, pace: 0.7, chains: 3, targets: 10, every: 2, flips: 5, rest: 4.4 },
    adept: { perfect: 0.07, good: 0.15, pace: 0.85, chains: 4, targets: 14, every: 1.6, flips: 6, rest: 3.9 },
    master: { perfect: 0.05, good: 0.11, pace: 1, chains: 5, targets: 18, every: 1.25, flips: 8, rest: 3.5 },
  } as Readonly<Record<DrillLevel, LevelTuning>>,
} as const

/** What a beat asks for. */
export type Ask =
  | { readonly kind: 'punch'; /** which blow of the chain */ readonly step: number }
  | { readonly kind: 'move'; /** which button of the page */ readonly slot: number; readonly lane: number }
  | { readonly kind: 'jump'; readonly stage: 'jump' | 'boost' }
  | { readonly kind: 'flip'; readonly dir: FlipDir }

/** What the hands did. A jump carries the way the stick was pushed. */
export type Press =
  | { readonly kind: 'punch' }
  | { readonly kind: 'move'; readonly slot: number }
  | { readonly kind: 'jump'; readonly dir: FlipDir }

export interface Beat {
  /** seconds from the drill's start (a flip's later presses move with its first) */
  at: number
  readonly ask: Ask
  /** beats of one chain, or one flip */
  readonly group: number
  /** it cannot be met once an earlier one of its group was missed */
  readonly needs: boolean
}

export type Verdict = 'perfect' | 'good' | 'early' | 'late' | 'wrong' | 'lost'
export const isHit = (v: Verdict): boolean => v === 'perfect' || v === 'good'

export interface Judgement {
  beat: number
  verdict: Verdict
  /** seconds off the beat: below 0 = too soon (0 for a beat nobody answered) */
  off: number
}

function comboBeats(el: ElementId, l: LevelTuning): Beat[] {
  const out: Beat[] = []
  let at: number = DRILL.lead
  for (let group = 0; group < l.chains; group++) {
    COMBOS[el].forEach((_, step) => {
      out.push({ at, ask: { kind: 'punch', step }, group, needs: false })
      at += blowGap(el, step) / l.pace
    })
    at += DRILL.breath
  }
  return out
}

/** Every slot comes up, and never the same button or place twice running. */
function moveBeats(l: LevelTuning, slots: number, seed: number): Beat[] {
  const rng = makeRng(seed)
  const pick = (n: number, not: number): number => {
    if (n < 2) return 0
    const i = Math.floor(rng() * (not < 0 ? n : n - 1))
    return not >= 0 && i >= not ? i + 1 : i
  }
  const out: Beat[] = []
  let bag: number[] = []
  let slot = -1
  let lane = -1
  for (let i = 0; i < l.targets; i++) {
    if (!bag.length) bag = Array.from({ length: slots }, (_, s) => s)
    const can = bag.filter((s) => s !== slot)
    slot = can.length ? can[Math.floor(rng() * can.length)] : pick(slots, slot)
    bag = bag.filter((s) => s !== slot)
    lane = pick(DRILL.lanes, lane)
    out.push({ at: DRILL.lead + i * l.every, ask: { kind: 'move', slot, lane }, group: i, needs: false })
  }
  return out
}

/** Back, left, right, and round again; from Adept on the order is shuffled, each way still as often. */
export function flipOrder(n: number, level: DrillLevel, seed: number): FlipDir[] {
  const ways: readonly FlipDir[] = ['back', 'left', 'right']
  const out = Array.from({ length: n }, (_, i) => ways[i % ways.length])
  if (level === 'novice') return out
  const rng = makeRng(seed)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function flipBeats(l: LevelTuning, level: DrillLevel, seed: number): Beat[] {
  return flipOrder(l.flips, level, seed).flatMap((dir, group): Beat[] => {
    const at = DRILL.lead + group * l.rest
    return [
      { at, ask: { kind: 'jump', stage: 'jump' }, group, needs: true },
      { at: at + DRILL.boost, ask: { kind: 'jump', stage: 'boost' }, group, needs: true },
      { at: at + DRILL.boost + DRILL.flip, ask: { kind: 'flip', dir }, group, needs: true },
    ]
  })
}

export interface DrillSetup {
  drill: DrillId
  level: DrillLevel
  element: ElementId
  seed: number
  /** buttons on the move page (the ability drill) */
  slots?: number
}

export function drillBeats(o: DrillSetup): Beat[] {
  const l = DRILL.levels[o.level]
  if (o.drill === 'combo') return comboBeats(o.element, l)
  return o.drill === 'flips' ? flipBeats(l, o.level, o.seed) : moveBeats(l, Math.max(1, o.slots ?? 5), o.seed)
}

/** One go at a drill. `stepRun` lets time pass, `pressRun` is a press; both say what they decided. */
export interface DrillRun {
  readonly setup: DrillSetup
  readonly beats: Beat[]
  readonly verdicts: (Judgement | null)[]
  /** seconds since the start, and when it is over */
  t: number
  readonly end: number
  /** the first beat nobody has answered yet */
  next: number
}

export function startRun(setup: DrillSetup): DrillRun {
  const beats = drillBeats(setup)
  return { setup, beats, verdicts: beats.map(() => null), t: 0, end: beats[beats.length - 1].at + DRILL.tail, next: 0 }
}

export const runOver = (r: DrillRun): boolean => r.t >= r.end && r.next >= r.beats.length

/** Seconds until the first beat (0 once it has come). */
export const countIn = (r: DrillRun): number => Math.max(0, r.beats[0].at - r.t)

function settle(r: DrillRun, verdict: Verdict, off: number): Judgement[] {
  const beat = r.beats[r.next]
  const out: Judgement[] = [{ beat: r.next, verdict, off }]
  r.next++
  // nobody boosts or flips without having left the ground: the rest of that jump is lost with it
  if (beat.needs && !isHit(verdict)) while (r.beats[r.next]?.group === beat.group) out.push({ beat: r.next++, verdict: 'lost', off: 0 })
  for (const j of out) r.verdicts[j.beat] = j
  return out
}

/** Time passes: beats that nobody answered are late. */
export function stepRun(r: DrillRun, dt: number): Judgement[] {
  if (dt > 0) r.t += dt
  const { good } = DRILL.levels[r.setup.level]
  const out: Judgement[] = []
  while (r.next < r.beats.length && r.t - r.beats[r.next].at > good) out.push(...settle(r, 'late', 0))
  return out
}

function answers(ask: Ask, p: Press): boolean {
  if (ask.kind === 'flip') return p.kind === 'jump' && p.dir === ask.dir
  if (ask.kind === 'move') return p.kind === 'move' && p.slot === ask.slot
  return p.kind === ask.kind
}

/** A press, `after` seconds after the last step. Empty when no beat was near enough to be meant. */
export function pressRun(r: DrillRun, p: Press, after = 0): Judgement[] {
  const beat = r.beats[r.next]
  if (!beat) return []
  const { perfect, good } = DRILL.levels[r.setup.level]
  const off = r.t + Math.max(0, after) - beat.at
  if (off < -DRILL.early) return []
  // (the step that calls it late has not come yet)
  if (off > good) return settle(r, 'late', off)
  if (!answers(beat.ask, p)) return settle(r, 'wrong', off)
  if (off < -good) return settle(r, 'early', off)
  // the boost and the flip follow the jump as it really was
  if (beat.needs) for (let i = r.next + 1; r.beats[i]?.group === beat.group; i++) r.beats[i].at += off
  return settle(r, Math.abs(off) <= perfect ? 'perfect' : 'good', off)
}
