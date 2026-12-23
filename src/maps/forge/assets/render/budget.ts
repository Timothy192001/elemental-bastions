import { ASSET_CATALOG } from '../catalog.ts';
import type { AssetId } from '../catalog.ts';
import { LODS } from '../generators/types.ts';
import type { Lod } from '../generators/types.ts';

export type QualityTier = 'mobile' | 'balanced' | 'high';

export interface QualitySettings {
  /** Hard ceiling on draw calls from one ScatterField, shadow pass included. */
  maxDrawCalls: number;
  /** Target for triangles in the main pass; LOD distances shrink to meet it. */
  maxTriangles: number;
  textureSize: number;
  /** Multiplier on every LOD and cull distance. */
  distanceScale: number;
  /** Pass to `scatter` as `detailDensity`. */
  detailDensity: number;
  /** Highest LOD that casts shadows, or -1 for none. */
  shadowLod: -1 | Lod;
  /** Casters this close stay drawn behind the camera, so shadows do not pop. */
  shadowRadius: number;
}

export const QUALITY: Readonly<Record<QualityTier, QualitySettings>> = {
  mobile: { maxDrawCalls: 60, maxTriangles: 250_000, textureSize: 256, distanceScale: 0.6, detailDensity: 0.45, shadowLod: 0, shadowRadius: 18 },
  balanced: { maxDrawCalls: 110, maxTriangles: 700_000, textureSize: 512, distanceScale: 0.85, detailDensity: 0.75, shadowLod: 1, shadowRadius: 35 },
  high: { maxDrawCalls: 180, maxTriangles: 1_800_000, textureSize: 1024, distanceScale: 1.2, detailDensity: 1, shadowLod: 1, shadowRadius: 60 },
};

/** Best guess from the device. Let users override it. */
export function detectQuality(): QualityTier {
  if (typeof navigator === 'undefined') return 'balanced';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = nav.maxTouchPoints > 1 && Math.min(globalThis.screen?.width ?? 0, globalThis.screen?.height ?? 0) < 900;
  if (touch || (nav.deviceMemory ?? 8) <= 4) return 'mobile';
  return (nav.hardwareConcurrency ?? 8) >= 8 && (nav.deviceMemory ?? 8) >= 8 ? 'high' : 'balanced';
}

/** Materials per asset at each LOD; each one is a separate draw call. */
export type PartCounter = (asset: AssetId, lod: Lod) => number;

export interface AssetPlan {
  asset: AssetId;
  /** Distinct meshes per LOD. 0 means that LOD is not built at all. */
  variants: [number, number, number];
  /** Highest LOD that casts shadows, or -1. */
  shadowLod: -1 | Lod;
}

export interface BatchPlan {
  assets: AssetPlan[];
  /** Worst case: every batch visible, shadows included. */
  drawCalls: number;
  /** What was given up to fit, in order. Empty when nothing was. */
  reductions: string[];
}

/**
 * Decide up front which batches may exist, so the worst case can never exceed
 * the budget whatever the camera sees. Cuts the least visible things first.
 */
export function planBatches(used: readonly AssetId[], settings: Pick<QualitySettings, 'maxDrawCalls' | 'shadowLod'>, partsOf: PartCounter): BatchPlan {
  const byPriority = [...new Set(used)].sort((a, b) => ASSET_CATALOG[a].priority - ASSET_CATALOG[b].priority || a.localeCompare(b));
  let assets: AssetPlan[] = byPriority.map((asset) => {
    const v = ASSET_CATALOG[asset].variants;
    return { asset, variants: [v, v, v], shadowLod: ASSET_CATALOG[asset].castShadow ? settings.shadowLod : -1 };
  });
  const cost = (): number => assets.reduce((sum, p) => sum + LODS.reduce<number>((s, lod) =>
    s + p.variants[lod] * partsOf(p.asset, lod) * (lod <= p.shadowLod ? 2 : 1), 0), 0);
  const reductions: string[] = [];
  const fits = (): boolean => cost() <= settings.maxDrawCalls;
  const reduce = (label: string, apply: (p: AssetPlan) => boolean): void => {
    for (const p of assets) {
      if (fits()) return;
      if (apply(p)) reductions.push(`${p.asset}: ${label}`);
    }
  };
  const lower = (lod: Lod, to: number) => (p: AssetPlan): boolean => {
    if (p.variants[lod] <= to) return false;
    p.variants[lod] = to;
    return true;
  };
  reduce('one far mesh', lower(2, 1));
  reduce('one mid mesh', lower(1, 1));
  reduce('no mid-range shadows', (p) => p.shadowLod > 0 && ((p.shadowLod = 0), true));
  reduce('two near meshes', lower(0, 2));
  reduce('one near mesh', lower(0, 1));
  reduce('no shadows', (p) => p.shadowLod >= 0 && ((p.shadowLod = -1), true));
  reduce('no mid LOD', lower(1, 0));
  while (!fits() && assets.length > 0) {
    reductions.push(`${assets[0].asset}: not drawn`);
    assets = assets.slice(1);
  }
  return { assets, drawCalls: cost(), reductions };
}

export type LodDistances = readonly [number, number, number];

/** LOD for a distance, or -1 when culled. `previous` adds 8% hysteresis. */
export function pickLod(distance: number, distances: LodDistances, previous = -1): Lod | -1 {
  for (const lod of LODS) {
    // Leaving the current LOD outward takes a little extra distance.
    const limit = distances[lod] * (previous === lod ? 1.08 : 1);
    if (distance < limit) return lod;
  }
  return -1;
}
