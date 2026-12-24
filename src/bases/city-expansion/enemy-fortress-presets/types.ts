// What an enemy fortress is, as plain numbers. Types only.
//
// Metres round the fortress's middle, in the frame of `src/bases/layout` and `src/bases/siege/walls`: the War Gate
// faces +z, the keep stands at -z, y = 0 is the ground outside. Yaw is the game's: 0 looks along +z, `atan2(x, z)`.
import type { FactionId } from '../../core/index.ts'
import type { Point, Polygon, Rect, WalkPath } from '../../layout/index.ts'
import type { LaneId } from '../../siege/field/index.ts'
import type { InnerZoneId } from '../../siege/inner/index.ts'
import type { TurretScale } from '../../siege/turrets/index.ts'
import type { ThemeConfig } from '../../city-details/walls-gates-towers/index.ts'

export type FortressId = 'tide-glacier-citadel' | 'stone-terraced-bastion' | 'flame-obsidian-keep' | 'gale-cliff-monastery'

// ---------- what a preset file says ----------

export interface TowerSpec {
  id: string
  /** Where the wall's middle line is; an outer tower is set forward, flush with the wall's yard face. */
  x: number
  z: number
  radius: number
  /** From the ground it stands on to its platform. */
  height: number
  /** 'open' is a fighting platform that carries a turret, 'lookout' has a roof. */
  crown: 'open' | 'lookout'
}

export interface StairSpec {
  side: 'front' | 'left' | 'right'
  /** Its middle along that side. */
  at: number
  width: number
}

/** Raised ground. Later terraces stand on earlier ones. */
export interface TerraceSpec {
  id: string
  area: Rect
  y: number
  stairs: readonly StairSpec[]
}

export interface InnerRunSpec {
  /** 'inner-left' gives 'inner-left-1' .. */
  id: string
  /** From one end to the other along the wall, at its middle line. */
  from: Point
  to: Point
  parts: number
  out: Point
}

/** What a block is drawn as. */
export type BlockLook =
  | 'keep' | 'barracks' | 'workshop' | 'shrine' | 'harbor-basin' | 'earth-bank' | 'lava-channel' | 'forge-tower'
  | 'monolith' | 'arch-pier' | 'spire' | 'frost-pylon'

export interface BlockSpec {
  id: string
  look: BlockLook
  area: Rect
  /** Over the ground it stands on. */
  height: number
  /** The way its front looks. */
  yaw?: number
}

export interface FortressSpec {
  id: FortressId
  faction: FactionId
  name: string
  blurb: string
  /** Changes to the faction's own masonry. */
  theme: ThemeConfig
  outer: { height: number; hp: number; towers: readonly TowerSpec[] }
  terraces: readonly TerraceSpec[]
  inner: {
    height: number
    thickness: number
    hp: number
    /** Middle of the inner gate (it faces +z) and its clear width. */
    gate: { z: number; width: number }
    runs: readonly InnerRunSpec[]
    towers: readonly TowerSpec[]
  }
  towerHp: number
  blocks: readonly BlockSpec[]
  zones: Readonly<Record<InnerZoneId, Polygon>>
  /** The ways soldiers keep to. */
  streets: readonly Omit<WalkPath, 'id'>[]
  garrison: Readonly<Record<InnerZoneId, number>>
  relief: number
  /** Multiplies the turrets' usual numbers. */
  turret: TurretScale
}

// ---------- what the game gets ----------

export type PartKind = 'gate' | 'wall' | 'tower'

/** Something attackers can bring down. */
export interface Destructible {
  id: string
  kind: PartKind
  ring: 'outer' | 'inner'
  /** 1: from outside; 2: from inside the outer wall. */
  stage: 1 | 2
  box: Readonly<Rect>
  /** The middle of `box`, on the ground it stands on. */
  x: number
  y: number
  z: number
  /** From that ground to its wall walk (a tower's platform). */
  height: number
  /** Which way attackers come from. */
  outX: number
  outZ: number
  maxHp: number
  /** The clear way through once it has fallen. A tower leaves a stump: null. */
  gap: Readonly<Rect> | null
  /** The road of the siege field that ends at this part. */
  lane: LaneId | null
}

export interface Terrace {
  id: string
  area: Readonly<Rect>
  y: number
}

export interface Stair {
  id: string
  terrace: string
  area: Readonly<Rect>
  /** The ground at its foot and at its head, and the way it climbs. */
  from: number
  to: number
  upX: number
  upZ: number
}

export interface Block {
  id: string
  look: BlockLook
  area: Readonly<Rect>
  y: number
  height: number
  yaw: number
}

/** A solid thing on the ground. `top` is over y = 0. */
export interface FortSolid {
  id: string
  area: Readonly<Rect>
  top: number
}

export interface TurretMount {
  id: string
  /** The tower that carries it; it goes down with it. */
  on: string
  x: number
  /** The muzzle's height over y = 0, as `makeTurret` takes it. */
  y: number
  z: number
  yaw: number
}

export type SpawnRole = 'sally' | 'wall-archer' | 'guard' | 'relief' | 'champion'

export interface DefenderSpawn {
  id: string
  role: SpawnRole
  stage: 1 | 2
  x: number
  y: number
  z: number
  yaw: number
  soldiers: number
  /** The place it holds, for `createInner`'s garrison; null outside and on the walls. */
  zone: InnerZoneId | null
  /** The part it stands on; its soldiers are gone when that falls. */
  on: string | null
}

export interface CaptureZone {
  id: 'inner-keep'
  area: Polygon
  x: number
  y: number
  z: number
  /** Seconds with `crew` soldiers in it. */
  seconds: number
  crew: number
  /** Bringing the core down wins too. */
  core: { x: number; y: number; z: number; hp: number }
}

/** Where attackers stand to break a front part, and where they come in once it is down. */
export interface AttackPoint {
  part: string
  lane: LaneId | null
  outside: Point
  inside: Point
}

export interface EnemyFortress {
  id: FortressId
  faction: FactionId
  name: string
  blurb: string
  spec: FortressSpec
  gates: readonly Destructible[]
  walls: readonly Destructible[]
  towers: readonly Destructible[]
  /** All three together. */
  parts: readonly Destructible[]
  terraces: readonly Terrace[]
  stairs: readonly Stair[]
  blocks: readonly Block[]
  /** What stands whatever is broken: terrace edges, stair cheeks, buildings, the gatehouses' flanks. */
  solids: readonly FortSolid[]
  turrets: readonly TurretMount[]
  spawns: readonly DefenderSpawn[]
  capture: CaptureZone
  attack: readonly AttackPoint[]
}
