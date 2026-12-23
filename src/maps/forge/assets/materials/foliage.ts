import { clamp, saturate, smoothstep } from '../core/noise.ts';
import { createRng } from '../core/rng.ts';
import type { Rng } from '../core/rng.ts';
import type { SurfaceMaps } from './surfaces.ts';

/**
 * Alpha-cutout foliage cards, painted leaf by leaf on the CPU so there are no
 * image files and no canvas dependency (this also runs in Node and workers).
 *
 * Card layout: the stem enters at the bottom centre and grows up +V. The left
 * `BARK_STRIP` of the texture is opaque bark, so a distant tree can draw its
 * trunk and crown with one material and one draw call.
 */
export type FoliageKind = 'pine' | 'oak';

export const BARK_STRIP = 1 / 16;
export const ALPHA_TEST = 0.45;
/** Horizontal texture range that holds the card itself. */
export const CARD_U: readonly [number, number] = [BARK_STRIP + 1 / 64, 1];

export interface FoliageMaps extends SurfaceMaps {
  /** Coverage-preserving albedo mips, level 0 first. */
  albedoMips: Uint8Array[];
}

type Color = readonly [number, number, number];

class Painter {
  readonly size: number;
  readonly rgb: Float32Array;
  readonly alpha: Float32Array;
  readonly slope: Float32Array;

  constructor(size: number, background: Color) {
    this.size = size;
    this.rgb = new Float32Array(size * size * 3);
    this.alpha = new Float32Array(size * size);
    this.slope = new Float32Array(size * size * 2);
    // Colour bleeds under transparent texels, so mips never fringe dark.
    for (let i = 0; i < size * size; i++) this.rgb.set(background, i * 3);
  }

  put(i: number, coverage: number, color: Color, light: number, sx: number, sy: number): void {
    if (coverage <= 0) return;
    const c = Math.min(coverage, 1);
    for (let k = 0; k < 3; k++) this.rgb[i * 3 + k] += (color[k] * light - this.rgb[i * 3 + k]) * c;
    this.alpha[i] += (1 - this.alpha[i]) * c;
    this.slope[i * 2] += (sx - this.slope[i * 2]) * c;
    this.slope[i * 2 + 1] += (sy - this.slope[i * 2 + 1]) * c;
  }

  /** Tapered cylinder-shaded stroke. Coordinates are in card space, 0..1. */
  stroke(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, color: Color): void {
    const s = this.size;
    const [ax, ay, bx, by] = [x0 * s, y0 * s, x1 * s, y1 * s];
    const reach = Math.max(w0, w1) * s + 1;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-6;
    const len = Math.sqrt(len2);
    this.scan(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (px, py, i) => {
      const t = saturate(((px - ax) * dx + (py - ay) * dy) / len2);
      const across = ((px - ax) * dy - (py - ay) * dx) / len;
      const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
      const w = Math.max(0.55, (w0 + (w1 - w0) * t) * s);
      const k = clamp(across / w, -1, 1);
      this.put(i, w - d + 0.5, color, 1 - Math.abs(k) * 0.25, (k * dy) / len, (-k * dx) / len);
    });
  }

  /** Lobed broadleaf with a midrib, from its stalk at (x, y) along `angle`. */
  leaf(x: number, y: number, angle: number, length: number, width: number, color: Color, tiltX: number, tiltY: number): void {
    const s = this.size;
    const c = Math.cos(angle);
    const n = Math.sin(angle);
    const reach = length * s;
    this.scan(x * s - reach, y * s - reach, x * s + reach, y * s + reach, (px, py, i) => {
      const rx = px / s - x;
      const ry = py / s - y;
      const t = (rx * c + ry * n) / length;
      if (t <= 0 || t >= 1) return;
      const across = ry * c - rx * n;
      const envelope = Math.sin(Math.PI * Math.pow(t, 0.75));
      const lobes = 0.74 + 0.26 * Math.cos(t * Math.PI * 9 + 0.6);
      const half = width * envelope * lobes;
      const rib = smoothstep(0.006, 0, Math.abs(across)) * 0.22;
      const vein = Math.abs(Math.sin((t * 9 - (Math.abs(across) / width) * 1.6) * Math.PI)) < 0.16 ? 0.06 : 0;
      const k = clamp(across / Math.max(half, 1e-4), -1, 1);
      this.put(i, (half - Math.abs(across)) * s + 0.5, color, 0.92 + rib + vein, tiltX - k * n * 0.35, tiltY + k * c * 0.35);
    });
  }

