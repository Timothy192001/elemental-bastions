// The Dojo Trials as rules (pure: no DOM, no three.js): what each trial asks for and when, how well a press met its beat,
// and which medal that is worth. Blows, the parry window and the three-stage jump are the game's own (combo.ts, guard.ts,
// move.ts), so what is learned here holds in a fight. Tests in training-combos-dojo.test.ts.
import { makeRng } from '../../bases/core/index.ts'
import { COMBOS, COMBO_LAST, blowGap } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { GUARD } from '../../game/guard.ts'
import { makeMoveState, stepMove } from '../../game/move.ts'

export type TrialId = 'parry' | 'flow' | 'flip'
export const TRIAL_IDS: readonly TrialId[] = ['parry', 'flow', 'flip']
export type Act = 'block' | 'strike' | 'jump'

export interface TrialInfo {
  name: string
  /** what to do, in a line */
  line: string
  /** the buttons it uses */
  acts: readonly Act[]
}

export const TRIALS: Readonly<Record<TrialId, TrialInfo>> = {
  parry: { name: 'Parry Timing Trial', line: 'Eight attacks, faster and faster. Block just before each one lands.', acts: ['block'] },
  flow: { name: '5-Hit Elemental Flow Combo', line: "Your element's five blows, three times over. Strike on every beat.", acts: ['strike'] },
  flip: { name: 'Aerial Flip Counter', line: 'Jump the sweep, jump twice more to flip over your partner, then strike as you land.', acts: ['jump', 'strike'] },
}

/** Seconds round a beat in which a press counts: before it and after it. */
interface Window {
  early: number
  late: number
}

export const TUNING = {
  /** seconds before the first beat */
  lead: 3,
  /** ... and from the last one to the result: its blow or flip is still seen */
  tail: 1.4,
  /** a press this far ahead of its beat (s) spoils it; further ahead it is no answer to it */
  reach: 0.42,
  /** how long beforehand a beat shows on the track (a parry's shows with the partner's wind-up) */
  show: 1.7,
  /** a parry is a block pressed at most the game's own window before the blow; a little after it still counts, for hands
   *  and screens lag */
  block: { good: { early: GUARD.parryWindow, late: 0.08 }, perfect: { early: GUARD.perfectWindow, late: 0.04 } } as Record<'good' | 'perfect', Window>,
  press: { good: { early: 0.15, late: 0.15 }, perfect: { early: 0.065, late: 0.065 } } as Record<'good' | 'perfect', Window>,
  parry: { attacks: 8, /** the wind-up, first and last attack (s) */ tell: [0.95, 0.58], /** rest between a blow and the next wind-up */ rest: [0.7, 1.5] },
  /** the combo's speed against a fight's, chain by chain, and the rest between two */
  flow: { pace: [0.8, 0.9, 1], breath: 1.3 },
  /** the presses of one flip: the boost after the jump, the flip after the boost, the counter after the landing (s) */
  flip: { rounds: 4, boost: 0.34, over: 0.36, counter: 0.22, rest: 1.6 },
  /** what a good press is worth against a perfect one */
  good: 0.6,
} as const

/** Seconds from the flip's press to the ground, by the game's own jump. */
export const FLIP_AIR = ((): number => {
  const s = makeMoveState()
  const { boost, over } = TUNING.flip
  const at = [0, boost, boost + over]
  const dt = 1 / 120
  let n = 0
  for (let t = 0; t < 5; t += dt) {
    const jump = n < at.length && t >= at[n]
    if (jump) n++
    stepMove(s, { wantX: 0, wantZ: 0, jump, dodge: false, faceX: 0, faceZ: 1, flip: 'front', flight: null }, dt)
    if (s.landed) return t - at[2]
  }
  return 1
})()

export interface Beat {
  /** seconds from the start (the later presses of a flip move with its first) */
  at: number
  readonly act: Act
  /** which blow of a chain, or which press of a flip */
  readonly step: number
  /** beats of one attack, chain or flip */
  readonly group: number
  /** cannot be met once an earlier one of its group was missed */
  readonly chained: boolean
  /** seconds beforehand it is shown */
  readonly show: number
}

export type Verdict = 'perfect' | 'good' | 'early' | 'late' | 'wrong' | 'lost'
export const isHit = (v: Verdict): boolean => v === 'perfect' || v === 'good'

