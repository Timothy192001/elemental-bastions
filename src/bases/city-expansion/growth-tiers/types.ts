// The growing city's blueprint, as plain data. Metres round the city's middle; the War Gate faces +z and yaw 0
// looks along +z, as in the starter base (`src/bases/layout/`). No DOM, no Three.
import type { FactionId } from '../../core/index.ts'
import type { Point, Polygon, Rect } from '../../layout/index.ts'

export type CityTier = 1 | 2 | 3 | 4 | 5

export const CITY_TIERS: readonly CityTier[] = [1, 2, 3, 4, 5]

/** Something in the city. Its id never changes, so a city's parts can be followed from tier to tier. */
export interface CityElement {
  id: string
  /** The tier it is first built at. */
  since: CityTier
}

/** An outer line of `half` metres from the middle to each side, its corners cut off by `chamfer`. */
export interface WallLine {
  half: number
  chamfer: number
}

export type SideId = 'front' | 'left' | 'right' | 'back'

export interface WallRun {
  id: string
  /** Counter-clockwise seen from above is not promised; `yaw` is the outward direction. */
  start: Point
  end: Point
  yaw: number
}

export interface WallRing extends CityElement, WallLine {
  name: string
  role: 'perimeter' | 'citadel' | 'inner' | 'outer'
  height: number
  thickness: number
  gateLevel: GateLevel
  /** The standing wall between towers and gates. */
  runs: readonly WallRun[]
}

export type GateLevel = 1 | 2 | 3 | 4 | 5

export interface CityGate extends CityElement, Point {
  ring: string
  side: SideId
  level: GateLevel
  yaw: number
  /** Half the clear way through. */
  openHalf: number
  /** Half the gatehouse, towers and all. */
  halfWidth: number
  depth: number
  height: number
}

export interface CityTower extends CityElement, Point {
  ring: string
  kind: 'watchtower' | 'bastion' | 'turret' | 'wall-tower'
  radius: number
  height: number
  yaw: number
}

export type DistrictKind = 'court' | 'artisan' | 'residential' | 'citadel' | 'merchant' | 'military' | 'canal' | 'terrace' | 'monument'

export interface District extends CityElement {
  name: string
  kind: DistrictKind
  area: Rect
}

export type PlotKind = 'home' | 'artisan' | 'shop' | 'townhouse' | 'villa'

/** A building plot of the town. `width` runs along its front; `yaw` is the way the front faces. */
export interface CityPlot extends CityElement, Point {
  kind: PlotKind
  district: string
  y: number
  yaw: number
  width: number
  depth: number
  /** Multiplier on the kind's own height. */
  tall: number
  /** 0..1, for whoever tints it. */
  tone: number
}

export type StructureKind =
  | 'hall' | 'smithy' | 'storehouse' | 'lodge' | 'barracks' | 'war-hall' | 'stand' | 'centrepiece' | 'monument' | 'landmark'

export interface CityStructure extends CityElement, Point {
  kind: StructureKind
  name: string
  yaw: number
  width: number
  depth: number
  height: number
  /** Grows with the city where it is rebuilt in place (the Citadel hall). */
  level: number
}

export type CourtKind = 'market' | 'training' | 'plaza' | 'parade' | 'monument'

/** Open ground with a purpose. */
export interface CityCourt extends CityElement {
  kind: CourtKind
  name: string
  area: Rect
}

/** A paved strip round a line, or a straight one. */
export interface CityRoad extends CityElement {
  kind: 'avenue' | 'street' | 'ring'
  /** Straight roads. */
  area?: Rect
  /** Ring roads: the line they follow. */
  line?: WallLine
  width: number
}

export interface CityCanal extends CityElement, WallLine {
  halfWidth: number
  depth: number
}

export interface CityTerrace extends CityElement {
  area: Rect
  height: number
  /** Where its stairs go up, from the foot to the top. */
  stairs: Readonly<{ x: number; z: number; yaw: number; width: number; run: number }>
}

export type PropKind =
  | 'stall' | 'dummy' | 'rack' | 'target' | 'fence' | 'well' | 'lamp' | 'banner' | 'tree' | 'bridge' | 'crates'

export interface CityProp extends CityElement, Point {
  kind: PropKind
  y: number
  yaw: number
  scale: number
  tone: number
}

export interface CityStats {
  /** Metres across, outer wall to outer wall. */
  span: number
  plots: number
  watchtowers: number
  bastions: number
  wallRings: number
  gates: number
  population: number
  garrison: number
}

export type StatKey = keyof CityStats

export interface CityTierBlueprint {
  tier: CityTier
  name: string
  faction: FactionId
  seed: number
  halfExtent: number
  /** The line of the outermost wall. */
  outline: WallLine
  spawn: Point & { yaw: number }
  walls: readonly WallRing[]
  gates: readonly CityGate[]
  towers: readonly CityTower[]
  districts: readonly District[]
  plots: readonly CityPlot[]
  structures: readonly CityStructure[]
  courts: readonly CityCourt[]
  roads: readonly CityRoad[]
  canals: readonly CityCanal[]
  terraces: readonly CityTerrace[]
  props: readonly CityProp[]
  stats: CityStats
}

/** Something that stops a walker: the same shape as the starter base's solids, without a zone. */
export interface CitySolid {
  id: string
  area: Polygon
  height: number
}
