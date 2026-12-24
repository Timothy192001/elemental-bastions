// What the landmarks are made of: physically based materials with weather painted in by the shader, and the moving ones
// (ice, water, lava, wind, cloth). One set per faction, shared by every landmark of it and given back with the last.
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'

export type SurfaceId =
  | 'wall' | 'ashlar' | 'rock' | 'pave' | 'metal' | 'trim' | 'roof' | 'dark'
  | 'glass' | 'glow' | 'pool' | 'fall' | 'stream' | 'lava' | 'lavafall' | 'cloth' | 'wind' | 'leaf'

type Uniforms = Record<string, THREE.IUniform>

// ---------- textures ----------

const NOISE = 256

/** Tiling noise: r broad clouds, g cracks (0 on the crack), b fine grain, a one value per cell. */
export function noiseBytes(size = NOISE): Uint8Array<ArrayBuffer> {
  const rnd = makeRng(90210)
  const out = new Uint8Array(size * size * 4)
  const fbm = (base: number, octaves: number): Float32Array => {
    const sum = new Float32Array(size * size)
    let amp = 0.5
    let total = 0
    for (let o = 0, n = base; o < octaves; o++, n *= 2) {
      const grid = Float32Array.from({ length: n * n }, rnd)
      for (let y = 0; y < size; y++) {
        const gy = (y / size) * n, y0 = Math.floor(gy), fy = gy - y0, v = fy * fy * (3 - 2 * fy)
        const a = (y0 % n) * n, b = ((y0 + 1) % n) * n
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * n, x0 = Math.floor(gx), fx = gx - x0, u = fx * fx * (3 - 2 * fx)
          const c = x0 % n, d = (x0 + 1) % n
          sum[y * size + x] += amp * ((grid[a + c] * (1 - u) + grid[a + d] * u) * (1 - v) + (grid[b + c] * (1 - u) + grid[b + d] * u) * v)
        }
      }
      total += amp
      amp *= 0.55
    }
    let lo = 1, hi = 0
    for (let i = 0; i < sum.length; i++) { sum[i] /= total; lo = Math.min(lo, sum[i]); hi = Math.max(hi, sum[i]) }
    for (let i = 0; i < sum.length; i++) sum[i] = (sum[i] - lo) / (hi - lo)
    return sum
  }
  const broad = fbm(4, 6)
  const fine = fbm(24, 4)
  const N = 9
  const px = Float32Array.from({ length: N * N }, rnd)
  const py = Float32Array.from({ length: N * N }, rnd)
  const id = Float32Array.from({ length: N * N }, rnd)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x
    const gx = (x / size) * N + (broad[i] - 0.5) * 0.7, gy = (y / size) * N + (broad[(i + 7919) % (size * size)] - 0.5) * 0.7
    const cx = Math.floor(gx), cy = Math.floor(gy)
    let a = 9, b = 9, who = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = ((cy + dy + N) % N) * N + ((cx + dx + N) % N)
      const d = Math.hypot(cx + dx + px[k] - gx, cy + dy + py[k] - gy)
      if (d < a) { b = a; a = d; who = id[k] } else if (d < b) b = d
    }
    out[i * 4] = broad[i] * 255
    out[i * 4 + 1] = Math.min(1, (b - a) * 2.2) * 255
    out[i * 4 + 2] = fine[i] * 255
    out[i * 4 + 3] = who * 255
  }
  return out
}

interface Shared {
  noise: THREE.DataTexture
  files: Map<string, THREE.Texture>
  uses: number
  live: boolean
}
let shared: Shared | null = null

function useShared(): Shared {
  if (!shared) {
    const noise = new THREE.DataTexture(noiseBytes(), NOISE, NOISE, THREE.RGBAFormat)
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping
    noise.magFilter = THREE.LinearFilter
    noise.minFilter = THREE.LinearMipmapLinearFilter
    noise.generateMipmaps = true
    noise.needsUpdate = true
    shared = { noise, files: new Map(), uses: 0, live: true }
  }
  shared.uses++
  return shared
}

