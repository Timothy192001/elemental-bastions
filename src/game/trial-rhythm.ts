// Trial mode's fight rhythm, pure: no DOM, no Three.
//
// Tim 16 Dec: "the battle is spammy, make it more technical and fluid like two people are actually fighting each
// other". Tim 17 Dec (a video of an element duel as the bar): big element moves traded from a distance, call and
// answer, both fighters moving almost all the time, little plain punching, and still no spam.
//
// The Duel's foe is a battle bot. In the Trial the foe fights in beats instead, from one of two stances:
//   range (most of the time): holds 9.5-13.5 m, circling and changing sides, and trades element moves: one BIG
//            move (a technique or its control skill) every few seconds by skill, at most ONE small move (a shot,
//            a quick technique) between, never two element moves inside `minGap`, never the same move twice in a
//            row when it has another that fits;
//   close: the old measure / enter / exit beat (holds just outside reach, steps in for 1-3 blows, steps out).
// Call and answer: when the player starts an element move at it, the foe (by skill) raises its wall, side-steps or
// counters after its reaction time, if there is time. When its own big move lands it follows up with a small one;
// when the player's big move misses it answers with a big one soon. When the player comes close it accepts a short
// melee exchange (by skill) or side-steps and backs out to range; now and then it rushes in itself.
// game.ts holds a `TrialBeat` for the foe and asks `stepBeat` each tick; movement reads `beatWant`, element moves
// `beatElement` + `trialMovePick`, answers `beatOrder`.

import type { ElementId } from './elements.ts'
import type { TechId } from './techniques.ts'

export type BeatPhase = 'measure' | 'enter' | 'exit'
export type Stance = 'range' | 'close'
export type MoveSize = 'big' | 'small'
/** an answer or a move order for game.ts: raise the wall, side-step (a dodge), counter with a small move */
export type OrderKind = 'wall' | 'step' | 'counter'
/** what the player started: a shot flies at the foe, a construct rises at (or round) it */
export type CallKind = 'shot' | 'construct'

type Range = readonly [number, number]
type BySkill<T> = Record<string, T>

