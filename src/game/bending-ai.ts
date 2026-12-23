// Trial 2 "Stone and Tide": the opponent's brain. Pure: no DOM, no three.js, no clock and no dice of its own (a seeded
// random), so the same seed fights the same fight.
//
// It fights in beats, like a person. It measures: holds its distance, circles, changes sides, and makes up its mind
// what to try next. It walks to where that move is at its best and waits for a moment that looks right. It commits.
// Then it lets the foe breathe, or, when the blow landed, follows it up. When it is tired it backs off or puts a wall
// between them; when it missed, or threw the big one, it stands open for a moment.
//
// Everything it answers it has first had to see. A slab, a wave or the foe's wind-up is noticed when it shows, only
// `react` seconds later may the brain do something about it, and only some of the time. It never looks at a button
// (`BendState.want`), only at what a body and the field show.
//
// The brain takes its list of moves, so the same one drives the water fighter and, in the balance runs, a fighter
// with all eighteen. It only asks for things (`AiOut`); whoever owns the bodies walks them and presses the moves.

import type { ElementId } from './elements.ts'
import { blowGap, nextBlow } from './combo.ts'
import { BEND_MOVES, FPS, WALL_MOVES, markDelay, markFrame, type BendMark, type BendMoveId } from './bending-moves.ts'
import { COMBO } from './bending-combos.ts'
import { FOLLOWS } from './bending-follow.ts'
import { FIRE_AIR, FIRE_AIR_FOLLOW, isFireAir, type FireAirId } from './bending-fireair-moves.ts'
import { actOf } from './bending-fireair-world.ts'
import { isRide } from './bending-moves.ts'
import { SLAM, SLAM_ID } from './seismic-slam-move.ts'
import { SIGNATURES, SIGNATURE_IDS, isSignature } from './bending-signature-moves.ts'
import { signThreat } from './bending-signature-world.ts'
import { BENDING, armoured, denies, followNow, isHeld, released, untouchable, type BendCtx, type BendState } from './bending.ts'
import { SHAPE, coverBetween, inFrame, isCover, isFlung, meets, mulberry, newBendWorld, type BendThing, type BendWorld } from './bending-world.ts'
import { STYLE, type FightStyle } from './fight-style.ts'
import type { Difficulty } from './bot-skill.ts'

// ---- what it is told, and what it answers ----------------------------------------------------------------------

export interface AiSide {
  x: number
  z: number
  y: number
  yaw: number
  vx: number
  vz: number
  /** health share 0..1 */
  hp: number
  grounded: boolean
  /** seconds of stun left */
  stun: number
  bend: BendState
  /** what it bends (its chain's time); earth unless told */
  el?: ElementId
}

export interface AiView {
  me: AiSide
  foe: AiSide
  /** my fighter's id (things have `by`) and side (`side`) */
  id: number
  side: number
  things: readonly BendThing[]
  /** seconds since the round began */
  time: number
  /** soft edge of the ring: metres from the middle */
  ring: number
}

export interface AiOut {
  /** the way to walk (world, length 0..1) */
  x: number
  z: number
  sprint: boolean
  /** a move to press now, and the way for it (Dodge) */
  press: BendMoveId | null
  pressX: number
  pressZ: number
  punch: boolean
  jump: boolean
  /** Block is held */
  guard: boolean
}

export function newAiOut(): AiOut {
  return { x: 0, z: 0, sprint: false, press: null, pressX: 0, pressZ: 0, punch: false, jump: false, guard: false }
}

// ---- how good it is --------------------------------------------------------------------------------------------

type Range = readonly [number, number]

export interface BendAiTune {
  /** seconds from something showing until the brain can act on it */
  react: Range
  /** chance to read an ordinary move from the body's wind-up, before anything flies (a slow one is easier) */
  read: number
  /** chance to answer what is on its way, once it flies */
  answer: number
  /** how fast it learns a foe who does the same thing again and again */
  learn: number
  /** how far off its timing of an answer may be (s, either way) */
  slip: number
  /** chance to hold its own attack back while it sees the foe wind one up (it takes turns instead of trading blows) */
  respect: number
  /** seconds it waits after one attack is over before it wants the next */
  gap: Range
  /** at least this long between any two presses (s) */
  least: number
  /** seconds it waits for a good moment before it goes anyway */
  patience: Range
  /** chance to go straight on after a blow that landed or one it got out of the way of, or into an opening; and how
   * many moves in a row at most */
  follow: number
  chain: number
  /** seconds it stands open after the big wave or a miss: slow feet, half the answers, no attack */
  open: Range
  /** seconds it stays in the ice (or stunned) before it breaks free */
  free: Range
  /** how much luck there is in what it tries next (0 = always what suits best) */
  noise: number
  /** stamina it keeps back for its defence (points) */
  keep: number
  /** chance to put a wall up when it is tired or under fire */
  wall: number
  /** chance to meet what comes with something solid, when there is time for it, rather than with its feet */
  cover: number
  /** chance to hold Block against what comes, where that helps */
  block: number
  /** chance to strike at someone whose attack has just missed, while they are still held by it */
  punish: number
  /** chance to catch itself in the air when it has been thrown up there: the boost, and out of the way */
  recover: number
  /** how fond it is of stepping in to use its fists, and how many punches it throws */
  fists: number
  blows: Range
  /** walking pace while it circles (share of a run) */
  pace: Range
}

/** How good the foe is: slower eyes, longer pauses and more luck on Easy; never less health or damage. */
export const BEND_AI: Record<Difficulty, BendAiTune> = {
  recruit: {
    react: [0.32, 0.52], read: 0.15, answer: 0.4, learn: 0.15, slip: 0.2, respect: 0.3, gap: [0.9, 2], least: 1.3, patience: [0.6, 1.45], follow: 0.15, chain: 1,
    open: [0.9, 1.4], free: [0.9, 1.2], noise: 0.8, keep: 8, wall: 0.3, cover: 0.5, block: 0.3, punish: 0.2, recover: 0.2, fists: 0.75, blows: [1, 3], pace: [0.3, 0.6],
  },
  samurai: {
    react: [0.2, 0.34], read: 0.32, answer: 0.52, learn: 0.4, slip: 0.1, respect: 0.65, gap: [0.35, 1.2], least: 0.95, patience: [0.8, 2], follow: 0.55, chain: 2,
    open: [0.5, 0.8], free: [0.6, 0.95], noise: 0.5, keep: 14, wall: 0.55, cover: 0.5, block: 0.25, punish: 0.5, recover: 0.5, fists: 0.75, blows: [2, 4], pace: [0.45, 0.85],
  },
  shogun: {
    react: [0.15, 0.24], read: 0.55, answer: 0.72, learn: 0.7, slip: 0.06, respect: 0.85, gap: [0.15, 0.8], least: 0.75, patience: [0.6, 1.8], follow: 0.8, chain: 3,
    open: [0.25, 0.45], free: [0.4, 0.65], noise: 0.3, keep: 18, wall: 0.75, cover: 0.3, block: 0.25, punish: 0.75, recover: 0.75, fists: 0.75, blows: [3, 5], pace: [0.6, 1],
  },
  master: {
    react: [0.13, 0.2], read: 0.78, answer: 0.88, learn: 0.85, slip: 0.03, respect: 0.95, gap: [0.1, 0.6], least: 0.68, patience: [0.5, 1.5], follow: 0.9, chain: 4,
    open: [0.25, 0.4], free: [0.34, 0.55], noise: 0.22, keep: 20, wall: 0.8, cover: 0.32, block: 0.28, punish: 0.9, recover: 0.9, fists: 0.75, blows: [3, 5], pace: [0.65, 1],
  },
}

/** How the brain uses an attack. */
export interface AiHome {
  /** the distance it likes to throw it from (m), and how near and how far it throws it at all */
  hold: Range
  reach: Range
  /** how fond of it it is when nothing else decides */
  like: number
  /** the least chance to land it will ever throw it at: the slow, dear ones want a real opening */
  least?: number
}

export const BEND_HOME: Partial<Record<BendMoveId, AiHome>> = {
  'water-jet': { hold: [3, 7.5], reach: [0.8, 11], like: 1 },
  'ice-spikes': { hold: [4, 9], reach: [1.6, 11], like: 1 },
  'tidal-rush': { hold: [5, 9], reach: [2.5, 11.5], like: 0.8, least: 0.6 },
  'slab-shot': { hold: [5.5, 12.5], reach: [2, 18], like: 0.9 },
  'mountain-spikes': { hold: [4, 7.5], reach: [2.2, 9.5], like: 0.9 },
  splitstone: { hold: [1.6, 2.6], reach: [0.8, 3.1], like: 0.9 },
  'earth-block': { hold: [1.8, 3.6], reach: [1, 5], like: 0.7 },
  'rock-gauntlets': { hold: [1.4, 2.4], reach: [0.5, 3.2], like: 0.9 },
  [SLAM_ID]: { ...SLAM.use, hold: [...SLAM.use.hold], reach: [...SLAM.use.reach] },
  'stone-ride': { hold: [6, 8.5], reach: [4.5, 11], like: 0.8, least: 0.42 },
  'stone-kick': { hold: [2.6, 4.4], reach: [1.2, 5.2], like: 1 },
  'water-spout': { hold: [3.5, 8], reach: [1.6, 9.5], like: 0.75, least: 0.45 },
  'water-whip': { hold: [2.4, 4.4], reach: [0.6, 5.4], like: 1 },
  'frost-nova': { hold: [1.5, 3.4], reach: [0.5, 4], like: 0.9, least: 0.4 },
  'ice-prison': { hold: [3.5, 7.5], reach: [1.6, 8.6], like: 0.6, least: 0.42 },
}

for (const id of Object.keys(FIRE_AIR) as FireAirId[]) {
  const u = FIRE_AIR[id].use
  if (u) BEND_HOME[id] = { hold: u.hold, reach: u.reach, like: u.like, least: u.least }
}

for (const id of SIGNATURE_IDS) {
  const { hold, reach, like, least } = SIGNATURES[id].use
  BEND_HOME[id] = { hold: [...hold], reach: [...reach], like, least }
}

/** The walls: what it puts up when it is tired or under fire. */
const WALLS: readonly BendMoveId[] = ['ice-wall', 'stone-wall', 'water-wall', 'fire-wall', 'air-wall']

