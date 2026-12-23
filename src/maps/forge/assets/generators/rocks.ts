import { Matrix4, Quaternion, Vector3 } from 'three';
import { icosphere, MeshData, shadeShell } from '../core/mesh.ts';
import type { ColorFn, Rgb, Shell } from '../core/mesh.ts';
import { clamp, fbm3, hash01, lerp, noise2, noise3, smoothstep } from '../core/noise.ts';
import { createRng } from '../core/rng.ts';
import type { AssetGenerator } from './types.ts';

const MOSS: Rgb = [0.52, 0.72, 0.2];

/** Moss settles on upward faces; the base darkens where it meets the ground. */
export function weathering(seed: number, moss: number, groundY: number, contact = 0.35): ColorFn {
  return (x, y, z, _nx, ny) => {
    const patch = fbm3(x * 1.3, y * 1.3, z * 1.3, 4, seed) * 1.1;
    const cover = smoothstep(0.42, 0.66, ny * 0.62 + patch + moss - 0.5) * Math.min(1, moss * 1.6);
    const tone = 1 + noise3(x * 0.6, y * 0.6, z * 0.6, seed + 9) * 0.22;
    const shade = tone * lerp(0.55, 1, smoothstep(groundY - 0.05, groundY + contact, y));
    return [lerp(1, MOSS[0], cover) * shade, lerp(1, MOSS[1], cover) * shade, lerp(1, MOSS[2], cover) * shade];
  };
}

/**
 * A rock is a ball cut by random planes, then roughened. The cuts give real
 * fracture facets and a crisp outline that plain noise on a sphere never has.
 */
function fracturedRock(seed: number, detail: number, size: Vector3, roughness: number): Shell {
  const rng = createRng(seed);
  const planes = Array.from({ length: 15 }, () => {
    const y = rng.range(-1, 1);
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(1 - y * y);
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, d: rng.range(0.62, 0.95) };
  });
  const shell = icosphere(detail);
  const p = shell.positions;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
    let radius = 1.02;
    for (const plane of planes) {
      const facing = x * plane.x + y * plane.y + z * plane.z;
      if (facing <= 0.05) continue;
      const hit = plane.d / facing;
      // Smooth minimum: a narrow worn bevel instead of a knife edge.
      const h = clamp(0.5 + (radius - hit) / 0.09, 0, 1);
      radius = lerp(radius, hit, h) - 0.0225 * h * (1 - h);
    }
    radius += fbm3(x * 2.2, y * 2.2, z * 2.2, 3, seed) * roughness;
    radius -= Math.max(0, 0.1 - Math.abs(noise3(x * 1.7, y * 1.7, z * 1.7, seed + 3))) * roughness * 3;
    p[i] = x * radius * size.x;
    p[i + 1] = y * radius * size.y;
    p[i + 2] = z * radius * size.z;
  }
  return shell;
}

/** Weathered boulder, about 2 m across, seated 0.3 m into the ground. */
export const boulder: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const size = new Vector3(rng.range(1, 1.3), rng.range(0.72, 0.95), rng.range(0.8, 1.05));
  const shell = fracturedRock(seed, [11, 4, 1][lod], size, 0.2);
  for (let i = 1; i < shell.positions.length; i += 3) {
    shell.positions[i] = Math.max(shell.positions[i] + size.y * 0.62, -0.35);
  }
  return { rock: shadeShell(shell, lod === 0 ? 38 : 50, 1.6).shade(weathering(seed, 0.55, 0)) };
};

/** Scree patch: a dozen or so sharp stones merged into one instance. */
export const rubble: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const count = [16, 9, 5][lod];
  const matrix = new Matrix4();
  const turn = new Quaternion();
  for (let i = 0; i < 16; i++) {
    const reach = Math.pow(rng.next(), 0.7) * 0.95;
    const angle = rng.range(0, Math.PI * 2);
    const radius = lerp(0.24, 0.06, Math.pow(i / 15, 0.6)) * rng.range(0.8, 1.2);
    const size = new Vector3(rng.range(0.9, 1.4), rng.range(0.5, 0.8), rng.range(0.8, 1.1)).multiplyScalar(radius);
    const yaw = rng.range(0, Math.PI * 2);
    if (i >= count) continue;
    const stone = shadeShell(fracturedRock(seed + i * 31, [i < 5 ? 3 : 1, 1, 0][lod], size, 0.12), 32, 0.9, [i * 0.37, i * 0.21]);
    turn.setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    matrix.compose(new Vector3(Math.cos(angle) * reach, size.y * 0.35, Math.sin(angle) * reach), turn, new Vector3(1, 1, 1));
    const tone = 0.85 + hash01(i, 0, 0, seed) * 0.35;
    out.append(stone, matrix, [tone, tone, tone]);
  }
  return { rock: out.shade((_x, y) => {
    const s = lerp(0.5, 1, smoothstep(-0.02, 0.1, y));
    return [s, s, s];
  }) };
};

