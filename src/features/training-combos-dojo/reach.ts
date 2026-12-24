// Whether somebody stands at the Training Yard (pure), and what of the city's report the station goes by.
import { BASE_ZONES } from '../../bases/walker/index.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** What is used of the hook `cityInfo()`. */
export interface CityReport {
  faction: FactionId
  ready: boolean
  failed: string
  at: { x: number; z: number } | null
  map?: { open: boolean }
  defense: unknown
}

/** `cityPoints()`: every door's words and place. */
export type CityPoint = readonly [label: string, x: number, z: number]

/** In reach this near (m), and out of it a little further off, so that the prompt does not flicker. */
export const REACH = { near: 3.2, out: 3.8 } as const

export const yardOf = (points: readonly CityPoint[]): CityPoint[] => points.filter(([label]) => label === BASE_ZONES.army)

export const atYard = (yard: readonly CityPoint[], at: { x: number; z: number }, was: boolean): boolean =>
  yard.some(([, x, z]) => Math.hypot(x - at.x, z - at.z) <= (was ? REACH.out : REACH.near))

/** Nothing of the city's own has the player's hands. */
export const cityFree = (c: CityReport): boolean => c.ready && !c.failed && !c.defense && !c.map?.open && !!c.at