/** What a list of moves bends, or null when it mixes them (then it has no style of its own). */
export function elementOf(moves: readonly BendMoveId[]): ElementId | null {
  const marks: readonly [ElementId, BendMoveId][] = [['earth', 'splitstone'], ['water', 'water-jet'], ['fire', 'fire-ball'], ['air', 'air-blade']]
  const mine = marks.filter(([, id]) => moves.includes(id))
  return mine.length === 1 ? mine[0][0] : null
}

const chance = (v: number): number => Math.min(0.95, v)

/** A level as one element fights it. */
export function styledTune(t: BendAiTune, st: FightStyle): BendAiTune {
  const by = (r: Range, k: number): Range => [r[0] * k, r[1] * k]
  return {
    ...t, gap: by(t.gap, st.gap), patience: by(t.patience, st.gap), wall: chance(t.wall * st.wall), cover: chance(t.cover * st.wall), block: chance(t.block * st.guard), respect: chance(t.respect * Math.sqrt(st.gap)),
    read: chance(t.read * st.dodge), answer: chance(t.answer * Math.sqrt(st.dodge)), follow: chance(t.follow * Math.sqrt(st.chain)),
    recover: chance(t.recover * Math.sqrt(st.hop)), fists: chance(t.fists * st.fists), blows: [t.blows[0], Math.min(5, t.blows[1] * st.chain)], pace: [t.pace[0] * st.pace, Math.min(1, t.pace[1] * st.pace)],
  }
}

/** How an element uses its attacks: `BEND_HOME`, from where it likes to stand and with its favourites. */
export function styledHome(moves: readonly BendMoveId[], st: FightStyle): Partial<Record<BendMoveId, AiHome>> {
  const out: Partial<Record<BendMoveId, AiHome>> = {}
  for (const id of moves) {
    const h = BEND_HOME[id]
    if (!h) continue
    // (only what is thrown from afar: a kick is for as far as a leg is long)
    const off = h.hold[1] >= 6 ? st.hold : 0
    out[id] = { ...h, hold: [Math.max(h.reach[0], h.hold[0] + off), Math.min(h.reach[1], h.hold[1] + off)], like: h.like * (st.like[id] ?? 1) }
  }
  return out
}

export type AiPhase =
  | 'measure' // keeps its distance, circles, waits for its moment
  | 'enter' // goes in for its close work
  | 'away' // steps out again
  | 'shelter' // gets its breath back behind a wall

/** Why it pressed the last thing it pressed (for the test hook and the tests). */
export type AiWhy = 'none' | 'probe' | 'opening' | 'follow' | 'riposte' | 'frozen' | 'breath' | 'answer' | 'free' | 'again' | 'whiff'

/** What the brain has noticed, when it may act on it, and what it has made of it. */
interface Seen {
  at: number
  /** it has taken it in: the feet get out of the way too */
  aware: boolean
  answer: BendMoveId | 'jump' | 'step' | 'guard' | null
  done: boolean
  slip: number
  /** it holds its own attack back until this has passed */
  respect: boolean
}

export interface BendAi {
  skill: Difficulty
  tune: BendAiTune
  /** its element's habits (null: none in particular) */
  style: FightStyle | null
  moves: readonly BendMoveId[]
  /** how it uses its attacks (`BEND_HOME`, or a style of its own) */
  home: Partial<Record<BendMoveId, AiHome>>
  rnd: () => number
  t: number
  phase: AiPhase
  /** seconds left in this phase */
  phaseT: number
  why: AiWhy
  /** what it means to try next, since when, and how long it will wait for a good moment */
  plan: BendMoveId | 'fists' | null
  planT: number
  patience: number
  /** the distance it holds */
  hold: number
  /** the way round it circles, how far it has turned to that (-1..1), how briskly, and how long it keeps that up */
  round: 1 | -1
  sway: number
  pace: number
  roundT: number
  /** seconds until the next attack, until any press at all, and until it is on its guard again */
  gapT: number
  leastT: number
  openT: number
  /** moves in a row so far, seconds in which it may go straight on, and why it may */
  chain: number
  followT: number
  riposte: boolean
  /** an answer is out: when to see whether it worked, and its own health before */
  parry: { by: number; hp: number } | null
  /** when it last jumped of its own accord, and whether that was for the sake of being up there */
  hopAt: number
  dance: boolean
  /** it has thought of leaving over the top this time */
  hopped: boolean
  /** punches left in this exchange, and seconds until the next */
  blows: number
  punchT: number
  /** its last blow of the chain, and when that began */
  blow: number
  blowAt: number
  /** when it last used each move, and its fists */
  used: Partial<Record<BendMoveId | 'fists', number>>
  last: BendMoveId | null
  /** its last attack: when it must have landed by, and the foe's health before it */
  strike: { id: BendMoveId; by: number; hp: number } | null
  /** Break-Free: when it will, or -1 */
  freeAt: number
  /** when it will do something about a foe in the ice (-1: they are not; Infinity: it lets the chance go) */
  icedAt: number
  /** how much it has been shot at lately (health share, fades) */
  fire: number
  /** seconds it goes on holding Block, and the wall it has thought of sending off */
  guardT: number
  sent: number
  seen: Map<number, Seen>
  /** the last thing noticed of each move: the parts of one cast are one thing to a person */
  flock: Partial<Record<BendMoveId, { t: number; seen: Seen }>>
  foeSerial: number
  /** how much of a habit each of the foe's moves has become; when they last attacked, and how long they leave between
   * two attacks */
  habit: Partial<Record<BendMoveId, number>>
  foeAt: number
  beat: number
  /** the foe's move it has already tried to punish, and its own it has thought of going on from */
  punished: number
  /** its own health when the foe's move began, and the move whose miss it has already thought about */
  hpThen: number
  missed: number
  /** the foe's fists have found it: when it does something about it (-1: they have not), and not again before */
  fistAt: number
  fistNext: number
  /** in the air: since when, when it presses Jump there (-1: it does not), and how often it still may */
  airT: number
  airAt: number
  airLeft: number
  went: number
  foeHp: number
  myHp: number
  /** the heading it walks on, how long it has got nowhere, and which way round clears its line */
  hx: number
  hz: number
  stuckT: number
  lastX: number
  lastZ: number
  clearT: number
  /** the spot behind its wall */
  hideX: number
  hideZ: number
  eyes: BendWorld
}

const lerp = (r: Range, u: number): number => r[0] + (r[1] - r[0]) * u
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

/** A fighter's own room (m): how near to a line of danger still touches them. */
const BODY = 0.55

export function newBendAi(skill: Difficulty, moves: readonly BendMoveId[], seed: number): BendAi {
  const rnd = mulberry(seed)
  const el = elementOf(moves)
  const style = el ? STYLE[el] : null
  const tune = style ? styledTune(BEND_AI[skill], style) : BEND_AI[skill]
  const round = rnd() < 0.5 ? 1 : -1
  return {
    skill, tune, style, moves, home: style ? styledHome(moves, style) : BEND_HOME, rnd, t: 0, phase: 'measure', phaseT: 0, why: 'none', plan: null, planT: 0, patience: 1, hold: 9, round, sway: round,
    pace: 0.5, roundT: 1 + rnd(), gapT: 0.7 + lerp(tune.gap, rnd()), leastT: 0, openT: 0, chain: 0, followT: 0, riposte: false, parry: null, hopAt: -9, dance: false, hopped: false, blows: 0, punchT: 0, blow: -1, blowAt: -9, used: {},
    last: null, strike: null, freeAt: -1, icedAt: -1, fire: 0, guardT: 0, sent: -1, seen: new Map(), flock: {}, foeSerial: -1, habit: {}, foeAt: -9, beat: 3, punished: -1, hpThen: 1, missed: -1, fistAt: -1, fistNext: 0, airT: 0, airAt: -1, airLeft: 0, went: -1, foeHp: 1, myHp: 1, hx: 0, hz: 1,
    stuckT: 0, lastX: 0, lastZ: 0, clearT: 0, hideX: 0, hideZ: 0, eyes: newBendWorld(seed),
  }
}

// ---- what a body and the field show ------------------------------------------------------------------------------

const ctxOf = (s: AiSide): BendCtx => ({ grounded: s.grounded, stun: s.stun, live: true })

/** Seconds until a mark of the move under way (below 0 = it is past, or there is none). */
function until(s: BendState, mark: BendMark): number {
  return s.plan ? (markFrame(s.plan, mark) - s.frame) / FPS / s.plan.rate : -1
}

/** Seconds a fighter is still held by the move under way. */
export function rootedFor(s: BendState): number {
  return s.id && s.plan ? Math.max(0, (s.plan.cancel - s.frame) / FPS / s.plan.rate) : 0
}

/** Seconds from the press until a move lets go of the feet. */
const lasts = (s: BendState, id: BendMoveId): number => (s.book[id].cancel - 1) / FPS / s.book[id].rate

/** Whether the move under way has not done anything yet, so that a Dodge may still cut it short. */
function early(s: BendState): boolean {
  if (!s.id || !s.plan) return true
  for (const [m, f] of s.plan.marks) if (m !== 'gather' && m !== 'plant' && m !== 'lunge' && m !== 'crack') return s.frame < f
  return false
}

/** Whether a press now would really go off. */
function can(ai: BendAi, me: AiSide, id: BendMoveId): boolean {
  if (id !== 'break-free' && !ai.moves.includes(id)) return false
  if (denies(me.bend, id, ctxOf(me))) return false
  return released(me.bend) || (id === 'dodge' && BENDING.dodgeCut && me.bend.id !== 'dodge' && early(me.bend))
}

/** Somebody a danger may find: where they are, and how they move. */
type Mover = Pick<AiSide, 'x' | 'z' | 'vx' | 'vz'>

/** Something on its way to a fighter. */
export interface Danger {
  /** the thing's id, or minus the serial of the foe's move */
  key: number
  move: BendMoveId
  /** seconds until it touches them */
  time: number
  /** its way (a unit vector), and how far to the left of its line they stand (m) */
  dx: number
  dz: number
  off: number
  /** how far from its line is far enough */
  reach: number
  /** it runs along the ground and is no higher than this (m): a jump clears it. 0 = it cannot be jumped */
  jump: number
  /** what it does to cover (Infinity: no cover helps) */
  breaks: number
}

