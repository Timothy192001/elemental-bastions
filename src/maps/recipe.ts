// An arena's ground from its recipe (format.ts `HeightFeature`): heights, how far a point is from the glowing
// fissures, and which ground layer covers it. Pure and deterministic: the same seed gives the same ground, so the
// drawn mesh, feet, colliders and scatter all agree.
import { fbm2, hash01, lerp, noise2, saturate, smoothstep } from './forge/assets/core/noise.ts'
import { Heightfield } from './forge/runtime/heightfield.ts'
import type { GroundLayer, HeightFeature, Paving, PavingShape, ProceduralHeightmap, Vec2 } from './format.ts'

const RAD = Math.PI / 180

/** Smallest turn between two compass angles (degrees, 0..180). */
export function turnBetween(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360)
  return d > 180 ? 360 - d : d
}

const compass = (x: number, z: number): number => Math.atan2(x, z) / RAD

/** Distance to a broken line. */
export function lineDistance(points: readonly Vec2[], x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i]
    const [bx, bz] = points[i + 1]
    const dx = bx - ax
    const dz = bz - az
    const t = saturate(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}

type Channel = Extract<HeightFeature, { type: 'channel' }>

/** Distance to a channel's middle, its line broken up by `jag` (two sizes of kink, so it reads as cracked rock). */
export function channelDistance(c: Channel, x: number, z: number, seed: number): number {
  const jag = c.jag ?? 0
  const plain = lineDistance(c.points, x, z)
  // (further off than the kinks can reach, the straight line will do)
  if (jag <= 0 || plain > c.half + 8 + jag * 2.5) return plain
  const wx = noise2(x * 0.11, z * 0.11, seed + 31) * jag * 1.8 + noise2(x * 0.42, z * 0.42, seed + 32) * jag * 0.6
  const wz = noise2(x * 0.11, z * 0.11, seed + 33) * jag * 1.8 + noise2(x * 0.42, z * 0.42, seed + 34) * jag * 0.6
  return lineDistance(c.points, x + wx, z + wz)
}

/** How far down a trough goes `d` m from its edge line: full depth inside `half - side`. */
const trough = (d: number, half: number, side: number): number => 1 - smoothstep(half - side, half, d)

export function applyFeature(f: HeightFeature, x: number, z: number, h: number, seed: number): number {
  switch (f.type) {
    case 'noise': {
      const r = Math.hypot(x, z)
      const k = f.to !== undefined ? smoothstep(f.from ?? 0, f.to, r) : 1
      if (k <= 0) return h
      const u = x / f.wave
      const v = z / f.wave
      if (!f.ridged) return h + fbm2(u, v, f.octaves ?? 3, seed) * 1.6 * f.amp * k
      let sum = 0
      let amp = 0.56
      let gain = 1
      for (let o = 0, s = 1; o < (f.octaves ?? 4); o++, s *= 2.05) {
        const n = (1 - Math.min(1, Math.abs(noise2(u * s, v * s, seed + o * 57)) * 1.5)) ** 2
        sum += n * amp * gain
        gain = saturate(n * 1.6)
        amp *= 0.5
      }
      return h + sum * f.amp * k
    }
    case 'rise': {
      let r = f.square ? Math.max(Math.abs(x), Math.abs(z)) : Math.hypot(x, z)
      if (f.rough) r += fbm2(x / 23, z / 23, 3, seed) * 2 * f.rough
      let k = saturate((r - f.from) / (f.to - f.from)) ** (f.power ?? 1.5)
      if (f.width !== undefined) {
        const off = turnBetween(compass(x, z) + noise2(x / 40, z / 40, seed + 5) * 9, f.azimuth ?? 0)
        k *= 1 - smoothstep(f.width - (f.fade ?? 15), f.width + (f.fade ?? 15), off)
      }
      return h + f.height * k
    }
    case 'flat': {
      const [dx, dz] = [x - f.x, z - f.z]
      let out: number
      if (f.radius !== undefined) out = Math.hypot(dx, dz) - f.radius
      else out = rectDistance(dx, dz, f.halfX ?? 1, f.halfZ ?? 1, f.yaw ?? 0)
      return lerp(f.height, h, smoothstep(0, Math.max(0.01, f.blend), out))
    }
    case 'moat': {
      const [dx, dz] = [x - f.x, z - f.z]
      const r = Math.hypot(dx, dz)
      if (r < f.inner || r > f.outer) return h
      const mid = (f.inner + f.outer) / 2
      let k = trough(Math.abs(r - mid), (f.outer - f.inner) / 2, f.side)
      for (const gap of f.gaps ?? []) {
        const [gx, gz] = [Math.sin(gap * RAD), Math.cos(gap * RAD)]
        if (dx * gx + dz * gz > 0) k *= smoothstep(f.gapHalf ?? 3, (f.gapHalf ?? 3) + f.side, Math.abs(dx * gz - dz * gx))
      }
      return h - f.depth * k
    }
    case 'channel': {
      const d = channelDistance(f, x, z, seed)
      return d >= f.half ? h : h - f.depth * trough(d, f.half, f.side)
    }
    case 'terrace': {
      const r = Math.hypot(x, z)
      const k = (f.from !== undefined ? smoothstep(f.from, f.from + 8, r) : 1) * (f.to !== undefined ? 1 - smoothstep(f.to - 8, f.to, r) : 1)
      if (k <= 0) return h
      const s = h / f.step
      const t = s - Math.floor(s)
      const edge = lerp(0.5, 0.04, f.sharp)
      return lerp(h, (Math.floor(s) + smoothstep(0.5 - edge, 0.5 + edge, t)) * f.step, k)
    }
  }
}