function dropShared(s: Shared): void {
  if (--s.uses > 0) return
  s.live = false
  s.noise.dispose()
  for (const t of s.files.values()) t.dispose()
  if (shared === s) shared = null
}

/** One of the game's own scanned textures; a plain pixel stands in until it is here (and in node, for good). */
function scanned(s: Shared, base: string, file: string, color: boolean): THREE.Texture {
  const known = s.files.get(base + file)
  if (known) return known
  const px = color ? [150, 150, 150, 255] : [128, 128, 255, 255]
  const t: THREE.Texture = new THREE.DataTexture(new Uint8Array(px), 1, 1, THREE.RGBAFormat)
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  s.files.set(base + file, t)
  if (typeof document !== 'undefined') {
    new THREE.ImageLoader().load(`${base}${file}.jpg`, (img) => {
      if (!s.live) return
      // A picture of another size needs a new place on the graphics card.
      t.dispose()
      const real = t as THREE.Texture & { isDataTexture?: boolean }
      real.isDataTexture = false
      t.image = img
      t.flipY = true
      t.generateMipmaps = true
      t.unpackAlignment = 4
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.magFilter = THREE.LinearFilter
      t.anisotropy = 4
      t.needsUpdate = true
    }, undefined, () => { /* the plain pixel stays */ })
  }
  return t
}

// ---------- shader layers ----------

interface Layer {
  key: string
  vertex?: string
  vertexPars?: string
  pars?: string
  /** In place of the texture lookup: works on `diffuseColor`. */
  color?: string
  rough?: string
  normal?: string
  glow?: string
}

function layer(mat: THREE.Material, uniforms: Uniforms, l: Layer): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    const names = 'uniform sampler2D uNoise; uniform float uTime; uniform float uGlow; uniform float uDay;'
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLmP; varying vec3 vLmN; varying vec3 vLmV; varying vec2 vLmUv;
        uniform float uTile; uniform float uTime; ${l.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLmP = position; vLmN = normal; vLmUv = uv;
        #ifdef USE_INSTANCING
          vLmP = (instanceMatrix * vec4(position, 1.0)).xyz; vLmN = normalize(mat3(instanceMatrix) * normal);
          vLmUv = uv + vec2(instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 0.37, instanceMatrix[3].y * 0.53);
        #endif
        vLmV = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - vLmP;
        #ifdef USE_MAP
          vMapUv = vLmUv * uTile;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = vLmUv * uTile;
        #endif
        ${l.vertex ?? ''}`)
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLmP; varying vec3 vLmN; varying vec3 vLmV; varying vec2 vLmUv; ${names} ${l.pars ?? ''}`)
    if (l.color) f = f.replace('#include <map_fragment>', '').replace('#include <color_fragment>', l.color)
    if (l.rough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${l.rough}`)
    if (l.normal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${l.normal}`)
    if (l.glow) f = f.replace('#include <emissivemap_fragment>', l.glow)
    sh.fragmentShader = f
  }
  mat.customProgramCacheKey = () => `eb-landmark-${l.key}`
}

