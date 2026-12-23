// Elemental Bastions' own assets, in the shape of map-forge's generators (seed + LOD in, meshes per material out):
// jointed basalt columns, obsidian, and the dressed stone of the temple and the sanctuary. Everything is worn, chipped
// and broken by the seed; nothing is a bare box or cylinder.
import { Vector3 } from 'three';
import { icosphere, MeshData, shadeShell } from '../core/mesh.ts';
import type { ColorFn, Shell } from '../core/mesh.ts';
import { clamp, fbm3, hash01, lerp, noise3, smoothstep } from '../core/noise.ts';
import { createRng } from '../core/rng.ts';
import { weathering } from './rocks.ts';
import { block, drum, pose, stoneTone } from './structures.ts';
import type { AssetGenerator, Lod } from './types.ts';

const HEX = 0.37; // metres from a column's middle to its corner

/**
 * Cooling-joint basalt: six-sided columns that share their (jittered) corners, so they pack without gaps like the real
 * thing, each with its own height, a tilted broken top and cross joints down its length.
 */
function columns(seed: number, lod: Lod, rings: number, height: (x: number, z: number, n: number) => number, HEX_ = HEX): MeshData {
  const out = new MeshData();
  const wide = Math.sqrt(3) * HEX_;
  const corner = (cx: number, cz: number, k: number): [number, number] => {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const x = cx + Math.cos(a) * HEX_;
    const z = cz + Math.sin(a) * HEX_;
    const ix = Math.round(x * 50);
    const iz = Math.round(z * 50);
    return [x + (hash01(ix, iz, 1, seed) - 0.5) * HEX_ * 0.55, z + (hash01(ix, iz, 2, seed) - 0.5) * HEX_ * 0.55];
  };
  let n = 0;
  for (let q = -rings; q <= rings; q++) {
    for (let r = Math.max(-rings, -q - rings); r <= Math.min(rings, -q + rings); r++) {
      n++;
      const cx = (q + r / 2) * wide;
      const cz = r * HEX_ * 1.5;
      const h = height(cx, cz, n);
      if (h <= 0.12) continue;
      const tiltX = (hash01(n, 3, 0, seed) - 0.5) * 0.5;
      const tiltZ = (hash01(n, 4, 0, seed) - 0.5) * 0.5;
      const ringsY: { y: number; k: number; top: boolean }[] = [{ y: -1.6, k: 1, top: false }];
      if (lod < 2) {
        // cross joints: a shallow worn groove every metre or so, never at the same height as the neighbour's
        let y = 0.25 + hash01(n, 5, 0, seed) * 0.8;
        while (y < h - 0.45) {
          if (lod === 0) ringsY.push({ y: y - 0.05, k: 1, top: false }, { y, k: 0.955, top: false }, { y: y + 0.05, k: 0.995, top: false });
          else ringsY.push({ y, k: 0.985, top: false });
          y += 0.6 + hash01(n, Math.round(y * 10), 6, seed) * 0.95;
        }
      }
      if (lod === 0) ringsY.push({ y: h - 0.07, k: 0.995, top: true });
      ringsY.push({ y: h, k: lod === 0 ? 0.93 : 0.97, top: true });
      const shell: Shell = { positions: [], indices: [] };
      for (const ring of ringsY) {
        for (let k = 0; k < 6; k++) {
          const [x, z] = corner(cx, cz, k);
          const px = cx + (x - cx) * ring.k * 0.985;
          const pz = cz + (z - cz) * ring.k * 0.985;
          const chip = lod === 0 && ring.top ? hash01(n, k, 7, seed) * 0.12 : 0;
          shell.positions.push(px, ring.y + (ring.top ? (px - cx) * tiltX + (pz - cz) * tiltZ - chip : 0), pz);
        }
      }
      for (let i = 0; i + 1 < ringsY.length; i++) {
        for (let k = 0; k < 6; k++) {
          const a = i * 6 + k;
          const b = i * 6 + ((k + 1) % 6);
          shell.indices.push(a, a + 6, b + 6, a, b + 6, b);
        }
      }
      const c = shell.positions.length / 3;
      shell.positions.push(cx, h + 0.03, cz);
      const last = (ringsY.length - 1) * 6;
      for (let k = 0; k < 6; k++) shell.indices.push(c, last + ((k + 1) % 6), last + k);
      const tone = 0.78 + hash01(n, 8, 0, seed) * 0.5;
      out.append(shadeShell(shell, 28, 1.5, [hash01(n, 9, 0, seed), hash01(n, 10, 0, seed)]), pose(0, 0, 0), [tone, tone * 0.99, tone * 0.98]);
    }
  }
  return out;
}

