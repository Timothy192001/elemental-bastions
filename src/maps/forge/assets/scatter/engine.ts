import { Color, Quaternion, Vector3 } from 'three';
import { ASSET_CATALOG } from '../catalog.ts';
import { clamp, fbm2, lerp, smoothstep } from '../core/noise.ts';
import { createRng, seedFrom } from '../core/rng.ts';
import { poissonDisc } from './poisson.ts';
import { CircleIndex } from './spatial.ts';
import { measureHeightRange, normalAt, slopeToDegrees } from './terrain.ts';
import type {
  Bounds, ClusterRule, Range, ScatterInstance, ScatterLayer, ScatterPack, SlopeUnit, TerrainSample, TerrainSampler,
} from './types.ts';

export interface ScatterOptions {
  sampler: TerrainSampler;
  bounds: Bounds;
  packs: readonly ScatterPack[];
  seed?: number | string;
  /** World height of the water surface. Omit for dry maps. */
  waterLevel?: number;
  slopeUnit?: SlopeUnit;
  /** World heights that normalized elevation maps from. Measured if omitted. */
  heightRange?: Range;
  /** Multiplier for detail assets (grass, rubble). See `QUALITY`. */
  detailDensity?: number;
  /** Per-layer cap for layers without their own `maxCount`. Default 120000. */
  maxPerLayer?: number;
  /** Already occupied circles, such as roads, buildings or placed bridges. */
  blocked?: readonly { x: number; z: number; radius: number }[];
}

export interface LayerReport {
  layer: string;
  candidates: number;
  placed: number;
  /** Instances dropped, evenly at random, to respect the cap. */
  capped: number;
}

export interface ScatterResult {
  instances: ScatterInstance[];
  layers: LayerReport[];
  heightRange: [number, number];
}

const UP = new Vector3(0, 1, 0);

/** 1 inside a band, 0 outside, easing near both ends. Limits are hard. */
export function bandWeight(value: number, [min, max]: Range, falloff: number): number {
  if (value < min || value > max) return 0;
  const edge = (max - min) * falloff;
  if (edge <= 0) return 1;
  return smoothstep(0, 1, (value - min) / edge) * smoothstep(0, 1, (max - value) / edge);
}

/** Clump mask, 0..1: domain-warped noise so clumps have ragged edges. */
export function clusterWeight(x: number, z: number, rule: ClusterRule, seed: number): number {
  const u = x / rule.size;
  const v = z / rule.size;
  const warp = fbm2(u * 2.1, v * 2.1, 2, seed + 7) * 0.7;
  const n = fbm2(u + warp, v - warp, 3, seed) * 1.6 + 0.5;
  const cut = 1 - rule.coverage;
  // Stretch so coverage 0 and 1 reach the ends of the noise range.
  const threshold = lerp(-0.15, 1.15, cut);
  return lerp(1, smoothstep(threshold - 0.09, threshold + 0.09, n), rule.strength);
}

/** Like `bandWeight`, but a band that reaches 0 or 90 degrees has no fade there. */
function slopeWeight(slope: number, [min, max]: Range, falloff: number): number {
  if (slope < min || slope > max) return 0;
  const edge = Math.max(1e-6, (max - min) * falloff);
  return (min <= 0 ? 1 : smoothstep(0, edge, slope - min)) * (max >= 90 ? 1 : smoothstep(0, edge, max - slope));
}

/**
 * Scatter packs over a terrain. Pure and deterministic: the same options give
 * the same instances, and each layer has its own random stream, so tuning one
 * layer does not reshuffle the candidates of another.
 */
