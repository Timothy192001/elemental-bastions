// Shared types of the road network. Pure. Metres round the city's middle, the War Gate at +z, yaw 0 along +z.
import type { FactionId } from '../../core/index.ts'
import type { Point, Polygon, Rect } from '../../layout/index.ts'

export type RoadTier = 1 | 2 | 3 | 4 | 5
export const ROAD_TIERS: readonly RoadTier[] = [1, 2, 3, 4, 5]

export type RoadClass = 'avenue' | 'street' | 'lane'

/** A straight piece of road along x or z. Its id is stable for one plan, not between tiers. */
export interface RoadRun {
  id: string
  kind: RoadClass
  axis: 'x' | 'z'
  /** The coordinate that stays the same: z for a road along x, x for one along z. */
  at: number
  from: number
  to: number
  /** Half its width, kerbs included. */
  half: number
  since: RoadTier
}

/** Somewhere a road must lead: a door, a counter, the front of a district. `yaw` looks out of it, towards the road. */
export interface RoadSite extends Point {
  id: string
  yaw: number
  since: RoadTier
}

/** Something no road may go through. */
export interface RoadBlock extends Rect {
  id: string
  since: RoadTier
}

/** A road laid down before anything is routed. */
export interface RoadTrunk {
  id: string
  kind: RoadClass
  start: Point
  end: Point
  half?: number
  since: RoadTier
}

/** A straight channel along x or z, square at its ends. Channels that touch become one. */
export interface CityGap {
  id: string
  start: Point
  end: Point
  half: number
  since: RoadTier
}

/** An eight-sided raised square; `radius` is from the middle to a flat side. */
export interface PlazaSpec extends Point {
  id: string
  radius: number
  lift: number
  since: RoadTier
}

export interface PlazaFlight {
  plaza: string
  /** The way down: +1 or -1 along `axis`. */
  axis: 'x' | 'z'
  dir: 1 | -1
  /** Middle and half width across the way down. */
  at: number
  half: number
  /** Where the landing ends and the first step starts, and where the last one ends, along `axis`. */
  top: number
  foot: number
  steps: number
  lift: number
}

export interface RoadBridge extends Point {
  id: string
  gap: string
  kind: RoadClass
  /** Runs along local z: 0 for a road along z, a quarter turn for one along x. */
  yaw: number
  axis: 'x' | 'z'
  /** Half the clear way between the parapets. */
  half: number
  gapHalf: number
  /** Half the whole bridge, abutments included. */
  halfLength: number
  rise: number
  stepped: boolean
}

export interface RoadJunction extends Point {
  /** Roads that leave it. */
  arms: number
  half: number
}

/** What the network has to connect. Leave a part out for the built-in city; an empty list means none. */
export interface CityRoadInput {
  sites?: readonly RoadSite[]
  blocks?: readonly RoadBlock[]
  trunks?: readonly RoadTrunk[]
  gaps?: readonly CityGap[]
  plazas?: readonly PlazaSpec[]
}

export interface CityRoadConfig extends CityRoadInput {
  faction: FactionId
  /** Any whole number: the same one always gives the same roads. */
  seed: number
  tier: RoadTier
}

export interface CityRoadPlan {
  faction: FactionId
  seed: number
  tier: RoadTier
  sites: readonly RoadSite[]
  blocks: readonly RoadBlock[]
  gaps: readonly CityGap[]
  plazas: readonly PlazaSpec[]
  runs: readonly RoadRun[]
  bridges: readonly RoadBridge[]
  flights: readonly PlazaFlight[]
  junctions: readonly RoadJunction[]
  /** Sites no road could get to: shut in by blocks or standing in a channel. */
  unreached: readonly string[]
}

/** Something that stops a walker: the same shape as the starter base's solids, without a zone. */
export interface RoadSolid {
  id: string
  area: Polygon
  height: number
}

export const HALF_WIDTH: Readonly<Record<RoadClass, number>> = { avenue: 3.4, street: 2.4, lane: 1.4 }