/** Dark at the foot, paler dusty tops and arrises, a little rust where water sits. */
const ashen = (seed: number): ColorFn => (x, y, z, _nx, ny) => {
  const foot = lerp(0.5, 1, smoothstep(-0.2, 0.9, y));
  const dust = smoothstep(0.55, 0.95, ny) * (0.55 + 0.6 * clamp(noise3(x * 1.4, y, z * 1.4, seed) + 0.5, 0, 1));
  const rust = clamp(fbm3(x * 0.7, y * 0.35, z * 0.7, 3, seed + 5) * 1.6, 0, 0.5);
  const k = foot * (1 + dust * 0.9);
  return [k * (1 + rust * 0.35), k * (1 - rust * 0.05), k * (1 - rust * 0.3)];
};

/** A stand of standing columns, up to 7 m tall. */
export const basaltCluster: AssetGenerator = (seed, lod) => {
  const lean = hash01(1, 1, 0, seed) * Math.PI * 2;
  // far off: fewer, thicker columns of the same outline
  return { basalt: columns(seed, lod, lod === 2 ? 2 : 3, (x, z, n) => {
    const d = Math.hypot(x, z);
    const side = (x * Math.cos(lean) + z * Math.sin(lean)) * 0.85;
    const h = 5.6 - d * 1.5 + side + (hash01(n, 2, 0, seed) - 0.5) * 1.7;
    return d > 1.6 && hash01(n, 12, 0, seed) < 0.2 ? 0 : clamp(h, 0.45, 7.6);
  }, lod === 2 ? HEX * 1.4 : HEX).shade(ashen(seed)) };
};

/** Columns broken off low: cover, steps and stumps. */
export const basaltStubs: AssetGenerator = (seed, lod) => ({
  basalt: columns(seed, lod, lod === 2 ? 1 : 3, (x, z, n) => {
    const d = Math.hypot(x, z);
    return hash01(n, 12, 0, seed) < d * 0.2 ? 0 : clamp(1.15 - d * 0.42 + (hash01(n, 2, 0, seed) - 0.5) * 0.9, 0, 1.6);
  }, lod === 2 ? HEX * 2 : HEX).shade(ashen(seed)),
});

