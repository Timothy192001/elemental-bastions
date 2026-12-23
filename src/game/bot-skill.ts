// Pure bot skill rules (MASTER_PLAN 5.1): how well bots fight at each difficulty. Difficulty changes how fast
// bots react and how good their choices are, never the damage numbers. game.ts asks these functions and
// rolls the dice (`roll` arguments are 0..1 random numbers, so tests can pin them).
import { GUARD } from './guard.ts'

/** The four levels. Players read Easy / Medium / Hard / Master; the ids are the older names, so saved setups still work. */
export type Difficulty = 'recruit' | 'samurai' | 'shogun' | 'master'
export const DIFFICULTY_ORDER: Difficulty[] = ['recruit', 'samurai', 'shogun', 'master']
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { recruit: 'Easy', samurai: 'Medium', shogun: 'Hard', master: 'Master' }
export const DEFAULT_DIFFICULTY: Difficulty = 'samurai'

export interface Skill {
  /** seconds from seeing an attack start to being able to act on it (sword hits land 0.13-0.5 s after the
   * swing starts; bots read the wind-up, so these are quicker than a human's reaction to a sound) */
  react: number
  /** random spread added to the reaction (0..this many seconds) */
  reactSpread: number
  /** chance to try to guard a sword swing they see coming */
  guardChance: number
  /** chance a guard is timed as a parry (pressed just before the hit) rather than an early block */
  parryChance: number
  /** chance to roll out of a bending shot they see coming */
  dodgeChance: number
  /** sword hits chained per attack: up to this many (min 1) */
  comboMax: number
  /** seconds between a bot's bend decisions, and the furthest it bends at */
  bendThink: number
  bendRange: number
  /** chance per decision to fly toward a far target (captains only) */
  flyChance: number
  /** health share below which a bot falls back to heal */
  retreatBelow: number
  /** go for the weakest rival core instead of the nearest */
  focusWeakest: boolean
  /** chance a decision is a plain mistake (target the wrong thing, wander) */
  blunder: number
}

export const SKILL: Record<Difficulty, Skill> = {
  recruit: {
    react: 0.26,
    reactSpread: 0.2,
    guardChance: 0.25,
    parryChance: 0.05,
    dodgeChance: 0.15,
    comboMax: 3,
    bendThink: 1.1,
    bendRange: 10,
    flyChance: 0,
    retreatBelow: 0.2,
    focusWeakest: false,
    blunder: 0.2,
  },
  samurai: {
    react: 0.14,
    reactSpread: 0.08,
    guardChance: 0.5,
    parryChance: 0.25,
    dodgeChance: 0.4,
    comboMax: 4,
    bendThink: 0.6,
    bendRange: 14,
    flyChance: 0.25,
    retreatBelow: 0.3,
    focusWeakest: true,
    blunder: 0.06,
  },
  shogun: {
    react: 0.07,
    reactSpread: 0.04,
    guardChance: 0.75,
    parryChance: 0.55,
    dodgeChance: 0.7,
    comboMax: 5,
    bendThink: 0.4,
    bendRange: 15,
    flyChance: 0.45,
    retreatBelow: 0.38,
    focusWeakest: true,
    blunder: 0,
  },
  // quicker and surer than Hard, and still wrong now and then
  master: {
    react: 0.055,
    reactSpread: 0.03,
    guardChance: 0.84,
    parryChance: 0.65,
    dodgeChance: 0.8,
    comboMax: 5,
    bendThink: 0.33,
    bendRange: 16,
    flyChance: 0.5,
    retreatBelow: 0.4,
    focusWeakest: true,
    blunder: 0,
  },
}

export function normalizeDifficulty(v: unknown): Difficulty {
  for (const d of DIFFICULTY_ORDER) if (v === d || v === DIFFICULTY_NAMES[d].toLowerCase()) return d
  return DEFAULT_DIFFICULTY
}

/** Hard or better: the bots that know the finer tricks. */
export const isExpert = (d: Difficulty): boolean => d === 'shogun' || d === 'master'

export function reactionTime(s: Skill, roll: number): number {
  return s.react + s.reactSpread * clamp01(roll)
}

export interface GuardPlan {
  /** seconds from now to press block */
  pressIn: number
  /** seconds from now to let go */
  releaseIn: number
}

/**
 * A foe's sword will land in `hitIn` seconds. Does the bot guard, and when does it press? A parry needs the
 * press within GUARD.parryWindow before the hit; an early press only blocks. Too slow to react: no guard.
 */
export function guardPlan(s: Skill, hitIn: number, rolls: [number, number, number]): GuardPlan | null {
  const react = reactionTime(s, rolls[0])
  if (react >= hitIn || rolls[1] >= s.guardChance) return null
  const parry = rolls[2] < s.parryChance
  // aim the press inside the parry window, or well before it for a plain block
  const lead = parry ? GUARD.parryWindow * 0.5 : GUARD.parryWindow + 0.12
  const pressIn = Math.max(react, hitIn - lead)
  return { pressIn, releaseIn: Math.max(pressIn, hitIn) + 0.3 }
}