export const TRIAL_RHYTHM = {
  // ---- the close stance (the old beat) ----
  /** distance held while measuring close: this far past the foe's own reach (m) */
  measurePast: [0.9, 1.8] as Range,
  /** seconds spent measuring close before stepping in (the shorter end for better skill) */
  measureTime: { recruit: [1.8, 3.2], samurai: [1.3, 2.6], shogun: [0.8, 1.9] } as BySkill<Range>,
  /** give up stepping in after this long without reaching (s) */
  enterMax: 1.6,
  /** blows in one exchange */
  chain: [1, 3] as Range,
  /** time stepping back out (s) */
  exitTime: [0.45, 0.8] as Range,
  /** circling pace while measuring close (share of run speed) and stepping-back pace */
  circlePace: 0.45,
  backPace: 0.7,
  /** element moves in the close stance only from this far */
  elementFrom: 3.4,
  /** whiff punish: the player's blow ended without landing within this range (m) */
  punishRange: 3.6,
  /** after a close chain, back to range this often (else measure close again) */
  rangeAfterChain: 0.75,
  /** close measuring gives way to range when the player is this far */
  closeLeave: 8,

  // ---- the range stance ----
  range: {
    /** distance held (m): about 5-7.5 fighter heights, inside the 22 m ring */
    hold: [9.5, 13.5] as Range,
    /** seconds of ranged measuring before it re-decides (rush in, or a new distance) */
    time: [3.5, 6] as Range,
    /** circling pace (share of run speed); radial moves at up to this */
    pace: 0.62,
    /** it swaps its circling side every so often, so it never runs a fixed orbit */
    shift: [2.2, 3.6] as Range,
    /** the foe looks for its target this far (m): never mute at range (the battle `bendRange` is 10-15) */
    seek: 24,
    /** element moves at range only from this far */
    from: 5,
    /** stepping back out to range takes this long at most (s) */
    exit: [0.9, 1.6] as Range,
    /** keep this far inside the ring when backing off (m) */
    edge: 3,
  },
  /** the player inside this for `closeHold` s: the player chose to fight close */
  closeIn: 5.5,
  closeHold: 0.5,
  /** ...and the foe accepts the close fight this often, else it side-steps out to range */
  meleeAccept: { recruit: 0.3, samurai: 0.4, shogun: 0.5 } as BySkill<number>,
  /** after deciding about a close fight it does not decide again for this long (s) */
  closeCd: 2.5,
  /** a ranged measure ends in a rush in (Element Charge) this often */
  rush: { recruit: 0.08, samurai: 0.14, shogun: 0.2 } as BySkill<number>,
  rushMax: 3.2,
  rushChain: [1, 2] as Range,

  // ---- element move pacing ----
  /** big move to big move (s), by skill */
  bigGap: { recruit: [4.4, 5.8], samurai: [3.3, 4.5], shogun: [2.9, 3.9] } as BySkill<Range>,
  /** a big move to the small one after it (s); at most one small move between bigs, this often */
  smallAfter: [1.6, 2.3] as Range,
  smallChance: 0.7,
  /** never two element moves closer than this (s): no walls of overlapping effects */
  minGap: 1.5,
  /** the first big move after the fight starts comes after this share of a gap */
  firstBig: 0.5,

  // ---- call and answer ----
  /** chance to answer a player's element move at all, by skill */
  answer: { recruit: 0.3, samurai: 0.55, shogun: 0.8 } as BySkill<number>,
  /** reaction time before the answer (s), by skill */
  react: { recruit: [0.36, 0.55], samurai: [0.24, 0.4], shogun: [0.15, 0.28] } as BySkill<Range>,
  /** answer weights by the foe's element: wall, side-step, counter */
  answerMix: {
    earth: [0.5, 0.2, 0.3], water: [0.35, 0.3, 0.35], fire: [0.25, 0.4, 0.35], air: [0.3, 0.45, 0.25],
  } as Record<ElementId, readonly [number, number, number]>,
  /** at most one answer per this long (s) */
  answerCd: 2,
  /** a wall or step needs the threat to land at least this long after the reaction (s) */
  answerSlack: 0.1,
  /** after its own big move lands (or the player is staggered): a small move this soon (s) */
  follow: [0.5, 0.9] as Range,
  /** after the player's big move misses: by skill this often a big move this soon (s), but never sooner than
   *  `punishAfter` s after its own last big move */
  punish: [0.3, 0.7] as Range,
  punishChance: { recruit: 0.25, samurai: 0.45, shogun: 0.65 } as BySkill<number>,
  punishAfter: 2.6,
  /** the foe's element moves hit for this share in the Trial (they come about three times as often as before 17 Dec,
   *  its blows a quarter as often: the damage it deals a minute stays near what it was; Fire's Wheel, burns and
   *  homing balls land most on a fighter on the run, so Fire's share is lower) */
  elementDamage: { fire: 0.45, water: 0.6, earth: 0.6, air: 0.6 } as Record<ElementId, number>,

  /** the player's call: how long until it can land (s): the cast lead, then the flight at this speed (m/s) */
  callSpeed: 24,
  /** a construct rises this long after its cast lead (s) */
  callRise: 0.35,

  /** effects in the Trial: no Duel boost, no blasts on blows */
  powerCount: 1,
  powerBlast: 1,
}

export interface TrialOrder {
  kind: OrderKind
  /** seconds until it goes */
  t: number
}

