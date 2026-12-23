import { clamp, fbm2, hash01, lerp, noise2, saturate, smoothstep, worley2 } from '../core/noise.ts';

/** Raw RGBA8 maps for one PBR surface. No three.js or DOM dependency. */
export interface SurfaceMaps {
  size: number;
  /** sRGB colour, alpha in A. */
  albedo: Uint8Array;
  /** Tangent-space normal in glTF convention: rows run +V, green points to -V. */
  normal: Uint8Array;
  /** R = ambient occlusion, G = roughness, B = metalness (glTF packing). */
  orm: Uint8Array;
}

export type OpaqueSurface = 'strata' | 'granite' | 'bark' | 'timber' | 'masonry' | 'blade';

interface Texel {
  height: number;
  r: number;
  g: number;
  b: number;
  roughness: number;
}

type Shader = (u: number, v: number, out: Texel) => void;

const mix3 = (out: Texel, r: number, g: number, b: number, t: number): void => {
  out.r = lerp(out.r, r, t);
  out.g = lerp(out.g, g, t);
  out.b = lerp(out.b, b, t);
};
const scale3 = (out: Texel, k: number): void => {
  out.r *= k;
  out.g *= k;
  out.b *= k;
};

/** Pale crustose lichen: small crisp-edged colonies that gather in patches. */
function lichen(u: number, v: number, out: Texel, seed: number, amount: number): void {
  const patch = smoothstep(0.1, 0.35, fbm2(u * 4, v * 4, 3, seed + 4, 4) + amount - 0.25);
  if (patch <= 0) return;
  const ragged = fbm2(u * 48, v * 48, 3, seed + 5, 48) * 0.55;
  const cell = worley2(u * 20, v * 20, seed, 20);
  const spot = smoothstep(0.3, 0.2, cell.f1 + ragged - cell.id * 0.12) * patch * (0.4 + cell.id * 0.6);
  mix3(out, 0.6, 0.61, 0.52, spot * 0.6);
  out.height += spot * 0.012;
  out.roughness = lerp(out.roughness, 0.97, spot);
}