export interface ShotView {
  /** shot position and velocity relative to the bot (m, m/s) */
  rx: number
  rz: number
  vx: number
  vz: number
  /** shot radius plus the bot's */
  reach: number
}

/** When (seconds) and how close the shot passes. Moving away or never close: null. */
export function shotThreat(v: ShotView): { t: number; miss: number } | null {
  const vv = v.vx * v.vx + v.vz * v.vz
  if (vv < 1e-6) return null
  const t = -(v.rx * v.vx + v.rz * v.vz) / vv
  if (t <= 0) return null
  const cx = v.rx + v.vx * t
  const cz = v.rz + v.vz * t
  const miss = Math.hypot(cx, cz)
  return miss <= v.reach ? { t, miss } : null
}

/**
 * Should the bot roll out of the shot's way? Returns the unit direction to roll (away from where the shot
 * passes closest), or null. It needs to see the shot in time, and only reacts to shots about to arrive.
 */
export function dodgeShot(s: Skill, v: ShotView, rolls: [number, number]): { x: number; z: number } | null {
  const th = shotThreat(v)
  if (!th || th.t > 1.1) return null
  if (reactionTime(s, rolls[0]) >= th.t || rolls[1] >= s.dodgeChance) return null
  const vl = Math.hypot(v.vx, v.vz)
  // sideways to the shot's path, on the side the bot already stands (straight on: to the shot's left)
  let px = -v.vz / vl
  let pz = v.vx / vl
  const cx = v.rx + v.vx * th.t
  const cz = v.rz + v.vz * th.t
  if (-cx * px + -cz * pz < 0) {
    px = -px
    pz = -pz
  }
  return { x: px, z: pz }
}

/** How many sword hits a bot chains this time. */
export function comboLength(s: Skill, roll: number): number {
  return 1 + Math.floor(clamp01(roll) * s.comboMax * 0.999)
}

/** Fly toward a far target? (bots that can fly: captains; only from the ground, target 35 m or more away) */
export function wantsFlight(s: Skill, dist: number, grounded: boolean, roll: number): boolean {
  return grounded && dist > 35 && roll < s.flyChance
}

/** Choose which rival core to march on: the weakest (by health share) if this skill does, else `nearest`. */
export function pickRivalCore<T extends string>(s: Skill, nearest: T | null, cores: { id: T; hp: number }[], roll: number): T | null {
  if (!s.focusWeakest || cores.length === 0 || roll < s.blunder) return nearest
  let best = cores[0]
  for (const c of cores) if (c.hp < best.hp - 1e-6) best = c
  // only switch for a clearly weaker core (a quarter of a core's health)
  const near = cores.find((c) => c.id === nearest)
  if (near && near.hp - best.hp < 0.25) return nearest
  return best.id
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
}

/** Look plan Step 53: bots move like the player. Near their foe they circle it in the fight stance (strafe), more
 *  often the better they are; their runs wander a little instead of ruler-straight lines; only Shogun bots slide in. */
export const BOT_MOVE = {
  /** chance to circle (rather than stand) each time they pick, per skill; a pick lasts `every` s */
  strafe: { recruit: 0.15, samurai: 0.45, shogun: 0.8, master: 0.88 } as Record<Difficulty, number>,
  every: 1.6,
  /** circling: within this many metres past their reach, at this share of their speed */
  band: 2.2,
  pace: 0.6,
  /** run lines wander by up to `wander` rad, slowly (Hz), only on runs longer than `wanderFrom` m */
  wander: 0.14,
  wanderHz: 0.23,
  wanderFrom: 6,
  /** sliding in: Shogun only, at this chance a pick, from a sprint-fast run `slideBand` m from the foe */
  slide: { recruit: 0, samurai: 0, shogun: 0.3, master: 0.35 } as Record<Difficulty, number>,
  slideBand: [5, 8.5] as const,
}

/** Circle the foe this pick? -1 left, 1 right, 0 stand (roll in 0..1; `side` 0..1 picks the way round). */
export function strafePick(level: Difficulty, roll: number, side: number): -1 | 0 | 1 {
  return roll < BOT_MOVE.strafe[level] ? (side < 0.5 ? -1 : 1) : 0
}

/** How far (rad) a run's line is turned at time t for a bot with this id. */
export function wanderAngle(t: number, id: number, dist: number): number {
  if (dist < BOT_MOVE.wanderFrom) return 0
  const a = Math.sin(t * Math.PI * 2 * BOT_MOVE.wanderHz + id * 1.7) + 0.4 * Math.sin(t * Math.PI * 2 * BOT_MOVE.wanderHz * 2.3 + id * 0.6)
  return (BOT_MOVE.wander * a) / 1.4
}

/** Slide in toward the foe now? */
export function wantsSlide(level: Difficulty, dist: number, speed: number, slideFrom: number, roll: number): boolean {
  return dist >= BOT_MOVE.slideBand[0] && dist <= BOT_MOVE.slideBand[1] && speed >= slideFrom && roll < BOT_MOVE.slide[level]
}