export function scatter(options: ScatterOptions): ScatterResult {
  const { sampler, bounds, packs, waterLevel, slopeUnit = 'degrees' } = options;
  const seed = options.seed ?? 1;
  const detailDensity = clamp(options.detailDensity ?? 1, 0, 1);
  const maxPerLayer = options.maxPerLayer ?? 120000;
  if (!(bounds.maxX > bounds.minX) || !(bounds.maxZ > bounds.minZ)) throw new RangeError('scatter: bounds are empty');

  const range = options.heightRange ?? measureHeightRange(sampler, bounds);
  const floor = waterLevel ?? range[0];
  const relief = Math.max(1e-6, range[1] - floor);
  const instances: ScatterInstance[] = [];
  const layers: LayerReport[] = [];
  const solids = new CircleIndex();
  for (const b of options.blocked ?? []) solids.insert(b.x, b.z, b.radius);
  const area = (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);

  for (const pack of packs) {
    const placedBy = new Map<string, CircleIndex>();
    for (const layer of pack.layers) {
      const asset = ASSET_CATALOG[layer.asset];
      const density = layer.density * (asset.role === 'detail' ? detailDensity : 1);
      const cap = Math.max(1, Math.round((layer.maxCount ?? maxPerLayer) * (asset.role === 'detail' ? detailDensity : 1)));
      const rng = createRng(seedFrom(seed, pack.id, layer.id));
      const own = new CircleIndex();
      placedBy.set(layer.id, own);
      const report: LayerReport = { layer: `${pack.id}/${layer.id}`, candidates: 0, placed: 0, capped: 0 };
      layers.push(report);
      if (density <= 0) continue;

      // Huge maps with tiny spacing would create millions of candidates only
      // to hit the cap, so widen the spacing until they are a sane multiple.
      const spacing = Math.max(layer.spacing, Math.sqrt((0.7 * area) / (cap * 4)));
      const points = poissonDisc(bounds, spacing, rng);
      report.candidates = points.length / 2;
      const clusterSeed = layer.cluster ? seedFrom(seed, pack.id, layer.cluster.key ?? layer.id) % 1000003 : 0;
      const biomes = layer.biomes ?? pack.biomes;
      const anyBiome = biomes.includes('*');
      // Kept apart from `solids` until the cap is applied, so instances that
      // get dropped do not leave invisible gaps for later layers.
      const siblings = new CircleIndex();
      const accepted: { x: number; z: number; sample: TerrainSample; scale: number; radius: number; rank: number }[] = [];

      for (let i = 0; i < points.length; i += 2) {
        const x = points[i];
        const z = points[i + 1];
        // Draw before any rejection, so rules never shift the random stream.
        const roll = rng.next();
        const size = rng.next();
        const rank = rng.next();
        if (roll >= density) continue;
        const sample = sampler(x, z);
        if (!anyBiome && !biomes.includes(sample.biome)) continue;
        const falloff = layer.falloff ?? 0.15;
        let weight = slopeWeight(slopeToDegrees(sample.slope, slopeUnit), layer.slope, falloff);
        if (weight <= 0) continue;
        const elevation = pack.elevationUnit === 'meters' ? sample.height : (sample.height - floor) / relief;
        weight *= bandWeight(elevation, layer.elevation, falloff);
        if (layer.cluster) weight *= clusterWeight(x, z, layer.cluster, clusterSeed);
        if (roll >= density * weight) continue;
        if (waterLevel !== undefined && !clearOfWater(sampler, x, z, sample.height, waterLevel, layer)) continue;
        const scale = lerp(layer.scale?.[0] ?? 1, layer.scale?.[1] ?? 1, size * size * 0.6 + size * 0.4);
        const radius = asset.footprint * scale;
        // Plants may tuck against a rock; solid things need full clearance.
        if (solids.touches(x, z, asset.solid ? radius : -Math.min(0.15, radius))) continue;
        if (asset.solid && siblings.touches(x, z, radius)) continue;
        if (layer.near && !layer.near.layers.some((id) => placedBy.get(id)?.touches(x, z, layer.near!.distance))) continue;
        if (layer.avoid && layer.avoid.layers.some((id) => placedBy.get(id)?.touches(x, z, layer.avoid!.distance))) continue;
        accepted.push({ x, z, sample, scale, radius, rank });
        if (asset.solid) siblings.insert(x, z, radius);
      }

      let kept = accepted;
      if (accepted.length > cap) {
        const limit = accepted.map((a) => a.rank).sort((a, b) => a - b)[cap];
        kept = accepted.filter((a) => a.rank < limit);
        report.capped = accepted.length - kept.length;
      }
      for (const a of kept) {
        own.insert(a.x, a.z, a.radius);
        if (asset.solid) solids.insert(a.x, a.z, a.radius);
        instances.push(orient(sampler, layer, report.layer, a, createRng(seedFrom(seed, report.layer, a.rank))));
      }
      report.placed = kept.length;
    }
  }
  return { instances, layers, heightRange: [range[0], range[1]] };
}

