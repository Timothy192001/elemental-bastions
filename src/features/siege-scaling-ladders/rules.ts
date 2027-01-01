// The scaling ladders of an attack (pure: no page, no Three): where they can stand, how they are carried and raised, where a
// man on one is, and what the order's tile says. World metres: the wall's face at `FACE`, the attackers come from -z.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LAYOUT } from '../../bases/layout/index.ts'

export const TOP = LAYOUT.wallHeight

export const LADDER = {
  /** A squad has to be this near the wall (m). */
  reach: 18,
  /** Blades it needs, and how many climb at the most; its archers stay at the foot. */
  least: 2,
  /** The foot stands this far from the wall, the tip this far over the walk. */
  foot: 2.1,
  tip: 1.35,
  /** Carried at this height, this fast; radians a second it turns with its bearers; this near its place it is laid out. */
  shoulder: 1.25,
  carry: 4.2,
  turn: 2.6,
  near: 6,
  /** Seconds to raise one, and for one to fall. */
  raise: 1.9,
  fall: 1.1,
  /** m/s up it and down again, metres between two on it, seconds over the battlements. */
  climb: 2.1,
  descend: 3.2,
  gap: 1.5,
  over: 0.5,
  /** Up there: m/s, how near they go to a foe, how far a blade reaches, and elbow room. */
  run: 3.2,
  close: 1.15,
  blade: 1.95,
  /** Up there their blows count so much more than from below (no battlement is between them), and a bowman's own so much less. */
  edge: 1.5,
  bow: 0.5,
  /** On the ladder they hold their shields over their heads: this share of a hit gets through. */
  shield: 0.5,
  elbow: 0.8,
  /** Nobody of theirs up yet: a guard this near the tip has it over in so many seconds. */
  hands: 1.8,
  shove: 6.5,
  /** Who falls off is hurt so much a metre, and lies there for so long. */
  hurt: 9,
  stun: 1.4,
  /** A blow at a turret's works, of one at a man: from its door they get at what no shot from below does. */
  works: 3,
  /** Seconds they stay up there at the most, and from the end to the next order. */
  life: 45,
  again: 30,
  soon: 8,
  /** Foes this near the foot, on the ground, and it is called off. */
  beset: 7,
  /** The key while the tray is open. */
  key: 'Minus',
} as const

/** Its whole length, and how far along it the walk is. */
export const LONG = Math.hypot(LADDER.foot, TOP + LADDER.tip)
export const SILL = (LONG * TOP) / (TOP + LADDER.tip)
/** How it leans, from upright (radians, towards the wall). */
export const LEAN = Math.atan2(LADDER.foot, TOP + LADDER.tip)

/** The walk between two towers, and the two gaps in its battlements where ladders go (|x|). The towers stand in it. */
export interface Stretch { readonly id: 'near' | 'far'; readonly from: number; readonly to: number; readonly gaps: readonly [number, number]; readonly towers: readonly number[] }
export const STRETCHES: readonly Stretch[] = [
  { id: 'near', from: 12.5, to: 20.6, gaps: [13.53, 17.8], towers: [9, 24] },
  { id: 'far', from: 27.4, to: 36, gaps: [28.47, 30.6], towers: [24] },
]
/** Where a man walks up there (z). */
export const WALK = { front: FACE + 0.95, back: FACE + 2.55 } as const

/** The stretch for a squad that stands here: beside the gate, or at the wall's end. */
export const stretchAt = (x: number): Stretch => STRETCHES[Math.abs(x) < 22.5 ? 0 : 1]

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
export function turnTo(from: number, to: number, most: number): number {
  const d = wrap(to - from)
  return Math.abs(d) <= most ? to : wrap(from + Math.sign(d) * most)
}

export type Phase = 'carry' | 'raise' | 'set' | 'fall'
export interface Ladder {
  /** Where its foot belongs. */
  readonly x: number
  /** The end that leads, and which way the other one lies from it (radians, 0 = +z). */
  atX: number
  atZ: number
  lies: number
  phase: Phase
  t: number
  /** How far the guards have it over (s). */
  shove: number
}
export const FOOT_Z = FACE - LADDER.foot

/** One step of its way: foot end first, then laid straight out from the wall. True when it can be raised. */
export function carry(l: Ladder, dt: number): boolean {
  const dx = l.x - l.atX
  const dz = FOOT_Z - l.atZ
  const d = Math.sqrt(dx * dx + dz * dz)
  const go = Math.min(d, LADDER.carry * dt)
  if (d > 1e-4) {
    l.atX += (dx / d) * go
    l.atZ += (dz / d) * go
  }
  l.lies = turnTo(l.lies, d > LADDER.near ? Math.atan2(-dx, -dz) : Math.PI, LADDER.turn * dt)
  return d - go < 1e-3 && Math.abs(wrap(l.lies - Math.PI)) < 1e-3
}

const ease = (k: number): number => k * k * (3 - 2 * k)
/** How far it is down from upright, outward (radians): flat on the shoulders, leaning on the wall, on the ground. */
export function tiltOf(l: Ladder): number {
  const flat = Math.PI / 2
  if (l.phase === 'carry') return flat
  if (l.phase === 'raise') return flat - (flat + LEAN) * ease(Math.min(1, l.t / LADDER.raise))
  if (l.phase === 'set') return -LEAN + Math.min(0.16, l.shove * 0.025)
  // (slowly at first, then all at once)
  const k = Math.min(1, l.t / LADDER.fall)
  return -LEAN + (flat + LEAN) * k * k
}
/** The height of its foot: on the shoulders, or on the ground. */
export function liftOf(l: Ladder): number {
  if (l.phase === 'carry') return LADDER.shoulder
  return l.phase === 'raise' ? LADDER.shoulder * (1 - ease(Math.min(1, l.t / LADDER.raise))) : 0
}

/** How high and how near the wall a man is who has come so far along it. */
export const heightOn = (up: number): number => Math.max(0, (up / LONG) * (TOP + LADDER.tip))
export const depthOn = (up: number): number => FOOT_Z + (up / LONG) * LADDER.foot - 0.3

export type State = 'ready' | 'on' | 'wait'
/** The tile's name: with the seconds until the next. */
export const nameOf = (state: State, seconds: number): string => (state === 'wait' ? `${Math.ceil(seconds)} s` : 'Ladders')
export const wordOf = (state: State, up: number): string => (state === 'wait' ? 'Again in' : state === 'ready' ? 'Clear the wall' : up ? `${up} on the wall` : 'On the way')

export const SAY = {
  go: 'Ladders to the wall!',
  won: 'The wall top is ours!',
  lost: 'The ladders are down!',
  beaten: 'They threw us off the wall!',
} as const
