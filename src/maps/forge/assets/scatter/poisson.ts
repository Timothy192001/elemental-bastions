import type { Rng } from '../core/rng.ts';
import type { Bounds } from './types.ts';

/**
 * Bridson Poisson-disc sampling: random points no closer than `radius`, with no
 * visible grid. Returns flat [x, z, x, z, ...]. Runs in linear time.
 */
export function poissonDisc(bounds: Bounds, radius: number, rng: Rng, attempts = 20): Float64Array {
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  if (!(radius > 0) || !(width > 0) || !(depth > 0)) return new Float64Array(0);
  const cell = radius / Math.SQRT2;
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(depth / cell);
  const grid = new Int32Array(cols * rows).fill(-1);
  const points: number[] = [];
  const active: number[] = [];
  const r2 = radius * radius;

  const add = (x: number, z: number): void => {
    const index = points.length / 2;
    points.push(x, z);
    active.push(index);
    grid[Math.min(rows - 1, Math.floor(z / cell)) * cols + Math.min(cols - 1, Math.floor(x / cell))] = index;
  };
  const free = (x: number, z: number): boolean => {
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let j = Math.max(0, cz - 2); j <= Math.min(rows - 1, cz + 2); j++) {
      for (let i = Math.max(0, cx - 2); i <= Math.min(cols - 1, cx + 2); i++) {
        const k = grid[j * cols + i];
        if (k < 0) continue;
        const dx = points[k * 2] - x;
        const dz = points[k * 2 + 1] - z;
        if (dx * dx + dz * dz < r2) return false;
      }
    }
    return true;
  };

  add(rng.next() * width, rng.next() * depth);
  while (active.length > 0) {
    const slot = rng.int(active.length);
    const k = active[slot];
    let placed = false;
    for (let a = 0; a < attempts; a++) {
      const angle = rng.next() * Math.PI * 2;
      const reach = radius * Math.sqrt(1 + 3 * rng.next()); // uniform over the r..2r ring
      const x = points[k * 2] + Math.cos(angle) * reach;
      const z = points[k * 2 + 1] + Math.sin(angle) * reach;
      if (x < 0 || z < 0 || x >= width || z >= depth || !free(x, z)) continue;
      add(x, z);
      placed = true;
      break;
    }
    if (!placed) {
      active[slot] = active[active.length - 1];
      active.pop();
    }
  }
  const out = new Float64Array(points.length);
  for (let i = 0; i < points.length; i += 2) {
    out[i] = points[i] + bounds.minX;
    out[i + 1] = points[i + 1] + bounds.minZ;
  }
  return out;
}
