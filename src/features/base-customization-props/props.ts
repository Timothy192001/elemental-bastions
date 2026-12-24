// What can stand on which pad, and what a save may say about it. Pure: no DOM, nothing drawn, no storage.
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'

export type PropKind = 'banner' | 'brazier' | 'shield' | 'statue'

/** One thing on a pad. Every kind comes in the four factions' styles, open to every city. */
export interface PropChoice {
  kind: PropKind
  style: FactionId
}

export const KIND_NAMES: Readonly<Record<PropKind, string>> = { banner: 'Banner', brazier: 'Brazier', shield: 'Crest shield', statue: 'Statue' }

export const STYLE_NAMES: Readonly<Record<PropKind, Readonly<Record<FactionId, string>>>> = {
  banner: FACTION_NAMES,
  brazier: { stone: 'Stone altar', tide: 'Shell bowl', flame: 'Iron tripod', gale: 'Tall cresset' },
  shield: FACTION_NAMES,
  statue: { stone: 'The Holder', tide: 'The Pourer', flame: 'The Bearer', gale: 'The Watcher' },
}

export type PadId = 'gate-west' | 'gate-east' | 'plaza-west' | 'plaza-east' | 'wall-west' | 'wall-east'

export interface Pad {
  id: PadId
  name: string
  /** what fits on it; the first is what the panel opens with */
  kinds: readonly PropKind[]
  x: number
  z: number
  /** which way a prop on it looks (0 is +z, the War Gate's way) */
  yaw: number
  /** the ground it keeps to itself, metres; 0 up on a wall */
  radius: number
}

/** Beside the avenue behind the War Gate, before the plaza, and up on the gate towers' inner faces. The same
 *  ground is clear in the outpost, the Giant City and the yard that is defended, whatever the faction (README.md).
 *  East and west are the city map's: its north is the gate's side (+z), so west is +x. */
export const PADS: readonly Pad[] = [
  { id: 'gate-west', name: 'Gate road, west', kinds: ['banner', 'brazier'], x: 5.6, z: 21, yaw: Math.PI, radius: 0.8 },
  { id: 'gate-east', name: 'Gate road, east', kinds: ['banner', 'brazier'], x: -5.6, z: 21, yaw: Math.PI, radius: 0.8 },
  { id: 'plaza-west', name: 'Plaza, west', kinds: ['statue', 'brazier', 'banner'], x: 7, z: 13, yaw: 0, radius: 1.1 },
  { id: 'plaza-east', name: 'Plaza, east', kinds: ['statue', 'brazier', 'banner'], x: -7, z: 13, yaw: 0, radius: 1.1 },
  { id: 'wall-west', name: 'Gate tower, west', kinds: ['shield'], x: 7.5, z: 34.66, yaw: Math.PI, radius: 0 },
  { id: 'wall-east', name: 'Gate tower, east', kinds: ['shield'], x: -7.5, z: 34.66, yaw: Math.PI, radius: 0 },
]

/** 'defend': the yard while the raid is fought, whose ramparts have no gate towers. */
export type CityView = 'outpost' | 'city' | 'defend'

export interface Seat { x: number; y: number; z: number; scale: number }

/** Where the prop of a pad really is. Only the shields move: on the ramparts they hang on the wall beside the gate. */
export function seatOf(pad: Pad, view: CityView): Seat {
  const { x, z } = pad
  if (pad.radius > 0) return { x, y: 0, z, scale: 1 }
  return view === 'defend' ? { x, y: 5.05, z: 39.98, scale: 1.2 } : { x, y: 5.1, z, scale: 1 }
}

type Point = [x: number, y: number, z: number]

/** Where the camera stands to show a pad, and what it looks at: past the prop on the side the panel lies, which is the
 *  right, or the bottom when the picture is upright. */
export function shotOf(pad: Pad, upright: boolean): { from: Point; to: Point } {
  const wall = pad.radius === 0
  const y = wall ? 4.6 : 1.9
  // (nearer the avenue than the prop: far enough to look past what stands on the pad between)
  const from: Point = [pad.x - Math.sign(pad.x) * (pad.yaw ? 2.2 : 5), wall ? 3.6 : 2.7, pad.z + Math.cos(pad.yaw) * (wall ? 7.5 : 8.5)]
  if (upright) return { from, to: [pad.x, y - (wall ? 1.9 : 3.2), pad.z] }
  const [dx, dz] = [pad.x - from[0], pad.z - from[2]]
  // (right of the look, seen from above, is (-dz, dx))
  const k = 1.7 / Math.hypot(dx, dz)
  return { from, to: [pad.x - dz * k, y, pad.z + dx * k] }
}

export const padOf = (id: PadId): Pad => PADS.find((p) => p.id === id)!

/** What stands on every pad; null is an empty one. */
export type CityDecor = Readonly<Record<PadId, PropChoice | null>>

export const EMPTY_DECOR: CityDecor = Object.freeze(Object.fromEntries(PADS.map((p) => [p.id, null])) as Record<PadId, null>)

const isChoice = (pad: Pad, v: unknown): v is PropChoice => {
  if (typeof v !== 'object' || v === null) return false
  const { kind, style } = v as Record<string, unknown>
  return (pad.kinds as readonly unknown[]).includes(kind) && (FACTION_IDS as readonly unknown[]).includes(style)
}

/** A stored or pasted value made safe: only pads there are, only what fits on them. */
export function readDecor(v: unknown): CityDecor {
  const raw = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {}
  const pads = (typeof raw.pads === 'object' && raw.pads !== null ? raw.pads : {}) as Record<string, unknown>
  return Object.fromEntries(PADS.map((p) => {
    const c = Object.hasOwn(pads, p.id) ? pads[p.id] : null
    return [p.id, isChoice(p, c) ? { kind: c.kind, style: c.style } : null]
  })) as Record<PadId, PropChoice | null>
}

/** As it is stored: the empty pads left out. */
export function writeDecor(d: CityDecor): { version: 1; pads: Partial<Record<PadId, PropChoice>> } {
  return { version: 1, pads: Object.fromEntries(PADS.flatMap((p) => (d[p.id] ? [[p.id, { ...d[p.id] }]] : []))) }
}

export const samePlace = (a: PropChoice | null, b: PropChoice | null): boolean => a === b || (!!a && !!b && a.kind === b.kind && a.style === b.style)

/** With `choice` on the pad (null clears it). What does not fit changes nothing. */
export function placeProp(d: CityDecor, id: PadId, choice: PropChoice | null): CityDecor {
  if (choice && !isChoice(padOf(id), choice)) return d
  return samePlace(d[id], choice) ? d : { ...d, [id]: choice && { kind: choice.kind, style: choice.style } }
}

export const choiceName = (c: PropChoice | null): string => (c ? `${KIND_NAMES[c.kind]}: ${STYLE_NAMES[c.kind][c.style]}` : 'Empty')