/** When something that runs straight on from (x, z) touches the fighter, or null when it passes them by. */
function runs(t: BendThing, me: Mover, x: number, z: number, dx: number, dz: number, speed: number, range: number, reach: number, front: number, breaks: number, jump = 0): Danger | null {
  const rx = me.x - x
  const rz = me.z - z
  const along = rx * dx + rz * dz
  if (along < -front) return null
  const time = Math.max(0, (along - front) / Math.max(1, speed - (me.vx * dx + me.vz * dz)))
  // someone on the move is judged by where they will be
  const walk = Math.min(time, 0.45)
  const off = rx * dz - rz * dx + (me.vx * dz - me.vz * dx) * walk
  if (along - front > range || Math.abs(off) > reach) return null
  return { key: t.id, move: t.move, time, dx, dz, off, reach, jump, breaks }
}

/** What a thing of the other side is about to do to the fighter, or null. */
export function dangerOf(t: BendThing, me: Mover): Danger | null {
  if (t.phase === 'end' || t.power === 0) return null
  const S = SHAPE
  const fx = Math.sin(t.yaw)
  const fz = Math.cos(t.yaw)
  const speed = Math.hypot(t.vx, t.vz)
  switch (t.kind) {
    case 'slab': return t.phase === 'live' ? runs(t, me, t.x, t.z, fx, fz, speed, S.slab.range - t.len, t.r + BODY, t.r + BODY, S.slab.breaks) : null
    // the small stones beside a slab are not worth a move; a wall burst at them is
    case 'shard': return t.phase === 'live' && t.move === 'stone-wall' ? runs(t, me, t.x, t.z, fx, fz, speed, S.burst.range - t.len, t.r + BODY, t.r + BODY, S.shard.breaks) : null
    case 'half': return t.phase === 'live' ? runs(t, me, t.x, t.z, fx, fz, Math.max(6, speed), S.half.stop - t.len, t.r + BODY, t.r + BODY, S.half.breaks) : null
    case 'face': return speed > 0 ? runs(t, me, t.x, t.z, fx, fz, speed, S.face.run - t.len, t.half + BODY, t.deep + BODY, S.face.breaks) : null
    case 'ride': return speed > 3 ? runs(t, me, t.x, t.z, t.vx / speed, t.vz / speed, speed, 7, S.ride.ram + BODY, S.ride.ram + BODY, S.ride.breaks) : null
    case 'tide': return runs(t, me, t.x, t.z, fx, fz, S.tide.speed, S.tide.range - t.len, t.half + BODY, t.deep + 0.4 + BODY, S.tide.breaks * t.power)
    case 'iceline':
      return t.phase === 'rise' ? runs(t, me, t.x + fx * t.len, t.z + fz * t.len, fx, fz, S.iceline.speed, (t.run ?? S.iceline.range) - t.len, t.half + BODY, BODY, S.iceline.breaks * 2, S.iceline.high * 0.6) : null
    case 'spikes': {
      // a row of rock that is about to come up under them
      if (t.pt >= 0 && t.phase !== 'rise') return null
      const p = inFrame(t, me.x, me.z)
      if (Math.abs(p.across) > t.half + BODY || Math.abs(p.along) > t.deep + BODY + 0.3) return null
      return { key: t.id, move: t.move, time: Math.max(0, -t.pt), dx: fx, dz: fz, off: p.across, reach: t.half + BODY, jump: t.high * 0.5, breaks: S.spikes.breaks }
    }
    case 'fissure': return speed > 0 ? runs(t, me, t.x, t.z, fx, fz, speed, SLAM.wave.range - t.len, t.half + BODY, BODY, SLAM.wave.breaks * t.power, t.high) : null
    case 'bolt': {
      const a = actOf(t)
      if (a?.do !== 'bolt') return null
      // (flying at the knees it can be jumped)
      return runs(t, me, t.x, t.z, t.vx / speed, t.vz / speed, speed, a.range - t.len, t.r + BODY, t.r + BODY, (a.breaks ?? a.damage) * 1.05, a.y !== undefined && a.y < 0.8 ? 0.9 : 0)
    }
    case 'firewall': return speed > 0 ? runs(t, me, t.x, t.z, fx, fz, speed, 14 - t.len, t.half + BODY, t.deep + BODY, 60) : null
    case 'twister': return speed > 0 ? runs(t, me, t.x, t.z, t.vx / speed, t.vz / speed, speed, 12, t.r + BODY, t.r + BODY, Infinity) : null
    case 'wall':
    case 'icewall': {
      const s = isFlung(t) ? S.shove[t.move] : undefined
      return s ? runs(t, me, t.x, t.z, t.vx / speed, t.vz / speed, speed, s.range - t.len, t.half + BODY, t.deep + BODY, s.breaks) : null
    }
    case 'sign': {
      if (t.move === 'ball-lightning') return runs(t, me, t.x, t.z, fx, fz, Math.max(2, speed), 6, SIGNATURES[t.move].use.r + BODY, 1 + BODY, SIGNATURES[t.move].use.breaks!)
      if (t.move === 'thunderclap') return null // (there is no time left to do anything about it)
      const s = signThreat(t)
      if (!s) return null
      const rx = me.x - s.x
      const rz = me.z - s.z
      if (Math.hypot(rx, rz) > s.r + BODY) return null
      // the shortest way out of it is across the way it came
      return { key: t.id, move: t.move, time: Math.max(0, s.time), dx: fx, dz: fz, off: rx * fz - rz * fx, reach: s.r + BODY, jump: s.jump, breaks: s.breaks }
    }
    default: return null
  }
}

/** What the move the foe is making will do to someone who stays where they are, for those who can read a body. */
export function windupOf(foe: AiSide, me: Pick<AiSide, 'x' | 'z'>): Danger | null {
  const b = foe.bend
  if (!b.id || !b.plan) return null
  const S = SHAPE
  const id = b.id
  const x = me.x - foe.x
  const z = me.z - foe.z
  const d = Math.hypot(x, z) || 1
  const comes = (mark: BendMark, from: number, range: number, speed: number, reach: number, breaks: number, jump = 0): Danger | null => {
    const wait = until(b, mark)
    if (wait < 0 || d > range) return null
    return { key: -b.serial, move: id, time: wait + Math.max(0, d - from) / speed, dx: x / d, dz: z / d, off: 0, reach, jump, breaks }
  }
  if (isFireAir(id)) {
    const f = b.follow ? FIRE_AIR_FOLLOW[id] : null
    const u = FIRE_AIR[id].use
    if (f) return comes(f.main, f.from, f.reach + BODY, f.speed, f.low ? f.reach + BODY : 1.6, f.breaks || Infinity, f.low ? 0.8 : 0)
    return u ? comes(u.main, u.from ?? 0, u.reach[1] + 1, u.speed ?? 99, u.low ? u.reach[1] : 1.5, u.breaks ?? (u.reach[1] < 7 ? Infinity : u.worth), u.low ? 0.8 : 0) : null
  }
  if (isSignature(id)) {
    const u = SIGNATURES[id].use
    const c = comes(u.main, 0, u.reach[1] + 1, u.speed ?? 99, u.r + BODY, u.breaks ?? Infinity)
    return c && { ...c, time: c.time + u.after }
  }
  if (b.follow) {
    // its follow-up (bending-follow.ts): another move altogether, with a wind-up of its own
    const C = COMBO
    switch (id) {
      case 'slab-shot': return comes('launch', 2.3, 24, S.slab.speed * C.boulder.speed, S.slab.r * C.boulder.size + BODY, S.slab.breaks * C.boulder.power)
      case 'splitstone': return comes('wave1', 2, 8.8, 17, 0.8 + BODY, S.spikes.breaks, 1)
      case 'mountain-spikes': return comes('wave1', 2.4, 16.4, 19, 0.75 + BODY, S.spikes.breaks, 1)
      case 'earth-block': return comes('wave1', 0, C.pillar.far + C.pillar.half, 99, C.pillar.half + BODY, S.spikes.breaks)
      case 'rock-gauntlets': return comes('uppercut', 0, C.hook.ahead + C.hook.r + BODY, 99, 2, Infinity)
      case 'stone-ride': return comes('stomp', 0, C.stomp.r + BODY, 99, 3, Infinity)
      case 'stone-wall':
      case 'water-wall':
      case 'ice-wall': {
        const s = S.shove[id]!
        return comes('push', 2.2, s.range + 2, s.speed, 2, s.breaks)
      }
      case 'water-whip': return comes('lash', 0, C.lash.run + BODY, 99, 3, S.whip.breaks * C.lash.power)
      case 'ice-prison': return foe.bend.frozen < 0 ? null : comes('burst', 0.7, S.nova.run + 1, S.iceline.speed, 3, S.iceline.breaks, S.iceline.high * 0.6)
      case 'water-jet': return comes('jet', 0, S.jet.range, S.jet.speed, 0.8, S.jet.breaks * 4)
      case 'ice-spikes': return comes('wave1', 1.4, S.iceline.range + 1.4, S.iceline.speed, 2.2, S.iceline.breaks * 3, S.iceline.high * 0.6)
      case 'tidal-rush': return comes('surge', 2.6 + S.tide.step, S.tide.range + 4, S.tide.speed, S.tide.half * C.tsunami.size + BODY, S.tide.breaks * C.tsunami.power)
      default: return null
    }
  }
  switch (id) {
    case 'water-whip': return comes('lash', 0, S.whip.range + BODY, 99, 3, S.whip.breaks)
    case 'frost-nova': return comes('burst', 0.7, S.nova.far, S.iceline.speed, 2, S.iceline.breaks * 2, S.iceline.high * 0.6)
    case 'ice-prison': return comes('freeze', 0, S.cage.far + S.cage.r, 99, S.cage.r + BODY, Infinity)
    case 'slab-shot': return comes('launch', 2.3, 24, S.slab.speed, S.slab.r + BODY, S.slab.breaks)
    case 'splitstone': return comes('split', 2.5, 4.6, S.half.speed, 1.6, S.half.breaks)
    case 'earth-block': return comes('push', 1.9, 6.4, S.face.speed, S.face.half + BODY, S.face.breaks)
    case 'rock-gauntlets': return comes('uppercut', 0, 3.9, 99, 2, Infinity) ?? comes('hammer', 0, 4.6, 99, 2.2, Infinity)
    case 'mountain-spikes': return d < 5.9 ? comes('wave1', 2, 6, 25, 1.8, S.spikes.breaks, 1) : comes('wave2', 6, 10.9, 25, 2.4, S.spikes.breaks)
    case SLAM_ID: return comes('hammer', SLAM.hit.ahead + SLAM.hit.r, SLAM.wave.off + SLAM.wave.range, SLAM.wave.speed, d < SLAM.hit.ahead + SLAM.hit.r ? 2.6 : SLAM.wave.half + BODY, SLAM.wave.breaks, SLAM.wave.high)
    case 'stone-ride': return comes('go', 1.9, 11, S.ride.speed, S.ride.ram + BODY, S.ride.breaks)
    case 'stone-wall': return comes('stomp', 0, S.wall.stomp.r + BODY, 99, 3, Infinity)
    case 'water-jet': return comes('jet', 0, S.jet.range, S.jet.speed, 0.8, S.jet.breaks * 4)
    case 'ice-spikes': return comes('wave1', 1.4, S.iceline.range + 1.4, S.iceline.speed, 1.5, S.iceline.breaks * 3, S.iceline.high * 0.6)
    case 'tidal-rush': return comes('surge', 2.6 + S.tide.step, S.tide.range + 4, S.tide.speed, S.tide.half + BODY, S.tide.breaks)
    case 'stone-kick': return comes('kick', 0, S.kick.step + S.kick.ahead + S.kick.r + BODY, 99, 2, S.kick.breaks)
    // (out of the ground: no cover helps, only not being there)
    case 'water-spout': return comes('spout', 0, S.spout.far + S.spout.r, 99, S.spout.r + BODY, Infinity)
    default: return null
  }
}

