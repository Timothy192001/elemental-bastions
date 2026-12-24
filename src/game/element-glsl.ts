// What the fire, lightning and air shaders share: one small noise texture made once on the device, and the GLSL that
// reads it. A lookup in it stands in for the four hashed corners (times three octaves) those shaders used to work out for
// every pixel, so a flame can be read four or five times over (layers, warps, licks) and still cost a phone less.
import * as THREE from 'three'

export const FLOW_TEX = {
  /** texels a side; lumps a side in the first octave (the texture tiles) */
  size: 128,
  cells: 8,
}

/** A lattice value 0..1. */
function lat(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth noise at (u, v) of the tile (0..1), `n` lumps a side, tiling. */
function tiled(u: number, v: number, n: number, seed: number): number {
  const x = u * n, y = v * n
  const xi = Math.floor(x), yi = Math.floor(y)
  let fx = x - xi, fy = y - yi
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const x0 = xi % n, x1 = (xi + 1) % n, y0 = yi % n, y1 = (yi + 1) % n
  const a = lat(x0, y0, seed), b = lat(x1, y0, seed), c = lat(x0, y1, seed), d = lat(x1, y1, seed)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/**
 * The noise as bytes, RGBA, every channel stretched to the whole 0..1:
 *   r, g  billows (two different ones)   b  thin bright filaments (lightning veins, streaks of wind)   a  fine grain
 */
export function flowNoiseBytes(size = FLOW_TEX.size, cells = FLOW_TEX.cells): Uint8Array<ArrayBuffer> {
  const n = size * size
  const raw = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const i = y * size + x
      raw[0][i] = tiled(u, v, cells, 1) * 0.55 + tiled(u, v, cells * 2, 2) * 0.28 + tiled(u, v, cells * 4, 3) * 0.17
      raw[1][i] = tiled(u, v, cells, 4) * 0.55 + tiled(u, v, cells * 2, 5) * 0.28 + tiled(u, v, cells * 4, 6) * 0.17
      // a filament runs where a billow crosses its middle
      const r1 = 1 - Math.abs(tiled(u, v, cells, 7) * 0.8 + tiled(u, v, cells * 2, 8) * 0.2 - 0.5) * 2
      const r2 = 1 - Math.abs(tiled(u, v, cells * 2, 9) * 0.8 + tiled(u, v, cells * 4, 10) * 0.2 - 0.5) * 2
      raw[2][i] = Math.max(r1 ** 3, r2 ** 3 * 0.75)
      raw[3][i] = tiled(u, v, cells * 2, 11) * 0.6 + tiled(u, v, cells * 4, 12) * 0.4
    }
  }
  const out = new Uint8Array(n * 4)
  raw.forEach((ch, c) => {
    let lo = Infinity, hi = -Infinity
    for (const v of ch) {
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    for (let i = 0; i < n; i++) out[i * 4 + c] = Math.round(((ch[i] - lo) / (hi - lo)) * 255)
  })
  return out
}

const NOISE_UNIFORM: { value: THREE.DataTexture | null } = { value: null }

/** The `uNoise` uniform: one object shared by every material that reads it. */
export function noiseUniform(): { value: THREE.DataTexture | null } {
  if (!NOISE_UNIFORM.value) {
    const t = new THREE.DataTexture(flowNoiseBytes(), FLOW_TEX.size, FLOW_TEX.size, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    // no mipmaps: what is wound round a tube jumps from 1 to 0 at its seam, and a mipmap would show that as a line
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.needsUpdate = true
    NOISE_UNIFORM.value = t
  }
  return NOISE_UNIFORM
}

/** Fragment helpers. Coordinates are in tiles: 1.0 is the texture's whole width (8 billows). */
export const FLOW_GLSL = /* glsl */ `
  uniform sampler2D uNoise;
  vec4 ebNoise(vec2 p) { return texture2D(uNoise, p); }
  // fire by heat, as burning soot shines: a sooty crimson where it goes out, a deep red-orange body, amber, and a
  // white-gold heart (far brighter than white: it blooms)
  vec3 ebFire(float k) {
    vec3 c = mix(vec3(0.075, 0.012, 0.006), vec3(0.5, 0.045, 0.006), smoothstep(0.0, 0.2, k));
    c = mix(c, vec3(1.25, 0.24, 0.018), smoothstep(0.14, 0.42, k));
    c = mix(c, vec3(1.5, 0.56, 0.06), smoothstep(0.4, 0.7, k));
    return mix(c, vec3(2.1, 1.5, 0.68), smoothstep(0.68, 1.0, k));
  }
  // wind by how tight its lines are drawn: a cool shade that shows against a bright sky, white lines that show on grass
  vec3 ebWind(float k) { return mix(vec3(0.26, 0.46, 0.54), vec3(1.02, 1.32, 1.36), clamp(k, 0.0, 1.0)); }
  // air by the way it goes: q runs round or along with it, s lies across. Broad soft streaks with finer ones in them,
  // 0..1, never a drawn line (x: how much air there is, y: how bright its streaks are)
  vec2 ebStreak(vec2 q, vec2 s) {
    float w = ebNoise(vec2(q.x * 0.5 + s.y, s.x * 0.5)).g - 0.5;
    float a = ebNoise(vec2(q.x, s.x + s.y + w * 0.12)).r;
    float b = ebNoise(vec2(q.x * 2.0 + 0.3, s.x * 3.1 - s.y + w * 0.2)).g;
    float c = ebNoise(vec2(q.x * 3.0 - 0.2, s.x * 7.3 + s.y)).r;
    float d = a * 0.55 + b * 0.32 + c * 0.2;
    return vec2(smoothstep(0.4, 0.82, d), smoothstep(0.56, 0.92, d));
  }
  // lightning: violet-blue halo, cyan sheath, white core
  vec3 ebBolt(float k) {
    vec3 c = mix(vec3(0.1, 0.16, 0.95), vec3(0.2, 0.78, 1.25), smoothstep(0.0, 0.5, k));
    return mix(c, vec3(1.9, 2.05, 2.15), smoothstep(0.5, 1.0, k));
  }
`

/** Colour laid over what is behind it by its own alpha, and glowing by whatever it has beyond that (alpha 0 only adds). */
export const OVER_AND_GLOW = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const