/** Conchoidal volcanic glass: long shards cut by flat planes, mirror-bright on the cuts. */
export const obsidianShard: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const count = [6, 5, 3][lod];
  for (let i = 0; i < 6; i++) {
    const big = i === 0;
    const angle = rng.range(0, Math.PI * 2);
    const reach = big ? 0 : rng.range(0.35, 0.95);
    const size = new Vector3(rng.range(0.3, 0.46), big ? rng.range(1.5, 2.1) : rng.range(0.5, 1.15), rng.range(0.24, 0.4));
    const leanX = rng.jitter(big ? 0.18 : 0.5);
    const leanZ = rng.jitter(big ? 0.18 : 0.5);
    const planes = Array.from({ length: 13 }, () => {
      const y = rng.range(-0.75, 0.9);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - y * y);
      return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, d: rng.range(0.5, 0.86) };
    });
    if (i >= count) continue;
    const shell = icosphere([8, 4, 1][lod]);
    const p = shell.positions;
    for (let v = 0; v < p.length; v += 3) {
      let radius = 1.05;
      for (const c of planes) {
        const facing = p[v] * c.x + p[v + 1] * c.y + p[v + 2] * c.z;
        if (facing > 0.04) radius = Math.min(radius, c.d / facing);
      }
      const point = p[v + 1] > 0 ? 1 - p[v + 1] * 0.45 : 1;
      p[v] *= radius * size.x * point;
      p[v + 1] *= radius * size.y;
      p[v + 2] *= radius * size.z * point;
    }
    out.append(shadeShell(shell, 16, 1.1, [i * 0.31, i * 0.17]), pose(Math.cos(angle) * reach, size.y * 0.62, Math.sin(angle) * reach, leanX, angle, leanZ));
  }
  return { obsidian: out.shade((_x, y) => {
    const s = lerp(0.55, 1.1, smoothstep(0, 0.6, y));
    return [s, s, s];
  }) };
};

const HEIGHT = 5.2; // to the top of a column's capital

function column(out: MeshData, seed: number, lod: Lod, x: number, height: number, broken: boolean): void {
  const rng = createRng(seed);
  out.append(block(1.5, 0.7, 1.5, lod, seed), pose(x, -0.12, 0), stoneTone(0, seed));
  out.append(block(1.26, 0.2, 1.26, lod, seed + 1), pose(x, 0.32, 0, 0, rng.jitter(0.02)), stoneTone(1, seed));
  const top = broken ? height * rng.range(0.35, 0.7) : height - 0.62;
  let y = 0.42;
  const drums = Math.max(1, Math.round((top - y) / 0.95));
  const h = (top - y) / drums;
  for (let i = 0; i < drums; i++) {
    const r = 0.48 - 0.07 * (y / height) ** 1.4;
    const m = pose(x + rng.jitter(0.012), y, rng.jitter(0.012), 0, rng.range(0, 6), 0);
    out.append(drum(r, h, lod, seed + 10 + i, broken && i === drums - 1 ? 0.22 : 0, true), m, stoneTone(2 + i, seed));
    y += h - 0.003;
  }
  if (broken) return;
  out.append(drum(0.5, 0.2, lod, seed + 30, 0, false), pose(x, y, 0), stoneTone(20, seed));
  out.append(block(1.02, 0.17, 1.02, lod, seed + 31), pose(x, y + 0.28, 0), stoneTone(21, seed));
  out.append(block(1.22, 0.2, 1.22, lod, seed + 32), pose(x, y + 0.46, 0), stoneTone(22, seed));
}

/** One whole fluted column with base and capital, 5.2 m. */
export const templeColumn: AssetGenerator = (seed, lod) => {
  const out = new MeshData();
  column(out, seed, lod, 0, HEIGHT, false);
  return { masonry: out.shade(weathering(seed, 0.34, 0)) };
};

/** Two columns under an architrave, 5 m along X; the second variant has lost a column's top and half its beam. */
export const templeBay: AssetGenerator = (seed, lod, variant = 0) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const ruined = variant === 1;
  column(out, seed + 100, lod, -2.05, HEIGHT, false);
  column(out, seed + 200, lod, 2.05, HEIGHT, ruined);
  let tone = 40;
  const beam = (x: number, w: number): void => {
    out.append(block(w, 0.6, 0.92, lod, seed + tone), pose(x, HEIGHT + 0.24, 0, 0, rng.jitter(0.012)), stoneTone(tone++, seed));
    if (lod < 2) out.append(block(w * 1.01, 0.12, 1.08, lod, seed + tone), pose(x, HEIGHT + 0.6, 0), stoneTone(tone++, seed));
    out.append(block(w * 1.01, 0.34, 1.0, lod, seed + tone), pose(x, HEIGHT + 0.82, 0, 0, rng.jitter(0.01)), stoneTone(tone++, seed));
  };
  if (ruined) {
    beam(-1.72, 1.9);
    if (lod < 2) {
      // the fallen half of the beam and drums at its foot
      out.append(block(1.7, 0.6, 0.9, lod, seed + 90), pose(0.9, 0.22, 1.15, 0.12, 0.5, 0.09), stoneTone(90, seed));
      out.append(drum(0.43, 0.8, lod, seed + 91, 0.1, true), pose(2.75, 0.36, 0.95, Math.PI / 2, 0.8, 0), stoneTone(91, seed));
    }
  } else {
    beam(-1.32, 2.62);
    beam(1.32, 2.62);
  }
  return { masonry: out.shade(weathering(seed, ruined ? 0.46 : 0.36, 0)) };
};

