import type { Bounds, SlopeUnit, TerrainSampler } from './types.ts';

export function slopeToDegrees(slope: number, unit: SlopeUnit): number {
  switch (unit) {
    case 'degrees': return slope;
    case 'radians': return (slope * 180) / Math.PI;
    case 'gradient': return (Math.atan(slope) * 180) / Math.PI;
    case 'one-minus-up': return (Math.acos(Math.min(1, Math.max(-1, 1 - slope))) * 180) / Math.PI;
  }
}

/** Upward unit normal from central differences of any height function. */
export function normalAt(height: (x: number, z: number) => number, x: number, z: number, step = 0.5): [number, number, number] {
  const nx = (height(x - step, z) - height(x + step, z)) / (2 * step);
  const nz = (height(x, z - step) - height(x, z + step)) / (2 * step);
  const len = Math.sqrt(nx * nx + nz * nz + 1);
  return [nx / len, 1 / len, nz / len];
}

/** Wrap a bare height function into a full sampler, slope in degrees. */
export function samplerFromHeight(
  height: (x: number, z: number) => number,
  biome: string | ((x: number, z: number, height: number, slope: number) => string) = 'default',
  step = 0.5,
): TerrainSampler {
  return (x, z) => {
    const h = height(x, z);
    const normal = normalAt(height, x, z, step);
    const slope = (Math.acos(normal[1]) * 180) / Math.PI;
    return { height: h, slope, normal, biome: typeof biome === 'string' ? biome : biome(x, z, h, slope) };
  };
}

/** Lowest and highest ground on a coarse grid. */
export function measureHeightRange(sampler: TerrainSampler, bounds: Bounds, steps = 64): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let j = 0; j <= steps; j++) {
    for (let i = 0; i <= steps; i++) {
      const { height } = sampler(
        bounds.minX + ((bounds.maxX - bounds.minX) * i) / steps,
        bounds.minZ + ((bounds.maxZ - bounds.minZ) * j) / steps,
      );
      if (height < min) min = height;
      if (height > max) max = height;
    }
  }
  return [min, max];
}
