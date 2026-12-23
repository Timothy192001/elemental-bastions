import { Group, Mesh } from 'three';
import { ASSET_CATALOG, isAssetId } from '../catalog.ts';
import type { AssetId } from '../catalog.ts';
import { seedFrom } from '../core/rng.ts';
import { MaterialLibrary } from '../materials/library.ts';
import type { MaterialId, MaterialScans } from '../materials/library.ts';
import { basaltCluster, basaltStubs, curb, obsidianShard, stele, stoneLantern, templeBay, templeColumn } from './arena-kit.ts';
import { grass } from './grass.ts';
import { boulder, cliff, rubble } from './rocks.ts';
import { arch, bridge, fence, pillar, ruinWall } from './structures.ts';
import { fallenLog, oak, pine, snag } from './trees.ts';
import type { AssetGenerator, AssetLod, AssetPart, Lod } from './types.ts';

export const GENERATORS: Readonly<Record<AssetId, AssetGenerator>> = {
  cliff, boulder, rubble, pine, oak, snag, 'fallen-log': fallenLog,
  'ruin-pillar': pillar, 'ruin-arch': arch, 'ruin-wall': ruinWall, bridge, fence, grass,
  'basalt-cluster': basaltCluster, 'basalt-stubs': basaltStubs, 'obsidian-shard': obsidianShard,
  'temple-column': templeColumn, 'temple-bay': templeBay, stele, 'stone-lantern': stoneLantern, curb,
};

export interface AssetLibraryOptions {
  /** Changes every asset's shape. Same seed, same meshes. */
  seed?: number | string;
  /** Power of two, default 512. */
  textureSize?: number;
  /** Scanned maps to use in place of generated ones. */
  scans?: MaterialScans;
}

/** Lazily builds and caches geometry and materials for the whole catalog. */
export class AssetLibrary {
  readonly materials: MaterialLibrary;
  private readonly seed: number | string;
  private readonly cache = new Map<string, AssetLod>();

  constructor(options: AssetLibraryOptions = {}) {
    this.seed = options.seed ?? 1;
    this.materials = new MaterialLibrary(options.textureSize ?? 512, options.scans);
  }

  get(asset: AssetId, variant: number, lod: Lod): AssetLod {
    if (!isAssetId(asset)) throw new Error(`Unknown asset "${String(asset)}"`);
    const v = variant % ASSET_CATALOG[asset].variants;
    const key = `${asset}/${v}/${lod}`;
    let built = this.cache.get(key);
    if (!built) {
      const parts: AssetPart[] = Object.entries(GENERATORS[asset](seedFrom(this.seed, asset, v) % 100000, lod, v)).map(([material, mesh]) => {
        const geometry = mesh.toGeometry();
        geometry.name = key;
        return { material: material as MaterialId, geometry, triangles: mesh.triangleCount };
      });
      built = { parts, triangles: parts.reduce((sum, p) => sum + p.triangles, 0) };
      this.cache.set(key, built);
    }
    return built;
  }

  /** One ordinary, non-instanced object: for hand placement or glTF export. */
  createObject(asset: AssetId, variant = 0, lod: Lod = 0): Group {
    const group = new Group();
    group.name = asset;
    for (const part of this.get(asset, variant, lod).parts) {
      const mesh = new Mesh(part.geometry, this.materials.get(part.material));
      mesh.name = `${asset}/${part.material}`;
      mesh.castShadow = ASSET_CATALOG[asset].castShadow;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  dispose(): void {
    for (const lod of this.cache.values()) for (const part of lod.parts) part.geometry.dispose();
    this.cache.clear();
    this.materials.dispose();
  }
}
