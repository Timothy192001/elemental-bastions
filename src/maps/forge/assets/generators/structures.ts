import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { addTube, boxShell, MeshData, shadeShell } from '../core/mesh.ts';
import type { Rgb } from '../core/mesh.ts';
import { fbm3, hash01, lerp, noise2, smoothstep } from '../core/noise.ts';
import { createRng } from '../core/rng.ts';
import type { Rng } from '../core/rng.ts';
import { weathering } from './rocks.ts';
import type { AssetGenerator, Lod } from './types.ts';

export const pose = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1));

/** Dressed stone block with worn arrises and the odd broken corner. */
export function block(sx: number, sy: number, sz: number, lod: Lod, seed: number, taper = 1): MeshData {
  const small = Math.min(sx, sy, sz);
  const segments = lod === 0 ? 4 : 1;
  const shell = boxShell(sx, sy, sz, segments, lod === 0 ? small * 0.09 : 0);
  const p = shell.positions;
  const chip = [0, 1, 2].map((k) => (hash01(k, 1, 0, seed) < 0.5 ? -1 : 1));
  const chipped = hash01(4, 1, 0, seed) < 0.45;
  for (let i = 0; i < p.length; i += 3) {
    const corner = (p[i] * chip[0]) / sx + (p[i + 1] * chip[1]) / sy + (p[i + 2] * chip[2]) / sz;
    const wear = lod === 0 ? fbm3(p[i] * 3 + seed, p[i + 1] * 3, p[i + 2] * 3, 2, seed) * small * 0.12 : 0;
    const bite = chipped && lod === 0 ? smoothstep(1.0, 1.45, corner) * 0.22 : 0;
    const k = 1 + wear / small - bite;
    const narrow = lerp(taper, 1, p[i + 1] / sy + 0.5);
    p[i] *= k * narrow;
    p[i + 1] *= k;
    p[i + 2] *= k;
  }
  const offset: [number, number] = [hash01(5, 1, 0, seed), hash01(6, 1, 0, seed)];
  return shadeShell(shell, 40, 1.5, offset);
}

export const stoneTone = (i: number, seed: number): Rgb => {
  const t = 0.84 + hash01(i, 2, 0, seed) * 0.3;
  return [t * 1.01, t, t * (0.94 + hash01(i, 3, 0, seed) * 0.08)];
};

/** Round drum with shallow flutes; `slant` shears its top into a break. */
export function drum(radius: number, height: number, lod: Lod, seed: number, slant: number, fluted: boolean): MeshData {
  const sides = [40, 14, 8][lod];
  const rows = lod === 0 ? [0, 0.04, 0.35, 0.65, 0.96, 1] : [0, 1];
  const shell = { positions: [] as number[], indices: [] as number[] };
  for (const t of rows) {
    const rim = lod === 0 && (t === 0 || t === 1) ? 0.965 : 1;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const flute = lod === 0 && fluted ? -0.05 * Math.abs(Math.sin(a * 10)) ** 0.6 : 0;
      const wear = noise2(Math.cos(a) * 2 + t * 2, Math.sin(a) * 2, seed) * 0.05;
      const r = radius * (rim + flute + wear);
      const jag = lod === 0 ? noise2(Math.cos(a) * 2.5, Math.sin(a) * 2.5, seed + 1) * slant * 0.7 : 0;
      shell.positions.push(Math.cos(a) * r, t * height + (t > 0.5 ? (Math.cos(a) * slant + jag) * (t - 0.5) * 2 : 0), Math.sin(a) * r);
    }
  }
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let s = 0; s < sides; s++) {
      const a = r * sides + s;
      const b = r * sides + ((s + 1) % sides);
      shell.indices.push(a, a + sides, b + sides, a, b + sides, b);
    }
  }
  for (const [ring, y, flip] of [[0, 0, true], [rows.length - 1, height, false]] as const) {
    const c = shell.positions.length / 3;
    shell.positions.push(0, y - (flip ? 0 : slant * 0.25), 0);
    for (let s = 0; s < sides; s++) {
      const a = ring * sides + s;
      const b = ring * sides + ((s + 1) % sides);
      if (flip) shell.indices.push(c, a, b);
      else shell.indices.push(c, b, a);
    }
  }
  return shadeShell(shell, 42, 1.5, [hash01(1, 0, 0, seed), hash01(2, 0, 0, seed)]);
}

