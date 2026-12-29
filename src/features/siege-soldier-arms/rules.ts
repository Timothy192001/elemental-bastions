// What a soldier of a base siege carries, and how it is held (pure). Lengths in metres, angles in radians, in the
// soldier's own space: left is +x, up +y, ahead +z.
import type { TroopRole } from '../../bases/army/roster/index.ts'

export type Thing = 'spear' | 'maul' | 'sword' | 'bow' | 'shield' | 'quiver'
/** In the order they are drawn. */
export const THINGS: readonly Thing[] = ['spear', 'maul', 'sword', 'bow', 'shield', 'quiver']

export interface Kit {
  /** in the hand that strikes */
  main: 'spear' | 'maul' | 'sword' | 'bow'
  /** on the other arm, and on the back */
  shield: boolean
  quiver: boolean
}

export const KITS: Readonly<Record<TroopRole, Kit>> = {
  vanguard: { main: 'spear', shield: false, quiver: false },
  shieldbearer: { main: 'sword', shield: true, quiver: false },
  ranged: { main: 'bow', shield: false, quiver: true },
  breacher: { main: 'maul', shield: false, quiver: false },
}

/** How a thing in the hand leans from upright: standing, marching, running, and with a foe before it. Ahead is positive. */
export interface Hold { stand: number; march: number; run: number; fight: number; /** out to its own side */ out: number }
export const HOLDS: Readonly<Record<Kit['main'], Hold>> = {
  // upright over the ranks, down and forward for the fight
  spear: { stand: -0.06, march: 0.1, run: 0.42, fight: 1.4, out: 0.05 },
  // over the shoulder until it is needed
  maul: { stand: -0.7, march: -0.8, run: -0.65, fight: 0.15, out: 0.12 },
  sword: { stand: 0.35, march: 0.55, run: 0.8, fight: 0.7, out: 0.12 },
  bow: { stand: 0.12, march: 0.5, run: 0.95, fight: 0.02, out: 0.16 },
}

export const CARRY = {
  /** m/s: from here a soldier marches, from here they run */
  march: 0.8,
  run: 3.6,
  /** seconds a weapon stays ready after the last blow given or taken */
  ready: 2.4,
  /** how quickly it is brought down, and taken up again (1/s) */
  down: 11,
  up: 4.5,
  /** the shaft gives a little to the arm that swings it (radians a metre the fist goes ahead) */
  sway: 0.35,
  /** a spear's foot stands this high over the ground when its soldier does (m), and how far the hand slides for it */
  foot: 0.03,
  slide: 0.6,
} as const

/** The spear's foot and point from the grip; the shapes are made from the same. */
export const SPEAR = { foot: -0.86, tip: 1.5 } as const

/** Seconds a blow takes (stage3.ts), and where in it the arc of a cut is furthest back and through. */
export const BLOW = { time: 0.6, back: 0.28, through: 0.55, wind: 0.75, cut: 1.25 } as const

/** Head this high (m): on their feet; and this high: on the ground, with what they held beside them. */
export const FALL = { up: 1.3, down: 0.65, rest: 0.05 } as const

const smooth = (a: number, b: number, v: number): number => {
  const u = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a)
  return u * u * (3 - 2 * u)
}

/** How far down somebody is by the height of their head, 0-1: true of a fall, a knock-down and the way back up alike. */
export const fallen = (head: number): number => 1 - smooth(FALL.down, FALL.up, head)

/** The lean a thing is brought to. `ready` 0-1. */
export function leanFor(main: Kit['main'], pace: number, ready: number): number {
  const h = HOLDS[main]
  const walk = h.stand + (h.march - h.stand) * smooth(0.2, CARRY.march, pace)
  const go = walk + (h.run - walk) * smooth(1.8, CARRY.run, pace)
  return go + (h.fight - go) * ready
}

/** What a cut adds to the lean: up and back, then through. A spear goes out with the arm and a bow is held still. */
export function cutFor(main: Kit['main'], swing: number): number {
  if (swing < 0 || (main !== 'maul' && main !== 'sword')) return 0
  const u = swing / BLOW.time
  if (u >= 1) return 0
  if (u < BLOW.back) return -BLOW.wind * smooth(0, BLOW.back, u)
  if (u < BLOW.through) return -BLOW.wind + (BLOW.wind + BLOW.cut) * smooth(BLOW.back, BLOW.through, u)
  return BLOW.cut * (1 - smooth(BLOW.through, 1, u))
}

/** The ranks of the walk-up are not told what they are: about what an army brings, the same one each time. `own` 0-1. */
export const rankRole = (own: number): TroopRole => (own < 0.5 ? 'vanguard' : own < 0.68 ? 'shieldbearer' : own < 0.9 ? 'ranged' : 'breacher')