/** Scanned stone and worked metal: tone, rain streaks, grime at the foot, and what settles on top. */
const WEATHERED: Layer = {
  key: 'weathered',
  pars: `uniform float uMean; uniform float uSat; uniform float uGrime; uniform vec3 uTop; uniform float uTopK; uniform float uVein;
    float lmL = 1.0; float lmTop = 0.0; float lmWear = 0.5;`,
  color: `
    #ifdef USE_MAP
      vec3 lmT = mix(texture2D(map, vMapUv).rgb, texture2D(map, vMapUv * 0.37 + 0.31).rgb, 0.3);
      lmL = dot(lmT, vec3(0.3, 0.59, 0.11)) / uMean;
      diffuseColor.rgb *= mix(vec3(lmL), lmT / uMean, uSat);
    #endif
    #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
      diffuseColor.rgb *= vColor;
    #endif
    vec4 lmA = texture2D(uNoise, vLmP.xz * 0.023 + vLmP.y * vec2(0.017, 0.011));
    vec4 lmB = texture2D(uNoise, vLmP.zy * 0.13 + vLmP.x * vec2(0.11, 0.07));
    float lmSide = 1.0 - abs(vLmN.y);
    float lmRain = texture2D(uNoise, vec2((vLmP.x * 0.73 + vLmP.z) * 0.11, vLmP.y * 0.009)).r;
    lmWear = lmA.r * 0.6 + lmB.b * 0.4;
    diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * lmWear, uGrime);
    diffuseColor.rgb *= 1.0 - uGrime * 0.55 * lmSide * smoothstep(0.52, 0.8, lmRain);
    diffuseColor.rgb *= mix(1.0 - 0.45 * uGrime, 1.0, smoothstep(0.0, 3.5, vLmP.y + lmA.r * 2.0));
    lmTop = uTopK * smoothstep(0.4, 0.85, vLmN.y + (lmB.r - 0.5) * 0.9 + (lmA.r - 0.5) * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, uTop * (0.72 + 0.56 * lmB.b), lmTop);`,
  rough: `roughnessFactor = clamp(roughnessFactor * (0.82 + 0.4 * lmWear) + (1.0 - lmL) * 0.12, 0.08, 1.0);
    roughnessFactor = mix(roughnessFactor, 0.92, lmTop);`,
  glow: `
    totalEmissiveRadiance = vec3(0.0);
    if (uVein > 0.0) {
      float lmC = texture2D(uNoise, vec2(vLmP.x + vLmP.z * 0.8, vLmP.y * 0.62) * 0.052).g;
      float lmK = (1.0 - smoothstep(0.0, 0.07, lmC)) * smoothstep(0.45, 0.72, texture2D(uNoise, vLmP.xy * 0.011 + vLmP.z * 0.013 + vec2(0.0, -uTime * 0.012)).r);
      totalEmissiveRadiance += emissive * lmK * uVein * uGlow * (0.8 + 0.2 * sin(uTime * 1.3 + vLmP.y * 0.2));
    }`,
}

/** Old ice: seen into, with cracks at three depths, a lit heart, and frost on its cut edges (colour red) and ledges. */
const GLASS: Layer = {
  key: 'ice',
  pars: `uniform vec3 uDeep; uniform vec3 uPale; uniform vec3 uHeart; float lmFrost = 0.0; float lmF = 0.0;
    vec2 lmWay(vec3 p, vec3 n) { return abs(n.y) > 0.75 ? p.xz : vec2(dot(p.xz, normalize(vec2(-n.z, n.x) + 1e-4)), p.y); }`,
  color: `
    vec3 lmV = normalize(vLmV);
    vec3 lmN = normalize(vLmN);
    lmF = pow(1.0 - clamp(dot(lmV, lmN), 0.0, 1.0), 3.0);
    vec3 lmIn = -lmV / max(dot(lmV, lmN), 0.28);
    vec2 lmU = lmWay(vLmP, lmN);
    float lmCloud = texture2D(uNoise, lmU * vec2(0.05, 0.021)).r;
    float lmC1 = texture2D(uNoise, lmU * vec2(0.09, 0.034) + 0.13).g;
    vec4 lmD2 = texture2D(uNoise, lmWay(vLmP + lmIn * 0.7, lmN) * vec2(0.071, 0.027) + 0.41);
    vec4 lmD3 = texture2D(uNoise, lmWay(vLmP + lmIn * 1.9, lmN) * vec2(0.043, 0.019) + 0.77);
    float lmCracks = 0.55 * (1.0 - smoothstep(0.0, 0.05, lmC1)) + 0.42 * (1.0 - smoothstep(0.0, 0.09, lmD2.g)) + 0.3 * (1.0 - smoothstep(0.0, 0.16, lmD3.g));
    vec3 lmBody = mix(uDeep, uPale, clamp(0.12 + 0.6 * lmD3.r * lmD2.r + 0.35 * lmCloud * lmCloud, 0.0, 1.0));
    lmBody = mix(lmBody, vec3(0.86, 0.95, 1.0), clamp(lmCracks, 0.0, 0.75) * 0.7);
    float lmGrain = texture2D(uNoise, lmU * 0.31).b;
    lmFrost = clamp(vColor.r * 0.75 + smoothstep(0.35, 0.8, lmN.y + lmCloud * 0.4 - 0.2) + smoothstep(0.62, 0.86, lmCloud) * 0.5, 0.0, 1.0) * (0.55 + 0.45 * lmGrain);
    diffuseColor.rgb = mix(lmBody, vec3(0.87, 0.93, 0.98), lmFrost);`,
  rough: `roughnessFactor = mix(roughnessFactor + 0.16 * lmGrain * lmCloud, 0.8, lmFrost);`,
  normal: `
    vec2 lmE = vec2(0.006, 0.0);
    float lmH = texture2D(uNoise, lmU * vec2(0.075, 0.03)).r;
    normal = normalize(normal + 0.9 * (lmH - texture2D(uNoise, lmU * vec2(0.075, 0.03) + lmE.xy).r) * normalize(cross(normal, vec3(0.0, 1.0, 0.01)))
      + 0.9 * (lmH - texture2D(uNoise, lmU * vec2(0.075, 0.03) + lmE.yx).r) * vec3(0.0, 1.0, 0.0));`,
  glow: `
    float lmRise = 0.5 + 0.5 * sin(vLmP.y * 0.16 - uTime * 0.7 + lmD3.r * 5.0);
    totalEmissiveRadiance += uHeart * uGlow * (1.0 - lmFrost) * (0.03 + (1.0 - lmF) * (0.07 * lmD3.r + 0.16 * pow(lmRise, 5.0) * lmD2.r));`,
}