  private scan(x0: number, y0: number, x1: number, y1: number, fn: (px: number, py: number, i: number) => void): void {
    const s = this.size;
    const left = Math.max(Math.ceil((BARK_STRIP + 1 / 64) * s), Math.floor(x0));
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(s, Math.ceil(y1)); y++) {
      for (let x = left; x < Math.min(s, Math.ceil(x1)); x++) fn(x + 0.5, y + 0.5, y * s + x);
    }
  }
}

const vary = (c: Color, rng: Rng, amount: number): Color => {
  const k = 1 + rng.jitter(amount);
  return [c[0] * k * (1 + rng.jitter(amount * 0.4)), c[1] * k, c[2] * k * (1 + rng.jitter(amount * 0.4))];
};
const CENTER = (CARD_U[0] + CARD_U[1]) / 2;

function paintPine(p: Painter, rng: Rng): void {
  const twig: Color = [0.27, 0.19, 0.12];
  const old: Color = [0.2, 0.28, 0.16];
  const young: Color = [0.38, 0.47, 0.24];
  const needles = (x0: number, y0: number, x1: number, y1: number, length: number, age: number): void => {
    const span = Math.hypot(x1 - x0, y1 - y0);
    const heading = Math.atan2(y1 - y0, x1 - x0);
    const count = Math.ceil(span * 150);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      for (const side of [-1, 1]) {
        const a = heading + side * (0.75 + rng.jitter(0.38)) * (1 - t * 0.45);
        const l = length * rng.range(0.7, 1.1) * (1 - t * 0.25);
        const mixT = saturate(age * 0.4 + t * 0.45 + rng.jitter(0.2));
        const base: Color = [0, 1, 2].map((k) => old[k] + (young[k] - old[k]) * mixT) as unknown as Color;
        p.stroke(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.0028, 0.001, vary(base, rng, 0.22));
      }
    }
  };
  // Side shoots shorten toward the tip, giving a spruce bough its wedge shape.
  const shoots = 11;
  for (let i = 0; i < shoots; i++) {
    const t = i / (shoots - 1);
    const y = 0.05 + t * 0.78;
    for (const side of [-1, 1]) {
      const length = (0.42 * Math.pow(1 - t, 0.75) + 0.07) * rng.range(0.82, 1.05) * (i === 0 ? 0.6 : 1);
      const a = Math.PI / 2 - side * rng.range(0.72, 0.98);
      const x1 = CENTER + Math.cos(a) * length;
      const y1 = y + Math.sin(a) * length * 0.85;
      p.stroke(CENTER, y, x1, y1, 0.004, 0.002, twig);
      for (const f of [0.4, 0.66]) {
        if (length < 0.16) continue;
        const bx = CENTER + (x1 - CENTER) * f;
        const by = y + (y1 - y) * f;
        for (const s2 of [-1, 1]) {
          const b = a + s2 * 0.7;
          const l2 = length * 0.3 * (1.15 - f * 0.5);
          needles(bx, by, bx + Math.cos(b) * l2, by + Math.sin(b) * l2, 0.034, t);
        }
      }
      needles(CENTER + (x1 - CENTER) * 0.08, y + (y1 - y) * 0.08, x1, y1, 0.04, t);
    }
  }
  p.stroke(CENTER, 0, CENTER, 0.86, 0.009, 0.003, twig);
  needles(CENTER, 0.2, CENTER, 0.93, 0.042, 0.7);
}

