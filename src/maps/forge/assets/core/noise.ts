/** Seeded gradient and cellular noise. The 2D variants can tile, for textures. */

export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;
export const saturate = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = saturate((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const wrap = (i: number, period: number): number =>
  period > 0 ? ((i % period) + period) % period : i;

export function hashInt(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Uniform [0, 1) value for an integer lattice point. */
export const hash01 = (x: number, y: number, z: number, seed: number): number =>
  hashInt(x, y, z, seed) / 4294967296;

function grad2(h: number, x: number, y: number): number {
  switch (h & 7) {
    case 0: return x + y;
    case 1: return x - y;
    case 2: return -x + y;
    case 3: return -x - y;
    case 4: return x * 1.414;
    case 5: return -x * 1.414;
    case 6: return y * 1.414;
    default: return -y * 1.414;
  }
}

/** Gradient noise in about [-1, 1]. Pass integer periods to make it tile. */
export function noise2(x: number, y: number, seed = 0, periodX = 0, periodY = periodX): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const x0 = wrap(ix, periodX);
  const x1 = wrap(ix + 1, periodX);
  const y0 = wrap(iy, periodY);
  const y1 = wrap(iy + 1, periodY);
  const u = fade(fx);
  const a = lerp(grad2(hashInt(x0, y0, 0, seed), fx, fy), grad2(hashInt(x1, y0, 0, seed), fx - 1, fy), u);
  const b = lerp(grad2(hashInt(x0, y1, 0, seed), fx, fy - 1), grad2(hashInt(x1, y1, 0, seed), fx - 1, fy - 1), u);
  return lerp(a, b, fade(fy));
}

function grad3(h: number, x: number, y: number, z: number): number {
  const k = h & 15;
  const u = k < 8 ? x : y;
  const v = k < 4 ? y : k === 12 || k === 14 ? x : z;
  return ((k & 1) === 0 ? u : -u) + ((k & 2) === 0 ? v : -v);
}

export function noise3(x: number, y: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fy);
  const corner = (dx: number, dy: number, dz: number): number =>
    grad3(hashInt(ix + dx, iy + dy, iz + dz, seed), fx - dx, fy - dy, fz - dz);
  const a = lerp(lerp(corner(0, 0, 0), corner(1, 0, 0), u), lerp(corner(0, 1, 0), corner(1, 1, 0), u), v);
  const b = lerp(lerp(corner(0, 0, 1), corner(1, 0, 1), u), lerp(corner(0, 1, 1), corner(1, 1, 1), u), v);
  return lerp(a, b, fade(fz));
}

export function fbm2(x: number, y: number, octaves: number, seed = 0, periodX = 0, periodY = periodX): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * f, y * f, seed + i * 101, periodX * f, periodY * f);
    amp *= 0.5;
    f *= 2;
  }
  return sum;
}

export function fbm3(x: number, y: number, z: number, octaves: number, seed = 0): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * f, y * f, z * f, seed + i * 101);
    amp *= 0.5;
    f *= 2;
  }
  return sum;
}

/** Cellular noise: distances to the nearest two feature points. */
export function worley2(x: number, y: number, seed: number, period = 0): { f1: number; f2: number; id: number } {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = wrap(ix + dx, period);
      const cy = wrap(iy + dy, period);
      const px = ix + dx + hash01(cx, cy, 1, seed) - x;
      const py = iy + dy + hash01(cx, cy, 2, seed) - y;
      const d = Math.sqrt(px * px + py * py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash01(cx, cy, 3, seed);
      } else if (d < f2) f2 = d;
    }
  }
  return { f1, f2, id };
}