const POOL: Layer = {
  key: 'pool',
  pars: `uniform vec3 uDeep; uniform vec3 uPale; float lmFoam = 0.0;`,
  color: `
    vec2 lmU = vLmP.xz;
    float lmW1 = texture2D(uNoise, lmU * 0.05 + uTime * vec2(0.012, 0.009)).r;
    float lmW2 = texture2D(uNoise, lmU * 0.11 - uTime * vec2(0.015, 0.02)).b;
    float lmWeb = texture2D(uNoise, lmU * 0.12 + lmW1 * 0.12 + uTime * 0.01).g;
    lmFoam = smoothstep(0.42, 0.95, vColor.r * (0.55 + 0.9 * lmW2) + 0.12 * lmW1);
    vec3 lmB = mix(uDeep, uPale, 0.25 + 0.5 * lmW1);
    lmB += uPale * 0.35 * (1.0 - smoothstep(0.0, 0.12, lmWeb));
    diffuseColor.rgb = mix(lmB, vec3(0.9, 0.96, 0.98), lmFoam);`,
  rough: `roughnessFactor = mix(roughnessFactor, 0.75, lmFoam);`,
  normal: `
    vec2 lmQ = lmU * 0.17 + uTime * vec2(0.02, -0.013); vec2 lmQ2 = lmU * 0.09 - uTime * vec2(0.011, 0.017);
    float lmH0 = texture2D(uNoise, lmQ).r + texture2D(uNoise, lmQ2).r;
    float lmHx = texture2D(uNoise, lmQ + vec2(0.008, 0.0)).r + texture2D(uNoise, lmQ2 + vec2(0.008, 0.0)).r;
    float lmHz = texture2D(uNoise, lmQ + vec2(0.0, 0.008)).r + texture2D(uNoise, lmQ2 + vec2(0.0, 0.008)).r;
    normal = normalize(normal + (viewMatrix * vec4(lmH0 - lmHx, 0.0, lmH0 - lmHz, 0.0)).xyz * 1.6);`,
}

