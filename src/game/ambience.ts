// Pure ambience rules (MASTER_PLAN 4.5): how loud each background layer is where the listener stands, at
// this time of day, in this weather. soundscape.ts plays them on the mixer's Ambience bus.
import { BASE_POS, LAYOUTS, ORDER, type ElementId } from './elements.ts'
import { landmarks } from './base-plan.ts'
import type { TimeOfDay } from './sky.ts'
import { HAZARDS, LAGOON } from './terrain.ts'

export type AmbLayer = 'wind' | 'birds' | 'cicadas' | 'water' | 'falls' | 'lava' | 'flags' | 'rain'
export const AMB_LAYERS: AmbLayer[] = ['wind', 'birds', 'cicadas', 'water', 'falls', 'lava', 'flags', 'rain']

export interface AmbPlace {
  x: number
  z: number
  /** height of the ear above the ground (flying is windier) */
  lift: number
  time: TimeOfDay
  rain: boolean
}

// landmarks are placed relative to the base centre
// (worked out again on a map switch: maps.ts calls applyMapAmbience)
const FALLS = { x: 0, z: 0 }
export function applyMapAmbience(): void {
  const at = landmarks('water', LAYOUTS.water.yaw)[0]
  FALLS.x = BASE_POS.water.x + at.x
  FALLS.z = BASE_POS.water.z + at.z
}
applyMapAmbience()

export const AMB = {
  // birds by time of day (dawn chorus, quieter at dusk), cicadas the other way round
  birds: { dawn: 1, noon: 0.8, canyon: 0.6, gold: 0.6, dusk: 0.25, night: 0.04 } as Record<TimeOfDay, number>,
  cicadas: { dawn: 0.1, noon: 0.5, canyon: 0.6, gold: 0.65, dusk: 1, night: 0.8 } as Record<TimeOfDay, number>,
  wind: { base: 0.35, rain: 0.3, perMetre: 0.04, air: 0.2 },
  // distances (m): full level inside `near`, gone past `far`
  lagoon: { near: 0, far: 26 },
  falls: { near: 6, far: 48 },
  lava: { near: 4, far: 26 },
  forge: { near: 10, far: 42 },
  flags: { near: 13, far: 36 },
  // the Fire base's heat and ash keep birds and insects away
  fireQuiet: { near: 20, far: 70 },
  // one-shots per second at full layer level
  chirpsPerSec: 0.9,
  bubblesPerSec: 2.2,
  flapsPerSec: 0.8,
}

/** 1 inside `near`, 0 past `far`, smooth between. */
export function near(d: number, n: number, f: number): number {
  if (d <= n) return 1
  if (d >= f) return 0
  const t = (d - n) / (f - n)
  const s = 1 - t
  return s * s * (3 - 2 * s)
}

function dist(x: number, z: number, p: { x: number; z: number }): number {
  return Math.hypot(x - p.x, z - p.z)
}

export function ambienceAt(p: AmbPlace): Record<AmbLayer, number> {
  const { x, z } = p
  const lagoonEdge = Math.max(0, dist(x, z, LAGOON) - LAGOON.r)
  const water = LAGOON.r > 0 ? near(lagoonEdge, AMB.lagoon.near, AMB.lagoon.far) : 0
  const falls = near(dist(x, z, FALLS), AMB.falls.near, AMB.falls.far)
  let lava = near(dist(x, z, BASE_POS.fire), AMB.forge.near, AMB.forge.far) * 0.7
  for (const h of HAZARDS) {
    if (h.kind !== 'lava') continue
    lava = Math.max(lava, near(dist(x, z, h) - h.r, AMB.lava.near, AMB.lava.far))
  }
  const fireQuiet = near(dist(x, z, BASE_POS.fire), AMB.fireQuiet.near, AMB.fireQuiet.far)
  let flags = 0
  for (const id of ORDER) flags = Math.max(flags, near(dist(x, z, BASE_POS[id]), AMB.flags.near, AMB.flags.far) * (id === 'air' ? 1 : 0.6))
  const airBase = near(dist(x, z, BASE_POS.air), 15, 50)
  const wind = clamp01(AMB.wind.base + (p.rain ? AMB.wind.rain : 0) + Math.max(0, p.lift) * AMB.wind.perMetre + airBase * AMB.wind.air)
  const wild = (1 - fireQuiet) * (1 - 0.7 * water) // over the open lagoon there are fewer birds and insects
  return {
    wind,
    birds: clamp01(AMB.birds[p.time] * (p.rain ? 0.15 : 1) * wild),
    cicadas: clamp01(AMB.cicadas[p.time] * (p.rain ? 0 : 1) * wild),
    water: clamp01(water * (p.rain ? 1 : 0.8)),
    falls,
    lava: clamp01(lava),
    flags: clamp01(flags * (0.5 + 0.5 * wind)),
    rain: p.rain ? 1 : 0,
  }
}

/** The element whose base is closest (for which flags flap: prayer flags at Air, banners elsewhere). */
export function nearestBase(x: number, z: number): ElementId {
  let best: ElementId = 'earth'
  let bd = Infinity
  for (const id of ORDER) {
    const d = dist(x, z, BASE_POS[id])
    if (d < bd) {
      bd = d
      best = id
    }
  }
  return best
}

/** Chance of a one-shot this frame (birds chirping, lava bubbling, a flag flap). */
export function oneShotChance(layer: 'birds' | 'lava' | 'flags', level: number, dt: number): number {
  const rate = layer === 'birds' ? AMB.chirpsPerSec : layer === 'lava' ? AMB.bubblesPerSec : AMB.flapsPerSec
  return clamp01(level * rate * dt)
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
}
