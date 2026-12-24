// Shared types of the outer districts. Pure.
import type { FactionId } from '../../core/index.ts'
import type { Polygon, Rect } from '../../layout/index.ts'

/** The five stamps. `canal-terrace` is a canal below a raised terrace; how high it stands is the faction's. */
export type DistrictStampKind = 'residential-quarter' | 'artisan-alley' | 'canal-terrace' | 'monument-square' | 'parade-ground'

export const DISTRICT_KINDS: readonly DistrictStampKind[] = [
  'residential-quarter', 'artisan-alley', 'canal-terrace', 'monument-square', 'parade-ground',
]

/** 1 is the walled city alone; districts come from 2 on. */
export type OuterTier = 1 | 2 | 3 | 4 | 5

/** Where a stamp (or a whole ring) goes. `yaw` is the game's: 0 looks along +z. */
export interface StampOffset {
  x?: number
  y?: number
  z?: number
  yaw?: number
}

export interface DistrictStampConfig {
  faction: FactionId
  /** Any whole number: the same one always gives the same district. */
  seed: number
  /** Left and right swapped; nothing is drawn inside out. */
  mirror?: boolean
  /** 0 (sparse, open yards) to 1 (every plot built on); 0.7 unless given. */
  density?: number
  offset?: StampOffset
}

/** One thing standing in a district: which model, where its middle is, which way its front looks. */
export interface StampItem {
  model: ModelId
  x: number
  y: number
  z: number
  yaw: number
  /** Against the model's own size, along its width, height and depth. */
  scale: readonly [number, number, number]
  /** 0xrrggbb, laid over render, cloth and leaves. */
  tint: number
}

export type GroundSurface = 'paving' | 'cobble' | 'lawn' | 'soil' | 'trim' | 'fluid'

/** A level patch of ground. Later patches lie over earlier ones; a step up gets a wall by itself. */
export interface GroundPatch extends Rect {
  y: number
  surface: GroundSurface
}

/** A sheet of water dropping in front of a wall that looks along +z. */
export interface WaterFall {
  x: number
  z: number
  width: number
  top: number
  bottom: number
}

/** Something that stops a walker: the same shape as the base layout's solids. */
export interface DistrictSolid {
  id: string
  area: Polygon
  height: number
}

/** A district as plain numbers, in its own frame: middle at 0, front (the way in) at +z. */
export interface DistrictPlan {
  kind: DistrictStampKind
  faction: FactionId
  seed: number
  mirror: boolean
  density: number
  width: number
  depth: number
  patches: readonly GroundPatch[]
  items: readonly StampItem[]
  /** Water and its kerbs: nobody walks there. */
  barriers: readonly Rect[]
  falls: readonly WaterFall[]
  offset: Required<StampOffset>
}

export type ModelId =
  | 'cottage' | 'townhouse' | 'towerhouse' | 'longhouse' | 'workshop' | 'atelier' | 'hall'
  | 'stand' | 'pavilion' | 'arch' | 'colonnade' | 'monument'
  | 'kiln' | 'shed' | 'well' | 'tree' | 'tallTree' | 'gardenWall' | 'balustrade' | 'planter' | 'bench' | 'lantern' | 'brazier'
  | 'banner' | 'bunting' | 'crates' | 'barrels' | 'rack' | 'bed' | 'practicePost' | 'spout'