function clearOfWater(sampler: TerrainSampler, x: number, z: number, height: number, water: number, layer: ScatterLayer): boolean {
  if (height < water + (layer.water?.height ?? 0)) return false;
  const distance = layer.water?.distance ?? 0;
  if (distance <= 0) return true;
  // Two rings, so a narrow stream inside the radius is still noticed.
  for (const [reach, count] of [[distance, 12], [distance * 0.5, 6]] as const) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      if (sampler(x + Math.cos(a) * reach, z + Math.sin(a) * reach).height < water) return false;
    }
  }
  return true;
}

function orient(
  sampler: TerrainSampler, layer: ScatterLayer, name: string,
  at: { x: number; z: number; sample: TerrainSample; scale: number; radius: number },
  rng: ReturnType<typeof createRng>,
): ScatterInstance {
  const { x, z, sample, scale } = at;
  const asset = ASSET_CATALOG[layer.asset];
  const align = layer.align ?? 0;
  const normal = sample.normal ?? normalAt((a, b) => sampler(a, b).height, x, z);
  let yaw = rng.range(0, Math.PI * 2);
  if (layer.faceDownhill && Math.hypot(normal[0], normal[2]) > 1e-4) yaw = Math.atan2(normal[0], normal[2]) + rng.jitter(0.22);

  const q = new Quaternion().slerp(new Quaternion().setFromUnitVectors(UP, new Vector3(...normal)), align);
  if (layer.tilt) {
    const a = rng.range(0, Math.PI * 2);
    q.multiply(new Quaternion().setFromAxisAngle(new Vector3(Math.cos(a), 0, Math.sin(a)), (rng.next() * layer.tilt * Math.PI) / 180));
  }
  q.multiply(new Quaternion().setFromAxisAngle(UP, yaw));

  // Upright solid assets rest on the lowest ground under them, so nothing
  // hovers. Downhill-facing cliffs have a buried skirt for this instead.
  let y = sample.height;
  if (asset.solid && align < 1 && !layer.faceDownhill) {
    let lowest = y;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      lowest = Math.min(lowest, sampler(x + Math.cos(a) * at.radius * 0.8, z + Math.sin(a) * at.radius * 0.8).height);
    }
    y = lerp(lowest, y, align);
  }
  y -= (layer.sink ?? 0) * scale;
  if (asset.skirt && align < 1) {
    // Drop until the skirt is buried along the whole front, even where the
    // slope steepens below the anchor point.
    const { depth, halfWidth, front } = asset.skirt;
    for (const across of [-1, -0.5, 0, 0.5, 1]) {
      for (const out of [0.5, 1]) {
        const p = new Vector3(across * halfWidth, 0, out * front).multiplyScalar(scale).applyQuaternion(q);
        y = Math.min(y, sampler(x + p.x, z + p.z).height + (depth * 0.9 - 0.2) * scale);
      }
    }
  }

  const color = new Color(1, 1, 1);
  if (layer.tint) color.set(layer.tint[0]).lerp(new Color(layer.tint[1]), rng.next());
  const shade = 1 + rng.jitter(0.08);
  return {
    asset: layer.asset, variant: rng.int(asset.variants), layer: name, x, y, z,
    qx: q.x, qy: q.y, qz: q.z, qw: q.w,
    sx: scale, sy: scale * rng.range(0.93, 1.07), sz: scale,
    r: color.r * shade, g: color.g * shade, b: color.b * shade,
  };
}
