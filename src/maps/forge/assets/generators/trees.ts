import { Quaternion, Vector3 } from 'three';
import { addTube, MeshData } from '../core/mesh.ts';
import type { Rgb } from '../core/mesh.ts';
import { fbm3, lerp, noise2, saturate, smoothstep } from '../core/noise.ts';
import { createRng } from '../core/rng.ts';
import type { Rng } from '../core/rng.ts';
import { BARK_STRIP, CARD_U } from '../materials/foliage.ts';
import { weathering } from './rocks.ts';
import type { AssetGenerator, Lod } from './types.ts';

const UP = new Vector3(0, 1, 0);
const dir = (azimuth: number, pitch: number): Vector3 =>
  new Vector3(Math.cos(azimuth) * Math.cos(pitch), Math.sin(pitch), Math.sin(azimuth) * Math.cos(pitch));

interface Card {
  origin: Vector3;
  /** Growth direction (+V). */
  along: Vector3;
  /** Width direction (+U). */
  across: Vector3;
  length: number;
  width: number;
  /** Tip drop in metres; more than one segment is needed to show it. */
  droop?: number;
  segments?: number;
  normalAt: (p: Vector3) => Vector3;
  colorAt: (t: number, p: Vector3) => Rgb;
}

/** A foliage quad strip whose shading normals follow the crown volume. */
function addCard(out: MeshData, card: Card): void {
  const { segments = 1, droop = 0 } = card;
  const p = new Vector3();
  let previous = -1;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const row = out.vertexCount;
    for (const side of [-0.5, 0.5]) {
      p.copy(card.origin)
        .addScaledVector(card.along, card.length * t)
        .addScaledVector(card.across, card.width * side);
      p.y -= droop * t * t;
      const n = card.normalAt(p);
      out.vertex(p.x, p.y, p.z, n.x, n.y, n.z, side < 0 ? CARD_U[0] : CARD_U[1], t * 0.98 + 0.01, card.colorAt(t, p));
    }
    if (previous >= 0) {
      out.triangle(previous, previous + 1, row + 1);
      out.triangle(previous, row + 1, row);
    }
    previous = row;
  }
}

/** Far trunks sample the opaque bark strip of the foliage texture. */
function addStripTrunk(out: MeshData, path: Vector3[], radii: number[], color: Rgb): void {
  const first = out.uvs.length;
  addTube(out, path, radii, { sides: 4, vTile: 3, color });
  const length = out.uvs[out.uvs.length - 1] || 1;
  for (let i = first; i < out.uvs.length; i += 2) {
    out.uvs[i] = BARK_STRIP * (0.2 + 0.5 * out.uvs[i]);
    out.uvs[i + 1] = 0.02 + (0.96 * out.uvs[i + 1]) / Math.max(1, length);
  }
}

/** Root flare plus lumps, so trunks are never perfect cylinders. */
const trunkProfile = (seed: number, flareRings: number, lobes: number) => (ring: number, angle: number): number => {
  const flare = Math.max(0, 1 - ring / flareRings);
  return 1 + flare * flare * (0.55 + 0.4 * Math.cos(angle * lobes + seed)) + noise2(Math.cos(angle) * 1.5 + ring * 0.6, Math.sin(angle) * 1.5, seed) * 0.16;
};