const CLIFF = { width: 9, height: 7.2, depth: 4.4, skirt: 3.2 };

/** Evenly spaced points round a superellipse (a rounded rectangle). */
function footprint(columns: number): { x: number; z: number; nx: number; nz: number; s: number }[] {
  const steps = 720;
  const e = 2 / 3.6;
  const raw = Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** e * (CLIFF.width / 2), Math.sign(s) * Math.abs(s) ** e * (CLIFF.depth / 2)];
  });
  const lengths = [0];
  for (let i = 1; i <= steps; i++) lengths.push(lengths[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = lengths[steps];
  const at = (s: number): number[] => {
    const wrapped = ((s % total) + total) % total;
    let i = 1;
    while (lengths[i] < wrapped) i++;
    const t = (wrapped - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    return [lerp(raw[i - 1][0], raw[i][0], t), lerp(raw[i - 1][1], raw[i][1], t)];
  };
  return Array.from({ length: columns }, (_, c) => {
    const s = (c / columns) * total;
    const [x, z] = at(s);
    const [ax, az] = at(s - 0.25);
    const [bx, bz] = at(s + 0.25);
    const len = Math.hypot(bx - ax, bz - az);
    return { x, z, nx: (bz - az) / len, nz: -(bx - ax) / len, s };
  });
}

/**
 * Bedded cliff outcrop facing +Z, 9 m wide and 7 m tall. Beds have their own
 * thickness and setback, vertical joints split them into blocks, and soft
 * seams between beds are undercut. A 3 m skirt reaches below the origin so the
 * downhill side stays buried on steep ground.
 */
export const cliff: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const beds: { y0: number; y1: number; inset: number; hard: number }[] = [];
  for (let y = -CLIFF.skirt; y < CLIFF.height - 0.2;) {
    const thickness = Math.min(rng.next() < 0.45 ? rng.range(0.2, 0.5) : rng.range(0.8, 2.1), CLIFF.height - y);
    beds.push({ y0: y, y1: y + thickness, inset: rng.range(-0.2, 0.26), hard: rng.next() });
    y += thickness;
  }
  const columns = footprint([68, 28, 16][lod]);
  const joints = [2.1, 3.3, 1.55].map((spacing) => ({ spacing, shift: rng.range(0, 9) }));
  const rows: { y: number; bed: number; recess: number }[] = [];
  beds.forEach((b, i) => {
    const bevel = Math.min(0.07, (b.y1 - b.y0) * 0.2);
    if (lod === 2) {
      if (i % 2 === 0) rows.push({ y: b.y0, bed: i, recess: 0 });
      return;
    }
    if (lod === 0) rows.push({ y: b.y0 + 0.01, bed: i, recess: 0.05 + b.hard * b.hard * 0.2 });
    rows.push({ y: b.y0 + bevel, bed: i, recess: 0.02 });
    if (lod === 0) {
      const cuts = Math.floor((b.y1 - b.y0) / 0.95);
      for (let c = 1; c <= cuts; c++) rows.push({ y: lerp(b.y0 + bevel, b.y1 - bevel, c / (cuts + 1)), bed: i, recess: 0 });
    }
    rows.push({ y: b.y1 - bevel, bed: i, recess: 0 });
    if (lod === 0 && b.y1 - b.y0 > 0.4) rows.push({ y: b.y1, bed: i, recess: 0.05 });
  });
  const top = beds.length - 1;
  if (lod === 2) rows.push({ y: beds[top].y1, bed: top, recess: 0 });

  // The skyline steps down bed by bed. Cutting the beds, not bending them,
  // keeps the strata straight and the outline angular.
  const crest = (x: number, z: number): number => {
    const wanted = CLIFF.height * (0.84 + noise2(x * 0.3, z * 0.22, seed + 4) * 0.42 + noise2(x * 0.9, z * 0.6, seed + 5) * 0.12);
    let best = beds[0].y1;
    for (const b of beds) if (Math.abs(b.y1 - wanted) < Math.abs(best - wanted)) best = b.y1;
    return Math.max(best, CLIFF.height * 0.35);
  };
  const roughTop = (x: number, z: number): number => fbm3(x * 0.9, 0, z * 0.9, 3, seed + 11) * 0.35;
  // Dip the bedding a few degrees; perfectly level strata read as masonry.
  const dip = rng.range(0.03, 0.09) * (rng.next() < 0.5 ? -1 : 1);
  const place = (x: number, y: number, z: number): [number, number, number] => {
    const top = crest(x, z);
    return [x, (y >= top ? top + roughTop(x, z) : y) + x * dip + noise2(x * 0.5, y, seed + 13) * 0.08, z];
  };
  const shell: Shell = { positions: [], indices: [] };
  for (const row of rows) {
    const bed = beds[row.bed];
    const joint = joints[row.bed % joints.length];
    const batter = smoothstep(0, CLIFF.height, row.y) * 0.75;
    for (const c of columns) {
      const warp = noise2(c.s * 0.7, row.y * 0.25, seed + 6) * 0.35;
      const cell = (c.s + warp + joint.shift) / joint.spacing;
      const block = Math.floor(cell);
      const edge = Math.min(cell - block, 1 - (cell - block)) * joint.spacing;
      const crack = lod === 2 ? 0 : (1 - smoothstep(0.0, 0.2, edge)) * 0.2;
      // Master joints run through every bed and give the face its tall blocks.
      const master = (c.s + noise2(row.y * 0.5, 3, seed + 14) * 0.5 + joints[0].shift) / 2.9;
      const pier = Math.floor(master);
      const pierEdge = Math.min(master - pier, 1 - (master - pier)) * 2.9;
      const cleft = lod === 2 ? 0 : (1 - smoothstep(0.0, 0.3, pierEdge)) * 0.45;
      const push = (hash01(block, row.bed, 0, seed) - 0.5) * 0.5 + (hash01(pier, Math.floor(row.bed / 4), 1, seed) - 0.5) * 1.0;
      const buttress = noise2(c.s * 0.22, row.y * 0.08, seed + 7) * 1.1;
      const rough = fbm3(c.x * 1.4, row.y * 1.4, c.z * 1.4, 3, seed + 8) * (lod === 0 ? 0.26 : 0.14);
      const out = buttress + push + rough - bed.inset - crack - cleft - row.recess - batter;
      shell.positions.push(...place(c.x + c.nx * out, row.y, c.z + c.nz * out));
    }
  }
  const n = columns.length;
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c < n; c++) {
      const a = r * n + c;
      const b = r * n + ((c + 1) % n);
      shell.indices.push(a, a + n, b + n, a, b + n, b);
    }
  }
  // Close the top with shrinking rings that dome slightly.
  let ring = (rows.length - 1) * n;
  const caps = [3, 2, 1][lod];
  for (let k = 1; k <= caps; k++) {
    const shrink = 1 - k / (caps + 1);
    const start = shell.positions.length / 3;
    for (let c = 0; c < n; c++) {
      const o = ((rows.length - 1) * n + c) * 3;
      const [x, z] = [shell.positions[o] * shrink, shell.positions[o + 2] * shrink];
      const y = crest(x, z) + roughTop(x, z) + x * dip + 0.05 * k;
      shell.positions.push(x, y, z);
    }
    for (let c = 0; c < n; c++) {
      const d = (c + 1) % n;
      shell.indices.push(ring + c, start + c, start + d, ring + c, start + d, ring + d);
    }
    ring = start;
  }
  const center = shell.positions.length / 3;
  shell.positions.push(0, crest(0, 0) + roughTop(0, 0) + 0.05 * caps, 0);
  for (let c = 0; c < n; c++) shell.indices.push(ring + c, center, ring + ((c + 1) % n));

  const weather = weathering(seed, 0.4, -CLIFF.skirt);
  const mesh = shadeShell(shell, lod === 0 ? 34 : 45, 2.8).shade((x, y, z, nx, ny, nz) => {
    const w = weather(x, y, z, nx, ny, nz);
    // Undersides of ledges sit in shadow; beds differ slightly in tone.
    const under = lerp(0.55, 1, smoothstep(-0.8, -0.05, ny));
    const band = 1 + noise2(y * 1.6, 0.5, seed + 12) * 0.2;
    return [w[0] * under * band, w[1] * under * band, w[2] * under * band];
  });
  return { cliff: mesh };
};