const SHADERS: Record<OpaqueSurface, { shader: Shader; relief: number }> = {
  // Bedded sedimentary rock. Strata run along U, so they sit level on a cliff.
  strata: {
    relief: 0.05,
    shader: (u, v, out) => {
      const warp = fbm2(u * 3, v * 3, 4, 11, 3) * 0.045;
      const bed = noise2(u * 2, (v + warp) * 12, 21, 2, 12);
      const lamina = noise2(u * 3, (v + warp) * 44, 22, 3, 44);
      const leaf = noise2(u * 6, (v + warp) * 110, 28, 6, 110);
      const grain = fbm2(u * 24, v * 24, 4, 23, 24);
      // Parting planes: thin, dark, broken lines along the bedding.
      const parting = smoothstep(0.07, 0.0, Math.abs(noise2(u * 2, (v + warp) * 9, 29, 2, 9))) *
        smoothstep(-0.1, 0.3, noise2(u * 5, v * 9, 30, 5, 9));
      // Joints only where the mask allows, or the wall reads as dried mud.
      const cross = smoothstep(0.045, 0.0, Math.abs(noise2(u * 5 + fbm2(u * 10, v * 10, 3, 24, 10) * 0.4, v * 2, 25, 5, 2))) *
        smoothstep(0.05, 0.35, noise2(u * 4, v * 5, 26, 4, 5));
      const fissure = Math.max(parting * 0.8, cross);
      out.height = 0.5 + bed * 0.26 + lamina * 0.2 + leaf * 0.06 + grain * 0.32 - fissure * 0.4;
      const tone = 0.43 + bed * 0.1 + lamina * 0.07 + leaf * 0.03 + grain * 0.17;
      out.r = tone * 1.04;
      out.g = tone * 0.985;
      out.b = tone * 0.91;
      mix3(out, tone * 1.12, tone * 0.93, tone * 0.72, smoothstep(0.05, 0.6, noise2(u * 3, v * 7, 26, 3, 7)) * 0.55); // iron stain
      scale3(out, 1 - fissure * 0.5);
      out.roughness = 0.88 + grain * 0.15 - bed * 0.05;
      lichen(u, v, out, 27, 0.12);
    },
  },
  granite: {
    relief: 0.045,
    shader: (u, v, out) => {
      const bulk = fbm2(u * 4, v * 4, 5, 31, 4);
      const grain = fbm2(u * 40, v * 40, 3, 32, 40);
      const pit = worley2(u * 22, v * 22, 33, 22);
      const pits = smoothstep(0.26, 0.08, pit.f1) * (pit.id > 0.7 ? 1 : 0);
      const crack = worley2(u * 3 + fbm2(u * 9, v * 9, 3, 34, 9) * 0.6, v * 3, 35, 3);
      const fissure = (1 - smoothstep(0.0, 0.03, crack.f2 - crack.f1)) * smoothstep(-0.05, 0.25, noise2(u * 5, v * 5, 39, 5));
      out.height = 0.5 + bulk * 0.5 + grain * 0.22 - pits * 0.12 - fissure * 0.3;
      const speck = hash01(Math.floor(u * 256), Math.floor(v * 256), 0, 36) - 0.5;
      const tone = 0.44 + bulk * 0.2 + grain * 0.12 + speck * 0.06;
      out.r = tone * 1.01;
      out.g = tone;
      out.b = tone * 0.95;
      mix3(out, 0.3, 0.29, 0.27, smoothstep(0.05, 0.5, fbm2(u * 6, v * 6, 3, 37, 6)) * 0.5); // damp stain
      scale3(out, 1 - fissure * 0.5 - pits * 0.25);
      out.roughness = 0.82 + grain * 0.2 + pits * 0.1;
      lichen(u, v, out, 38, 0.3);
    },
  },
  // Long vertical ridges broken into plates. V runs up the trunk.
  bark: {
    relief: 0.07,
    shader: (u, v, out) => {
      const wx = fbm2(u * 6, v * 6, 3, 41, 6) * 0.1;
      const furrow = Math.abs(noise2((u + wx) * 10, v * 2, 44, 10, 2));
      const furrow2 = Math.abs(noise2((u + wx) * 20, v * 5, 45, 20, 5));
      const cross = Math.abs(noise2(u * 6, (v + wx) * 10, 46, 6, 10));
      const plate = smoothstep(0, 0.34, furrow) * 0.65 + smoothstep(0, 0.3, furrow2) * 0.35;
      const split = smoothstep(0, 0.12, cross);
      const grain = fbm2(u * 32, v * 16, 3, 47, 32, 16);
      out.height = plate * 0.7 * (0.75 + 0.25 * split) + grain * 0.25 + 0.1;
      const tone = 0.2 + plate * 0.24 * (0.8 + 0.2 * split) + grain * 0.1;
      out.r = tone * 1.1;
      out.g = tone * 0.97;
      out.b = tone * 0.84;
      out.roughness = 0.94 - plate * 0.06;
    },
  },
  // Weathered timber. Grain runs along U.
  timber: {
    relief: 0.02,
    shader: (u, v, out) => {
      const wave = fbm2(u * 2, v * 4, 3, 51, 2, 4) * 0.08;
      const fibre = noise2(u * 3, (v + wave) * 40, 52, 3, 40);
      const fine = noise2(u * 6, (v + wave) * 120, 53, 6, 120);
      const check = smoothstep(0.1, 0.0, Math.abs(noise2(u * 2, (v + wave) * 9, 54, 2, 9))) *
        smoothstep(0.0, 0.35, noise2(u * 3, v * 7, 55, 3, 7));
      const blotch = fbm2(u * 3, v * 5, 4, 56, 3, 5);
      out.height = 0.55 + fibre * 0.22 + fine * 0.12 - check * 0.6;
      const tone = 0.4 + fibre * 0.07 + fine * 0.05 + blotch * 0.14;
      out.r = tone * 1.07;
      out.g = tone * 0.98;
      out.b = tone * 0.86;
      scale3(out, 1 - check * 0.6);
      out.roughness = 0.84 - fibre * 0.08 + check * 0.1;
    },
  },
  masonry: {
    relief: 0.03,
    shader: (u, v, out) => {
      const bulk = fbm2(u * 5, v * 5, 4, 61, 5);
      const grain = fbm2(u * 36, v * 36, 3, 62, 36);
      const pit = worley2(u * 34, v * 34, 63, 34);
      const pits = smoothstep(0.34, 0.12, pit.f1 + grain * 0.5) * smoothstep(0.62, 0.95, pit.id) * smoothstep(-0.15, 0.2, bulk);
      out.height = 0.6 + bulk * 0.35 + grain * 0.2 - pits * 0.3;
      const tone = 0.53 + bulk * 0.14 + grain * 0.12;
      out.r = tone * 1.04;
      out.g = tone * 0.99;
      out.b = tone * 0.88;
      const grime = smoothstep(0.0, 0.5, fbm2(u * 3, v * 4, 4, 64, 3, 4));
      mix3(out, 0.27, 0.26, 0.22, grime * 0.55);
      scale3(out, 1 - pits * 0.35);
      out.roughness = 0.86 + grain * 0.15;
      lichen(u, v, out, 65, 0.3);
    },
  },
  // Grass blade: a midrib and parallel veins along V.
  blade: {
    relief: 0.02,
    shader: (u, v, out) => {
      const rib = Math.exp(-(((u - 0.5) * 14) ** 2));
      const veins = Math.sin(u * Math.PI * 14) * 0.5;
      const mottling = fbm2(u * 4, v * 8, 3, 71, 4, 8);
      out.height = 0.5 - Math.abs(u - 0.5) * 0.8 + veins * 0.06 - rib * 0.2;
      const tone = 0.8 + mottling * 0.2 + rib * 0.12 + veins * 0.04;
      out.r = out.g = tone;
      out.b = tone * 0.92;
      out.roughness = 0.62 - mottling * 0.2;
    },
  },
};