/** Mountain conifer, about 12 m tall with drooping whorled boughs. */
export const pine: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const height = rng.range(10.5, 13);
  const reach = height * rng.range(0.2, 0.235);
  const crownBase = height * rng.range(0.09, 0.17);
  const lean = new Vector3(rng.jitter(0.35), 0, rng.jitter(0.35));
  const spine = (y: number): Vector3 => {
    const t = y / height;
    return new Vector3(lean.x * t * t + noise2(t * 3, 0, seed) * 0.12, y, lean.z * t * t + noise2(t * 3, 5, seed) * 0.12);
  };
  const foliage = new MeshData();
  const bark = new MeshData();

  const rings = [10, 5, 2][lod];
  const path: Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = Math.pow(i / rings, 1.35);
    path.push(spine(t === 0 ? 0 : t * height * 0.97));
    radii.push(lerp(0.2, 0.012, Math.pow(t, 0.85)));
  }
  path[0].y = -0.4;
  const barkColor: Rgb = [1.15, 0.95, 0.82];
  if (lod === 2) addStripTrunk(foliage, path, radii, barkColor);
  else addTube(bark, path, radii, { sides: lod === 0 ? 10 : 6, uRepeat: 2, vTile: 1.4, profile: trunkProfile(seed, 3, 5), color: barkColor });

  const center = new Vector3();
  const normalAt = (p: Vector3): Vector3 => {
    center.set(0, p.y, 0);
    const n = p.clone().sub(center);
    const r = n.length();
    return n.multiplyScalar(0.8 / Math.max(r, 0.3)).addScaledVector(UP, 0.65).normalize();
  };
  // A bough card stood on end is itself a conifer outline. From afar, crossed
  // upright cards hold the silhouette that near-level boughs lose edge-on.
  if (lod > 0) {
    const planes = lod === 2 ? 3 : 2;
    for (let i = 0; i < planes; i++) {
      const a = (i / planes) * Math.PI + 0.4;
      const base = crownBase * 0.7;
      addCard(foliage, {
        origin: spine(base), along: UP, across: new Vector3(Math.cos(a), 0, Math.sin(a)),
        length: height * 1.04 - base, width: reach * (lod === 2 ? 2.5 : 1.9), segments: 3, normalAt,
        colorAt: (t) => {
          const s = lerp(lod === 2 ? 0.72 : 0.5, 1, t);
          return [s, s, s * 0.95];
        },
      });
    }
  }
  const whorls = [21, 13, 5][lod];
  const perWhorl = [7, 6, 4][lod];
  const spread = [1, 1.3, 1.6][lod];
  for (let w = 0; w < whorls; w++) {
    const t = (w + rng.jitter(0.25)) / (whorls - 1);
    const y = crownBase + saturate(t) * (height * 0.965 - crownBase);
    const k = saturate((y - crownBase) / (height - crownBase));
    // Widest a little above the lowest boughs, then a narrow spire.
    const length = reach * (Math.pow(1 - k, 0.82) * smoothstep(-0.25, 0.12, k)) + 0.28;
    const spin = w * 2.4 + rng.jitter(0.3);
    for (let b = 0; b < perWhorl; b++) {
      const keep = rng.next();
      const azimuth = spin + (b / perWhorl) * Math.PI * 2 + rng.jitter(0.28);
      const l = length * rng.range(0.72, 1.12);
      const pitch = lerp(-0.2, 0.62, Math.pow(k, 1.3)) + rng.jitter(0.12);
      const roll = rng.jitter(0.35);
      const tone = 0.92 + rng.jitter(0.16);
      if (keep < 0.07 && lod < 2) continue;
      const along = dir(azimuth, pitch);
      const flat = new Vector3().crossVectors(along, UP).normalize();
      const colorAt = (s: number): Rgb => {
        const depth = lerp(0.42, 1.12, smoothstep(0, 0.75, s)) * lerp(0.8, 1.08, k) * tone;
        return [depth, depth, depth * 0.95];
      };
      const rolls = lod === 0 ? [roll + 0.42, roll - 0.42] : [roll + (b % 2 === 0 ? 0.55 : -0.55)];
      for (const angle of rolls) {
        const across = flat.clone().applyQuaternion(new Quaternion().setFromAxisAngle(along, angle));
        addCard(foliage, {
          origin: spine(y), along, across, length: l, width: Math.min(l * 0.85, 1.7) * spread,
          droop: l * lerp(0.24, 0.02, k), segments: lod === 0 ? 2 : 1, normalAt, colorAt,
        });
      }
    }
  }
  // Leader shoot.
  for (const a of lod === 2 ? [0] : [0, Math.PI / 2]) {
    addCard(foliage, {
      origin: spine(height * 0.93), along: UP, across: new Vector3(Math.cos(a), 0, Math.sin(a)),
      length: height * 0.09, width: 0.45, normalAt, colorAt: () => [1.05, 1.05, 1],
    });
  }
  if (lod === 0) {
    // Dead snags below the live crown.
    for (let i = 0; i < 7; i++) {
      const y = rng.range(0.8, Math.max(1, crownBase + 0.6));
      const a = rng.range(0, Math.PI * 2);
      const from = spine(y);
      const to = from.clone().addScaledVector(dir(a, rng.range(-0.3, 0.1)), rng.range(0.3, 0.8));
      addTube(bark, [from, to], [0.022, 0.006], { sides: 4, vTile: 1, color: [0.8, 0.75, 0.7] });
    }
  }
  return lod === 2 ? { 'pine-foliage': foliage } : { bark, 'pine-foliage': foliage };
};

interface Limb {
  path: Vector3[];
  radii: number[];
  depth: number;
}

interface LimbStyle {
  trunkHeight: number;
  trunkRadius: number;
  forks: readonly number[];
  /** Limb length per depth. */
  lengths: readonly number[];
  spread: number;
  gnarl: number;
  lift: number;
}