/** Seconds from the press until a move reaches someone `d` metres away. */
export function landsIn(s: BendState, id: BendMoveId, d: number): number {
  const S = SHAPE
  const after = (mark: BendMark, from = 0, speed = 99): number => markDelay(s.book[id], mark) + Math.max(0, d - from) / speed
  if (isFireAir(id)) {
    const u = FIRE_AIR[id].use
    return u ? after(u.main, u.from, u.speed) : Infinity
  }
  if (isSignature(id)) {
    const u = SIGNATURES[id].use
    return after(u.main, 0, u.speed) + u.after
  }
  switch (id) {
    case 'water-jet': return after('jet', 1, S.jet.speed)
    case 'water-whip': return after('lash') + S.whip.swing / 2
    case 'frost-nova': return after('burst', 0.7, S.iceline.speed)
    case 'ice-prison': return after('freeze')
    case 'ice-spikes': return after('wave1', 1.4, S.iceline.speed)
    case 'tidal-rush': return after('surge', 2.6 + S.tide.step, S.tide.speed)
    case 'stone-kick': return after('kick')
    case 'water-spout': return after('spout')
    case 'slab-shot': return after('launch', 2.3, S.slab.speed)
    case 'splitstone': return after('split', 2.5, S.half.speed)
    case 'rock-gauntlets': return after('uppercut')
    case 'earth-block': return after('push', 1.9, S.face.speed)
    case 'mountain-spikes': return d < 5.9 ? after('wave1', 2.2, 17) : after('wave2', 6.4, 21)
    case SLAM_ID: return after('hammer', SLAM.hit.ahead + SLAM.hit.r, SLAM.wave.speed)
    case 'stone-ride': return after('go', 1.9, S.ride.speed)
    default: return Infinity
  }
}

/** Damage a move does when all of it lands on someone `d` metres away. */
export function worth(s: BendState, id: BendMoveId, d: number): number {
  const S = SHAPE
  if (isFireAir(id)) {
    const u = FIRE_AIR[id].use
    return u && d >= u.reach[0] - 0.6 && d < u.reach[1] + 1 ? u.worth : 0
  }
  if (isSignature(id)) {
    const u = SIGNATURES[id].use
    return d >= u.reach[0] - 0.6 && d < u.reach[1] + 1 ? u.worth : 0
  }
  switch (id) {
    case 'water-jet': {
      // the nearer, the more of its beats arrive before it is over
      const on = markDelay(s.book[id], 'jetoff') - markDelay(s.book[id], 'jet') - Math.max(0, d - 0.8) / S.jet.speed
      return on > 0 && d < S.jet.range ? S.jet.damage * (Math.floor(on / S.jet.tick) + 1) : 0
    }
    case 'ice-spikes': return d < 13 ? S.iceline.damage * 3 + 8 : 0 // ... and what the ice is good for
    case 'tidal-rush': return d < S.tide.range + 2.5 ? S.tide.damage : 0
    case 'water-whip': return d < S.whip.range + BODY ? S.whip.damage : 0
    case 'frost-nova': return d < S.nova.run ? S.iceline.damage + 10 : d < S.nova.far ? S.iceline.damage : 0
    case 'ice-prison': return d > S.cage.near - 0.6 && d < S.cage.far + 1 ? S.cage.damage + 16 : 0 // (the ice is the point of it)
    case 'slab-shot': return d < 22 ? S.slab.damage : 0
    case 'splitstone': return d < 3.1 ? S.half.damage * 2 : 0 // further off the halves go by on either side
    case 'rock-gauntlets': return d < 3.4 ? S.uppercut.damage + S.hammer.damage : d < 4.6 ? S.hammer.damage : 0
    case 'earth-block': return d < 5.8 ? S.face.damage : 0
    case 'mountain-spikes': return d > 10.3 ? 0 : d > 4.6 && d < 6.4 ? S.spikes.damage * 2 : S.spikes.damage
    case SLAM_ID: return d < SLAM.hit.ahead + SLAM.hit.r ? SLAM.hit.damage : d < SLAM.wave.off + SLAM.wave.range ? SLAM.wave.damage : 0
    case 'stone-ride': return d < 11 ? S.ride.damage : 0
    case 'stone-kick': return d < 5.4 ? S.kick.damage : 0
    case 'water-spout': return d > S.spout.near - 0.6 && d < S.spout.far + 1 ? S.spout.damage : 0
    default: return 0
  }
}

// ---- the brain ------------------------------------------------------------------------------------------------

export function stepBendAi(ai: BendAi, v: AiView, dt: number, out: AiOut): AiOut {
  out.x = out.z = out.pressX = out.pressZ = 0
  out.sprint = out.punch = out.jump = out.guard = false
  out.press = null
  ai.guardT -= dt
  ai.t += dt
  ai.eyes.things = v.things as BendThing[]
  ai.gapT -= dt
  ai.leastT -= dt
  ai.openT -= dt
  ai.followT -= dt
  ai.punchT -= dt
  ai.phaseT -= dt
  ai.roundT -= dt
  ai.clearT -= dt
  ai.planT += dt
  ai.fire *= Math.exp(-dt / 4)
  notice(ai, v)

  if (isHeld(v.me.bend, ctxOf(v.me))) {
    // held: a person needs a moment to take it in and find the button
    if (ai.freeAt < 0) ai.freeAt = ai.t + lerp(ai.tune.free, ai.rnd())
    if (ai.t >= ai.freeAt && can(ai, v.me, 'break-free')) {
      out.press = 'break-free'
      // out to a side, where its body can (Break_Free_Dash), more often than not
      if (ai.rnd() < 0.6) {
        const side = ai.rnd() < 0.5 ? 1 : -1
        const d = Math.hypot(v.foe.x - v.me.x, v.foe.z - v.me.z) || 1
        out.pressX = ((v.foe.z - v.me.z) / d) * side
        out.pressZ = (-(v.foe.x - v.me.x) / d) * side
      }
      ai.why = 'free'
      ai.freeAt = ai.t + 0.5
    }
    return out
  }
  ai.freeAt = -1
  if (isRide(v.me.bend.id) && !v.me.bend.follow) {
    ride(v, out)
    goOn(ai, v, out)
    return out
  }

  const danger = defend(ai, v, out)
  if (airborne(ai, v, danger, dt, out)) return out
  if (ai.guardT > 0 && !out.press && !out.jump && released(v.me.bend)) {
    // behind its guard until that has passed
    out.guard = true
    walk(ai, v, null, dt, out)
    out.sprint = false
    return out
  }
  if (!out.press && !out.jump) goOn(ai, v, out)
  if (!out.press && !out.jump) attack(ai, v, danger, out)
  walk(ai, v, danger, dt, out)
  return out
}

/**
 * Off the ground. Thrown up there by a blow it may catch itself: the boost, and away; a light-footed one goes over
 * twice, and puts a jump on top of its own when something is still coming. True while it lets its body fly.
 */
function airborne(ai: BendAi, v: AiView, danger: Danger | null, dt: number, out: AiOut): boolean {
  const { me, foe } = v
  if (me.grounded) {
    ai.airT = 0
    ai.airAt = -1
    return false
  }
  const T = ai.tune
  if (ai.airT === 0) {
    // (its own hop is no fall: only what is on its way asks for more)
    const own = ai.t - ai.hopAt < 0.5
    ai.airLeft = ai.rnd() < (own ? T.recover * 0.5 : T.recover) ? ((ai.style?.hop ?? 1) > 1.5 ? 2 : 1) : 0
    ai.airAt = own && !danger && !ai.dance ? -1 : ai.t + lerp(T.react, ai.rnd())
  }
  ai.airT += dt
  if (!released(me.bend)) return false
  const dx = me.x - foe.x
  const dz = me.z - foe.z
  const d = Math.hypot(dx, dz) || 1
  const k = danger ? (leaning(danger, me) >= 0 ? 1 : -1) : 0
  // clear of what comes, else away from them and round
  const x = danger ? danger.dz * k : dx / d + (dz / d) * ai.round * 0.7
  const z = danger ? -danger.dx * k : dz / d - (dx / d) * ai.round * 0.7
  steer(ai, v, x / (Math.hypot(x, z) || 1), z / (Math.hypot(x, z) || 1))
  out.x = ai.hx
  out.z = ai.hz
  if (me.stun <= 0 && ai.airAt >= 0 && ai.t >= ai.airAt && ai.airLeft > 0 && me.y > 0.25) {
    out.jump = true
    ai.airLeft--
    ai.airAt = ai.t + 0.32
  }
  return true
}