export interface TrialBeat {
  stance: Stance
  phase: BeatPhase
  /** seconds left in this phase (measure / exit); seconds spent (enter) */
  t: number
  /** blows left in this exchange */
  blows: number
  /** distance to hold while measuring (m) */
  hold: number
  /** circling direction */
  side: -1 | 1
  /** an enter that is a rush in from range */
  rush: boolean
  /** seconds until the next big move is allowed */
  bigT: number
  /** seconds until the small move is allowed, and how many are left before the next big */
  smallT: number
  smalls: number
  /** seconds since the last element move, and since the last big one */
  sinceT: number
  bigSince: number
  /** seconds until it may answer again */
  answerT: number
  /** seconds until the circling side swaps (range) */
  shiftT: number
  /** seconds the player has been close; negative: the close decision is cooling down */
  closeT: number
  /** a pending answer for game.ts */
  order: TrialOrder | null
  /** the last big and small move it used (alternation) */
  last: Record<MoveSize, string>
}

const lerp = (r: Range, u: number) => r[0] + (r[1] - r[0]) * u
const of = <T>(t: BySkill<T>, skill: string): T => t[skill] ?? t.samurai

export function newBeat(reach: number, skill: string, roll: () => number, stance: Stance = 'range'): TrialBeat {
  const R = TRIAL_RHYTHM
  const b: TrialBeat = {
    stance,
    phase: 'measure',
    t: lerp(of(R.measureTime, skill), roll()),
    blows: 0,
    hold: reach + lerp(R.measurePast, roll()),
    side: roll() < 0.5 ? -1 : 1,
    rush: false,
    bigT: lerp(of(R.bigGap, skill), roll()) * R.firstBig,
    smallT: lerp(R.smallAfter, roll()) * 0.6,
    smalls: 1,
    sinceT: R.minGap,
    bigSince: 9,
    answerT: 0,
    shiftT: lerp(R.range.shift, roll()),
    closeT: 0,
    order: null,
    last: { big: '', small: '' },
  }
  // from range the fight opens by backing out to the held distance (the round starts closer than that)
  if (stance === 'range') toRange(b, roll)
  return b
}

export interface BeatSense {
  dt: number
  /** distance to the player */
  dist: number
  /** the foe's own reach */
  reach: number
  skill: string
  /** the foe just swung a blow (this tick) */
  swung: boolean
  /** the foe's blow was blocked or parried this tick */
  blocked: boolean
  /** the player's blow just ended without landing (this tick) */
  whiffed: boolean
  /** the foe's element (for the answer mix) */
  el?: ElementId
  /** the player started an element move at the foe this tick, landing in `eta` s */
  call?: { kind: CallKind; eta: number } | null
  /** the foe's wall can go up now */
  wallReady?: boolean
  /** the foe's own big move landed, or the player is staggered (this tick) */
  landed?: boolean
  /** the player's big move missed (this tick) */
  missed?: boolean
}

/** Advance the beat one tick. */
export function stepBeat(b: TrialBeat, s: BeatSense, roll: () => number): void {
  const R = TRIAL_RHYTHM
  b.bigT = Math.max(0, b.bigT - s.dt)
  b.smallT = Math.max(0, b.smallT - s.dt)
  b.sinceT += s.dt
  b.bigSince += s.dt
  b.answerT = Math.max(0, b.answerT - s.dt)
  if (b.order) b.order.t -= s.dt
  if (s.call) answerCall(b, s, roll)
  if (s.landed) {
    b.smallT = Math.min(b.smallT, lerp(R.follow, roll()))
    b.smalls = Math.max(b.smalls, 1)
  }
  if (s.missed && roll() < of(R.punishChance, s.skill)) b.bigT = Math.min(b.bigT, Math.max(lerp(R.punish, roll()), R.punishAfter - b.bigSince))
  if (s.whiffed && s.dist < R.punishRange && b.phase !== 'enter') {
    b.stance = 'close'
    enter(b, roll, 1 + Math.floor(roll() * 2))
    return
  }
  if (b.stance === 'range') stepRange(b, s, roll)
  else stepClose(b, s, roll)
}