/** Falling or running water; colour red = how much of it there is (0 at the edges). */
const FALL: Layer = {
  key: 'fall',
  pars: `uniform vec3 uDeep; uniform vec3 uPale; uniform float uSpeed; uniform float uThin; float lmS = 0.0;`,
  color: `
    float lmA = texture2D(uNoise, vec2(vLmUv.x * 0.21, vLmUv.y * 0.022 - uTime * 0.16 * uSpeed)).r;
    float lmC = texture2D(uNoise, vec2(vLmUv.x * 0.55 + 0.3, vLmUv.y * 0.045 - uTime * 0.27 * uSpeed)).b;
    lmS = clamp(lmA * 0.85 + lmC * 0.6 - 0.2, 0.0, 1.0);
    diffuseColor.rgb = mix(mix(uDeep, uPale, lmS), vec3(0.93, 0.98, 1.0), smoothstep(0.55, 0.9, lmS));
    diffuseColor.a = clamp(smoothstep(uThin, uThin + 0.38, lmS * 0.8 + vColor.r * 0.45) * smoothstep(0.0, 0.3, vColor.r), 0.0, 1.0) * opacity;`,
  glow: `totalEmissiveRadiance = emissive * uGlow * (0.25 + lmS);`,
}

/** Molten rock under a skin that tears and closes; runs along uv.y. */
const LAVA: Layer = {
  key: 'lava',
  pars: `uniform float uSpeed; uniform float uCrust;`,
  color: `
    vec2 lmU = vLmUv * 0.085 + vec2(0.0, -uTime * 0.014 * uSpeed);
    vec2 lmO = vec2(texture2D(uNoise, lmU * 0.7 + uTime * 0.004).r, texture2D(uNoise, lmU * 0.7 + 0.5 - uTime * 0.005).r) - 0.5;
    vec4 lmA = texture2D(uNoise, lmU + lmO * 0.16);
    vec4 lmC = texture2D(uNoise, lmU * 2.7 - lmO * 0.2 + vec2(0.0, -uTime * 0.01 * uSpeed));
    float lmHeat = clamp((1.0 - smoothstep(0.02, 0.4, lmA.g)) * 0.85 + smoothstep(0.42, 0.8, lmA.r) * 0.75 + (1.0 - smoothstep(0.0, 0.2, lmC.g)) * 0.35 - uCrust + vColor.r - 0.5, 0.0, 1.0);
    vec3 lmSkin = vec3(0.028, 0.014, 0.012) * (0.6 + lmC.b);
    diffuseColor.rgb = mix(lmSkin, vec3(0.85, 0.075, 0.008), smoothstep(0.05, 0.4, lmHeat));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.7, 0.36, 0.035), smoothstep(0.32, 0.75, lmHeat));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(2.5, 1.05, 0.17), smoothstep(0.75, 1.0, lmHeat));
    diffuseColor.rgb *= 0.7 + 0.3 * uGlow;`,
}

/** Lamplight and carved light: brighter where the vertex colour is. */
const GLOW: Layer = {
  key: 'glow',
  color: `diffuseColor.rgb *= vColor * uGlow * (0.86 + 0.14 * sin(uTime * 1.6 + vLmP.y * 0.35 + vLmP.x * 0.2)) * (0.75 + 0.5 * texture2D(uNoise, vLmP.xy * 0.05 + vec2(vLmP.z * 0.04, -uTime * 0.03)).r);`,
}

/** Woven cloth: colour as painted, alpha of the wave = uv.y (0 where it is held, metres from there). */
const CLOTH: Layer = {
  key: 'cloth',
  vertexPars: `uniform float uSway;`,
  vertex: `
    float lmFree = clamp(uv.y * 0.22, 0.0, 1.0);
    float lmPh = vLmP.x * 0.35 + vLmP.z * 0.41;
    float lmWv = sin(uTime * 3.1 + lmPh - uv.y * 1.5) + 0.5 * sin(uTime * 5.3 + lmPh * 1.7 - uv.y * 2.7 + uv.x * 1.3);
    transformed += normal * lmWv * lmFree * uSway;`,
  color: `
    diffuseColor.rgb *= vColor;
    float lmWe = 0.5 + 0.5 * sin(vLmUv.x * 150.0) * sin(vLmUv.y * 150.0);
    float lmN2 = texture2D(uNoise, vLmUv * 0.16 + vLmP.xz * 0.02).r;
    diffuseColor.rgb *= (0.72 + 0.5 * lmN2) * (0.94 + 0.12 * lmWe);`,
  // Thin cloth lets some of the light from behind through.
  glow: `totalEmissiveRadiance += diffuseColor.rgb * 0.07;`,
}