/** How near the foe must be for a move's follow-up to be worth it (m). */
const GO_ON: Partial<Record<BendMoveId, number>> = {
  splitstone: 8, 'stone-wall': 9, 'water-wall': 8, 'water-whip': 6.2, 'ice-prison': 9, 'slab-shot': 20, 'rock-gauntlets': 3, 'earth-block': 8, 'mountain-spikes': 15, 'stone-ride': 3.6,
  'water-jet': 13, 'ice-wall': 9.5, 'ice-spikes': 11, 'tidal-rush': 13,
  ...(Object.fromEntries(Object.entries(FIRE_AIR_FOLLOW).map(([id, f]) => [id, f.near])) as Partial<Record<FireAirId, number>>),
}

/** The blow is going out: now and then it presses the same button again (bending-follow.ts), thought over once a move. */
function goOn(ai: BendAi, v: AiView, out: AiOut): void {
  const s = v.me.bend
  const next = followNow(s)
  if (!next || ai.went === s.serial || s.stamina < (next.cost ?? 0) + 8) return
  if (Math.hypot(v.foe.x - v.me.x, v.foe.z - v.me.z) > (GO_ON[s.id!] ?? 0)) return
  ai.went = s.serial
  if (ai.rnd() >= FOLLOWS[ai.skill]) return
  // (not into a wall that they have put up in the meantime)
  const k = survey(ai, v)
  if (k.cover && k.cover.by !== v.id && !WALL_MOVES.includes(s.id!) && !open(v, s.id!, k)) return
  out.press = s.id
  ai.why = 'again'
}

/** Notice something: when it may be acted on, and whether it is taken in at all. */
function glimpse(ai: BendAi, chance: number, late = 0): Seen {
  const c = ai.openT > 0 ? chance * 0.5 : chance
  return { at: ai.t + lerp(ai.tune.react, ai.rnd()) + late, aware: ai.rnd() < c, answer: null, done: false, slip: (ai.rnd() * 2 - 1) * ai.tune.slip, respect: ai.rnd() < ai.tune.respect }
}

/** Keep up with what has changed: a new move of the foe's, new things in the air, blows landed and taken. */
function notice(ai: BendAi, v: AiView): void {
  const T = ai.tune
  const b = v.foe.bend
  if (b.serial !== ai.foeSerial) {
    ai.foeSerial = b.serial
    ai.hpThen = v.me.hp
    if (b.id && b.plan) {
      // the slower the wind-up, the easier it is to read, and what it has seen over and over it knows by now; a body
      // takes a little longer to read than a flying stone
      const g = windupOf(v.foe, v.me)
      const slow = g ? clamp((g.time - 0.25) / 0.45, 0.5, 1.5) : 1
      const known = ai.habit[b.id] ?? 0
delete ai.flock[b.id] // (the same move again is something new to see)
      ai.seen.set(-b.serial, glimpse(ai, 1 - (1 - T.read) ** (slow * (1 + known)), 0.06))
      for (const id in ai.habit) ai.habit[id as BendMoveId]! *= 0.8
      ai.habit[b.id] = Math.min(4, (ai.habit[b.id] ?? 0) + T.learn)
      if (BEND_HOME[b.id]) {
        ai.beat += (clamp(ai.t - ai.foeAt, 0.5, 5) - ai.beat) * 0.35
        ai.foeAt = ai.t
      }
    }
  }
  const read = ai.seen.get(-b.serial)
  for (const t of v.things) {
    if (t.side === v.side || ai.seen.has(t.id) || !dangerOf(t, v.me)) continue
    // what it read in the body it does not have to see again; and the three lines of ice, the rows of rock and the
    // pieces of a wall are one thing to see
    const f = ai.flock[t.move]
    const s = read?.aware && t.move === b.id ? read : f && ai.t - f.t < 0.9 ? f.seen : glimpse(ai, more(T.answer, ai.habit[t.move]))
    ai.seen.set(t.id, s)
    ai.flock[t.move] = { t: ai.t, seen: s }
  }
  if (ai.seen.size > 60) for (const k of ai.seen.keys()) if (k > 0 ? !v.things.some((t) => t.id === k) : -k < b.serial - 2) ai.seen.delete(k)

  // blows: its own that landed, and the ones it took
  const took = ai.myHp - v.me.hp
  if (took > 1e-6) {
    ai.fire += took
    // nothing of theirs is under way or in the air: that was a fist, and another is coming
    if (!b.id && ai.fistAt < 0 && ai.t >= ai.fistNext && Math.hypot(v.foe.x - v.me.x, v.foe.z - v.me.z) < 2.7) ai.fistAt = ai.t + lerp(T.react, ai.rnd())
    if (ai.phase === 'enter' && took > (chaining(ai) ? 0.09 : 0.05)) enter(ai, v, 'away')
  }
  ai.myHp = v.me.hp
  if (ai.strike) {
    if (v.foe.hp < ai.strike.hp - 0.02) {
      if (ai.chain < T.chain && ai.rnd() < T.follow) follow(ai, v, false)
      else ai.chain = 0
      ai.strike = null
    } else if (ai.t > ai.strike.by) {
      // it missed: a moment to find its feet again
      ai.openT = Math.max(ai.openT, lerp(T.open, ai.rnd()))
      ai.chain = 0
      ai.strike = null
    }
  }
  if (ai.parry && ai.t > ai.parry.by) {
    // it got out of the way: now it is its turn
    if (v.me.hp >= ai.parry.hp - 0.02 && ai.rnd() < more(T.follow, known(ai))) follow(ai, v, true)
    ai.parry = null
  }
  ai.foeHp = v.foe.hp
  if (v.foe.bend.frozen <= 0) ai.icedAt = -1
  else if (ai.icedAt < 0) ai.icedAt = ai.rnd() < 0.4 + T.follow ? ai.t + lerp(T.react, ai.rnd()) * 0.7 : Infinity
}

/** A chance, raised by how much of a habit something has become. */
const more = (chance: number, habit = 0): number => 1 - (1 - chance) ** (1 + 0.5 * habit)

/** The foe's strongest habit. */
function known(ai: BendAi): number {
  let top = 0
  for (const id in ai.habit) top = Math.max(top, ai.habit[id as BendMoveId]!)
  return top
}

function follow(ai: BendAi, v: AiView, riposte: boolean): void {
  ai.followT = rootedFor(v.me.bend) + 0.5
  ai.riposte = riposte
}

/** Its hands and feet are going, and there are blows left to throw: it stays on them. */
const chaining = (ai: BendAi): boolean => ai.phase === 'enter' && ai.blows > 0 && ai.t - ai.blowAt < 1

function enter(ai: BendAi, v: AiView, p: AiPhase): void {
  ai.phase = p
  const u = ai.rnd()
  ai.phaseT = p === 'enter' ? 2.4 : p === 'away' ? 0.6 + u * 0.7 : p === 'shelter' ? 1.3 + u * 1.4 : 0
  ai.blows = 0
  ai.hopped = false
  if (p === 'enter' && ai.plan === 'fists') {
    ai.blows = Math.round(lerp(ai.tune.blows, u))
    ai.used.fists = ai.t
  }
  if (p === 'measure') choosePlan(ai, v)
}

// ---- answering ------------------------------------------------------------------------------------------------

/** The cover that stands between a danger and the fighter and will hold against it, or null. */
function shelter(ai: BendAi, me: AiSide, g: Danger): BendThing | null {
  if (g.breaks === Infinity) return null
  const back = clamp(g.time * 18, 2.6, 9)
  const c = coverBetween(ai.eyes, me.x - g.dx * back, me.z - g.dz * back, me.x, me.z, 0.9, 0.2)
  return c && c.thing.hp > g.breaks * 0.9 ? c.thing : null
}

/** Answer the nearest danger it has taken in. Returns it, so that the feet get out of its way too. */
function defend(ai: BendAi, v: AiView, out: AiOut): Danger | null {
  const me = v.me
  let first: Danger | null = null
  let seen: Seen | null = null
  const look = (g: Danger | null): void => {
    if (!g || g.time > 1.4 || (first && first.time <= g.time)) return
    const s = ai.seen.get(g.key)
    if (!s || !s.aware || ai.t < s.at || shelter(ai, me, g)) return
    first = g
    seen = s
  }
  for (const t of v.things) if (t.side !== v.side) look(dangerOf(t, me))
  look(windupOf(v.foe, me))
  if (first && seen) answer(ai, v, first, seen, out)
  else fended(ai, v, out)
  return first
}

/** The foe's fists are finding it: behind its guard, out of there, or back at them. */
function fended(ai: BendAi, v: AiView, out: AiOut): void {
  if (ai.fistAt < 0 || ai.t < ai.fistAt) return
  const me = v.me
  ai.fistAt = -1
  ai.fistNext = ai.t + 0.7
  if (!me.grounded || me.stun > 0 || !released(me.bend) || chaining(ai)) return
  const u = ai.rnd()
  const guard = Math.min(0.7, ai.tune.block * 1.6)
  if (u < guard && me.bend.open <= 0 && me.bend.stamina > 25) {
    ai.guardT = 0.35 + ai.rnd() * 0.3
    // (caught on the guard: its turn, as after anything it got out of the way of)
    ai.parry = { by: ai.t + 0.4, hp: me.hp }
    return
  }
  if (u < guard + ai.tune.answer * 0.3 * (ai.style?.dodge ?? 1) && can(ai, me, 'dodge')) {
    const d = Math.hypot(me.x - v.foe.x, me.z - v.foe.z) || 1
    const [ux, uz] = [(me.x - v.foe.x) / d, (me.z - v.foe.z) / d]
    out.pressX = ux * 0.6 + uz * ai.round
    out.pressZ = uz * 0.6 - ux * ai.round
    go(ai, v, 'dodge', 'answer', out)
  }
}

/** Seconds from the press until a move's cover stands and will hold against that much, and how long it is held. */
function coverTime(s: BendState, id: BendMoveId, breaks: number): Range {
  const p = s.book[id]
  if (id === 'stone-wall') return [markDelay(p, 'rise') + 0.05, 8]
  // the water stops little until it has frozen
  if (id === 'ice-wall') return [markDelay(p, breaks > SHAPE.icewall.wet ? 'freeze' : 'rise') + 0.05, 8]
  if (id === 'water-wall') return breaks < SHAPE.waterwall.hp ? [markDelay(p, 'rise') + 0.05, 5] : [Infinity, 0]
  if (id === 'splitstone') return [markDelay(p, 'raise') + 0.03, markDelay(p, 'split') - 0.02]
  if (id === 'earth-block') return [markDelay(p, 'raise') + 0.03, markDelay(p, 'push') - 0.02]
  if (id === 'fire-wall' || id === 'air-wall') return [markDelay(p, 'b1') + 0.15, 6]
  if (id === 'air-shield' || id === 'air-deflect' || id === 'fire-static') return [markDelay(p, 'b1') + 0.1, markDelay(p, id === 'air-shield' ? 'jetoff' : 'b2') - 0.02]
  return [Infinity, 0]
}

