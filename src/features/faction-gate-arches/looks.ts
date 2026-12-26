// Every place, size and colour of the gate arches (pure). Metres.
//
// The arch has a frame of its own: x = 0 in the middle of the way, y up from the yard's ground, +z towards whoever walks
// up from the yard. `yardZ` turns the city's z into it.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** The city's z of the arch's middle plane, on the front of the two signal piers. */
export const PLANE = 34.9
export const yardZ = (cityZ: number): number => PLANE - cityZ

/** What stands there already (`starterBaseLayout`, `walls-gates-towers`); the test measures it on the real city. */
export const SITE = {
  /** The signal piers: their sides, their front at eye height, and their top. */
  pier: { inner: 6, outer: 9, face: 34.71, top: 6 },
  /** The doors reach this far to the side and up, wherever they stand. */
  doors: { half: 5.42, top: 5.02 },
  /** Where the crown over the doors begins, and the wall behind it. */
  crown: 5.05,
  wall: 40.5,
} as const

/** The underside of every arch: half an ellipse from pier to pier. */
export const BOW = { half: 6.1, spring: 6.5, rise: 2.05, thick: 0.92, deep: 0.33 } as const
/** A point `out` metres over the underside; t = 0 on the right, PI on the left. */
export const onBow = (t: number, out = 0): readonly [number, number] => [Math.cos(t) * (BOW.half + out), BOW.spring + Math.sin(t) * (BOW.rise + out)]
export const underside = (x: number): number => BOW.spring + BOW.rise * Math.sqrt(Math.max(0, 1 - (x / BOW.half) ** 2))

/** Carved panels on the piers' fronts, under the wall fires and clear of the lanterns at the inner corners. */
export const RELIEF = { x: 7.5, y: 0.44, z: yardZ(SITE.pier.face) + 0.03, half: 0.68 } as const
/** Pilasters from the ground to the crown's feet, on either side of the doors. */
export const PILASTER = { x0: 5.5, x1: 6.62, back: yardZ(SITE.wall), front: yardZ(39.5) } as const
/** The two fires on the ground beside the piers, well behind the fire bowls that a player lights by hand
 *  (`city-ambient-interactables`), and the two on the pilasters. */
export const HEARTH = { x: 11, z: yardZ(36.2), half: 0.46, bowl: 1.22, flame: 0.82 } as const
export const CRESSET = { x: 6.06, z: yardZ(39.12), bowl: 2.42, flame: 0.42 } as const
export const BANNER = { x: 4.72, z: 0.12, top: 7.3, width: 1.12, length: 2.75 } as const
/** The sign on each door, from its hinge, on the side that looks into the yard. */
export const MEDAL = { x: 2.56, y: 2.62, z: 0.17, r: 0.7 } as const

/** How warm the gate is by how near somebody is to it (metres): the fires rise and the arch begins to glow. */
export const WELCOME = { from: 27, to: 11, least: 0.35, seconds: 1.4 } as const
export function welcome(distance: number): number {
  const t = Math.min(1, Math.max(0, (WELCOME.from - distance) / (WELCOME.from - WELCOME.to)))
  return WELCOME.least + (1 - WELCOME.least) * t * t * (3 - 2 * t)
}

export interface ArchLook {
  /** Of the light along the arch's underside. */
  glow: number
  /** How strong it is: it is laid over the stone, and pale stone by day shows it soon. */
  strength: number
  /** Of the light the fires throw on the ground. */
  fire: number
  cloth: string
  thread: string
  trim: string
}
const look = (f: FactionId, glow: number, strength: number, fire: number): ArchLook => {
  const t = FACTION_TOKENS[f]
  return { glow, strength, fire, cloth: t.details.banner, thread: t.hud.accent, trim: t.hud.border }
}
export const ARCH_LOOKS: Readonly<Record<FactionId, ArchLook>> = {
  flame: look('flame', 0xff5a14, 0.75, 0xff7a2a),
  tide: look('tide', 0x4fd0ff, 0.5, 0xffa050),
  stone: look('stone', 0xd89030, 0.3, 0xff8c38),
  gale: look('gale', 0x8fe6d0, 0.24, 0xff9a48),
}

/** The most the whole dress may cost. */
export const BUDGET = { triangles: 30000, calls: 10 } as const