/** Recursive limb skeleton shared by oaks and dead snags. */
function growLimbs(rng: Rng, style: LimbStyle): Limb[] {
  const limbs: Limb[] = [];
  const wander = (from: Vector3, heading: Vector3, length: number, r0: number, r1: number, depth: number, steps: number): Limb => {
    const path = [from.clone()];
    const radii = [r0];
    const d = heading.clone();
    for (let i = 1; i <= steps; i++) {
      d.add(new Vector3(rng.jitter(style.gnarl), rng.jitter(style.gnarl) + style.lift, rng.jitter(style.gnarl))).normalize();
      path.push(path[i - 1].clone().addScaledVector(d, length / steps));
      radii.push(lerp(r0, r1, i / steps));
    }
    const limb = { path, radii, depth };
    limbs.push(limb);
    return limb;
  };
  const lean = new Vector3(rng.jitter(0.1), 1, rng.jitter(0.1)).normalize();
  const trunk = wander(new Vector3(0, 0, 0), lean, style.trunkHeight, style.trunkRadius, style.trunkRadius * 0.68, 0, 5);
  let parents = [trunk];
  style.forks.forEach((forks, level) => {
    const next: Limb[] = [];
    for (const parent of parents) {
      const last = parent.path.length - 1;
      const heading = parent.path[last].clone().sub(parent.path[last - 1]).normalize();
      const side = new Vector3().crossVectors(heading, Math.abs(heading.y) > 0.9 ? new Vector3(1, 0, 0) : UP).normalize();
      const spin = rng.range(0, Math.PI * 2);
      for (let f = 0; f < forks; f++) {
        // Later limbs leave the parent before its tip, not all from one point.
        const at = f === 0 ? last : Math.max(1, last - (f % 3 === 2 ? 2 : f % 3));
        const tilt = f === 0 && level > 0 ? style.spread * 0.4 : style.spread * rng.range(0.75, 1.2);
        const d = heading.clone().applyAxisAngle(side, tilt).applyAxisAngle(heading, spin + (f / forks) * Math.PI * 2 + rng.jitter(0.35));
        const r0 = parent.radii[at] * (f === 0 ? 0.88 : 0.66);
        next.push(wander(parent.path[at], d, style.lengths[level] * rng.range(0.8, 1.2), r0, r0 * 0.42, level + 1, 3));
      }
    }
    parents = next;
  });
  return limbs;
}

function addLimbs(out: MeshData, limbs: Limb[], lod: Lod, maxDepth: number, seed: number, color: Rgb, broken: boolean): void {
  for (const limb of limbs) {
    if (limb.depth > maxDepth) continue;
    const trunk = limb.depth === 0;
    const keep = (_: unknown, i: number): boolean => lod < 2 || i === 0 || i === limb.path.length - 1;
    const path = limb.path.filter(keep).map((p) => p.clone());
    if (trunk) path[0].y -= 0.4;
    const sides = lod === 0 ? [12, 7, 5, 4][limb.depth] : lod === 1 ? [6, 4, 3, 3][limb.depth] : 3;
    addTube(out, path, limb.radii.filter(keep), {
      sides, uRepeat: trunk ? 3 : limb.depth === 1 ? 2 : 1, vTile: 1.4, color,
      profile: trunk ? trunkProfile(seed, 2.5, 5) : undefined,
      capEnd: broken && lod < 2,
    });
  }
}