const byte = (v: number): number => Math.round(saturate(v) * 255);

/** Tangent normals and cavity occlusion from a height field that wraps. */
export function normalsFromHeight(height: Float32Array, size: number, relief: number, normal: Uint8Array, orm: Uint8Array): void {
  const k = (relief * size) / 2;
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)];
  const wide = Math.max(2, size >> 6);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const nx = -(at(x + 1, y) - at(x - 1, y)) * k;
      const ny = (at(x, y + 1) - at(x, y - 1)) * k; // glTF green points to -V
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      normal[i] = byte((nx / len) * 0.5 + 0.5);
      normal[i + 1] = byte((ny / len) * 0.5 + 0.5);
      normal[i + 2] = byte((1 / len) * 0.5 + 0.5);
      normal[i + 3] = 255;
      const around = (at(x + wide, y) + at(x - wide, y) + at(x, y + wide) + at(x, y - wide)) / 4;
      orm[i] = byte(1 - clamp((around - at(x, y)) * 2.2, 0, 0.65));
    }
  }
}

/** Generate one tileable surface. Output depends only on the arguments. */
export function generateSurface(kind: OpaqueSurface, size: number): SurfaceMaps {
  const { shader, relief } = SHADERS[kind];
  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const t: Texel = { height: 0, r: 0, g: 0, b: 0, roughness: 1 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      shader((x + 0.5) / size, (y + 0.5) / size, t);
      height[i] = t.height;
      albedo[i * 4] = byte(t.r);
      albedo[i * 4 + 1] = byte(t.g);
      albedo[i * 4 + 2] = byte(t.b);
      albedo[i * 4 + 3] = 255;
      orm[i * 4 + 1] = byte(clamp(t.roughness, 0.04, 1));
      orm[i * 4 + 3] = 255;
    }
  }
  normalsFromHeight(height, size, relief, normal, orm);
  return { size, albedo, normal, orm };
}