/** What cover held in the hands (or whirled round the body) stands before it breaks. */
function coverHp(id: BendMoveId): number {
  if (isFireAir(id)) for (const a of FIRE_AIR[id].acts.b1 ?? []) if (a.do === 'shield') return a.hp
  return SHAPE[id === 'splitstone' ? 'wedge' : 'face'].hp
}

const COVERS: readonly BendMoveId[] = ['earth-block', 'splitstone', 'stone-wall', 'ice-wall', 'water-wall', 'air-deflect', 'air-shield', 'fire-static', 'fire-wall', 'air-wall']

/** Whether a wall is the one to put up now: who has two kinds of them takes them in turn, and not one right after the other. */
function wallTurn(ai: BendAi, id: BendMoveId): boolean {
  if (!WALLS.includes(id)) return true
  const mine = WALLS.filter((w) => ai.moves.includes(w))
  if (mine.length < 2) return true
  const at = (w: BendMoveId): number => ai.used[w] ?? -99
  return mine.every((w) => w === id || (ai.t - at(w) > BEND_MOVES[id].cooldown && (at(w) > at(id) || (at(w) === at(id) && id === mine[0]))))
}

/** What comes up out of the ground under them: no Block helps. */
export const UNDER: readonly BendMoveId[] = ['water-spout', 'ice-prison', 'air-updraft', 'fire-thunder']

/** What to do about a danger: cover while there is time for it, a hop over what runs along the ground, else a dodge. */
function choose(ai: BendAi, v: AiView, g: Danger): NonNullable<Seen['answer']> {
  const me = v.me
  if (g.breaks < Infinity && ai.leastT <= 0) {
    for (const id of COVERS) {
      if (!can(ai, me, id) || !wallTurn(ai, id)) continue
      const [from, to] = coverTime(me.bend, id, g.breaks)
      const held = to < 2
      if (g.time < from + (held ? 0 : 0.03) || (held && (g.time > to + 0.6 || coverHp(id) < g.breaks))) continue
      if (ai.rnd() < ai.tune.cover) return id
    }
  }
  if (g.jump > 0 && g.jump < 1.05 && me.grounded && released(me.bend) && g.time > 0.2 && ai.rnd() < 0.4 * (ai.style?.hop ?? 1)) return 'jump'
  if (!UNDER.includes(g.move) && me.bend.open <= 0 && me.bend.stamina > 25 && ai.rnd() < ai.tune.block * (me.bend.cd.dodge > g.time ? 2.5 : 1)) return 'guard'
  return ai.moves.includes('dodge') ? 'dodge' : 'step'
}

function answer(ai: BendAi, v: AiView, g: Danger, s: Seen, out: AiOut): void {
  const me = v.me
  if (s.done) return
  if (s.answer === null) s.answer = choose(ai, v, g)
  if (s.answer === 'step') return
  if (s.answer === 'guard') {
    // up a moment before it is there; good timing throws it off
    if (g.time > 0.12 + Math.abs(s.slip) * 2) return
    ai.guardT = g.time + 0.35
    s.done = true
    return
  }
  if (s.answer === 'jump') {
    // off the ground just before the first of it is there
    if (g.time > 0.25 + s.slip * 0.5) return
    out.jump = me.grounded && released(me.bend)
    if (out.jump) leap(ai, false)
    s.done = true
    return
  }
  const id = s.answer
  if (id === 'dodge') {
    if (g.time > 0.22 + s.slip || !can(ai, me, id)) return
    const w = sideways(ai, v, g)
    out.pressX = w[0]
    out.pressZ = w[1]
  } else {
    // stone held in the hands is raised just in time, a wall at once
    const [from, to] = coverTime(me.bend, id, g.breaks)
    if (g.time < from - 0.1) {
      s.answer = 'dodge' // too late for it now
      return
    }
    if (to < 2 && g.time > from + (to - from) * 0.6 + s.slip) return
    if (!can(ai, me, id)) return
  }
  s.done = true
  ai.parry = { by: ai.t + g.time + 0.25, hp: me.hp }
  go(ai, v, id, 'answer', out)
  if (WALLS.includes(id) && me.bend.stamina < 75) enter(ai, v, 'shelter')
}

/** It jumps: over something, or (`dance`) for the sake of being up there. */
function leap(ai: BendAi, dance: boolean): void {
  ai.hopAt = ai.t
  ai.dance = dance
}

/** How far to the left of a danger's way the fighter stands, or will if they go on as they do (m). */
const leaning = (g: Danger, me: AiSide): number => g.off + (me.vx * g.dz - me.vz * g.dx) * 0.2

/** Out of a danger's line, on the side nearer to being clear of it, and not over the edge or into a wall. */
function sideways(ai: BendAi, v: AiView, g: Danger): [number, number] {
  const { me, foe } = v
  // a little forward from afar, a little back from up close
  const near = Math.hypot(foe.x - me.x, foe.z - me.z) < 4.5 ? 0.3 : -0.3
  let best: [number, number] = [g.dz, -g.dx]
  let least = Infinity
  for (const k of [1, -1]) {
    // (dz, -dx) is the left of its way
    const x = g.dz * k + g.dx * near
    const z = -g.dx * k + g.dz * near
    const ex = me.x + x * 3.4
    const ez = me.z + z * 3.4
    let cost = -k * leaning(g, me) + Math.max(0, Math.hypot(ex, ez) - v.ring + 2.5)
    if (coverBetween(ai.eyes, me.x, me.z, ex, ez, 0.4, 0.4)) cost += 3
    if (cost < least) {
      least = cost
      best = [x, z]
    }
  }
  return best
}

// ---- attacking ------------------------------------------------------------------------------------------------

/** What the field looks like for an attack. */
interface Look {
  d: number
  /** how fast the foe goes across my line (m/s) */
  across: number
  /** seconds in which the foe cannot get away: in ice, stunned or held by a move */
  held: number
  frozen: number
  /** the first cover on the way to them */
  cover: BendThing | null
}

function survey(ai: BendAi, v: AiView): Look {
  const { me, foe } = v
  const dx = foe.x - me.x
  const dz = foe.z - me.z
  const d = Math.hypot(dx, dz) || 1
  const b = foe.bend
  return {
    d,
    across: Math.abs(foe.vx * dz - foe.vz * dx) / d,
    held: Math.max(b.frozen, foe.stun, b.id === 'dodge' ? 0 : rootedFor(b)),
    frozen: b.frozen,
    cover: coverBetween(ai.eyes, me.x, me.z, foe.x, foe.z, 1.1, 0.15)?.thing ?? null,
  }
}

/** Whether what a move throws can get to the foe, or is meant for what stands in the way. */
function open(v: AiView, id: BendMoveId, k: Look): boolean {
  const c = k.cover
  if (!c || id === 'water-spout' || (isSignature(id) && SIGNATURES[id].use.breaks === undefined)) return true // (those come up out of the ground, or down)
  if (c.by === v.id) {
    // its own: the wave and the rock come up beyond it, a slab bursts it
    if (id === 'tidal-rush' || id === 'mountain-spikes' || id === SLAM_ID) return true
    return (id === 'slab-shot' || id === 'rock-gauntlets') && c.kind === 'wall' && k.d < 12 && Math.hypot(c.x - v.me.x, c.z - v.me.z) < 3.2
  }
  if (isFireAir(id)) return c.hp < (FIRE_AIR[id].use?.breaks ?? 0) * 0.95
  if (isSignature(id)) return c.hp < SIGNATURES[id].use.breaks! * 0.95
  if (id === 'tidal-rush') return c.hp < SHAPE.tide.breaks * 0.95
  if (id === SLAM_ID) return c.hp < SLAM.wave.breaks * 0.95
  if (id === 'water-jet') return c.hp <= SHAPE.jet.breaks * 3
  return false
}

/** How likely a move thrown now is to land, 0..1, as far as anyone can tell by looking. */
function odds(v: AiView, id: BendMoveId, k: Look): number {
  const { foe } = v
  if (untouchable(foe.bend)) return 0
  const t = landsIn(v.me.bend, id, k.d)
  if (k.held > t - 0.06) return 1
  let p = 0.72 - clamp(t - 0.55, 0, 0.8) * 0.4 // the longer it takes, the more time they have
  if (foe.bend.cd.dodge > t - 0.1) p += 0.2 // they have just used their dodge
  if (k.held > 0.25) p += 0.12 // busy with something else
  if (!foe.grounded) p += 0.1
  if (id === 'slab-shot' || id === 'ice-spikes' || id === 'mountain-spikes' || id === 'water-spout') p -= clamp(k.across / 5, 0, 1) * clamp(k.d / 8, 0.3, 1) * 0.22
  if (k.cover && k.cover.by === v.id) p += 0.1 // they cannot see it coming
  if (armoured(foe.bend) && id !== 'tidal-rush') p -= 0.12
  return clamp(p, 0, 1)
}

/** 0..1: how long ago it last did this. A person does not like to repeat themselves. */
const fresh = (ai: BendAi, id: BendMoveId | 'fists', time: number): number => clamp((ai.t - (ai.used[id] ?? -99)) / time, 0, 1)

/** Whether a plan is close work: it goes straight in for it. */
const isClose = (ai: BendAi, id: BendMoveId | 'fists'): boolean => id === 'fists' || (ai.home[id]?.hold[1] ?? 9) < 4

/** How long past its patience it still holds on to a plan (s). */
const LATE = 1.1

/** Short of breath: hands and feet cost none, so it fights with those meanwhile; and what must be left over after a wall. */
const TIRED = { at: 45, fists: 1.35, spare: 14 }

