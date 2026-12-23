// What the bots of every mode but Trial 2 do about the player's bending (that mode's foe has a brain of its own,
// `bending-ai.ts`): they see a slab, a wave or a wind-up coming, and after their reaction time put up a guard or a wall,
// get out of its line, or go over it. They come in when the player has spent a big move on nothing, keep their element's
// distance between two chains, and catch themselves when a blow has thrown them into the air. Pure: no DOM, no three.js,
// no dice of its own (`rnd`). `game.ts` turns the answers into presses.
//
// Fair by design: everything has to be seen first, one roll for each thing seen, a soldier sees less than a captain, and
// nobody, Master included, sees everything.

import { WALL_MOVES, type BendMark, type BendMoveId } from './bending-moves.ts'
import type { BendState } from './bending.ts'
import type { BendThing } from './bending-world.ts'
import { UNDER, dangerOf, rootedFor, windupOf, type AiSide, type Danger } from './bending-ai.ts'
import { GUARD_LEAD, guardKind, type BotCombat } from './bot-combat.ts'
import { reactionTime, type Difficulty, type Skill } from './bot-skill.ts'
import type { FightStyle } from './fight-style.ts'

export const READ = {
  /** what is further off than this is not looked at yet (s) */
  ahead: 1.3,
  /** a body is read from this near (m); further off they wait for what flies */
  body: 6.5,
  /** the most of what is seen that anybody answers, and what a plain soldier answers of a captain's share */
  most: 0.88,
  soldier: 0.6,
  /** a wall wants this long before the blow (s), a jump goes off this long before it, a dodge this long */
  wall: 0.3,
  jump: 0.26,
  dodge: 0.2,
  /** how long a guard stays up after the blow was due (s) */
  hold: 0.3,
  /** a spent move, or a missed heavy or finisher, is punished from this near (m past the bot's reach), when they are held this long yet (s) */
  punish: { past: 2.6, held: 0.2 },
  /** catching itself in the air: only from this high (m) */
  air: 0.7,
} as const

/** How often a missed big move is punished, and how often a bot thrown into the air catches itself. */
export const READ_SKILL: Record<Difficulty, { punish: number; recover: number }> = {
  recruit: { punish: 0.12, recover: 0.1 },
  samurai: { punish: 0.4, recover: 0.35 },
  shogun: { punish: 0.65, recover: 0.65 },
  master: { punish: 0.82, recover: 0.8 },
}

type Me = Pick<AiSide, 'x' | 'z' | 'vx' | 'vz'>

/** The player's bending as anybody on the field can see it. */
export interface BendField {
  things: readonly BendThing[]
  /** whose things they are (`BendThing.side`), and the player's body */
  side: number
  who: AiSide
  /** whom the player's moves go for (a fighter's id, or -1) */
  mark: number
}

/** What a bot has already seen: each thing once. */
export interface Eyes {
  seen: number[]
  /** the last move of theirs it made up its mind about, and until when that stands */
  move: BendMoveId | null
  until: number
  /** the move (its serial) it has thought of punishing */
  spent: number
}
export const newEyes = (): Eyes => ({ seen: [], move: null, until: 0, spent: -1 })

/** The most pressing thing on its way to `me` that it has not looked at yet, or null. Looking at it counts. */
export function spot(f: BendField, me: Me, id: number, eyes: Eyes, now: number): Danger | null {
  let best: Danger | null = null
  const look = (g: Danger | null): void => {
    if (!g || g.time > READ.ahead || eyes.seen.includes(g.key) || (eyes.move === g.move && now < eyes.until)) return
    if (!best || g.time < best.time) best = g
  }
  for (const t of f.things) if (t.side === f.side) look(dangerOf(t, me))
  // a body is read from near by, and what comes out of the ground can only be read there
  const b = f.who.bend
  if (f.mark === id && b.id && (UNDER.includes(b.id) || Math.hypot(f.who.x - me.x, f.who.z - me.z) < READ.body)) look(windupOf(f.who, me))
  const g = best as Danger | null
  if (!g) return null
  eyes.seen.push(g.key)
  if (eyes.seen.length > 12) eyes.seen.shift()
  // (the rest of the same cast, its three lines of ice or its two halves, is the same thing)
  eyes.move = g.move
  eyes.until = now + g.time + 0.6
  return g
}

