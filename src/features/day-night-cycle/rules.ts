// The day's order and pace, and where the torches hang (pure: numbers only, runs in node).
import { planCity } from '../../bases/city-details/district-composer/index.ts'
import type { TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { outerQuarter, type CityQuality } from '../../bases/integration/city-details/plan.ts'

/** The city's own hours, in the order a day has them. */
export const DAY: readonly TimeOfDay[] = ['dawn', 'midday', 'goldenHour', 'twilight', 'night']
/** Seconds an hour stays once it is there. */
export const HOLD: Readonly<Record<TimeOfDay, number>> = { dawn: 45, midday: 80, goldenHour: 80, twilight: 40, night: 95 }
/** Seconds one hour takes to become the next. */
export const CHANGE = 30

export const nextHour = (t: TimeOfDay): TimeOfDay => DAY[(DAY.indexOf(t) + 1) % DAY.length]

/** Counts an hour down. It only counts the time it is told of, so a city that stands still keeps its hour. */
export class DayClock {
  hour: TimeOfDay
  left: number

  constructor(hour: TimeOfDay) {
    this.hour = hour
    this.left = HOLD[hour]
  }

  /** The city is on its way to an hour, by the clock or by its Time button, and takes `change` seconds. */
  hear(hour: TimeOfDay, change: number): void {
    this.hour = hour
    this.left = change + HOLD[hour]
  }

  /** The hour that is due now, or null. */
  step(dt: number): TimeOfDay | null {
    this.left -= dt
    return this.left > 0 ? null : nextHour(this.hour)
  }
}

const part = (v: number, from: number, to: number): number => Math.min(1, Math.max(0, (v - from) / (to - from)))

/** 0 by day .. 1 at night, from how brightly the city's lanterns burn (`AtmosphereLook.lamps`: 0.35 in the golden hour, 0.55
 *  at dawn, 0.9 at twilight). */
export const duskOf = (lamps: number): number => part(lamps, 0.4, 0.95)

/** A torch catches as dusk passes its mark, over so much more dusk. By dawn all are out, by twilight all burn. */
export const CATCH = { first: 0.32, last: 0.74, over: 0.12 } as const
export const burning = (dusk: number, mark: number): number => part(dusk, mark, mark + CATCH.over)

/** What the panes of the outer quarter shine with, times their own colour. */
export const PANE = { day: 0.4, night: 1.7 } as const
export const paneGlow = (dusk: number): number => PANE.day + (PANE.night - PANE.day) * dusk

export interface Torch {
  /** the wall behind it, and the way it faces */
  x: number
  y: number
  z: number
  yaw: number
  /** the dusk at which it catches */
  mark: number
  phase: number
}

/** The composer's houses stand this far inside their plot. */
const WALL_IN = 0.68
const HUNG = 1.7
/** beside the door, clear of its stone surround */
const BESIDE = 1.35
/** The composer cuts a wall into bays with a window in each: with an odd number the middle is a window, and the torch
 *  hangs beside it. */
const between = (wall: number): number => (Math.max(1, Math.floor((wall - 2 * WALL_IN - 1.2) / 2.1)) % 2 ? 1.05 : 0)

/** Torches on the houses outside the War Gate, where the city itself hangs no fire: two at each door along the lane, and
 *  on the walls one sees coming out of the gate. They catch from the gate outward. */
export function torchSpots(faction: FactionId, seed: number, quality: CityQuality): Torch[] {
  const rng = makeRng(seed * 7019 + 41)
  const out: Torch[] = []
  for (const district of planCity(outerQuarter(faction, seed, quality)).districts) for (const p of district.plots) {
    if (p.kind !== 'house') continue
    const hang = (side: number, along: number): void => {
      const yaw = p.yaw + side * (Math.PI / 2)
      const off = (side % 2 ? p.width : p.depth) / 2 - WALL_IN
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
      out.push({ x: p.x + s * off + c * along, y: p.y + HUNG, z: p.z + c * off - s * along, yaw, mark: 0, phase: rng() * 100 })
    }
    hang(0, -BESIDE)
    hang(0, BESIDE)
    // the row whose backs are to the city, and the two houses at the gate road's sides
    if (Math.cos(p.yaw) > 0) {
      hang(2, between(p.width))
      if (Math.abs(p.x) < 9) hang(p.x < 0 ? 1 : 3, between(p.depth))
    }
  }
  const far = out.map((t) => Math.sqrt(t.x ** 2 + (t.z - 44) ** 2))
  const near = Math.min(...far)
  const span = Math.max(...far) - near || 1
  out.forEach((t, i) => (t.mark = CATCH.first + (CATCH.last - CATCH.first) * (((far[i] - near) / span) * 0.85 + rng() * 0.15)))
  return out
}

/** sRGB hex colours, all the faction's own, and how much of its light a wall of that faction's stone is given: pale stone
 *  shows it far more than dark. */
export function torchColours(faction: FactionId): { fire: string; metal: string; wall: number } {
  const { glow, metal, primaryStone } = FACTION_TOKENS[faction].materials
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(primaryStone.albedo.slice(i, i + 2), 16) / 255)
  return { fire: glow.emissive, metal: metal.albedo, wall: 1.3 - 0.95 * (r * 0.3 + g * 0.59 + b * 0.11) }
}