/** Broken fluted column on a square plinth, about 4 m tall. */
export const pillar: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  out.append(block(1.5, 0.9, 1.5, lod, seed), pose(0, -0.15, 0), stoneTone(0, seed));
  out.append(block(1.24, 0.22, 1.24, lod, seed + 1), pose(0, 0.41, 0, 0, rng.jitter(0.03)), stoneTone(1, seed));
  let y = 0.52;
  const drums = 4;
  for (let i = 0; i < drums; i++) {
    const h = rng.range(0.75, 0.95);
    const last = i === drums - 1;
    const r = 0.46 - i * 0.012;
    const m = pose(rng.jitter(0.025), y, rng.jitter(0.025), 0, rng.range(0, 6), rng.jitter(0.012));
    out.append(drum(r, h, lod, seed + 10 + i, last ? 0.2 : 0, true), m, stoneTone(2 + i, seed));
    y += h - 0.004;
  }
  if (lod < 2) {
    // Fallen pieces round the base.
    out.append(drum(0.44, 0.7, lod, seed + 20, 0.12, true), pose(1.35, 0.36, 0.5, 1.5, rng.range(0, 6), 0.1), stoneTone(9, seed));
    out.append(block(0.5, 0.34, 0.42, lod, seed + 21), pose(-1.05, 0.1, 0.75, 0.3, 1.1, 0.2), stoneTone(10, seed));
  }
  return { masonry: out.shade(weathering(seed, 0.42, 0)) };
};

/** Semicircular stone arch spanning X: 2.6 m clear opening, 5 m tall. */
export const arch: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const inner = 1.3;
  const deep = 0.95;
  const spring = 2.7;
  const courses = lod === 2 ? 1 : 6;
  let tone = 0;
  for (const side of [-1, 1]) {
    const x = side * (inner + 0.45);
    out.append(block(1.25, 0.95, deep + 0.3, lod, seed + tone), pose(x, -0.2, 0), stoneTone(tone++, seed));
    const h = (spring - 0.27) / courses;
    for (let c = 0; c < courses; c++) {
      const y = 0.27 + h * (c + 0.5);
      const w = 0.9 + (c === courses - 1 && lod < 2 ? 0.16 : 0);
      if (lod === 0 && c % 2 === 1) {
        for (const half of [-0.5, 0.5]) {
          out.append(block(w, h * 0.985, deep * 0.49, 0, seed + tone), pose(x + rng.jitter(0.015), y, half * deep * 0.5, 0, rng.jitter(0.012)), stoneTone(tone++, seed));
        }
      } else out.append(block(w, h * 0.985, deep, lod, seed + tone), pose(x + rng.jitter(0.015), y, 0, 0, rng.jitter(0.012)), stoneTone(tone++, seed));
    }
  }
  const stones = lod === 2 ? 7 : 13;
  const ringDepth = 0.72;
  const mid = inner + ringDepth / 2;
  for (let i = 0; i < stones; i++) {
    const a = ((i + 0.5) / stones) * Math.PI;
    const key = i === (stones - 1) / 2;
    const outer = 2 * (inner + ringDepth) * Math.sin(Math.PI / stones / 2);
    const taper = inner / (inner + ringDepth);
    const m = pose(Math.cos(a) * (mid + (key ? 0.05 : 0)), spring + Math.sin(a) * (mid + (key ? 0.05 : 0)), 0, 0, 0, a - Math.PI / 2);
    out.append(block(outer * 1.03, ringDepth + (key ? 0.14 : 0), deep * (key ? 1.08 : 1) + rng.jitter(0.03), lod, seed + 50 + i, taper), m, stoneTone(tone++, seed));
  }
  if (lod < 2) {
    // Remains of the wall that once ran over the arch.
    for (const [x, y, w] of [[-1.95, 3.35, 0.7], [-2.0, 3.85, 0.55], [1.98, 3.35, 0.62], [-1.62, 4.35, 0.5]]) {
      out.append(block(w, 0.48, deep * 0.9, lod, seed + tone), pose(x, y, 0, 0, rng.jitter(0.05), rng.jitter(0.03)), stoneTone(tone++, seed));
    }
  }
  return { masonry: out.shade(weathering(seed, 0.45, 0)) };
};

