// What Gale's wind lifts off the ground it goes over (pure): blades of grass from grass, small crumbs of the ground's own
// colour from soil, clay, ash and paving, nothing from planks.
import type { Ground } from '../../game/foot-kick.ts'

export type Lift = 'blade' | 'crumb' | null

export interface Give {
  /** share of the pieces that are blades of grass; the others are crumbs */
  blades: number
  /** a crumb's size beside the game's chip of rock (7 to 15 cm across) */
  crumb: number
}

export const LIFTS: Record<Ground, Give | null> = {
  grass: { blades: 0.85, crumb: 0.4 },
  soil: { blades: 0.15, crumb: 0.42 },
  mud: { blades: 0.1, crumb: 0.42 },
  clay: { blades: 0, crumb: 0.36 },
  ash: { blades: 0, crumb: 0.4 },
  stone: { blades: 0, crumb: 0.3 },
  none: null,
}

/** One piece of `ground`; `roll` 0..1 picks which. */
export function liftOf(ground: Ground, roll: number): Lift {
  const give = LIFTS[ground]
  return give ? (roll < give.blades ? 'blade' : 'crumb') : null
}

/** Living, dry and old grass (sRGB), and how far a blade takes the colour of the ground it grew on. */
const GRASS = [0x8a9450, 0xa8a060, 0x737d42] as const
const OWN = 0.3

const mix = (a: number, b: number, k: number, shift: number): number => {
  const from = (a >> shift) & 255
  return Math.round(from + (((b >> shift) & 255) - from) * k) << shift
}

/** A blade's colour (0xRRGGBB) over ground of colour `ground`. */
export function bladeColour(ground: number, roll: number): number {
  const own = GRASS[Math.min(GRASS.length - 1, Math.floor(roll * GRASS.length))]
  return mix(own, ground, OWN, 16) | mix(own, ground, OWN, 8) | mix(own, ground, OWN, 0)
}

/** Pieces of one gust come from one patch: the ground is asked anew only this far (m) from where it last was. */
export const PATCH = 1.5
