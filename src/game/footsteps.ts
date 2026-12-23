// Footstep, armour and cloth sound rules (MASTER_PLAN 4.2). Pure: no Web Audio, no Three.
// audio.ts turns a FootSound into noise and tones; game.ts asks for one on every footprint (tracks.ts),
// landing and roll.

import { LAYOUTS, ROAD_LIST, type ElementId } from './elements.ts'
import { distToSegment } from './sim.ts'
import { BOWL, FORGED, HAZARDS, RIDGES, slopeAt } from './terrain.ts'
import { RING } from './base-plan.ts'

export type Surface = 'grass' | 'dirt' | 'stone' | 'wood' | 'water' | 'lavaRock'
export type Pace = 'walk' | 'run' | 'sprint' | 'land' | 'roll'

export const FOOT = {
  // Within this distance of a road's centre line the ground is packed dirt (the painted road is ~6 m wide).
  roadHalf: 3.2,
  // Slopes steeper than this are bare dirt; on a ridge they are rock.
  dirtSlope: 0.45,
  rockSlope: 0.75,
  ridgeReach: 1.15, // times a ridge's half width
  // Around lava pools: crunchy cooled lava rock. Around ice pools and on them: hard like stone.
  lavaReach: 5,
  // Inside each base's wall ring the floor is the base's own: forge rock, terrace stone, pagoda deck, wet stone.
  baseFloor: { fire: 'lavaRock', earth: 'stone', air: 'wood', water: 'stone' } as Record<ElementId, Surface>,
  baseReach: RING.radius - 0.4,
  // Speed as a share of the fighter's own top speed (sprint is 1.32x).
  walkBelow: 0.62,
  sprintAbove: 1.14,
  // Loudness of the step itself by pace, and of the armour rattle and cloth swish on top of it.
  step: { walk: 0.55, run: 1, sprint: 1.3, land: 1.7, roll: 0.8 } as Record<Pace, number>,
  armour: { walk: 0.15, run: 0.55, sprint: 0.9, land: 1.2, roll: 1.3 } as Record<Pace, number>,
  cloth: { walk: 0, run: 0.35, sprint: 0.7, land: 0.6, roll: 1.2 } as Record<Pace, number>,
  // Other fighters' steps sit under the player's in the mix.
  others: 0.6,
  // Never more than this many footstep voices sounding at once (combat keeps the rest).
  maxVoices: 6,
}

export interface FootSound {
  surface: Surface
  pace: Pace
  step: number // 0.. loudness of the ground layer
  armour: number // 0.. lamellar plates and cords
  cloth: number // 0.. robe swish
  wet: boolean // rain: grass and dirt squelch
}

// The ground under (x, z). `wet(x, z)` is true in the lagoon's open water.
export function surfaceAt(x: number, z: number, wet: (x: number, z: number) => boolean): Surface {
  if (wet(x, z)) return 'water'
  if (FORGED) return FORGED.surfaceAt(x, z)
  for (const id of Object.keys(LAYOUTS) as ElementId[]) {
    const b = LAYOUTS[id]
    if (Math.hypot(x - b.x, z - b.z) < FOOT.baseReach) return FOOT.baseFloor[id]
  }
  for (const h of HAZARDS) {
    const d = Math.hypot(x - h.x, z - h.z)
    if (h.kind === 'lava' && d < h.r + FOOT.lavaReach) return 'lavaRock'
    if (h.kind === 'ice' && d < h.r + 0.3) return 'stone'
  }
  // look plan Step 95.4: the caldera lake's island (stone), causeways (the Air bridge is wood) and pebble beach
  const lk = BOWL.lake
  if (lk) {
    const r = Math.hypot(x, z)
    if (r < lk.island) return 'stone'
    if (r < lk.r + 4) {
      for (const id of Object.keys(LAYOUTS) as ElementId[]) {
        const b = LAYOUTS[id]
        const d = Math.hypot(b.x, b.z) || 1
        if (Math.abs((x * b.z - z * b.x) / d) < lk.causeway.half && x * b.x + z * b.z > 0) return id === 'air' ? 'wood' : 'stone'
      }
    }
    if (BOWL.def && r < BOWL.def.shore) return 'stone'
  }
  for (const s of ROAD_LIST) {
    if (distToSegment(x, z, s.x1, s.z1, s.x2, s.z2) < FOOT.roadHalf) return 'dirt'
  }
  const slope = slopeAt(x, z)
  if (slope > FOOT.dirtSlope) {
    for (const r of RIDGES) {
      if (slope > FOOT.rockSlope && distToSegment(x, z, r.ax, r.az, r.bx, r.bz) < r.width * FOOT.ridgeReach) return 'stone'
    }
    return 'dirt'
  }
  return 'grass'
}

// Walk / run / sprint from how fast the fighter is going compared with its own top speed.
export function paceFor(speed: number, topSpeed: number): Pace {
  const k = topSpeed > 0 ? speed / topSpeed : 1
  if (k < FOOT.walkBelow) return 'walk'
  if (k > FOOT.sprintAbove) return 'sprint'
  return 'run'
}

// The layers of one footstep (or landing, or roll). `mine`: the player's own (full level).
export function footSound(surface: Surface, pace: Pace, mine: boolean, raining: boolean): FootSound {
  const k = mine ? 1 : FOOT.others
  // Water drowns the armour a little; cloth is heavier (wet) and quieter.
  const inWater = surface === 'water'
  return {
    surface,
    pace,
    step: FOOT.step[pace] * k,
    armour: FOOT.armour[pace] * k * (inWater ? 0.7 : 1),
    cloth: FOOT.cloth[pace] * k * (inWater ? 0.5 : 1),
    wet: raining && (surface === 'grass' || surface === 'dirt'),
  }
}

/**
 * Look plan Step 36: what a sprinting footfall throws up. `steps` puffs per footfall, `burst` puffs when a sprint
 * starts, only within `near` m of the camera and never on Low; dust colour per surface.
 */
export const SPRINT_FX = {
  steps: 2,
  burst: 7,
  near: 28,
  dust: { grass: 0x8c8466, dirt: 0x8a7a66, lavaRock: 0x4a4038 } as Partial<Record<Surface, number>>,
}

export type StepPuff = 'dust' | 'splash' | 'none'

/** Dust on dry ground, a splash in water, on wet ground and in the rain's mud; nothing on stone or wood. */
export function stepPuff(surface: Surface, raining: boolean): StepPuff {
  if (surface === 'water') return 'splash'
  if (surface === 'stone' || surface === 'wood') return 'none'
  return raining && surface !== 'lavaRock' ? 'splash' : 'dust'
}