function rectDistance(dx: number, dz: number, halfX: number, halfZ: number, yawDeg: number): number {
  const [sin, cos] = [Math.sin(yawDeg * RAD), Math.cos(yawDeg * RAD)]
  const ax = Math.abs(dx * cos - dz * sin) - halfX
  const az = Math.abs(dx * sin + dz * cos) - halfZ
  return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(0, Math.max(ax, az))
}

/** The exact height function of a recipe (the heightfield is this, sampled). */
export function recipeHeight(r: ProceduralHeightmap): (x: number, z: number) => number {
  return (x, z) => {
    let h = 0
    for (let i = 0; i < r.features.length; i++) h = applyFeature(r.features[i], x, z, h, r.seed + i * 1009)
    return h
  }
}

export function bakeRecipe(r: ProceduralHeightmap): Heightfield {
  return Heightfield.sample(r, r.columns, r.rows, recipeHeight(r))
}

/** Metres outside the nearest glowing fissure's lips (negative: inside it), and how hot it is there (0..1). */
export function emberAt(r: ProceduralHeightmap, x: number, z: number): { d: number; heat: number } {
  let d = 99
  let heat = 0
  r.features.forEach((f, i) => {
    if (f.type !== 'channel' || !f.ember) return
    const e = channelDistance(f, x, z, r.seed + i * 1009) - f.half * 0.62
    if (e < d) {
      d = e
      heat = f.ember
    }
  })
  return { d, heat }
}

const band = (v: number, [lo, hi]: readonly [number, number], soft: number): number =>
  smoothstep(lo - soft, lo + soft, v) * (1 - smoothstep(hi - soft, hi + soft, v))

/** Share of each ground layer at a point (four numbers that add up to 1). `slope` in degrees. */
export function layerWeights(layers: readonly GroundLayer[], x: number, z: number, h: number, slope: number, seed: number, out: number[]): number[] {
  for (let i = 0; i < 4; i++) out[i] = i === 0 ? 1 : 0
  for (let i = 1; i < layers.length; i++) {
    const g = layers[i]
    let k = g.strength ?? 1
    if (g.slope) k *= band(slope, g.slope, Math.max(1.5, (g.slope[1] - g.slope[0]) * 0.1))
    if (g.elevation) k *= band(h + noise2(x / 6, z / 6, seed + i) * 0.7, g.elevation, Math.min(1.2, (g.elevation[1] - g.elevation[0]) * 0.2))
    if (g.distance) k *= band(Math.hypot(x, z) + noise2(x / 9, z / 9, seed + 7 + i) * 4, g.distance, 2.5)
    if (k > 0 && g.patches) {
      const { size, cover } = g.patches
      const n = fbm2(x / size, z / size, 4, seed + 100 * i) * 1.35 + 0.5
      k *= smoothstep(1 - cover - 0.14, 1 - cover + 0.14, n)
    }
    for (let j = 0; j < i; j++) out[j] *= 1 - k
    out[i] = k
  }
  return out
}

/** Metres outside the paving (negative: on it). */
export function pavingDistance(p: Paving, x: number, z: number, seed: number): number {
  let d = 99
  for (const s of p.shapes) d = Math.min(d, shapeDistance(s, x, z))
  if (d > 6) return d
  if (p.fray) d += fbm2(x / 2.6, z / 2.6, 3, seed + 61) * 2 * p.fray
  // slabs lost in clumps
  if (p.gone && d < 0) {
    const n = fbm2(x / 4.5, z / 4.5, 3, seed + 62) + 0.5 + (hash01(Math.floor(x / 0.7), Math.floor(z / 0.7), 0, seed) - 0.5) * 0.16
    d = Math.max(d, (p.gone * 0.85 - n) * 3.2)
  }
  return d
}

function shapeDistance(s: PavingShape, x: number, z: number): number {
  if (s.shape === 'rect') return rectDistance(x - s.x, z - s.z, s.halfX, s.halfZ, s.yaw ?? 0)
  const r = Math.hypot(x - s.x, z - s.z)
  return Math.max(s.inner - r, r - s.outer)
}