export interface Judgement {
  beat: number
  verdict: Verdict
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k

export function trialBeats(trial: TrialId, el: ElementId, seed: number): Beat[] {
  const out: Beat[] = []
  let at: number = TUNING.lead
  if (trial === 'parry') {
    const rng = makeRng(seed)
    const { attacks, tell, rest } = TUNING.parry
    for (let i = 0; i < attacks; i++) {
      const show = mix(tell[0], tell[1], i / (attacks - 1))
      if (i) at += mix(rest[0], rest[1], rng()) + show
      // (any blow of the chain but the finisher)
      out.push({ at, act: 'block', step: Math.floor(rng() * COMBO_LAST), group: i, chained: false, show })
    }
  } else if (trial === 'flow') {
    TUNING.flow.pace.forEach((pace, group) => {
      COMBOS[el].forEach((_, step) => {
        out.push({ at, act: 'strike', step, group, chained: false, show: TUNING.show })
        at += blowGap(el, step) / pace
      })
      at += TUNING.flow.breath
    })
  } else {
    const { rounds, boost, over, counter, rest } = TUNING.flip
    for (let group = 0; group < rounds; group++) {
      const times = [0, boost, boost + over, boost + over + FLIP_AIR + counter]
      times.forEach((t, step) => out.push({ at: at + t, act: step < 3 ? 'jump' : 'strike', step, group, chained: true, show: TUNING.show }))
      at += times[3] + rest
    }
  }
  return out
}

/** One go at a trial. */
export interface Run {
  readonly trial: TrialId
  readonly element: ElementId
  readonly beats: Beat[]
  readonly verdicts: (Verdict | null)[]
  /** seconds since the start */
  t: number
  /** the first beat nobody has answered */
  next: number
}

export function startRun(trial: TrialId, element: ElementId, seed: number): Run {
  const beats = trialBeats(trial, element, seed)
  return { trial, element, beats, verdicts: beats.map(() => null), t: 0, next: 0 }
}

export const runOver = (r: Run): boolean => r.next >= r.beats.length && r.t >= r.beats[r.beats.length - 1].at + TUNING.tail

const windows = (act: Act): Record<'good' | 'perfect', Window> => (act === 'block' ? TUNING.block : TUNING.press)
const inside = (off: number, w: Window): boolean => off >= -w.early - 1e-9 && off <= w.late + 1e-9

function settle(r: Run, verdict: Verdict): Judgement[] {
  const { chained, group } = r.beats[r.next]
  const out: Judgement[] = [{ beat: r.next++, verdict }]
  // nobody flips who has not left the ground: the rest of that round goes with it
  if (chained && !isHit(verdict)) while (r.beats[r.next]?.group === group) out.push({ beat: r.next++, verdict: 'lost' })
  for (const j of out) r.verdicts[j.beat] = j.verdict
  return out
}

/** Time passes; beats nobody answered are late. */
export function stepRun(r: Run, dt: number): Judgement[] {
  if (dt > 0) r.t += dt
  const out: Judgement[] = []
  for (let b = r.beats[r.next]; b && r.t - b.at > windows(b.act).good.late; b = r.beats[r.next]) out.push(...settle(r, 'late'))
  return out
}

/** A press, `after` seconds after the last step. Empty when no beat was near enough to be meant. */
export function pressRun(r: Run, act: Act, after = 0): Judgement[] {
  const beat = r.beats[r.next]
  if (!beat) return []
  const off = r.t + Math.max(0, after) - beat.at
  if (off < -TUNING.reach) return []
  if (act !== beat.act) return settle(r, 'wrong')
  const { good, perfect } = windows(act)
  if (!inside(off, good)) return settle(r, off < 0 ? 'early' : 'late')
  // the boost, the flip and the counter follow the jump as it really was
  if (beat.chained) for (let i = r.next + 1; r.beats[i]?.group === beat.group; i++) r.beats[i].at += off
  return settle(r, inside(off, perfect) ? 'perfect' : 'good')
}

// ---- medals ----

export const MEDALS = ['bronze', 'silver', 'gold'] as const
export type Medal = (typeof MEDALS)[number]
export const MEDAL_NAME: Readonly<Record<Medal, string>> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' }
/** The score a medal takes, of 1000. Every beat met, none of them perfectly, makes 600. */
export const MEDAL_AT: Readonly<Record<Medal, number>> = { bronze: 450, silver: 650, gold: 850 }

export const medalFor = (score: number): Medal | null => [...MEDALS].reverse().find((m) => score >= MEDAL_AT[m]) ?? null

export interface Result {
  score: number
  medal: Medal | null
  perfect: number
  good: number
  missed: number
}

/** 0 to 1000, for what has been answered so far. */
export function scoreOf(r: Run): number {
  let n = 0
  for (const v of r.verdicts) n += v === 'perfect' ? 1 : v === 'good' ? TUNING.good : 0
  return Math.round((1000 * n) / r.beats.length)
}

export function resultOf(r: Run): Result {
  const count = (v: Verdict): number => r.verdicts.filter((x) => x === v).length
  const [perfect, good] = [count('perfect'), count('good')]
  const score = scoreOf(r)
  return { score, medal: medalFor(score), perfect, good, missed: r.beats.length - perfect - good }
}
