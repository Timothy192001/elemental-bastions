import type { BufferGeometry } from 'three';
import type { MeshData } from '../core/mesh.ts';
import type { MaterialId } from '../materials/library.ts';

/** Level of detail: 0 is the full mesh, 2 the far fallback. */
export type Lod = 0 | 1 | 2;
export const LODS: readonly Lod[] = [0, 1, 2];

/** Pre-upload output of a generator, one mesh per material. */
export type MeshParts = Partial<Record<MaterialId, MeshData>>;

export type AssetGenerator = (seed: number, lod: Lod, variant?: number) => MeshParts;

export interface AssetPart {
  material: MaterialId;
  geometry: BufferGeometry;
  triangles: number;
}

export interface AssetLod {
  parts: AssetPart[];
  triangles: number;
}