/** Ruined ashlar wall along X, 5 m long, crumbling down to one side. */
export const ruinWall: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const length = 5;
  const deep = 0.62;
  const course = 0.4;
  let tone = 0;
  const crest = (x: number): number => lerp(2.9, 0.7, smoothstep(-0.45, 0.5, x / length)) + noise2(x * 1.3, 0, seed) * 0.7;
  if (lod === 2) {
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * (length / 5);
      const h = crest(x) + 0.5;
      out.append(block(length / 5, h, deep, 2, seed + i), pose(x, h / 2 - 0.5, 0), stoneTone(i, seed));
    }
  } else {
    for (let row = -1; row < 9; row++) {
      let x = -length / 2 + (row % 2 === 0 ? 0 : -0.3);
      while (x < length / 2) {
        const w = rng.range(0.5, 0.95);
        const cx = x + w / 2;
        x += w;
        const y = (row + 0.5) * course;
        const jx = rng.jitter(0.012);
        const jz = rng.jitter(0.03);
        const turn = rng.jitter(0.02);
        if (y > crest(cx)) continue;
        out.append(block(w * 0.985, course * 0.98, deep, lod, seed + tone), pose(cx + jx, y, jz, 0, turn), stoneTone(tone++, seed));
      }
    }
    for (let i = 0; i < 6; i++) {
      const m = pose(rng.range(0, 2.6), 0.08, (rng.next() < 0.5 ? -1 : 1) * rng.range(0.6, 1.3), rng.jitter(0.5), rng.range(0, 6), rng.jitter(0.5));
      out.append(block(rng.range(0.35, 0.65), 0.34, 0.42, lod, seed + 200 + i), m, stoneTone(tone++, seed));
    }
  }
  return { masonry: out.shade(weathering(seed, 0.48, 0)) };
};

/** Sawn or split board along X with a slight bow. */
function board(length: number, height: number, width: number, lod: Lod, seed: number): MeshData {
  const shell = boxShell(length, height, width, lod === 0 ? 4 : 1, lod === 0 ? Math.min(height, width) * 0.12 : 0);
  const p = shell.positions;
  for (let i = 0; i < p.length; i += 3) {
    const end = Math.abs(p[i]) / (length / 2);
    if (end > 0.9) p[i] += noise2(p[i + 2] * 9, p[i + 1] * 9, seed) * 0.05;
    if (lod === 0) p[i + 1] += noise2(p[i] * 0.8, 0, seed + 1) * height * 0.35;
    p[i + 2] += noise2(p[i] * 0.9, 4, seed + 2) * width * 0.06;
  }
  return shadeShell(shell, 35, 0.9, [hash01(1, 0, 0, seed), hash01(2, 0, 0, seed)]);
}

const woodTone = (rng: Rng): Rgb => {
  const t = rng.range(0.72, 1.12);
  return [t, t * rng.range(0.95, 1), t * rng.range(0.88, 0.98)];
};

