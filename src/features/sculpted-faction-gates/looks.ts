// Every number and colour of the sculpted War Gate (pure).
import type { FactionId } from '../../bases/core/index.ts'

export type StudShape = 'spike' | 'dome' | 'block' | 'facet'
export type StrapShape = 'barbed' | 'scalloped' | 'stepped' | 'swallowtail'
export type FieldShape = 'chevron' | 'swell' | 'plates' | 'lattice'
export type RoofShape = 'horned' | 'shell' | 'stepped' | 'eaves'

export interface GateLook {
  /** Dark metal of straps and bars, and the bright one of signs and rims. */
  iron: number
  bronze: number
  /** Multiplies the city's own timber and cut stone. */
  plank: number
  frame: number
  stone: number
  roof: number
  /** The cast sentinels, a shade of weathered metal. */
  sentinel: number
  stud: StudShape
  strap: StrapShape
  /** What is laid over the planks of a door's lower field. */
  field: FieldShape
  alcoveRoof: RoofShape
  /** How far the middle of each arch stone's lower edge reaches into the opening (m; under 0: hollowed). */
  tooth: number
}

export const GATE_LOOKS: Readonly<Record<FactionId, GateLook>> = {
  flame: { iron: 0x4a4342, bronze: 0xd08a3a, plank: 0xb8a8a0, frame: 0xf0e0d8, stone: 0xe8dcd6, roof: 0x9a8a88, sentinel: 0x9c7a68, stud: 'spike', strap: 'barbed', field: 'chevron', alcoveRoof: 'horned', tooth: 0.15 },
  tide: { iron: 0x4f6472, bronze: 0xb9d3da, plank: 0xb4c0c6, frame: 0xf0f4f6, stone: 0xf2f8fa, roof: 0x9cc4d6, sentinel: 0x9db8c0, stud: 'dome', strap: 'scalloped', field: 'swell', alcoveRoof: 'shell', tooth: -0.07 },
  stone: { iron: 0x4b4a44, bronze: 0xb08a4e, plank: 0xb4a896, frame: 0xf0e6d6, stone: 0xf0ece0, roof: 0xa8aa98, sentinel: 0x8f9a80, stud: 'block', strap: 'stepped', field: 'plates', alcoveRoof: 'stepped', tooth: 0 },
  gale: { iron: 0x6a6f70, bronze: 0xe0b25c, plank: 0xd2bea4, frame: 0xfff2e0, stone: 0xfffaf0, roof: 0xd0a08a, sentinel: 0xd2c3a0, stud: 'facet', strap: 'swallowtail', field: 'lattice', alcoveRoof: 'eaves', tooth: 0.05 },
}

/** Metres, from the middle of the gate and out from its outer face, unless it says otherwise. */
export const ALCOVE = {
  /** Clear of the carved piers and of the lantern that hangs beside them, against the flanking tower. */
  x: 8.55, half: 0.92, back: -0.4, front: 2.2, plinth: 0.28, height: 2.75,
} as const

/** On the far side of the alcoves, so nothing stands before them. */
export const BRAZIER = { x: 10.3, z: 2.1, half: 0.42, bowl: 2.05, top: 3.55, flame: 0.5 } as const

/** The iron grate runs in the gate's own slot, this far behind its outer face. */
export const GRATE = {
  behind: 0.75,
  /** The fixed iron over it begins this far under the crown of the arch. */
  head: 1.15,
  /** Seconds up and down, a pause before it comes down behind shut doors, and how many teeth its ratchet has. */
  up: 1.3, down: 1.8, rest: 0.4, teeth: 9,
} as const

/** Most triangles of one gate, and draw calls it may cost (it takes the place of seven to ten). */
export const BUDGET = { triangles: { full: 31000, lite: 12500 }, calls: 10 } as const