function paintOak(p: Painter, rng: Rng): void {
  const twig: Color = [0.24, 0.19, 0.14];
  const dark: Color = [0.2, 0.26, 0.1];
  const light: Color = [0.4, 0.46, 0.2];
  const grow = (x: number, y: number, a: number, length: number, width: number, depth: number): void => {
    const x1 = x + Math.cos(a) * length;
    const y1 = y + Math.sin(a) * length;
    p.stroke(x, y, x1, y1, width, width * 0.6, twig);
    if (depth === 0) return;
    for (const s of [-1, 0, 1]) grow(x1, y1, a + s * rng.range(0.5, 0.85) + rng.jitter(0.12), length * 0.76, width * 0.6, depth - 1);
  };
  grow(CENTER, 0, Math.PI / 2, 0.3, 0.007, 2);
  // Leaves fill a loose disc in small sprays, shaded ones first.
  const sprays = 74;
  for (let i = 0; i < sprays; i++) {
    const lit = i / sprays;
    const around = rng.range(0, Math.PI * 2);
    const reach = Math.sqrt(rng.next()) * 0.38;
    const x = CENTER + Math.cos(around) * reach;
    const y = 0.52 + Math.sin(around) * reach;
    const heading = Math.atan2(y - 0.2, x - CENTER) + rng.jitter(0.7);
    for (const fan of [-0.95, -0.3, 0.35, 1.0]) {
      if (rng.next() < 0.12) continue;
      const length = rng.range(0.062, 0.092);
      const t = saturate(lit * 0.7 + rng.jitter(0.22) + 0.1);
      const base: Color = [dark[0] + (light[0] - dark[0]) * t, dark[1] + (light[1] - dark[1]) * t, dark[2] + (light[2] - dark[2]) * t];
      p.leaf(x, y, heading + fan + rng.jitter(0.25), length, length * 0.3, vary(base, rng, 0.1), rng.jitter(0.5), rng.jitter(0.5));
    }
  }
}

/** Box-filter mips, then rescale alpha so each level keeps level 0's cover. */
export function coverageMips(level0: Uint8Array, size: number, alphaTest: number): Uint8Array[] {
  const cover = (data: Uint8Array, scale: number): number => {
    let hits = 0;
    for (let i = 3; i < data.length; i += 4) if ((data[i] / 255) * scale >= alphaTest) hits++;
    return hits / (data.length / 4);
  };
  const target = cover(level0, 1);
  const mips = [level0];
  let previous: Uint8Array = level0;
  for (let s = size >> 1; s >= 1; s >>= 1) {
    const next = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const a = (y * 2 * s * 2 + x * 2) * 4;
        const row = s * 2 * 4;
        for (let k = 0; k < 4; k++) {
          next[(y * s + x) * 4 + k] = Math.round((previous[a + k] + previous[a + 4 + k] + previous[a + row + k] + previous[a + row + 4 + k]) / 4);
        }
      }
    }
    let lo = 0.25;
    let hi = 4;
    for (let step = 0; step < 12; step++) {
      const mid = (lo + hi) / 2;
      if (cover(next, mid) < target) lo = mid;
      else hi = mid;
    }
    const scaled = next.slice();
    for (let i = 3; i < scaled.length; i += 4) scaled[i] = Math.min(255, Math.round(next[i] * hi));
    mips.push(scaled);
    previous = next; // filter from unscaled alpha so errors do not compound
  }
  return mips;
}

export function generateFoliage(kind: FoliageKind, size: number, bark: SurfaceMaps): FoliageMaps {
  const rng = createRng(kind === 'pine' ? 811 : 947);
  const painter = new Painter(size, kind === 'pine' ? [0.19, 0.27, 0.13] : [0.26, 0.33, 0.13]);
  if (kind === 'pine') paintPine(painter, rng);
  else paintOak(painter, rng);

  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const strip = Math.round(BARK_STRIP * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const o = i * 4;
      orm[o] = 255;
      orm[o + 3] = 255;
      normal[o + 3] = 255;
      if (x < strip) {
        const b = (Math.floor((y / size) * bark.size) * bark.size + Math.floor((x / strip) * bark.size * 0.5)) * 4;
        for (let k = 0; k < 3; k++) {
          albedo[o + k] = bark.albedo[b + k];
          normal[o + k] = bark.normal[b + k];
        }
        albedo[o + 3] = 255;
        orm[o + 1] = bark.orm[b + 1];
        continue;
      }
      for (let k = 0; k < 3; k++) albedo[o + k] = Math.round(saturate(painter.rgb[i * 3 + k]) * 255);
      albedo[o + 3] = Math.round(painter.alpha[i] * 255);
      const sx = painter.slope[i * 2] * 0.7;
      const sy = -painter.slope[i * 2 + 1] * 0.7; // glTF green points to -V
      const len = Math.sqrt(sx * sx + sy * sy + 1);
      normal[o] = Math.round((sx / len / 2 + 0.5) * 255);
      normal[o + 1] = Math.round((sy / len / 2 + 0.5) * 255);
      normal[o + 2] = Math.round((1 / len / 2 + 0.5) * 255);
      orm[o + 1] = kind === 'pine' ? 214 : 200;
    }
  }
  return { size, albedo, normal, orm, albedoMips: coverageMips(albedo, size, ALPHA_TEST) };
}
