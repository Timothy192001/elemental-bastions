// Pure: the move wheel (Tim, 12 Dec: "a little icon ... when you hold there is a wheel full of moves so that way you
// can just tap and switch"). Every move both element buttons can hold, laid round an ellipse; the attack button's
// moves first (clockwise from the top), then the skill button's. Swapping one step at a time still works as before.
// The UI is move-wheel.ts; game.ts `setMove` applies a pick.
import type { ElementId } from './elements.ts'
import { ART } from './elements.ts'
import { HARMONY_MOVES } from './harmonist.ts'
import { KIT_LISTS, KIT_NAME, type KitButton, type KitSlot } from './kit.ts'
import { SIGNATURE } from './signature.ts'
import { TECH, techFor } from './techniques.ts'

/** Tuning (listed in HANDOFF.md). */
export const WHEEL = {
  /** the wheel's half width and half height, as shares of the screen's shorter side (landscape: wider than tall) */
  rx: 0.62,
  ry: 0.36,
  /** a finger or the mouse nearer the middle than this share of the ellipse picks nothing */
  dead: 0.3,
  /** seconds a press on the icon must last before sliding off it and letting go picks (a tap just opens it) */
  hold: 0.18,
  /** how far the mouse must travel (px) to reach the rim while V is held */
  mouseReach: 160,
}

export interface WheelMove {
  button: KitButton
  slot: KitSlot
  /** the element the move bends (the Harmonist's moves each have their own) */
  el: ElementId
  /** the Harmonist's move number (harmonist.ts HARMONY_MOVES), for the attack button */
  harmony?: number
  name: string
}

/** A move's full name. `faction` names the Art (always the captain's own bastion's). */
export function moveName(el: ElementId, slot: KitSlot, faction: ElementId): string {
  const t = techFor(el, slot)
  if (t) return TECH.name[t]
  if (slot === 'sig') return SIGNATURE.name[el]
  if (slot === 'art') return ART[faction].name
  if (slot === 'tech1' || slot === 'tech2') return slot
  return KIT_NAME[slot][el]
}

/** Every move on the wheel, in order round it. */
export function wheelMoves(el: ElementId, faction: ElementId, harmonist: boolean): WheelMove[] {
  const attack: WheelMove[] = harmonist
    ? HARMONY_MOVES.map((m, i) => ({ button: 'attack', slot: m.slot, el: m.el, harmony: i, name: moveName(m.el, m.slot, faction) }))
    : KIT_LISTS.attack.map((slot) => ({ button: 'attack', slot, el, name: moveName(el, slot, faction) }))
  const skill: WheelMove[] = KIT_LISTS.skill.map((slot) => ({ button: 'skill', slot, el: faction, name: moveName(faction, slot, faction) }))
  return [...attack, ...skill]
}

/** Is this the move a button holds now? */
export function isCurrent(m: WheelMove, attackSlot: KitSlot, skillSlot: KitSlot, harmonyI: number, harmonist: boolean): boolean {
  if (m.button === 'skill') return m.slot === skillSlot
  return harmonist ? m.harmony === harmonyI : m.slot === attackSlot
}

/** Angle of item i of n (radians; 0 at the top, growing clockwise on screen). */
export function wheelAngle(i: number, n: number): number {
  return (i / Math.max(1, n)) * Math.PI * 2
}

/** Where item i sits, as an offset from the middle (screen pixels, y down). */
export function wheelSpot(i: number, n: number, rx: number, ry: number): { x: number; y: number } {
  const a = wheelAngle(i, n)
  return { x: Math.sin(a) * rx, y: -Math.cos(a) * ry }
}

/** The item a pointer at (dx, dy) from the middle points at, or -1 inside the dead zone. */
export function wheelPick(dx: number, dy: number, n: number, rx: number, ry: number, dead = WHEEL.dead): number {
  if (n <= 0) return -1
  const ux = dx / Math.max(1, rx)
  const uy = dy / Math.max(1, ry)
  if (Math.hypot(ux, uy) < dead) return -1
  const a = Math.atan2(ux, -uy) // 0 at the top, clockwise
  const step = (Math.PI * 2) / n
  return ((Math.round(a / step) % n) + n) % n
}