/** Broad-crowned oak, about 9 m tall with a heavy forked frame. */
export const oak: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const limbs = growLimbs(rng, {
    trunkHeight: rng.range(2.1, 2.8), trunkRadius: rng.range(0.32, 0.42), forks: [5, 3, 3],
    lengths: [2.5, 1.7, 1.05], spread: 0.85, gnarl: 0.24, lift: 0.07,
  });
  const foliage = new MeshData();
  const bark = new MeshData();
  const barkColor: Rgb = [0.98, 0.98, 0.96];
  if (lod === 2) {
    for (const limb of limbs) {
      if (limb.depth > 1) continue;
      const ends = [limb.path[0].clone(), limb.path[limb.path.length - 1]];
      if (limb.depth === 0) ends[0].y -= 0.4;
      addStripTrunk(foliage, ends, [limb.radii[0], limb.radii[limb.radii.length - 1]], barkColor);
    }
  } else addLimbs(bark, limbs, lod, lod === 0 ? 3 : 2, seed, barkColor, false);

  const tips = limbs.filter((l) => l.depth === 3).map((l) => l.path[l.path.length - 1]);
  const center = tips.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(tips.length);
  const radius = Math.max(...tips.map((p) => p.distanceTo(center)));
  const cardRng = createRng(seed + 77);
  const normalAt = (p: Vector3): Vector3 => p.clone().sub(center).divideScalar(radius).addScaledVector(UP, 0.35).normalize();
  const colorAt = (_t: number, p: Vector3): Rgb => {
    // Darker inside and underneath: cheap, stable crown occlusion.
    const depth = smoothstep(0.15, 1.05, p.distanceTo(center) / radius);
    const sky = smoothstep(-1, 0.8, (p.y - center.y) / radius);
    const clump = 1 + fbm3(p.x * 0.5, p.y * 0.5, p.z * 0.5, 2, seed) * 0.5;
    const s = lerp(0.42, 1, depth) * lerp(0.6, 1.1, sky) * clump;
    return [s, s, s * 0.95];
  };
  const [cards, size, stride] = ([[13, 1.5, 1], [5, 2.2, 1], [3, 3.2, 2]] as const)[lod];
  for (let i = 0; i < tips.length; i += stride) {
    for (let c = 0; c < cards; c++) {
      const outward = tips[i].clone().sub(center).normalize();
      const along = dir(cardRng.range(0, Math.PI * 2), cardRng.range(-0.6, 1.2)).addScaledVector(outward, 0.7).normalize();
      const across = new Vector3(cardRng.jitter(1), cardRng.jitter(1), cardRng.jitter(1)).cross(along).normalize();
      const s = size * cardRng.range(0.8, 1.15);
      const origin = tips[i].clone()
        .add(new Vector3(cardRng.jitter(0.55), cardRng.jitter(0.45), cardRng.jitter(0.55)))
        .addScaledVector(along, -s * 0.45);
      addCard(foliage, { origin, along, across, length: s, width: s, normalAt, colorAt });
    }
  }
  return lod === 2 ? { 'oak-foliage': foliage } : { bark, 'oak-foliage': foliage };
};

/** Standing dead tree: bleached, leaning, with snapped limbs. */
export const snag: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const limbs = growLimbs(rng, {
    trunkHeight: rng.range(3.6, 4.8), trunkRadius: rng.range(0.24, 0.32), forks: [4, 3, 2],
    lengths: [1.7, 1.1, 0.7], spread: 0.95, gnarl: 0.3, lift: 0.03,
  }).filter((l) => l.depth < 2 || rng.next() > 0.3);
  const out = new MeshData();
  addLimbs(out, limbs, lod, [3, 2, 2][lod], seed, [1.5, 1.5, 1.5], true);
  return { bark: out.shade((_x, y) => {
    const s = lerp(0.6, 1.05, smoothstep(-0.1, 0.8, y));
    return [s, s * 0.98, s * 0.95];
  }) };
};

/** Fallen trunk along X, about 6 m, half sunk and mossy on top. */
export const fallenLog: AssetGenerator = (seed, lod) => {
  const rng = createRng(seed);
  const out = new MeshData();
  const length = rng.range(5.2, 6.8);
  const r = rng.range(0.26, 0.36);
  const rings = [12, 5, 1][lod];
  const sides = [14, 7, 5][lod];
  const path: Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    path.push(new Vector3((t - 0.5) * length, r * 0.62 + noise2(t * 2, 0, seed) * 0.12, noise2(t * 2, 9, seed) * 0.3));
    radii.push(lerp(r * 1.12, r * 0.72, t));
  }
  addTube(out, path, radii, {
    sides, uRepeat: 3, vTile: 1.4, capStart: true, capEnd: true, color: [1.2, 1.15, 1.1],
    // Splintered ends: the outer rings pinch unevenly.
    profile: (ring, a) => (rings > 1 && (ring === 0 || ring === rings) ? 0.72 + 0.28 * Math.abs(Math.sin(a * 2.5 + seed)) : 1) +
      noise2(Math.cos(a) * 1.4 + ring * 0.5, Math.sin(a) * 1.4, seed + 1) * 0.14,
  });
  if (lod < 2) {
    for (let i = 0; i < 5; i++) {
      const at = path[1 + rng.int(rings - 1)];
      const d = dir(rng.range(-0.4, 0.4) + (rng.next() < 0.5 ? 1.2 : -1.2), rng.range(0.1, 1.1));
      addTube(out, [at, at.clone().addScaledVector(d, r + rng.range(0.15, 0.6))], [0.08, 0.035], { sides: lod === 0 ? 6 : 3, vTile: 1.4, capEnd: true, color: [1.2, 1.15, 1.1] });
    }
  }
  return { bark: out.shade(weathering(seed, 0.62, 0, 0.3)) };
};