const WIND: Layer = {
  key: 'wind',
  color: `
    float lmA = texture2D(uNoise, vec2(vLmUv.x * 0.09, vLmUv.y * 0.017 - uTime * 0.075)).r;
    float lmC = texture2D(uNoise, vec2(vLmUv.x * 0.3, vLmUv.y * 0.03 - uTime * 0.13)).b;
    diffuseColor.rgb *= uDay;
    diffuseColor.a = opacity * vColor.r * smoothstep(0.42, 0.85, lmA * 0.75 + lmC * 0.4);`,
}

// ---------- the sets ----------

interface StoneSpec { color: number; top: number; topK: number; grime: number; sat: number; rough?: number }
interface MetalSpec { color: number; top: number; topK: number; rough: number; metal?: number }
interface Set {
  wall: StoneSpec
  ashlar: StoneSpec
  rock: StoneSpec
  pave: StoneSpec
  metal: MetalSpec
  trim: MetalSpec
  roof: MetalSpec
  glow: number
  deep: number
  pale: number
}

// Colours are what the stone looks like; the scan gives only its grain (and `sat` of its own hue).
export const SETS: Readonly<Record<FactionId, Set>> = {
  tide: {
    wall: { color: 0xa9b9c4, top: 0xeef5fa, topK: 1, grime: 0.6, sat: 0.15 },
    ashlar: { color: 0xcdd8de, top: 0xf2f8fc, topK: 0.9, grime: 0.5, sat: 0.25 },
    rock: { color: 0x7d92a3, top: 0xeef5fa, topK: 1, grime: 0.6, sat: 0.15 },
    pave: { color: 0x9fb0bb, top: 0xe4eef4, topK: 0.35, grime: 0.6, sat: 0.2 },
    metal: { color: 0xc3ccd4, top: 0xdfeaf0, topK: 0.25, rough: 0.34 },
    trim: { color: 0x4f7fa8, top: 0xdfeaf0, topK: 0.3, rough: 0.4 },
    roof: { color: 0x2f5878, top: 0xeef5fa, topK: 0.9, rough: 0.5 },
    glow: 0x7fdcff, deep: 0x0b4a78, pale: 0x8fd2ec,
  },
  stone: {
    wall: { color: 0x8d8a78, top: 0x4c5a26, topK: 0.95, grime: 0.8, sat: 0.4 },
    ashlar: { color: 0xa59f8a, top: 0x55632c, topK: 0.8, grime: 0.75, sat: 0.45 },
    rock: { color: 0x7c7868, top: 0x4a5a24, topK: 1, grime: 0.8, sat: 0.4 },
    pave: { color: 0x847f6e, top: 0x57622f, topK: 0.4, grime: 0.8, sat: 0.4 },
    metal: { color: 0xa9763a, top: 0x4f8a74, topK: 0.7, rough: 0.42 },
    trim: { color: 0x8a6a3a, top: 0x4f8a74, topK: 0.8, rough: 0.5 },
    roof: { color: 0x3f4a48, top: 0x4c5a26, topK: 0.8, rough: 0.6 },
    glow: 0x7dff5e, deep: 0x1d5620, pale: 0x8dff78,
  },
  flame: {
    wall: { color: 0x47403f, top: 0x57504c, topK: 0.7, grime: 0.8, sat: 0.2 },
    ashlar: { color: 0x544a48, top: 0x5e5652, topK: 0.7, grime: 0.8, sat: 0.2 },
    rock: { color: 0x35302f, top: 0x55504d, topK: 0.6, grime: 0.8, sat: 0.2 },
    pave: { color: 0x423b39, top: 0x57504c, topK: 0.5, grime: 0.7, sat: 0.2 },
    metal: { color: 0x3b3836, top: 0x4a2f22, topK: 0.4, rough: 0.52, metal: 0.8 },
    trim: { color: 0xb07a35, top: 0x4a3a2a, topK: 0.4, rough: 0.38 },
    roof: { color: 0x5a1a18, top: 0x57504c, topK: 0.5, rough: 0.55 },
    glow: 0xff8a34, deep: 0x5a0c06, pale: 0xff9a40,
  },
  gale: {
    wall: { color: 0xc9c4b3, top: 0x8e9468, topK: 0.5, grime: 0.6, sat: 0.35 },
    ashlar: { color: 0xe2ddcd, top: 0xb9b797, topK: 0.4, grime: 0.55, sat: 0.35 },
    rock: { color: 0x9c9585, top: 0x74803f, topK: 1, grime: 0.7, sat: 0.45 },
    pave: { color: 0xb9b3a2, top: 0x8e9468, topK: 0.35, grime: 0.6, sat: 0.35 },
    metal: { color: 0xb98a4a, top: 0x5fa08a, topK: 0.45, rough: 0.33 },
    trim: { color: 0xd9b25c, top: 0xa88a4a, topK: 0.3, rough: 0.28 },
    roof: { color: 0x4f8478, top: 0x7fb5a2, topK: 0.6, rough: 0.55, metal: 0.45 },
    glow: 0xfff0c8, deep: 0x8fb4c4, pale: 0xf3f7fb,
  },
}

