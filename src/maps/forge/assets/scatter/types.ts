import type { AssetId } from '../catalog.ts';

/**
 * The only contract with the terrain. Any function of this shape works.
 * `slope` is in degrees from horizontal by default; see `slopeUnit`.
 */
export type TerrainSampler = (x: number, z: number) => TerrainSample;

export interface TerrainSample {
  height: number;
  slope: number;
  biome: string;
  /** Optional unit normal. Estimated from nearby heights when absent. */
  normal?: readonly [number, number, number];
}

export type SlopeUnit = 'degrees' | 'radians' | 'gradient' | 'one-minus-up';

export interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export type Range = readonly [number, number];

export interface ClusterRule {
  /** Metres from one clump to the next. */
  size: number;
  /** Rough fraction of ground that clumps cover, 0..1. */
  coverage: number;
  /** 0 = even spread, 1 = nothing at all between clumps. */
  strength: number;
  /** Layers with the same key share one pattern, so they clump together. */
  key?: string;
}

export interface ProximityRule {
  /** Ids of layers earlier in the same pack. */
  layers: readonly string[];
  /** Metres from the edge of those instances. */
  distance: number;
}

export interface ScatterLayer {
  id: string;
  asset: AssetId;
  /** Minimum metres between instances of this layer (Poisson-disc radius). */
  spacing: number;
  /** Chance of keeping each Poisson point, 0..1. */
  density: number;
  /** Hard limits in degrees. */
  slope: Range;
  /** Hard limits, in the pack's `elevationUnit`. */
  elevation: Range;
  /** Fraction of each band used to fade in and out. Default 0.15. */
  falloff?: number;
  /** Restrict to these biomes; defaults to the pack's list. */
  biomes?: readonly string[];
  water?: {
    /** Minimum metres above the water surface. */
    height?: number;
    /** Minimum metres to the waterline, horizontally. */
    distance?: number;
  };
  cluster?: ClusterRule;
  /** Only place within reach of these layers, e.g. rubble below cliffs. */
  near?: ProximityRule;
  /** Never place within reach of these layers. */
  avoid?: ProximityRule;
  scale?: Range;
  /** 0 = upright, 1 = fully tilted to the ground normal. */
  align?: number;
  /** Random extra tilt in degrees. */
  tilt?: number;
  /** Metres pushed into the ground at scale 1. */
  sink?: number;
  /** Turn the asset's front (+Z) downhill instead of a random yaw. */
  faceDownhill?: boolean;
  /** Per-instance colour multiplier, picked between two sRGB hex colours. */
  tint?: readonly [string, string];
  maxCount?: number;
}

export interface ScatterPack {
  id: string;
  label: string;
  /** Terrain biome names this pack covers. "*" matches any. */
  biomes: readonly string[];
  /**
   * "normalized": 0 is the water level (or lowest ground), 1 the highest
   * ground, so a pack fits any map. "meters": world height.
   */
  elevationUnit: 'normalized' | 'meters';
  /** Placed in order: later layers avoid the solid assets of earlier ones. */
  layers: readonly ScatterLayer[];
}

/** One placed asset. Plain numbers, so it survives JSON and postMessage. */
export interface ScatterInstance {
  asset: AssetId;
  variant: number;
  /** `packId/layerId`, or a caller-chosen name for hand-placed modules. */
  layer: string;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  sx: number;
  sy: number;
  sz: number;
  /** Linear colour multiplier. */
  r: number;
  g: number;
  b: number;
}