/** Round pole between two points. Timber grain runs along U, so swap UVs. */
function pole(out: MeshData, a: Vector3, b: Vector3, r0: number, r1: number, lod: Lod, seed: number, color: Rgb): void {
  const first = out.uvs.length;
  const steps = lod === 0 ? 4 : 1;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const p = a.clone().lerp(b, i / steps);
    if (i > 0 && i < steps) p.y += noise2(i * 0.9, 1, seed) * r0 * 0.4;
    return p;
  });
  addTube(out, path, path.map((_, i) => lerp(r0, r1, i / steps)), {
    sides: [9, 5, 3][lod], uRepeat: 1, vTile: 0.9, capStart: lod < 2, capEnd: lod < 2, color,
    profile: lod === 0 ? (ring, angle) => 1 + noise2(Math.cos(angle) * 1.6 + ring * 0.4, Math.sin(angle) * 1.6, seed) * 0.22 : undefined,
  });
  const shift = hash01(3, 0, 0, seed);
  for (let i = first; i < out.uvs.length; i += 2) [out.uvs[i], out.uvs[i + 1]] = [out.uvs[i + 1] + shift, out.uvs[i]];
}

export const BRIDGE_MODULE = 4;
export const FENCE_MODULE = 3;

/**
 * One 4 m bridge bay along X, deck top at y = 0. Bays butt end to end; see
 * `placeModules` for spanning a gap.
 */
export const bridge: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const L = BRIDGE_MODULE;
  const width = 2.3;
  for (const z of [-0.8, 0, 0.8]) {
    if (lod === 2 && z === 0) continue;
    pole(out, new Vector3(-L / 2, -0.24, z), new Vector3(L / 2, -0.24, z), 0.15, 0.15, lod, seed + z * 10, [0.62, 0.58, 0.54]);
  }
  if (lod === 2) out.append(board(L, 0.09, width, 2, seed), pose(0, -0.045, 0), [0.92, 0.9, 0.86]);
  else {
    const planks = 15;
    for (let i = 0; i < planks; i++) {
      const w = L / planks;
      const len = width + rng.jitter(0.12);
      const m = pose(-L / 2 + (i + 0.5) * w, -0.05 + rng.jitter(0.009), rng.jitter(0.05), rng.jitter(0.008), Math.PI / 2 + rng.jitter(0.02), 0);
      out.append(board(len, 0.08, w * 0.93, lod, seed + i * 7), m, woodTone(rng));
    }
  }
  for (const z of [-1.05, 1.05]) {
    for (const x of [-L / 2 + 0.12, 0]) {
      pole(out, new Vector3(x, -0.42, z), new Vector3(x + rng.jitter(0.03), 1.12, z + rng.jitter(0.03)), 0.075, 0.062, lod, seed + x * 3 + z, woodTone(rng));
    }
    pole(out, new Vector3(-L / 2, 1.02, z), new Vector3(L / 2, 1.02, z), 0.055, 0.055, lod, seed + 90 + z, woodTone(rng));
    if (lod < 2) {
      pole(out, new Vector3(-L / 2, 0.55, z), new Vector3(L / 2, 0.55, z), 0.042, 0.042, lod, seed + 95 + z, woodTone(rng));
      pole(out, new Vector3(-L / 2 + 0.12, 0.05, z), new Vector3(0, 0.98, z), 0.035, 0.035, lod, seed + 99 + z, woodTone(rng));
    }
  }
  return { timber: out };
};

/** One 3 m split-rail fence bay along X, with its post at the start. */
export const fence: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const L = FENCE_MODULE;
  const x0 = -L / 2;
  pole(out, new Vector3(x0, -0.5, 0), new Vector3(x0 + rng.jitter(0.05), 1.28, rng.jitter(0.05)), 0.085, 0.07, lod, seed, woodTone(rng));
  for (const [i, y] of [0.38, 0.74, 1.08].entries()) {
    const z = i % 2 === 0 ? 0.07 : -0.07;
    const a = new Vector3(x0 - 0.16, y + rng.jitter(0.03), z);
    const b = new Vector3(L / 2 + 0.16, y + rng.jitter(0.03), z);
    pole(out, a, b, 0.055, 0.042, lod, seed + 5 + i, woodTone(rng));
  }
  return { timber: out.shade((_x, y) => {
    const s = lerp(0.6, 1, smoothstep(-0.05, 0.3, y));
    return [s, s, s];
  }) };
};
