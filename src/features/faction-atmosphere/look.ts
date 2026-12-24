// What the tokens of `src/art/faction-tokens.ts` ask of a city's light, and how much of it holds at an hour. Pure (colours
// are three.js's, no renderer). The tokens know a day and a night: the day is each faction's own hour, the golden one the
// city opens at. Dawn, midday and twilight stay the city's, or its Time button would change nothing.
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { atmosphereLook, type TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import type { FactionId } from '../../bases/core/types.ts'

export type Phase = 'day' | 'night'

export interface TokenLight {
  sun: THREE.Color
  sunIntensity: number
  sky: THREE.Color
  ground: THREE.Color
  hemiIntensity: number
  fog: THREE.Color
  exposure: number
  /** The environment light: by day times the city's own (it weighs the same number by how bright its yards are), at
   *  night as it stands. */
  env: number
  envTimes: boolean
}

const HOUR: Readonly<Record<Phase, TimeOfDay>> = { day: 'goldenHour', night: 'night' }

export const phaseOf = (time: TimeOfDay): Phase | null => (time === HOUR.day ? 'day' : time === HOUR.night ? 'night' : null)

/** One faction's tokens in the units of the lights they go to (colours decoded from sRGB once). */
export function tokenLight(faction: FactionId, phase: Phase): TokenLight {
  const { lighting: l, fog } = FACTION_TOKENS[faction][phase]
  const own = atmosphereLook(faction, HOUR[phase])
  return {
    sun: new THREE.Color(l.sun.color), sunIntensity: l.sun.intensity,
    sky: new THREE.Color(l.hemisphere.sky), ground: new THREE.Color(l.hemisphere.ground), hemiIntensity: l.hemisphere.intensity,
    fog: new THREE.Color(fog.color), exposure: l.exposure, env: phase === 'day' ? l.envIntensity / own.envIntensity : l.envIntensity, envTimes: phase === 'day',
  }
}

/** How far a value is on its way, 0..1. The same place twice is there already. */
export const progress = (from: number, to: number, now: number): number =>
  Math.abs(to - from) < 1e-7 ? 1 : Math.min(1, Math.max(0, (now - from) / (to - from)))

/** A look gives way in the first half of a change of hour and comes in the second: between them sun and moon change
 *  places, in the dark. */
export const share = (from: number, to: 0 | 1, k: number): number =>
  to ? from + (1 - from) * Math.max(0, 2 * k - 1) : from * Math.max(0, 1 - 2 * k)

/**
 * Follows the city from hour to hour. It has no clock: the city's fog density runs evenly from one hour's to the next
 * (`mixLook`), so where that stands is how far the city is, however fast its frames come.
 */
export class HourShare {
  day = 0
  night = 0
  private phase: Phase | null = null
  private from = { day: 0, night: 0, density: 0 }
  private to = 0

  /** `density`: the city's fog now. `first`: the city has just opened at this hour. */
  setHour(faction: FactionId, time: TimeOfDay, density: number, first = false): void {
    this.phase = phaseOf(time)
    this.to = atmosphereLook(faction, time).fogDensity
    this.from = { day: this.day, night: this.night, density: first ? this.to : density }
  }

  update(density: number): void {
    const k = progress(this.from.density, this.to, density)
    this.day = share(this.from.day, this.phase === 'day' ? 1 : 0, k)
    this.night = share(this.from.night, this.phase === 'night' ? 1 : 0, k)
  }
}
