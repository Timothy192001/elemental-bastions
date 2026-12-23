// Element sound rules (MASTER_PLAN 4.4). Pure: which sound cue plays when a bending move is cast, while
// it flies, and where it lands, and how big. audio.ts `element(cue, size, at?)` makes each cue.

import type { BendDir } from './bend.ts'
import type { ElementId } from './elements.ts'
import type { CombatSound } from '../audio/combat-sounds.ts'

export type Cue =
  // Fire
  | 'ignite' // the whoomp as flame catches
  | 'flame' // the crackling body of a flame in the air
  | 'fireHit' // a fireball bursting
  | 'boom' // the meteor's deep blast
  | 'sizzle' // fire meeting water
  // Water
  | 'pull' // water rushing up out of the ground / air
  | 'splash' // scales with size
  | 'hiss' // the high-pressure jet
  | 'wave' // the tidal wave building and crashing
  | 'crack' // ice forming
  | 'shatter' // ice breaking apart
  // Earth
  | 'groan' // rock tearing out of the ground
  | 'grind' // the rolling boulder
  | 'crumble' // debris falling
  | 'quake' // sub-bass impact
  // Air
  | 'blade' // wind blade: a whoosh rising in pitch
  | 'thump' // pressure blast
  | 'rustle' // leaves in the wake
  // The combat sound pack's own (src/audio)
  | CombatSound

export type FlightLoop = 'jet' | 'spout' | 'surf' | 'glide'

export interface CueAt {
  cue: Cue
  size: number // 1 = the move's normal size
  delay?: number // seconds after the event
}

interface MoveSfx {
  cast: CueAt[]
  fly?: CueAt[] // played as the shot leaves the hand
  land?: CueAt[] // where it hits
}

const c = (cue: Cue, size = 1, delay = 0): CueAt => ({ cue, size, delay })

export const ELEMENT_SFX: Record<ElementId, Record<BendDir, MoveSfx>> = {
  fire: {
    neutral: { cast: [c('ignite', 0.8)], fly: [c('flame', 0.7)], land: [c('fireHit')] }, // Fireball
    forward: { cast: [c('ignite', 0.6)], fly: [c('flame', 0.5)], land: [c('fireHit', 0.5)] }, // Fire fan
    back: { cast: [c('ignite', 1.3), c('flame', 1.2, 0.05)] }, // Ring of flame
    air: { cast: [c('ignite', 1)], fly: [c('flame', 1)], land: [c('boom', 1.2)] }, // Meteor
  },
  water: {
    neutral: { cast: [c('pull', 0.8)], land: [c('splash', 1)] }, // Water blast
    forward: { cast: [c('pull', 0.5)], fly: [c('hiss', 1)], land: [c('splash', 0.5)] }, // Water jet
    back: { cast: [c('pull', 0.7), c('wave', 1, 0.08)] }, // Tidal wave
    air: { cast: [c('pull', 0.5), c('crack', 0.8, 0.12)], land: [c('shatter', 1)] }, // Ice spear
  },
  earth: {
    neutral: { cast: [c('groan', 0.9)], land: [c('quake', 0.7), c('crumble', 0.9, 0.03)] }, // Rock throw
    forward: { cast: [c('groan', 0.7)], fly: [c('grind', 1)], land: [c('crumble', 1)] }, // Rolling boulder
    back: { cast: [c('groan', 1), c('crumble', 0.7, 0.25)] }, // Stone wall
    air: { cast: [c('groan', 0.6)], land: [c('quake', 1.2), c('crumble', 1.1, 0.04)] }, // Rock drop
  },
  air: {
    neutral: { cast: [c('thump', 1)], fly: [c('rustle', 0.6, 0.1)] }, // Air blast
    forward: { cast: [c('blade', 1)], fly: [c('rustle', 0.4, 0.15)] }, // Wind blade
    back: { cast: [c('thump', 0.8), c('blade', 0.6, 0.02), c('rustle', 0.8, 0.1)] }, // Escape gust
    air: { cast: [c('blade', 0.5)], land: [c('thump', 1.4), c('rustle', 1, 0.05)] }, // Air slam (lands with you)
  },
}

// Each element's Art (E / right-click) until step 6.5 redesigns them.
export const ART_SFX: Record<ElementId, CueAt[]> = {
  earth: [c('groan', 1.1), c('crumble', 0.8, 0.25)],
  fire: [c('ignite', 1.4), c('flame', 1.2, 0.05)],
  air: [c('thump', 1.2), c('rustle', 1, 0.08)],
  water: [c('pull', 0.9), c('wave', 0.8, 0.1)],
}

// Flight: a burst as it starts, then a loop while it lasts.
export const FLIGHT_SFX: Record<FlightLoop, { start: CueAt[] }> = {
  jet: { start: [c('ignite', 1.1)] },
  spout: { start: [c('pull', 1), c('splash', 0.6)] },
  surf: { start: [c('groan', 0.8), c('quake', 0.8)] },
  glide: { start: [c('thump', 0.7), c('rustle', 0.7)] },
}

// The size of a shot's sound from its radius and blast (a charged shot is bigger, so it is louder and lower).
export function shotSize(radius: number, blast: number, base: { radius: number; blast: number }): number {
  const r = base.radius > 0 ? radius / base.radius : 1
  const b = base.blast > 0 ? blast / base.blast : 1
  return Math.min(2, Math.max(0.4, Math.sqrt(r * b)))
}

// What a shot sounds like where it lands: fire on water sizzles instead of burning.
export function landCues(element: ElementId, dir: BendDir, inWater: boolean): CueAt[] {
  const land = ELEMENT_SFX[element][dir].land ?? []
  if (element === 'fire' && inWater) return [c('sizzle', land.length ? land[0].size : 0.6), ...land.map((l) => ({ ...l, size: l.size * 0.5 }))]
  if (inWater && (element === 'earth' || element === 'water')) return [...land, c('splash', 0.8, 0.02)]
  return land
}