export interface Can {
  captain: boolean
  dodge: boolean
  jump: boolean
  wall: boolean
}

export type Answer =
  /** hold block from `at` to `until` (s from now), facing (x, z) */
  | { kind: 'guard'; at: number; until: number; x: number; z: number }
  | { kind: 'dodge'; at: number; x: number; z: number }
  /** jump; `flip`: and over once more, that way */
  | { kind: 'jump'; at: number; flip: boolean; x: number; z: number }
  | { kind: 'wall'; at: number }

/** What a bot does about a danger it has seen, or null: too slow, or it did not think of anything. */
export function answerTo(g: Danger, can: Can, s: Skill, c: BotCombat, st: FightStyle, rnd: () => number): Answer | null {
  const react = reactionTime(s, rnd())
  if (react >= g.time) return null
  // (dz, -dx) is the left of its way; out on the side they already stand on
  const k = Math.abs(g.off) > 0.1 ? Math.sign(g.off) : rnd() < 0.5 ? 1 : -1
  const x = g.dz * k
  const z = -g.dx * k
  const solid = g.breaks < Infinity
  const w = {
    guard: UNDER.includes(g.move) ? 0 : s.guardChance,
    dodge: can.dodge && g.time > react + 0.05 ? s.dodgeChance : 0,
    wall: can.wall && solid && g.time > react + READ.wall ? s.guardChance * 0.6 * st.wall : 0,
    // over what runs along the ground; the light-footed go up and over whatever is not too wide to clear
    jump: can.jump && g.time > react + 0.08 && (g.jump > 0 && g.jump < 1.05 || (st.hop > 1.5 && !UNDER.includes(g.move) && g.reach < 1.7)) ? s.dodgeChance * 0.5 * st.hop : 0,
  }
  const none = (1 - w.guard) * (1 - w.dodge) * (1 - w.wall) * (1 - w.jump)
  if (rnd() >= Math.min(READ.most, 1 - none) * (can.captain ? 1 : READ.soldier)) return null
  let u = rnd() * (w.guard + w.dodge + w.wall + w.jump)
  if ((u -= w.guard) < 0) {
    const kind = guardKind(c, rnd())
    const lead = kind === 'block' ? 0.28 : GUARD_LEAD[kind]
    return { kind: 'guard', at: Math.max(react, g.time - lead), until: g.time + READ.hold, x: -g.dx, z: -g.dz }
  }
  if ((u -= w.dodge) < 0) return { kind: 'dodge', at: Math.max(react, g.time - READ.dodge), x, z }
  if ((u -= w.wall) < 0) return { kind: 'wall', at: react }
  return { kind: 'jump', at: Math.max(react, g.time - READ.jump), flip: st.hop > 1.5, x, z }
}

/** Marks that only prepare a move, and those of its end: nobody is hurt by them. */
const QUIET: readonly BendMark[] = ['gather', 'plant', 'lunge', 'crack']

/** Seconds somebody is held yet by a striking move whose blows have all gone out (0: they are not). */
export function spentFor(b: BendState): number {
  if (!b.id || !b.plan || b.id === 'dodge' || b.id === 'break-free' || WALL_MOVES.includes(b.id)) return 0
  for (const [m, f] of b.plan.marks) if (!QUIET.includes(m) && b.frame < f) return 0
  return rootedFor(b)
}

/** Whether to go in on somebody open for `held` seconds: one thought for each move (`serial`). */
export function wantsPunish(d: Difficulty, eyes: Eyes, serial: number, held: number, dist: number, reach: number, roll: number): boolean {
  if (held < READ.punish.held || dist > reach + READ.punish.past || eyes.spent === serial) return false
  eyes.spent = serial
  return roll < READ_SKILL[d].punish
}

/** How far from the foe to stand between two chains (m), or 0: close in. `wait`: seconds until the next blow. */
export function keepAway(st: FightStyle, reach: number, wait: number, roll: number): number {
  return wait > 0.55 ? reach + st.space[0] + (st.space[1] - st.space[0]) * roll : 0
}