function stepRange(b: TrialBeat, s: BeatSense, roll: () => number): void {
  const R = TRIAL_RHYTHM
  // the player comes close: accept a short melee exchange, or side-step and back out
  if (b.phase !== 'enter') {
    if (b.closeT < 0) b.closeT = Math.min(0, b.closeT + s.dt)
    else b.closeT = s.dist < R.closeIn ? b.closeT + s.dt : 0
    if (b.closeT >= R.closeHold) {
      b.closeT = -R.closeCd
      if (roll() < of(R.meleeAccept, s.skill)) {
        b.stance = 'close'
        enter(b, roll, 1 + Math.floor(roll() * 2))
        return
      }
      b.order = { kind: 'step', t: 0 }
      toRange(b, roll)
      return
    }
  }
  if (b.phase === 'measure') {
    b.t -= s.dt
    b.shiftT -= s.dt
    if (b.shiftT <= 0) {
      b.shiftT = lerp(R.range.shift, roll())
      b.side = b.side === 1 ? -1 : 1
    }
    if (b.t <= 0) {
      if (roll() < of(R.rush, s.skill)) {
        b.stance = 'close'
        enter(b, roll, R.rushChain[0] + Math.floor(roll() * (R.rushChain[1] - R.rushChain[0] + 1)))
        b.rush = true
        return
      }
      b.t = lerp(R.range.time, roll())
      b.hold = lerp(R.range.hold, roll())
    }
  } else if (b.phase === 'exit') {
    b.t -= s.dt
    if (b.t <= 0 || Math.abs(b.hold - s.dist) < 0.6) {
      b.phase = 'measure'
      b.t = lerp(R.range.time, roll())
    }
  } else {
    // (an enter in the range stance does not happen: rushes and accepted fights switch to close)
    b.stance = 'close'
  }
}

function stepClose(b: TrialBeat, s: BeatSense, roll: () => number): void {
  const R = TRIAL_RHYTHM
  if (b.phase === 'measure') {
    b.t -= s.dt
    if (s.dist > R.closeLeave) toRange(b, roll)
    else if (b.t <= 0) enter(b, roll)
  } else if (b.phase === 'enter') {
    b.t += s.dt
    if (s.swung) b.blows--
    if (s.blocked || b.blows <= 0 || b.t > (b.rush ? R.rushMax : R.enterMax)) exit(b, s, roll)
  } else {
    b.t -= s.dt
    if (b.t <= 0) {
      if (roll() < R.rangeAfterChain) {
        toRange(b, roll)
        return
      }
      b.phase = 'measure'
      b.t = lerp(of(R.measureTime, s.skill), roll())
      b.hold = s.reach + lerp(R.measurePast, roll())
      if (roll() < 0.35) b.side = b.side === 1 ? -1 : 1
    }
  }
}

function enter(b: TrialBeat, roll: () => number, blows?: number): void {
  b.phase = 'enter'
  b.t = 0
  b.rush = false
  b.blows = blows ?? TRIAL_RHYTHM.chain[0] + Math.floor(roll() * (TRIAL_RHYTHM.chain[1] - TRIAL_RHYTHM.chain[0] + 1))
}

function exit(b: TrialBeat, s: BeatSense, roll: () => number): void {
  b.phase = 'exit'
  b.rush = false
  b.t = lerp(TRIAL_RHYTHM.exitTime, roll())
  b.hold = s.reach + lerp(TRIAL_RHYTHM.measurePast, roll())
}

/** Back out to range: a new held distance, stepping back first. */
function toRange(b: TrialBeat, roll: () => number): void {
  b.stance = 'range'
  b.phase = 'exit'
  b.rush = false
  b.blows = 0
  b.t = lerp(TRIAL_RHYTHM.range.exit, roll())
  b.hold = lerp(TRIAL_RHYTHM.range.hold, roll())
}