/** Make up its mind what to try next: what suits the distance and the moment, and not the same thing again. */
function choosePlan(ai: BendAi, v: AiView): void {
  const k = survey(ai, v)
  const s = v.me.bend
  const T = ai.tune
  let best = null as BendAi['plan']
  let top = 0
  const weigh = (id: NonNullable<BendAi['plan']>, w: number): void => {
    w *= 1 + (ai.rnd() * 2 - 1) * T.noise
    if (w > top) {
      top = w
      best = id
    }
  }
  for (const id of ai.moves) {
    const home = ai.home[id]
    if (!home || s.cd[id] > 1) continue
    const m = BEND_MOVES[id]
    let w = home.like * (0.2 + 0.8 * fresh(ai, id, 4 + m.cooldown * 1.5))
    if (s.stamina + 20 < m.cost + T.keep) w *= 0.3
    w *= 1 - Math.min(0.5, Math.max(0, home.hold[0] - k.d, k.d - home.hold[1]) / 14)
    if (id === 'ice-prison') w *= v.foe.bend.grace > 0.6 ? 0.2 : 1
    if (id === 'ice-spikes') w *= v.foe.bend.grace > 1 ? 0.45 : 1 + v.foe.bend.chill * 0.4
    if (k.cover) w *= !open(v, id, k) ? 0.6 : k.cover.by === v.id ? 2 : 1.5 // the one thing that gets past it
    weigh(id, w)
  }
  // someone with nothing else to do up close has less business there
  const near = ai.moves.some((id) => isClose(ai, id)) ? 1 : 0.55
  weigh('fists', T.fists * near * (0.2 + 0.8 * fresh(ai, 'fists', 5)) * (k.cover ? 0.3 : k.d < 4 ? 2 : k.d < 6.5 ? 1.5 : 0.9) * (s.stamina < TIRED.at ? TIRED.fists : 1))
  ai.plan = best
  ai.planT = 0
  ai.patience = lerp(T.patience, ai.rnd())
  ai.hold = best && best !== 'fists' ? lerp(ai.home[best]!.hold, 0.1 + ai.rnd() * 0.75) : 1.6
}

/** What costs this much stamina leaves its maker open (the big wave, a dragon's breath, a hurricane). */
export const OPEN_COST = 30

/** Press a move, and keep the books: when the next may come, and how to tell whether this one landed. */
function go(ai: BendAi, v: AiView, id: BendMoveId, why: AiWhy, out: AiOut): void {
  const T = ai.tune
  out.press = id
  ai.why = why
  ai.leastT = T.least
  ai.last = id
  ai.used[id] = ai.t
  if (id === 'dodge' || why === 'answer') return
  const s = v.me.bend
  const over = lasts(s, id)
  // fresh legs do not wait long, tired ones do
  ai.gapT = over + lerp(T.gap, ai.rnd()) * (1.25 - (0.5 * s.stamina) / BENDING.stamina.max)
  ai.followT = 0
  ai.chain++
  ai.plan = null
  if (ai.phase === 'enter') enter(ai, v, ai.rnd() < 0.5 ? 'away' : 'measure')
  // the great moves leave it open for a moment, whatever they did: that is the foe's chance
  if (BEND_MOVES[id].cost >= OPEN_COST) ai.openT = over + lerp(T.open, ai.rnd())
  if (ai.home[id]) ai.strike = { id, by: ai.t + landsIn(s, id, Math.hypot(v.foe.x - v.me.x, v.foe.z - v.me.z)) + 0.45, hp: v.foe.hp }
}

/** The best thing to throw at someone who cannot get away for a while, or null. */
function punish(ai: BendAi, v: AiView, k: Look, time: number): BendMoveId | null {
  let best: BendMoveId | null = null
  let top = 0
  for (const id of ai.moves) {
    if (!ai.home[id] || !can(ai, v.me, id) || !open(v, id, k)) continue
    const t = landsIn(v.me.bend, id, k.d)
    if (t > time) continue
    let w = worth(v.me.bend, id, k.d)
    // a hard blow on someone in the ice breaks it and hurts more; ice on ice does nothing new
    if (k.frozen > t) w *= id === 'ice-prison' ? 0 : id === 'ice-spikes' || id === 'frost-nova' ? 0.4 : id === 'water-jet' ? 1 : SHAPE.prison.shatter
    w *= 1 + (ai.rnd() * 2 - 1) * ai.tune.noise * 0.6
    if (w > top) {
      top = w
      best = id
    }
  }
  return best
}

function attack(ai: BendAi, v: AiView, danger: Danger | null, out: AiOut): void {
  const { me, foe } = v
  const T = ai.tune
  const s = me.bend
  if (!released(s) || me.stun > 0 || !me.grounded) return
  const k = survey(ai, v)

  // fists: its own idea, or its answer to someone who has come right up to it
  if (k.d < 2.1 && ai.punchT <= 0 && ai.openT <= 0 && !s.id && !k.cover) {
    if (ai.blows <= 0 && ai.phase === 'measure') {
      ai.punchT = 0.5
      ai.plan = 'fists'
      enter(ai, v, ai.rnd() < T.fists ? 'enter' : 'away')
    }
    if (ai.blows > 0) {
      out.punch = true
      // on in the chain: hands, feet, and if it gets that far the finisher
      ai.blow = nextBlow(me.el ?? 'earth', ai.blow, ai.t - ai.blowAt)
      ai.blowAt = ai.t
      ai.punchT = blowGap(me.el ?? 'earth', ai.blow) + 0.02
      ai.phaseT = Math.max(ai.phaseT, 1.2) // (time for the next one)
      if (--ai.blows <= 0) {
        // out again, and often with something to remember it by
        if (ai.rnd() < T.follow) follow(ai, v, false)
        ai.gapT = lerp(T.gap, ai.rnd())
        enter(ai, v, 'away')
      }
      return
    }
  }
  if (chaining(ai) && k.d < 3.2) return
  if (ai.leastT > 0 || ai.openT > 0) return

  // in the ice: the hardest thing that gets there before they are out, or else in with the fists
  if (k.frozen > 0) {
    if (ai.icedAt < 0 || ai.t < ai.icedAt) return
    const id = punish(ai, v, k, k.frozen + 0.1)
    if (id) go(ai, v, id, 'frozen', out)
    else {
      ai.icedAt = ai.t + 0.25
      if (k.frozen > 0.8 && k.d < 7 && ai.phase === 'measure') {
        ai.plan = 'fists'
        enter(ai, v, 'enter')
      }
    }
    return
  }

  const serial = foe.bend.serial
  const seen = ai.seen.get(-serial)
  // it missed, and they are still in it: now
  const spent = foe.bend.id && serial !== ai.missed && !danger && BEND_HOME[foe.bend.id] && windupOf(foe, me) === null
  if (spent && seen && ai.t >= seen.at && me.hp >= ai.hpThen - 0.005 && k.held > 0.2) {
    ai.missed = ai.punished = serial
    if (ai.rnd() < T.punish && s.stamina > T.keep) {
      const id = k.held > 0.3 ? punish(ai, v, k, k.held + 0.04) : null
      if (id) {
        go(ai, v, id, 'whiff', out)
        return
      }
      if (k.d < 5 && !k.cover && ai.phase !== 'enter') {
        // nothing gets there in time: in with hands and feet
        ai.why = 'whiff'
        ai.plan = 'fists'
        enter(ai, v, 'enter')
        return
      }
    }
  }

  // an opening: they are held by a move of their own for longer than it takes to reach them
  if (foe.bend.id && serial !== ai.punished && seen && ai.t >= seen.at && !danger) {
    ai.punished = serial
    if (k.held > 0.5 && s.stamina > T.keep + 20 && ai.rnd() < T.follow * 0.8) {
      const id = punish(ai, v, k, k.held + 0.04)
      if (id) {
        go(ai, v, id, 'opening', out)
        return
      }
    }
  }

  // tired, or under fire: something solid in between
  if (ai.phase !== 'shelter' && !k.cover && k.d > 3.5 && ((s.stamina < 42 && ai.phase !== 'enter') || ai.fire > 0.16)) {
    for (const id of WALLS) {
      if (!can(ai, me, id) || danger || !wallTurn(ai, id)) continue
      // (the last of its breath spent on a wall only leaves it standing there with none)
      if (ai.fire <= 0.16 && s.stamina < BEND_MOVES[id].cost + TIRED.spare) continue
      ai.fire = 0
      if (ai.rnd() < T.wall) {
        go(ai, v, id, 'breath', out)
        enter(ai, v, 'shelter')
        return
      }
    }
  }
  if (danger) return

  // its own wall stands between them: once a wall it thinks of sending it at them, now that it has its breath back
  const own = k.cover
  if (own && own.by === v.id && own.id !== ai.sent && WALL_MOVES.includes(own.move) && ai.moves.includes(own.move) && own.phase === 'live' && ai.phase !== 'shelter' && ai.gapT <= 0 && k.d < 9) {
    ai.sent = own.id
    if (s.stamina > (s.book[own.move].next?.cost ?? 99) + T.keep && ai.rnd() < FOLLOWS[ai.skill]) {
      go(ai, v, own.move, 'again', out)
      return
    }
  }

  // straight on after a blow that landed, or back at them after one that did not
  if (ai.followT > 0 && s.stamina > T.keep) {
    const id = punish(ai, v, k, 1.1)
    if (id && worth(s, id, k.d) > 15 && odds(v, id, k) > 0.5) {
      go(ai, v, id, ai.riposte ? 'riposte' : 'follow', out)
      return
    }
  }

  // they are at it: see what it is first
  if (seen && seen.respect && ai.t >= seen.at && !released(foe.bend) && windupOf(foe, me)) return

  // its own idea, once the moment looks right or it has waited long enough
  const id = ai.plan
  if (!id || ai.gapT > 0 || (ai.phase !== 'measure' && ai.phase !== 'enter')) return
  ai.chain = 0
  if (ai.phase === 'measure' && isClose(ai, id)) enter(ai, v, 'enter')
  if (id === 'fists') return
  const home = ai.home[id]!
  const wait = ai.phase === 'enter' ? 1 : clamp(ai.planT / ai.patience, 0, 1)
  if (ai.planT > ai.patience + LATE || s.cd[id] > 1) {
    drop(ai, id)
    return
  }
  if (s.stamina < BEND_MOVES[id].cost + T.keep && s.stamina < 60) return
  if (k.d < lerp([home.hold[0], home.reach[0]], wait) || k.d > lerp([home.hold[1], home.reach[1]], wait) || !can(ai, me, id) || !open(v, id, k)) return
  if (odds(v, id, k) < Math.max(home.least ?? 0, 0.78 - wait * 0.4)) {
    if (wait >= 1 && !isSignature(id)) drop(ai, id) // (the chance it asks for is not coming; a slow signature move is held on to a little, for an opening)
    return
  }
  // somebody who does the same thing over and over is about to do it again: let it come, and answer that
  const due = ai.foeAt + ai.beat - ai.t
  if (known(ai) > 1.2 && due < lasts(s, id) * 0.8 && due > -0.7) return
  go(ai, v, id, 'probe', out)
}

