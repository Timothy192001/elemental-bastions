/**
 * Static facts about every asset. No three.js import, so scatter code and
 * validators can use this in a worker without pulling in geometry.
 */
export type AssetId =
  | 'cliff' | 'boulder' | 'rubble'
  | 'pine' | 'oak' | 'snag' | 'fallen-log'
  | 'ruin-pillar' | 'ruin-arch' | 'ruin-wall'
  | 'bridge' | 'fence'
  | 'grass'
  // Elemental Bastions' arena kit (generators/arena-kit.ts); map-forge itself has none of these yet
  | ArenaKitId;

export type ArenaKitId =
  | 'basalt-cluster' | 'basalt-stubs' | 'obsidian-shard'
  | 'temple-column' | 'temple-bay' | 'stele' | 'stone-lantern' | 'curb';

export interface AssetSpec {
  label: string;
  /** Distinct meshes generated from different seeds. */
  variants: number;
  /** Metres at scale 1. Solid assets keep others out of this radius. */
  footprint: number;
  solid: boolean;
  /** Detail assets thin out on slower devices; structure never does. */
  role: 'structure' | 'detail';
  /** Metres where LOD 1 starts, LOD 2 starts, and drawing stops. */
  lodDistances: readonly [number, number, number];
  castShadow: boolean;
  /** Higher survives longer when the draw-call budget is tight. */
  priority: number;
  /**
   * For assets that hang down a slope: how far the mesh reaches below its
   * origin, and its half width and front reach, in metres at scale 1.
   */
  skirt?: { depth: number; halfWidth: number; front: number };
}

const spec = (
  label: string, variants: number, footprint: number, solid: boolean, role: AssetSpec['role'],
  lodDistances: AssetSpec['lodDistances'], castShadow: boolean, priority: number,
): AssetSpec => ({ label, variants, footprint, solid, role, lodDistances, castShadow, priority });

export const ASSET_CATALOG: Readonly<Record<AssetId, AssetSpec>> = {
  cliff: {
    ...spec('Layered cliff face', 3, 2.9, true, 'structure', [55, 160, 900], true, 10),
    skirt: { depth: 3.2, halfWidth: 4.8, front: 3.4 },
  },
  boulder: spec('Mossy boulder', 3, 1, true, 'structure', [28, 80, 420], true, 8),
  rubble: spec('Ground rubble', 2, 0.9, false, 'detail', [14, 32, 90], false, 2),
  pine: spec('Pine', 3, 0.6, true, 'structure', [38, 110, 800], true, 10),
  oak: spec('Oak', 3, 0.8, true, 'structure', [42, 120, 800], true, 9),
  snag: spec('Standing deadwood', 2, 0.5, true, 'structure', [32, 90, 420], true, 5),
  'fallen-log': spec('Fallen log', 2, 1.6, true, 'structure', [24, 70, 260], true, 4),
  'ruin-pillar': spec('Ruined pillar', 2, 1.2, true, 'structure', [32, 90, 520], true, 7),
  'ruin-arch': spec('Ruined arch', 2, 2.4, true, 'structure', [36, 110, 640], true, 7),
  'ruin-wall': spec('Ruined wall', 2, 2.6, true, 'structure', [36, 110, 560], true, 7),
  bridge: spec('Wooden bridge bay', 2, 2, true, 'structure', [28, 80, 520], true, 9),
  fence: spec('Split-rail fence bay', 2, 1.5, true, 'structure', [22, 60, 260], true, 6),
  grass: spec('Grass tuft', 3, 0.5, false, 'detail', [11, 28, 85], false, 3),
  'basalt-cluster': spec('Basalt column cluster', 3, 2.2, true, 'structure', [24, 62, 700], true, 10),
  'basalt-stubs': spec('Broken basalt columns', 3, 1.7, true, 'structure', [20, 55, 420], true, 8),
  'obsidian-shard': spec('Obsidian shards', 2, 1.1, true, 'structure', [16, 48, 360], true, 7),
  'temple-column': spec('Temple column', 1, 0.95, true, 'structure', [32, 85, 520], true, 9),
  'temple-bay': spec('Temple colonnade bay', 2, 3, true, 'structure', [36, 95, 600], true, 9),
  stele: spec('Carved standing stone', 2, 0.9, true, 'structure', [28, 75, 420], true, 8),
  'stone-lantern': spec('Stone lantern', 1, 0.6, true, 'structure', [22, 55, 260], true, 5),
  curb: spec('Kerb stones', 2, 1, false, 'structure', [22, 60, 260], false, 6),
};

export const ASSET_IDS = Object.keys(ASSET_CATALOG) as AssetId[];

export const isAssetId = (value: unknown): value is AssetId =>
  typeof value === 'string' && Object.hasOwn(ASSET_CATALOG, value);