/** The player started an element move at the foe: maybe an answer, after the reaction time, if there is time. */
function answerCall(b: TrialBeat, s: BeatSense, roll: () => number): void {
  const R = TRIAL_RHYTHM
  const call = s.call!
  if (b.answerT > 0 || b.order || b.phase === 'enter') return
  if (roll() >= of(R.answer, s.skill)) return
  const delay = lerp(of(R.react, s.skill), roll())
  const mix = R.answerMix[s.el ?? 'earth'] ?? R.answerMix.earth
  // a wall only against a shot (a construct rises under or round it), and only when it can go up
  const wall = call.kind === 'shot' && s.wallReady ? mix[0] : 0
  const intime = call.eta >= delay + R.answerSlack
  const step = intime ? mix[1] : 0
  let pick: OrderKind | null = pickOf([wall * (intime ? 1 : 0), step, mix[2]], roll(), ['wall', 'step', 'counter'])
  // an element answer still keeps the spacing between element moves: else a side-step (if there is time)
  if ((pick === 'wall' || pick === 'counter') && b.sinceT + delay < R.minGap) pick = intime ? 'step' : null
  if (!pick) return
  b.order = { kind: pick, t: delay }
  b.answerT = R.answerCd
}

function pickOf<T>(w: readonly number[], u: number, out: readonly T[]): T | null {
  const sum = w.reduce((a, x) => a + x, 0)
  if (sum <= 0) return null
  let acc = 0
  for (let i = 0; i < w.length; i++) {
    acc += w[i] / sum
    if (u < acc) return out[i]
  }
  return out[out.length - 1]
}

/** The pending answer once its reaction time is over (taken: game.ts carries it out now). */
export function beatOrder(b: TrialBeat): OrderKind | null {
  if (!b.order || b.order.t > 0) return null
  const k = b.order.kind
  b.order = null
  return k
}

/** May the foe swing a blow now? Only while stepping in, with blows left. */
export function beatSwings(b: TrialBeat): boolean {
  return b.phase === 'enter' && b.blows > 0
}

/** May the foe start an element move now, and which size? Never inside `minGap` of the last, never stepping in. */
export function beatElement(b: TrialBeat, dist: number): MoveSize | null {
  const R = TRIAL_RHYTHM
  if (b.sinceT < R.minGap || b.phase === 'enter') return null
  if (b.stance === 'close') return b.phase === 'measure' && dist >= R.elementFrom && b.bigT <= 0 ? 'big' : null
  if (dist < R.range.from) return null
  if (b.bigT <= 0) return 'big'
  if (b.smalls > 0 && b.smallT <= 0) return 'small'
  return null
}

/**
 * An element move went off. A big one starts the next big gap and lets one small move come after it; a small one
 * uses that up; an answer (a wall or a counter) only keeps the spacing.
 */
export function elementThrown(b: TrialBeat, roll: () => number, size: MoveSize | 'answer', skill = 'samurai'): void {
  const R = TRIAL_RHYTHM
  b.sinceT = 0
  if (size === 'big') {
    b.bigSince = 0
    b.bigT = lerp(of(R.bigGap, skill), roll())
    b.smallT = lerp(R.smallAfter, roll())
    b.smalls = roll() < R.smallChance ? 1 : 0
  } else if (size === 'small') {
    b.smalls = Math.max(0, b.smalls - 1)
    b.smallT = lerp(R.smallAfter, roll())
  }
}

/**
 * How long until the player's element move can reach the foe `dist` m away (s): its cast lead, then its flight
 * (a shot) or its rise (a construct).
 */
export function callEta(kind: CallKind, lead: number, dist: number): number {
  return lead + (kind === 'shot' ? dist / TRIAL_RHYTHM.callSpeed : TRIAL_RHYTHM.callRise)
}

/**
 * Where the foe wants to move, as a velocity (null: the usual chase toward the player). `ux, uz` is the unit vector
 * from the player to the foe. Measuring: hold `hold` metres, circling; exiting: back off to it. `edge` (the foe's
 * offset from the ring's centre and the ring's radius) keeps a backing-off foe from running into the rope.
 */
