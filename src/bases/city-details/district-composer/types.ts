// The shape of a city as data. Pure and JSON-safe: a blueprint can be stored, sent, diffed and copied.
//
// Metres. A district is placed in the city's frame, a plot in its district's frame. Yaw is the game's: 0 looks
// along +z, `atan2(x, z)`; a plot's front is its own +z side.
import type { FactionId } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'

export type DistrictKind = 'plaza' | 'market' | 'forge' | 'barracks' | 'residential' | 'warGate' | 'arenaQuarter'

export const DISTRICT_KINDS: readonly DistrictKind[] = [
  'plaza',
  'market',
  'forge',
  'barracks',
  'residential',
  'warGate',
  'arenaQuarter',
]

export type PlotKind =
  | 'court'
  | 'yard'
  | 'monument'
  | 'hall'
  | 'stall'
  | 'furnace'
  | 'store'
  | 'longhouse'
  | 'house'
  | 'gateTower'
  | 'gateArch'
  | 'rampart'
  | 'arena'
  | 'pavilion'

export type PropKind = 'lantern' | 'brazier' | 'crate' | 'barrel' | 'planter' | 'banner' | 'bench' | 'weaponRack'

export const PROP_KINDS: readonly PropKind[] = [
  'lantern',
  'brazier',
  'crate',
  'barrel',
  'planter',
  'banner',
  'bench',
  'weaponRack',
]

/** How much stands about, and how finely it is modelled: `low` is for older phones. */
export type DensityTier = 'low' | 'medium' | 'high'

export const DENSITY_TIERS: readonly DensityTier[] = ['low', 'medium', 'high']

export interface PlotBlueprint {
  id: string
  kind: PlotKind
  /** Middle of the plot, from its district's middle. */
  x: number
  z: number
  yaw: number
  /** The whole footprint, eaves included: nothing the plot draws passes it. */
  width: number
  depth: number
  height: number
}

export interface PropMix {
  kind: PropKind
  /** How many at `high`. */
  count: number
  /** `edge`: round the district's rim. `wall`: against its buildings. `scatter`: anywhere free. */
  place: 'edge' | 'wall' | 'scatter'
}

export interface DistrictBlueprint {
  id: string
  kind: DistrictKind
  x: number
  z: number
  yaw: number
  width: number
  depth: number
  plots: PlotBlueprint[]
  props: PropMix[]
}

export interface RoadBlueprint {
  id: string
  /** `grid`: straight legs from point to point. `spline`: a smooth curve through the points. */
  kind: 'grid' | 'spline'
  points: Point[]
  width: number
  /** Metres between the lanterns along it; 0 for none. */
  lanternEvery: number
}

export type WallPattern = 'ashlar' | 'basalt' | 'render' | 'panel'

/** Everything that skins a city; `themeFor` gives each faction's. Colours are 0xrrggbb. */
export interface ThemeConfig {
  palette: {
    ground: number
    wall: number
    /** Dressed stone: plinths, quoins, cornices. */
    trim: number
    roof: number
    timber: number
    metal: number
    cloth: number
    paving: number
    road: number
    glow: number
    leaf: number
  }
  wallPattern: WallPattern
  /** Roof height for each metre of half span. */
  roofPitch: number
  /** How far the eaves' corners turn up, metres. */
  eaveLift: number
  /** Whether upper walls show their timber frame. */
  timbered: boolean
  signature: 'cairn' | 'firebowl' | 'windmast' | 'basin'
}

export type ThemeTweak = Partial<Omit<ThemeConfig, 'palette'>> & { palette?: Partial<ThemeConfig['palette']> }

/** What one faction changes when it takes this blueprint over; the rest of the plan stays. */
export interface FactionSlot {
  theme?: ThemeTweak
  propSwap?: Partial<Record<PropKind, PropKind>>
  districts?: Record<string, DistrictTweak | null>
}

export interface CityBlueprint {
  /** Goes up when this shape changes in a way stored blueprints need converting for. */
  schema: 1
  id: string
  name: string
  faction: FactionId
  /** A whole number: the same blueprint and seed always make the same city. */
  seed: number
  density: DensityTier
  /** Where the city stands on its map. */
  origin: { x: number; y: number; z: number; yaw: number }
  /** Half the city's ground, from its middle. */
  ground: { halfWidth: number; halfDepth: number }
  districts: DistrictBlueprint[]
  roads: RoadBlueprint[]
  factionOverrides: Partial<Record<FactionId, FactionSlot>>
}

/** Changes to one district. `plots` tweaks plots by id (`null` takes one out). */
export type DistrictTweak = Partial<Omit<DistrictBlueprint, 'id' | 'plots'>> & {
  plots?: Record<string, Partial<Omit<PlotBlueprint, 'id'>> | null>
  addPlots?: PlotBlueprint[]
}

/** What `duplicateBlueprintWithOverrides` can change. Named things are changed by id; `null` takes one out. */
export interface BlueprintOverrides {
  id?: string
  name?: string
  faction?: FactionId
  seed?: number
  density?: DensityTier
  origin?: Partial<CityBlueprint['origin']>
  ground?: Partial<CityBlueprint['ground']>
  districts?: Record<string, DistrictTweak | null>
  addDistricts?: DistrictBlueprint[]
  roads?: Record<string, Partial<Omit<RoadBlueprint, 'id'>> | null>
  addRoads?: RoadBlueprint[]
  factionOverrides?: Partial<Record<FactionId, FactionSlot>>
}
