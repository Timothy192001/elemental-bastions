// The Map Forge bundle format, version 1. Plain data only: no three.js types, so tools and servers can use it too.
//
// Conventions: metres, Y up, right-handed (three.js). Angles for the sun are degrees, angles for objects are radians.
// Yaw 0 faces +Z and a positive yaw turns towards +X, so forward = (sin yaw, 0, cos yaw) and `object.rotation.y = yaw`.

export const BUNDLE_FORMAT = 'map-forge/bundle'
export const BUNDLE_VERSION = 1
export const MANIFEST_FILE = 'map-manifest.json'
export const SCENE_FILE = 'scene.glb'

export type Vec3 = [x: number, y: number, z: number]

/** sRGB colour as `#rrggbb`. */
export type HexColor = string

export interface RectBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Where characters may go. */
export type ArenaBounds = ({ shape: 'rect' } & RectBounds) | { shape: 'circle'; x: number; z: number; radius: number }

export interface MapBounds {
  /** The whole drawn ground; the heightmap covers exactly this. */
  world: RectBounds
  /** The playable part of it. */
  arena: ArenaBounds
}

/**
 * Ground heights on a regular grid, row by row from (minX, minZ), x fastest. Heights are unsigned 16-bit little-endian
 * steps between `minHeight` and `maxHeight`, base64 encoded. Each cell is two flat triangles split from
 * (x, z + 1) to (x + 1, z), the split three.js PlaneGeometry uses.
 */
export interface HeightmapData extends RectBounds {
  columns: number
  rows: number
  minHeight: number
  maxHeight: number
  encoding: 'uint16-base64'
  data: string
}

export type SpawnKind = 'player' | 'enemy' | 'objective' | 'pickup' | 'custom'

export interface SpawnPoint {
  id: string
  kind: SpawnKind
  /** On the ground. */
  position: Vec3
  yaw: number
  team?: string
  /** Free space around it (m). */
  radius?: number
  tags?: string[]
}

export type ColliderKind = 'cover' | 'obstacle' | 'wall' | 'boundary'

interface ColliderBase {
  id: string
  kind: ColliderKind
  /** Centre of the collider's base. */
  position: Vec3
  height: number
  tags?: string[]
}

export interface CylinderCollider extends ColliderBase {
  shape: 'cylinder'
  radius: number
}

export interface BoxCollider extends ColliderBase {
  shape: 'box'
  /** Half sizes along the box's own x and z, before `yaw`. */
  halfX: number
  halfZ: number
  yaw: number
}

export type MapCollider = CylinderCollider | BoxCollider

export type FogSettings =
  | { type: 'linear'; color: HexColor; near: number; far: number }
  | { type: 'exp2'; color: HexColor; density: number }

export type ToneMappingName = 'aces' | 'agx' | 'neutral' | 'linear' | 'none'

export interface EnvironmentPreset {
  id: string
  name: string
  sun: {
    /** Degrees above the horizon. */
    elevation: number
    /** Compass direction the light comes from, in degrees: 0 = +Z, 90 = +X. */
    azimuth: number
    color: HexColor
    intensity: number
    castShadow: boolean
  }
  hemisphere: { sky: HexColor; ground: HexColor; intensity: number }
  /** Strength of the reflections and soft light made from the sky. */
  environmentIntensity: number
  toneMapping: ToneMappingName
  exposure: number
  fog: FogSettings | null
  sky: {
    horizon: HexColor
    middle: HexColor
    zenith: HexColor
    /** Colour of the glow around the sun. */
    glow: HexColor
    /** Below the horizon. */
    ground: HexColor
    cloudLit: HexColor
    cloudShade: HexColor
    /** 0 (clear) to 1 (overcast). */
    cloudCover: number
    /** Mist along the horizon, 0 to 1. */
    haze: number
  }
}

export interface BiomeMetadata {
  id: string
  name: string
  /** Surface names for footsteps, effects and so on, most common first. */
  surfaces?: string[]
  /** Anything else the game may want (weather, ambience, seed and so on). */
  properties?: Record<string, string | number | boolean>
}

export interface MapManifest {
  format: typeof BUNDLE_FORMAT
  version: number
  id: string
  name: string
  description?: string
  generator: string
  bounds: MapBounds
  heightmap: HeightmapData
  spawns: SpawnPoint[]
  colliders: MapCollider[]
  environment: EnvironmentPreset
  biome: BiomeMetadata
  assets: {
    /** The GLB, relative to the manifest. */
    scene: string
    sceneBytes: number
  }
}

/** What the exporter writes on glTF nodes (`extras.mapForge`), since glTF itself has no shadow flags or roles. */
export interface NodeExtras {
  role?: 'terrain' | 'props'
  castShadow?: boolean
  receiveShadow?: boolean
}