/** Mean brightness of the scans (linear), so a colour above comes out as written. */
const SCAN = {
  wall: { col: 'japanese_stone_wall_col', nor: 'japanese_stone_wall_nor', mean: 0.197, tile: 1 / 6.5, bump: 1.1 },
  ashlar: { col: 'rock_boulder_dry_col', nor: 'rock_boulder_dry_nor', mean: 0.35, tile: 1 / 4.2, bump: 0.8 },
  rock: { col: 'rock_boulder_dry_col', nor: 'rock_face_nor', mean: 0.35, tile: 1 / 7.5, bump: 1.6 },
  pave: { col: 'rock_tile_floor_col', nor: '', mean: 0.287, tile: 1 / 4.5, bump: 0 },
} as const

export class Surfaces {
  readonly noise: THREE.Texture
  readonly time: THREE.IUniform<number> = { value: 0 }
  readonly glow: THREE.IUniform<number> = { value: 1 }
  /** How much daylight falls on what is drawn unlit (smoke, mist, wind). */
  readonly day: THREE.IUniform<number> = { value: 1 }
  private made = new Map<SurfaceId, THREE.Material>()
  private from: Shared
  private uses = 0
  readonly faction: FactionId
  private base: string

  constructor(faction: FactionId, base: string) {
    this.faction = faction
    this.base = base
    this.from = useShared()
    this.noise = this.from.noise
  }

  hold(): this {
    this.uses++
    return this
  }

  drop(): void {
    if (--this.uses > 0) return
    for (const m of this.made.values()) m.dispose()
    this.made.clear()
    dropShared(this.from)
    for (const [k, v] of sets) if (v === this) sets.delete(k)
  }

  /** The uniforms every landmark shader reads. */
  common(extra: Uniforms = {}): Uniforms {
    return { uNoise: { value: this.noise }, uTime: this.time, uGlow: this.glow, uDay: this.day, uTile: { value: 1 }, ...extra }
  }

  get(id: SurfaceId): THREE.Material {
    let m = this.made.get(id)
    if (!m) {
      m = this.make(id)
      m.name = `eb-landmark-${this.faction}-${id}`
      this.made.set(id, m)
    }
    return m
  }

