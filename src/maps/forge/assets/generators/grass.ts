import { Vector3 } from 'three';
import { MeshData } from '../core/mesh.ts';
import type { Rgb } from '../core/mesh.ts';
import { lerp } from '../core/noise.ts';
import { createRng } from '../core/rng.ts';
import type { AssetGenerator } from './types.ts';

/**
 * Grass tuft of real blade geometry, about 1.4 m across. No alpha cutout, so
 * edges stay sharp and phones avoid the overdraw that billboard grass costs.
 */
export const grass: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const total = 62;
  const shown = [62, 24, 9][lod];
  const widen = [1, 1.7, 3][lod];
  const rows = [3, 2, 1][lod];
  for (let b = 0; b < total; b++) {
    const angle = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * 0.7;
    const height = rng.range(0.24, 0.56) * (1 - r * 0.4);
    const lean = rng.range(0.08, 0.34) * (0.6 + r);
    const heading = angle + rng.jitter(0.9);
    const facing = heading + Math.PI / 2 + rng.jitter(0.6);
    const width = rng.range(0.017, 0.03) * widen;
    const dry = rng.next() < 0.16;
    const tone = rng.range(0.8, 1.15);
    if (b >= shown) continue;
    const root = new Vector3(Math.cos(angle) * r, -0.04, Math.sin(angle) * r);
    const side = new Vector3(Math.cos(facing), 0, Math.sin(facing));
    const bend = new Vector3(Math.cos(heading), 0, Math.sin(heading));
    const n = new Vector3(0, 1, 0).addScaledVector(bend, 0.35).normalize();
    const tip: Rgb = dry ? [0.42, 0.34, 0.15] : [0.2, 0.26, 0.075];
    const base: Rgb = [0.035, 0.05, 0.018];
    let previous = -1;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const w = width * (1 - t * t * 0.96);
      const y = height * (t - lean * 0.6 * t * t);
      const reach = height * lean * 2 * t * t;
      const color = [0, 1, 2].map((k) => lerp(base[k], tip[k], Math.pow(t, 0.8)) * tone) as unknown as Rgb;
      const cx = root.x + bend.x * reach;
      const cz = root.z + bend.z * reach;
      if (i === rows) {
        const apex = out.vertex(cx, root.y + y, cz, n.x, n.y, n.z, 0.5, t, color);
        out.triangle(previous, previous + 1, apex);
        break;
      }
      const row = out.vertex(cx - side.x * w, root.y + y, cz - side.z * w, n.x, n.y, n.z, 0.05, t, color);
      out.vertex(cx + side.x * w, root.y + y, cz + side.z * w, n.x, n.y, n.z, 0.95, t, color);
      if (previous >= 0) {
        out.triangle(previous, previous + 1, row + 1);
        out.triangle(previous, row + 1, row);
      }
      previous = row;
    }
  }
  return { grass: out };
};