/** A carved standing stone: chamfered slab, a sunk panel with chiselled bands, a stepped foot. 3.6 m. */
export const stele: AssetGenerator = (seed, lod) => {
  const out = new MeshData();
  out.append(block(1.5, 0.6, 1.05, lod, seed), pose(0, -0.08, 0), stoneTone(0, seed));
  out.append(block(1.24, 0.24, 0.82, lod, seed + 1), pose(0, 0.33, 0), stoneTone(1, seed));
  const nx = [16, 7, 2][lod];
  const ny = [46, 18, 3][lod];
  const w = 0.98;
  const h = 3.1;
  const d = 0.42;
  const shell: Shell = { positions: [], indices: [] };
  // both broad faces as grids pushed in by the carving, joined round the edge
  const carve = (u: number, v: number): number => {
    if (lod === 2) return 0;
    const x = Math.abs(u - 0.5) * 2;
    const inPanel = smoothstep(0.78, 0.72, x) * smoothstep(0.07, 0.1, v) * smoothstep(0.93, 0.9, v);
    const disc = Math.hypot((u - 0.5) * w, (v - 0.77) * h);
    const ring = smoothstep(0.31, 0.28, disc) * smoothstep(0.17, 0.2, disc) + smoothstep(0.09, 0.06, disc);
    const band = v < 0.6 ? smoothstep(0.25, 0.42, Math.abs(((v * 9 + Math.sin(u * 9.4) * 0.16) % 1) - 0.5)) : 0;
    return inPanel * (0.055 - ring * 0.05 - band * 0.034);
  };
  const face = (side: number): void => {
    const base = shell.positions.length / 3;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const v = j / ny;
        const narrow = 1 - 0.14 * v - 0.35 * smoothstep(0.9, 1, v) * Math.abs(u - 0.5) * 2;
        const edge = Math.min(u, 1 - u, v + 0.2, 1 - v) < 0.001 ? 0.045 : 0;
        const wear = lod === 0 ? fbm3(u * 5, v * 14, side, 3, seed) * 0.022 : 0;
        const crown = 0.16 * (1 - (Math.abs(u - 0.5) * 2) ** 2) * smoothstep(0.86, 1, v);
        shell.positions.push(side * (u - 0.5) * w * narrow, 0.42 + v * h + crown, side * ((d / 2) * (1 - 0.18 * v) - edge - carve(u, v) + wear));
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        const b = a + nx + 1;
        shell.indices.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  };
  face(1);
  face(-1);
  const N = (nx + 1) * (ny + 1);
  for (let j = 0; j < ny; j++) {
    // right edge of the front meets the left edge of the back, and the other way round
    const fr = j * (nx + 1) + nx;
    const bl = N + j * (nx + 1);
    shell.indices.push(fr, bl, bl + nx + 1, fr, bl + nx + 1, fr + nx + 1);
    const fl = j * (nx + 1);
    const br = N + j * (nx + 1) + nx;
    shell.indices.push(br, fl, fl + nx + 1, br, fl + nx + 1, br + nx + 1);
  }
  for (let i = 0; i < nx; i++) {
    const f = ny * (nx + 1) + i;
    const b = N + ny * (nx + 1) + (nx - i);
    shell.indices.push(f, f + 1, b - 1, f, b - 1, b);
  }
  out.append(shadeShell(shell, 36, 1.5, [hash01(1, 0, 0, seed), hash01(2, 0, 0, seed)]), pose(0, 0, 0, 0, 0, (hash01(5, 0, 0, seed) - 0.5) * 0.05), stoneTone(3, seed));
  return { masonry: out.shade(weathering(seed, 0.4, 0)) };
};

