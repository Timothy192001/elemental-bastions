// How each element fights when the computer plays it: the same eyes and the same rules, other habits. Pure: no DOM, no
// three.js, no dice. Both brains read it: the duel's (`bending-ai.ts`, Trial 2 and Online's bots) and the soldiers' and
// captains' of every other mode (`bot-react.ts`).
//   Earth / Stone: planted. Walls and stone in the hands, few steps back, then the ground itself.
//   Water / Ice: the middle distance. Waves, whip and ice; what comes is let past and given back.
//   Fire / Lightning: on top of you. Short pauses, rushes, bursts, long chains; little patience for walls.
//   Air: never where you struck. Dodges, leaps, up and out, in again from another side.
// Difficulty (`bot-skill.ts`) says how well a bot does it. Styles hold no damage and no health.

import type { ElementId } from './elements.ts'
import type { BendMoveId } from './bending-moves.ts'
import { SKILL, type Difficulty, type Skill } from './bot-skill.ts'

type Range = readonly [number, number]

export interface FightStyle {
  /** answers, against the usual (1): Block, a dodge, something solid of its element, a jump */
  guard: number
  dodge: number
  wall: number
  hop: number
  /** how soon it attacks again (below 1 = sooner), how long its chains are, how gladly it uses its fists */
  gap: number
  chain: number
  fists: number
  /** how briskly it circles */
  pace: number
  /** the duel's brain: metres nearer (-) or further off it likes to fight from, and which moves it is fonder of */
  hold: number
  like: Partial<Record<BendMoveId, number>>
  /** other modes: metres past its reach it keeps between two chains */
  space: Range
  /** ... a wall when a foe is near and its health is under this share, this often */
  wallHp: number
  wallRoll: number
}

export const STYLE: Record<ElementId, FightStyle> = {
  earth: {
    guard: 1.3, dodge: 0.7, wall: 1.3, hop: 0.5, gap: 0.98, chain: 0.95, fists: 0.95, pace: 0.8, hold: -0.4,
    like: { 'mountain-spikes': 1.15, 'earth-block': 1.15, splitstone: 1.1 }, space: [0.5, 1.2], wallHp: 0.92, wallRoll: 0.75,
  },
  water: {
    guard: 1, dodge: 0.92, wall: 1, hop: 0.9, gap: 1.12, chain: 1, fists: 0.85, pace: 1, hold: 0.4,
    like: { 'tidal-rush': 1.15, 'ice-spikes': 1.1, 'ice-prison': 1.15, 'frost-nova': 1.2 }, space: [1.6, 3], wallHp: 0.75, wallRoll: 0.55,
  },
  fire: {
    guard: 0.8, dodge: 1.2, wall: 0.45, hop: 0.8, gap: 0.55, chain: 1.3, fists: 1.15, pace: 1.15, hold: -1,
    like: { 'fire-dash': 1.3, 'fire-barrage': 1.15, 'fire-roundhouse': 1.15, 'fire-axe': 1.1, 'fire-chain': 1.1, 'fire-spin': 1.5 }, space: [0.2, 0.9], wallHp: 0.45, wallRoll: 0.35,
  },
  air: {
    guard: 0.7, dodge: 1.6, wall: 0.7, hop: 2, gap: 0.85, chain: 0.9, fists: 0.85, pace: 1.25, hold: 0.3,
    like: { 'air-leap': 1.4, 'air-double': 1.15, 'air-butterfly': 1.25, 'air-updraft': 1.15, 'air-scooter': 1.2 }, space: [1.8, 3.4], wallHp: 0.55, wallRoll: 0.4,
  },
}

const share = (v: number): number => Math.min(0.92, Math.max(0, v))

const made = new Map<string, Skill>()

/** A level's skill as this element fights it (the same object every time). */
export function styledSkill(level: Difficulty, el: ElementId): Skill {
  const key = `${level} ${el}`
  let s = made.get(key)
  if (!s) {
    const base = SKILL[level]
    const st = STYLE[el]
    s = {
      ...base,
      guardChance: share(base.guardChance * st.guard),
      dodgeChance: share(base.dodgeChance * st.dodge),
      comboMax: Math.max(2, Math.min(5, Math.round(base.comboMax * st.chain))),
      bendThink: base.bendThink * st.gap,
      flyChance: share(base.flyChance * Math.max(0.6, st.hop)),
    }
    made.set(key, s)
  }
  return s
}

/** Whether a bot of this element puts a wall up now (`kit.ts` says when it could at all). */
export function wantsWall(el: ElementId, hpShare: number, roll: number): boolean {
  return hpShare < STYLE[el].wallHp && roll < STYLE[el].wallRoll
}
