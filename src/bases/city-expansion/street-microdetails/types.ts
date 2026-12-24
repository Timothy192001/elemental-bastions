// Shared types of the street micro-details. Pure.
import type { FactionId } from '../../core/index.ts'
import type { Point, Polygon, Rect } from '../../layout/index.ts'

export type TidePropId = 'frost-lantern' | 'dock-rope' | 'ice-cistern' | 'cobble-puddle' | 'dyed-banner' | 'wooden-crates'
export type StonePropId = 'monolith-bollard' | 'quarry-barrow' | 'granite-stack' | 'iron-brazier' | 'terraced-planter' | 'bronze-bell'
export type FlamePropId = 'obsidian-chain' | 'ember-cauldron' | 'basalt-obelisk' | 'weapon-rack' | 'silk-pennant' | 'iron-grate'
export type GalePropId = 'limestone-balustrade' | 'chime-arch' | 'ribbon-pole' | 'sandstone-bench' | 'brass-lantern' | 'silk-sail'
export type MicroPropId = TidePropId | StonePropId | FlamePropId | GalePropId

/** What a prop does in a street, which decides where the scatter may put it. */
export type MicroRole =
  /** Stands in even pairs along a street. */
  | 'marker'
  /** A low run set along a street's edge. */
  | 'edge'
  /** The one big thing of a corner. */
  | 'feature'
  | 'clutter'
  /** Lies in the paving and is walked over. */
  | 'flat'
  /** Stands on both sides of a street and is walked under. */
  | 'span'
  /** Posts with something overhead; there is room to walk between them. */
  | 'canopy'

/** A box on the ground in the prop's own frame: middle, half sizes, height. */
export interface LocalBox {
  x: number
  z: number
  hw: number
  hd: number
  h: number
}

export type AreaKind = 'street' | 'plaza' | 'market' | 'courtyard'

export interface DressingArea {
  id: string
  kind: AreaKind
  /** Convex. */
  area: Polygon
}

/** A strip that is always left free, with round ends. The base layout's `WalkPath` fits as it is. */
export interface DressingPath {
  start: Point
  end: Point
  width: number
}

/** Something already standing there; convex. The base layout's `Solid` and a district's solids fit as they are. */
export interface DressingSolid {
  area: Polygon
  /** Set for a house front or wall that clutter may lean against. Its doors must then be in `keepClear`. */
  lean?: boolean
}

export interface KeepClear extends Point {
  radius: number
}

/** Where a district goes. `yaw` is the game's: 0 looks along +z. */
export interface SiteOffset {
  x?: number
  y?: number
  z?: number
  yaw?: number
}

/** A district as the scatter sees it, in its own frame. */
export interface DressingSite {
  areas: readonly DressingArea[]
  paths?: readonly DressingPath[]
  solids?: readonly DressingSolid[]
  /** Doors, counters, people: nothing solid within `radius`. */
  keepClear?: readonly KeepClear[]
  /** Nothing is put outside it. */
  bounds?: Rect
  /** Height of the ground; 0 everywhere unless given. */
  heightAt?: (x: number, z: number) => number
}

export interface ScatterOptions {
  faction: FactionId
  /** Any whole number: the same one always gives the same dressing. */
  seed: number
  /** 0 (bare) to 1 (busy); 0.7 unless given. */
  density?: number
  offset?: SiteOffset
}

export interface MicroPlacement {
  prop: MicroPropId
  /** Which of the prop's shapes. */
  variant: number
  x: number
  y: number
  z: number
  yaw: number
  /** Along the prop's own width; 1 but for spans, which are fitted to their street. */
  stretch: number
  scale: number
  /** Brightness of this one copy, about 0.9 to 1.08. */
  tone: number
}

/** Something that stops a walker: the same shape as the base layout's solids. */
export interface MicroSolid {
  id: string
  area: Polygon
  height: number
}