/** A weathered garden lantern: post, table, fire box with openings, curved cap. 2 m. */
export const stoneLantern: AssetGenerator = (seed, lod) => {
  const out = new MeshData();
  out.append(block(0.82, 0.34, 0.82, lod, seed), pose(0, 0.02, 0), stoneTone(0, seed));
  out.append(drum(0.17, 0.82, lod, seed + 1, 0, false), pose(0, 0.18, 0), stoneTone(1, seed));
  out.append(block(0.62, 0.15, 0.62, lod, seed + 2), pose(0, 1.06, 0), stoneTone(2, seed));
  if (lod === 2) out.append(block(0.4, 0.36, 0.4, lod, seed + 3), pose(0, 1.31, 0), stoneTone(3, seed));
  else for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.append(block(0.11, 0.36, 0.11, lod, seed + 3 + sx + sz), pose(sx * 0.17, 1.31, sz * 0.17), stoneTone(3, seed));
  // the cap: a square roof whose eaves lift at the corners
  const n = [8, 4, 1][lod];
  const shell: Shell = { positions: [], indices: [] };
  for (let ring = 0; ring <= 3; ring++) {
    const k = [0.52, 0.5, 0.24, 0.09][ring];
    const y = [1.5, 1.6, 1.78, 1.9][ring];
    for (let s = 0; s < 4 * n; s++) {
      const side = Math.floor(s / n);
      const t = (s % n) / n;
      const [ax, az] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][side];
      const [bx, bz] = [[1, -1], [1, 1], [-1, 1], [-1, -1]][side];
      const lift = ring < 2 ? Math.abs(t - 0.5) ** 2 * 0.32 : 0;
      shell.positions.push(lerp(ax, bx, t) * k, y + lift, lerp(az, bz, t) * k);
    }
  }
  const m = 4 * n;
  for (let r = 0; r < 3; r++) {
    for (let s = 0; s < m; s++) {
      const a = r * m + s;
      const b = r * m + ((s + 1) % m);
      shell.indices.push(a, a + m, b + m, a, b + m, b);
    }
  }
  const low = shell.positions.length / 3;
  shell.positions.push(0, 1.52, 0, 0, 1.92, 0);
  for (let s = 0; s < m; s++) shell.indices.push(low, s, (s + 1) % m, low + 1, 3 * m + ((s + 1) % m), 3 * m + s);
  out.append(shadeShell(shell, 40, 1.5), pose(0, 0, 0), stoneTone(5, seed));
  out.append(drum(0.085, 0.2, lod, seed + 9, 0, false), pose(0, 1.88, 0), stoneTone(6, seed));
  return { masonry: out.shade(weathering(seed, 0.5, 0)) };
};

/** Two metres of kerb: three dressed blocks, one sunk or missing. Lies along X, 0.2 m proud of the ground. */
export const curb: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  let x = -1;
  for (let i = 0; i < 3; i++) {
    const w = i === 2 ? 1 - x : rng.range(0.58, 0.74);
    const m = pose(x + w / 2, 0.02 - rng.next() * 0.05, rng.jitter(0.025), rng.jitter(0.02), rng.jitter(0.02), rng.jitter(0.02));
    out.append(block(w * 0.985, 0.42, 0.5, lod, seed + i), m, stoneTone(i, seed));
    x += w;
  }
  return { masonry: out.shade(weathering(seed, 0.42, 0, 0.12)) };
};