export function beatWant(
  b: TrialBeat, dist: number, ux: number, uz: number, speed: number, edge?: { x: number; z: number; r: number },
): { x: number; z: number } | null {
  const R = TRIAL_RHYTHM
  if (b.phase === 'enter') return null
  const far = b.stance === 'range'
  // radial: toward the held distance (positive = away from the player); far off at range: run back in
  const gap = b.hold - dist
  const pace = b.phase === 'exit' ? R.backPace : far ? R.range.pace : R.circlePace
  let radial = Math.max(-1, Math.min(1, gap / (far ? 1.5 : 0.8))) * speed * pace
  if (far && gap < -3) radial = -speed
  const tangent = b.phase === 'measure' ? speed * (far ? R.range.pace : R.circlePace) * b.side : far ? speed * 0.35 * b.side : 0
  let x = ux * radial - uz * tangent
  let z = uz * radial + ux * tangent
  if (edge) {
    const od = Math.hypot(edge.x, edge.z)
    const near = od - (edge.r - R.range.edge)
    if (near > 0 && od > 0.01) {
      const ox = edge.x / od
      const oz = edge.z / od
      const out = x * ox + z * oz
      // no outward part near the rope, and a pull back in the closer it gets
      const k = Math.min(1, near / R.range.edge)
      const cut = Math.max(0, out) + speed * 0.5 * k
      x -= ox * cut
      z -= oz * cut
    }
  }
  return { x, z }
}

// ---- which move ----------------------------------------------------------

export type TrialMove =
  | { kind: 'tech'; id: TechId }
  | { kind: 'kit'; move: 'control' }
  /** the Element Shot (a bot jab with a wind-up), `power` 0..1 */
  | { kind: 'shot'; power: number }

interface MoveRow {
  key: string
  m: TrialMove
  /** distance band it is used in (m), Trial only */
  band: Range
  w: number
}

const tech = (id: TechId, band: Range, w = 1): MoveRow => ({ key: id, m: { kind: 'tech', id }, band, w })
const control = (band: Range, w = 1): MoveRow => ({ key: 'control', m: { kind: 'kit', move: 'control' }, band, w })
const shot = (band: Range, power: number, w = 1): MoveRow => ({ key: 'shot', m: { kind: 'shot', power }, band, w })

/**
 * Each element's big and small moves in the Trial, with the distances they are used from (inside each move's own
 * reach: Wheel 17, Geyser 17, Ice Prison 15, Earth Pillar 16, Lightning 32, Air Cannon 21, Wind Blade 24...).
 */
export const TRIAL_MOVES: Record<ElementId, { big: readonly MoveRow[]; small: readonly MoveRow[] }> = {
  // Lightning strikes the target it picked after a 0.55 s wind-up: hard to escape on a phone, so it comes seldom
  // (no Volley: its five balls home in and land on a fighter on the run nearly every time, nothing to read or dodge)
  fire: { big: [tech('wheel', [3, 17]), control([8, 26])], small: [shot([3, 22], 0.35)] },
  water: { big: [tech('geyser', [4, 16]), control([3, 14])], small: [tech('daggers', [3, 18]), shot([3, 20], 0.35)] },
  earth: { big: [tech('boulder', [5, 18]), tech('quake', [2, 16]), control([4, 15])], small: [shot([3, 19], 0.4)] },
  air: { big: [tech('cannon', [3, 18]), tech('blade', [4, 20])], small: [shot([3, 22], 0.35)] },
}

/**
 * The move a big or small slot uses at `dist`: one whose band fits, never `last` again when another fits; a big
 * slot with nothing in band falls back to a small move. Null: nothing fits.
 */
export function trialMovePick(el: ElementId, dist: number, size: MoveSize, last: string, roll: number): { key: string; m: TrialMove } | null {
  const t = TRIAL_MOVES[el]
  const rows = (size === 'big' ? t.big : t.small).filter((r) => dist >= r.band[0] && dist <= r.band[1])
  if (!rows.length) return size === 'big' ? trialMovePick(el, dist, 'small', last, roll) : null
  const fresh = rows.length > 1 ? rows.filter((r) => r.key !== last) : rows
  const row = pickOf(fresh.map((r) => r.w), roll, fresh) ?? fresh[0]
  return { key: row.key, m: row.m }
}