  private weathered(p: THREE.MeshStandardMaterialParameters, tile: number, mean: number, s: { top: number; topK: number; grime: number; sat: number }, vein = 0): THREE.Material {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...p })
    layer(m, this.common({
      uTile: { value: tile }, uMean: { value: mean }, uSat: { value: s.sat }, uGrime: { value: s.grime },
      uTop: { value: new THREE.Color(s.top) }, uTopK: { value: s.topK }, uVein: { value: vein },
    }), WEATHERED)
    return m
  }

  private make(id: SurfaceId): THREE.Material {
    const set = SETS[this.faction]
    const c = (v: number): THREE.IUniform => ({ value: new THREE.Color(v) })
    switch (id) {
      case 'wall': case 'ashlar': case 'rock': case 'pave': {
        const s = SCAN[id]
        const look = set[id]
        const vein = id === 'rock' && this.faction === 'stone' ? 1.1 : 0
        return this.weathered({
          color: look.color, roughness: look.rough ?? 0.88, metalness: 0,
          map: scanned(this.from, this.base, s.col, true),
          normalMap: s.nor ? scanned(this.from, this.base, s.nor, false) : null,
          normalScale: new THREE.Vector2(s.bump, s.bump),
          emissive: vein ? set.glow : 0x000000,
        }, s.tile, s.mean, look, vein)
      }
      case 'metal': case 'trim': case 'roof': {
        const look = set[id]
        return this.weathered({ color: look.color, roughness: look.rough, metalness: look.metal ?? 0.88, side: id === 'metal' ? THREE.DoubleSide : THREE.FrontSide }, 1, 1, { ...look, grime: 0.55, sat: 0 })
      }
      // Volcanic glass.
      case 'dark': return this.weathered({
        color: 0x16121a, roughness: 0.17, metalness: 0.05, emissive: set.glow,
        normalMap: scanned(this.from, this.base, 'rock_face_nor', false), normalScale: new THREE.Vector2(0.35, 0.35),
      }, 1 / 9, 1, { top: 0x4f4845, topK: 0.45, grime: 0.45, sat: 0 }, 2.4)
      case 'glass': {
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0 })
        layer(m, this.common({ uDeep: c(set.deep), uPale: c(set.pale), uHeart: c(set.glow) }), GLASS)
        return m
      }
      case 'pool': {
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.07, metalness: 0 })
        layer(m, this.common({ uDeep: c(0x0d3f58), uPale: c(0x4fa3bd) }), POOL)
        return m
      }
      case 'fall': case 'stream': {
        const run = id === 'stream'
        const m = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.25, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          emissive: run ? set.glow : 0x9cc8dc, emissiveIntensity: run ? 0.75 : 0.22, opacity: run ? 0.95 : 0.9,
        })
        layer(m, this.common({ uDeep: c(0x3f8fb4), uPale: c(0xb4dcea), uSpeed: { value: run ? 0.7 : 1.5 }, uThin: { value: run ? 0.1 : 0.34 } }), FALL)
        return m
      }
      case 'lava': case 'lavafall': {
        const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: id === 'lava' ? THREE.FrontSide : THREE.DoubleSide })
        layer(m, this.common({ uSpeed: { value: id === 'lava' ? 0.35 : 3.2 }, uCrust: { value: id === 'lava' ? 0.3 : 0.26 } }), LAVA)
        return m
      }
      case 'glow': {
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(set.glow).multiplyScalar(1.15), vertexColors: true })
        layer(m, this.common(), GLOW)
        return m
      }
      case 'cloth': {
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide })
        layer(m, this.common({ uSway: { value: 0.16 } }), CLOTH)
        return m
      }
      case 'leaf': return this.weathered({ roughness: 0.75, side: THREE.DoubleSide }, 1, 1, { top: 0x5a7028, topK: 0.2, grime: 0.5, sat: 0 })
      case 'wind': {
        const m = new THREE.MeshBasicMaterial({
          color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide,
        })
        layer(m, this.common(), WIND)
        return m
      }
    }
  }
}

const sets = new Map<string, Surfaces>()

/** The faction's materials, held once more; `drop()` when done with them. */
export function holdSurfaces(faction: FactionId, base: string): Surfaces {
  if (!FACTION_IDS.includes(faction)) throw new Error(`no such faction: ${String(faction)}`)
  const key = `${faction}|${base}`
  let s = sets.get(key)
  if (!s) sets.set(key, (s = new Surfaces(faction, base)))
  return s.hold()
}

/** How many material sets are alive (for the test that nothing is left behind). */
export function surfaceSetsAlive(): number {
  return sets.size
}