/** It never came to it: something else then. */
function drop(ai: BendAi, id: BendMoveId | 'fists'): void {
  ai.used[id] = Math.max(ai.used[id] ?? -99, ai.t - 3)
  ai.plan = null
}

/** On the slab: at them, and over what runs along the ground. */
function ride(v: AiView, out: AiOut): void {
  const { me, foe } = v
  const t = clamp(Math.hypot(foe.x - me.x, foe.z - me.z) / SHAPE.ride.speed, 0, 0.7)
  const x = foe.x + foe.vx * t * 0.6 - me.x
  const z = foe.z + foe.vz * t * 0.6 - me.z
  const d = Math.hypot(x, z) || 1
  out.x = x / d
  out.z = z / d
  for (const o of v.things) {
    if (o.side === v.side) continue
    const g = dangerOf(o, me)
    if (g && g.jump > 0 && g.time < 0.18) out.jump = true
  }
}

// ---- the feet -------------------------------------------------------------------------------------------------

function walk(ai: BendAi, v: AiView, danger: Danger | null, dt: number, out: AiOut): void {
  const { me, foe } = v
  const T = ai.tune
  const dx = foe.x - me.x
  const dz = foe.z - me.z
  const d = Math.hypot(dx, dz) || 1
  const ux = dx / d
  const uz = dz / d

  // what it is about
  if (ai.phase === 'measure') {
    if (me.bend.stamina < 24 && ai.gapT > 0) enter(ai, v, 'away')
    else if (!ai.plan) choosePlan(ai, v)
  } else if (ai.phaseT <= 0 || (ai.phase === 'enter' && !ai.plan) || (ai.phase === 'shelter' && me.bend.stamina > 80)) {
    if (ai.phase === 'enter' && ai.plan) drop(ai, ai.plan)
    enter(ai, v, 'measure')
  }
  if (ai.gapT > 0) ai.planT = 0 // it waits for its moment only once it is ready

  // how much room there is behind it: nobody backs up to the edge, and near it they work their way in again
  const far = Math.hypot(me.x, me.z) || 1
  const room = me.x * ux + me.z * uz < 0 ? clamp((v.ring - 2.5 - far) / 4, 0, 1) : 1
  const rim = clamp((far - v.ring + 4) / 3, 0, 1) * 0.7

  // a new way round now and then, at another pace; sometimes it just sets its feet for a moment
  if (ai.roundT <= 0) {
    ai.roundT = 0.8 + ai.rnd() * 1.7
    if (ai.rnd() < 0.34) ai.round = ai.round === 1 ? -1 : 1
    ai.pace = lerp(T.pace, ai.rnd())
    if (ai.rnd() < 0.12) {
      ai.pace = 0.12
      ai.roundT = 0.3 + ai.rnd() * 0.4
    }
  }

  // the feet slow down, set and push off the other way: nobody turns round between two steps
  ai.sway += clamp(ai.round - ai.sway, -5.5 * dt, 5.5 * dt)

  let wx = 0
  let wz = 0
  let go = 0
  const swing = (to: number, soft: number, round: number, pace: number): void => {
    // toward a distance, and round the foe
    const r = clamp((d - to) / soft, -room, 1)
    wx = ux * r + uz * ai.sway * round - (me.x / far) * rim
    wz = uz * r - ux * ai.sway * round - (me.z / far) * rim
    go = Math.min(1, Math.hypot(wx, wz)) * pace
  }
  if (danger) {
    // out of its line on foot, whatever else it does about it
    const k = leaning(danger, me) >= 0 ? 1 : -1
    wx = danger.dz * k
    wz = -danger.dx * k
    go = 1
  } else if (ai.phase === 'enter') {
    // (a blow knocks them back a step: it goes after them)
    if (chaining(ai)) swing(1.2, 0.5, 0, 1)
    else swing(ai.hold, 0.8, 0.25, 1)
    out.sprint = d > ai.hold + 1
  } else if (ai.phase === 'away') {
    swing(10.5, 2, 0.6, 1)
    // the light-footed go out over the top
    if (ai.style && ai.style.hop > 1.5 && !ai.hopped && d < 5 && me.grounded && released(me.bend) && me.stun <= 0) {
      ai.hopped = true
      if (ai.rnd() < T.recover * 0.6) {
        out.jump = true
        leap(ai, true)
      }
    }
  } else if (ai.phase === 'shelter' && hide(ai, v)) {
    wx = ai.hideX - me.x
    wz = ai.hideZ - me.z
    const far = Math.hypot(wx, wz)
    go = clamp(far / 0.8, 0, 1)
  } else {
    // a wall in the way: round it, by the shorter way
    if (ai.clearT <= 0 && coverBetween(ai.eyes, me.x, me.z, foe.x, foe.z, 1.1, 0.2)) {
      ai.round = wayRound(ai, v, d)
      ai.roundT = 0.9
      ai.pace = 1
      ai.clearT = 0.4
    }
    // close work is waited for from further out, a chance in the ice from nearer; and it never holds quite still
    const iced = foe.bend.frozen > 0.3
    // (and once it has looked for long enough it steps in to where the move reaches: waiting out there it never would)
    const stepsIn = ai.gapT <= 0 && ai.openT <= 0 && ai.planT > ai.patience * 0.35
    const hold = iced ? 3.6 : (ai.hold < 4 && !stepsIn ? 5.5 : ai.hold) + Math.sin(ai.t * 1.1) * (stepsIn ? 0.3 : 0.6)
    // someone who will not let it come near is gone after
    const keen = iced || (ai.planT > ai.patience * 0.5 && d > hold + 1.5)
    const pace = ai.openT > 0 ? ai.pace * 0.5 : keen ? 1 : Math.abs(d - hold) > 2.5 ? Math.max(ai.pace, 0.85) : ai.pace
    swing(hold, 1.8, iced ? 0.2 : 0.9, pace)
    out.sprint = ai.openT <= 0 && d > hold + (keen ? 2 : 5)
  }
  const len = Math.hypot(wx, wz)
  if (len < 1e-3 || go < 0.02) return
  steer(ai, v, wx / len, wz / len)
  out.x = ai.hx * go
  out.z = ai.hz * go

  // getting nowhere (against the edge, or a wall): the other way round
  const moved = Math.hypot(me.x - ai.lastX, me.z - ai.lastZ)
  ai.stuckT = go > 0.3 && released(me.bend) && me.stun <= 0 && moved < 0.35 * dt * 5 * go ? ai.stuckT + dt : Math.max(0, ai.stuckT - dt * 2)
  ai.lastX = me.x
  ai.lastZ = me.z
  if (ai.stuckT > 0.45) {
    ai.stuckT = 0
    ai.round = ai.round === 1 ? -1 : 1
    ai.roundT = 1.5
  }
}

/** The spot behind its own wall, as the foe sees it (`hideX`, `hideZ`); false when there is no such wall any more. */
function hide(ai: BendAi, v: AiView): boolean {
  const { me, foe } = v
  let best: BendThing | null = null
  let near = 9
  for (const t of v.things) {
    if (t.by !== v.id || (t.kind !== 'wall' && t.kind !== 'icewall') || t.phase === 'end') continue
    const d = Math.hypot(t.x - me.x, t.z - me.z)
    if (d < near) {
      near = d
      best = t
    }
  }
  if (!best) return false
  const x = best.x - foe.x
  const z = best.z - foe.z
  const d = Math.hypot(x, z) || 1
  ai.hideX = best.x + (x / d) * 1.9
  ai.hideZ = best.z + (z / d) * 1.9
  return true
}

/** Which way round the foe clears its line first. */
function wayRound(ai: BendAi, v: AiView, d: number): 1 | -1 {
  const { me, foe } = v
  const a = Math.atan2(me.x - foe.x, me.z - foe.z)
  for (let i = 1; i <= 7; i++) {
    for (const k of [ai.round, -ai.round] as const) {
      const b = a - k * i * 0.22 // walking round by +1 turns this angle down
      const x = foe.x + Math.sin(b) * d
      const z = foe.z + Math.cos(b) * d
      if (Math.hypot(x, z) < v.ring - 0.5 && !coverBetween(ai.eyes, x, z, foe.x, foe.z, 1.1, 0.2)) return k as 1 | -1
    }
  }
  return ai.round
}

const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.7, -2.7]

/** Turn onto the heading nearest to the wanted one that runs into no wall, over no spikes and stays in the ring. */
function steer(ai: BendAi, v: AiView, wx: number, wz: number): void {
  const { me } = v
  const L = 2.2
  let bx = wx
  let bz = wz
  let least = Infinity
  for (const a of TURNS) {
    const c = Math.cos(a)
    const s = Math.sin(a)
    const x = wx * c + wz * s
    const z = wz * c - wx * s
    const ex = me.x + x * L
    const ez = me.z + z * L
    let cost = Math.max(0, Math.hypot(ex, ez) - (v.ring - 1.5)) * 1.2
    for (const t of v.things) {
      const coming = t.kind === 'spikes' && t.phase !== 'end' && t.side !== v.side
      if (!isCover(t) && !coming) continue
      if (t.by === v.id && (t.kind === 'wedge' || t.kind === 'face')) continue
      const u = meets(t, me.x, me.z, ex, ez, 0.75)
      if (u < 0) continue
      if (u > 0) {
        cost += 0.6 + (1 - u) * 1.6
        continue
      }
      // already against it: any way that leads off it will do
      const p = inFrame(t, me.x, me.z)
      const q = inFrame(t, ex, ez)
      if (Math.max(Math.abs(q.across) - t.half, Math.abs(q.along) - t.deep) < Math.max(Math.abs(p.across) - t.half, Math.abs(p.along) - t.deep) + 0.5) cost += 2
    }
    if (a === 0 && cost === 0) break // nothing in the way
    // the nearer to the wanted one the better, and a little loath to change its mind
    cost += 1 - c - 0.12 * (x * ai.hx + z * ai.hz)
    if (cost < least) {
      least = cost
      bx = x
      bz = z
    }
  }
  ai.hx = bx
  ai.hz = bz
}
