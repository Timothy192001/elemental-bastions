// What everything in the yard is made of: one physically based material whose colour, height and roughness come from a
// stack of painted layers (wood, sacking, straw, rope, iron, stone ...). One material means one shader and very few draws.
// The layers are painted from noise when first needed, no files, and shared by every yard on the page.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { makeRng } from '../../core/index.ts'

export type Quality = 'low' | 'high'

/** Layer numbers, in the order they are painted. */
export const LAYER = { wood: 0, sack: 1, straw: 2, rope: 3, iron: 4, stone: 5, hide: 6, sand: 7, cloth: 8, vein: 9, ice: 10, lamp: 11 } as const
export type LayerId = keyof typeof LAYER
export const LAYER_IDS = Object.keys(LAYER) as LayerId[]
/** Metres one tile of each layer covers. */
export const TILE: Readonly<Record<LayerId, number>> = {
  wood: 0.7, sack: 0.2, straw: 0.42, rope: 0.12, iron: 0.6, stone: 1.1, hide: 0.36, sand: 2.4, cloth: 0.24, vein: 0.95, ice: 1.05, lamp: 0.3,
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const fract = (x: number): number => x - Math.floor(x)

/** A square of layered noise that meets itself at its edges, 0..1. */
function field(n: number, seed: number, first: number, octaves: number): Float32Array {
  const rnd = makeRng(seed)
  const out = new Float32Array(n * n)
  let amp = 1
  let sum = 0
  for (let o = 0, f = first; o < octaves && f <= n / 2; o++, f *= 2, amp *= 0.5) {
    const g = new Float32Array(f * f)
    for (let i = 0; i < g.length; i++) g[i] = rnd()
    sum += amp
    for (let y = 0; y < n; y++) {
      const v = (y / n) * f
      const y0 = Math.floor(v)
      const ty = smooth(0, 1, v - y0)
      const r0 = (y0 % f) * f
      const r1 = ((y0 + 1) % f) * f
      for (let x = 0; x < n; x++) {
        const u = (x / n) * f
        const x0 = Math.floor(u)
        const tx = smooth(0, 1, u - x0)
        const x1 = (x0 + 1) % f
        out[y * n + x] += amp * mix(mix(g[r0 + x0], g[r0 + x1], tx), mix(g[r1 + x0], g[r1 + x1], tx), ty)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum
  return out
}

interface Texel { h: number; r: number; g: number; b: number; rough: number; metal: number; glow: number }

export interface Painted {
  /** rgb colour (sRGB) and, in alpha, how much it glows. */
  colour: Uint8Array
  /** Slope x and y, roughness, metalness. */
  relief: Uint8Array
}

/** Paints one layer, `n` by `n` texels. */
export function paintLayer(id: LayerId, n: number): Painted {
  const seed = 9001 + LAYER[id] * 131
  const soft = field(n, seed, 4, 5)
  const fine = field(n, seed + 1, 16, 4)
  const at = (f: Float32Array, x: number, y: number): number => f[(((y | 0) % n) + n) % n * n + (((x | 0) % n) + n) % n]
  const c: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 0.8, metal: 0, glow: 0 }
  const rgb = (r: number, g: number, b: number, k: number): void => {
    c.r = r * k
    c.g = g * k
    c.b = b * k
  }
  // cell borders for cracks: distance to the second nearest point less that to the nearest
  const cells = 5
  const pts: number[] = []
  const rnd = makeRng(seed + 2)
  for (let i = 0; i < cells * cells; i++) pts.push(rnd() * 0.8 + 0.1, rnd() * 0.8 + 0.1)
  const crack = (u: number, v: number): number => {
    const px = u * cells
    const py = v * cells
    let a = 9
    let b = 9
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = Math.floor(px) + i
        const cy = Math.floor(py) + j
        const k = ((((cy % cells) + cells) % cells) * cells + (((cx % cells) + cells) % cells)) * 2
        const d = Math.hypot(cx + pts[k] - px, (cy + pts[k + 1] - py) * 0.7)
        if (d < a) {
          b = a
          a = d
        } else if (d < b) b = d
      }
    }
    return b - a
  }

  const paint: Record<LayerId, (x: number, y: number, u: number, v: number) => void> = {
    // grain runs along v; dark checks open in it
    wood: (x, y, u) => {
      const wander = at(soft, x, y * 0.25)
      const ring = 0.5 + 0.5 * Math.sin((u * 7 + wander * 2.6) * Math.PI * 2)
      const grain = at(fine, x * 3, y * 0.25)
      const check = smooth(0.68, 0.8, at(fine, x * 2 + 31, y * 0.125 + 7))
      c.h = 0.55 + ring * 0.16 + grain * 0.3 - check * 0.6
      rgb(0.58, 0.485, 0.385, 0.62 + ring * 0.16 + grain * 0.42 - check * 0.34)
      c.rough = 0.72 + grain * 0.18
    },
    // over and under, no two threads of one thickness
    sack: (x, y, u, v) => {
      const t = 22
      const a = Math.abs(Math.sin(u * t * Math.PI))
      const b = Math.abs(Math.sin(v * t * Math.PI))
      const over = (Math.floor(u * t) + Math.floor(v * t)) % 2 === 0
      const slub = at(fine, over ? x * 0.5 : x, over ? y : y * 0.5)
      c.h = (over ? a * 0.7 + b * 0.3 : b * 0.7 + a * 0.3) * (0.7 + slub * 0.5)
      rgb(0.68, 0.605, 0.49, 0.42 + c.h * 0.5 + (at(soft, x, y) - 0.5) * 0.45)
      c.rough = 0.94
    },
    // stalks run along u, bound every so often
    straw: (x, y, _u, v) => {
      const row = Math.floor(v * 26)
      const lift = at(fine, x * 0.25 + row * 17, row * 9)
      const round = Math.sin(fract(v * 26) * Math.PI)
      const gap = at(fine, x * 0.5, y * 2)
      c.h = round * (0.45 + lift * 0.6) - smooth(0.6, 0.8, gap) * 0.3
      rgb(0.8, 0.695, 0.475, 0.34 + c.h * 0.62 + (at(soft, x, y) - 0.5) * 0.3)
      c.rough = 0.84
    },
    // three strands laid slantwise
    rope: (x, y, u, v) => {
      const s = fract(u * 2 + v * 3)
      const round = Math.sin(s * Math.PI)
      const fibre = at(fine, x + y, y - x)
      c.h = round * 0.85 + fibre * 0.22
      rgb(0.66, 0.58, 0.45, 0.28 + c.h * 0.66)
      c.rough = 0.93
    },
    // beaten, darker in the hollows, rust where water stood
    iron: (x, y) => {
      const beat = at(soft, x * 2, y * 2)
      const rust = smooth(0.56, 0.72, at(soft, x + 40, y + 90)) * (0.4 + at(fine, x, y) * 0.8)
      const nick = smooth(0.7, 0.82, at(fine, x * 0.5, y * 4))
      c.h = beat * 0.75 + rust * 0.14 - nick * 0.18
      const k = 0.62 + beat * 0.5
      c.r = mix(0.5 * k, 0.4, rust)
      c.g = mix(0.51 * k, 0.225, rust)
      c.b = mix(0.53 * k, 0.12, rust)
      c.rough = mix(0.34 + beat * 0.22, 0.88, rust)
      c.metal = 0.92 * (1 - rust)
    },
    stone: (x, y) => {
      const big = at(soft, x, y)
      const grit = at(fine, x * 2, y * 2)
      const pit = smooth(0.64, 0.76, at(fine, x, y))
      const chisel = 0.5 + 0.5 * Math.sin(at(soft, x * 2, y) * 18)
      c.h = big * 0.7 + grit * 0.24 + chisel * 0.08 - pit * 0.4
      rgb(0.6, 0.59, 0.56, 0.52 + big * 0.44 + grit * 0.22 - pit * 0.22)
      c.rough = 0.82 + grit * 0.14
    },
    hide: (x, y) => {
      const pebble = at(fine, x * 2, y * 2)
      const wear = at(soft, x, y)
      const crease = smooth(0.6, 0.7, at(soft, x * 0.5 + 11, y * 3))
      c.h = pebble * 0.42 + wear * 0.3 - crease * 0.3
      rgb(0.44, 0.335, 0.255, 0.56 + wear * 0.62 + pebble * 0.16 - crease * 0.2)
      c.rough = 0.72 - wear * 0.24
    },
    // trodden: scuffs, raked lines, small stones
    sand: (x, y, _u, v) => {
      const big = at(soft, x, y)
      const rake = 0.5 + 0.5 * Math.sin((v * 34 + big * 2.2) * Math.PI * 2)
      const kept = smooth(0.42, 0.62, at(soft, x + 60, y + 20))
      const grit = at(fine, x * 3, y * 3)
      const pebble = smooth(0.74, 0.8, at(fine, x, y))
      c.h = big * 0.6 + rake * kept * 0.05 + grit * 0.16 + pebble * 0.35
      rgb(0.66, 0.605, 0.52, 0.58 + big * 0.36 + rake * kept * 0.03 + grit * 0.16 - pebble * 0.12)
      c.rough = 0.95 - pebble * 0.15
    },
    cloth: (x, y, u, v) => {
      const a = Math.abs(Math.sin(u * 30 * Math.PI))
      const b = Math.abs(Math.sin(v * 30 * Math.PI))
      const over = (Math.floor(u * 30) + Math.floor(v * 30)) % 2 === 0
      c.h = (over ? a : b) * 0.4 + at(soft, x, y) * 0.8
      rgb(0.8, 0.8, 0.8, 0.66 + at(soft, x, y) * 0.3 + (over ? a : b) * 0.14)
      c.rough = 0.9
    },
    // the faction's own rock: split, with light in the seams
    vein: (x, y, u, v) => {
      const warp = at(soft, x, y) - 0.5
      const gap = crack(u + warp * 0.34, v + at(soft, x + 50, y + 30) * 0.34 + (at(fine, x, y) - 0.5) * 0.05)
      const seam = 1 - smooth(0.01, 0.075, gap)
      const lit = 1 - smooth(0.0, 0.034, gap)
      const grit = at(fine, x * 2, y * 2)
      c.h = 0.5 + warp * 0.8 + grit * 0.2 - seam * 0.6
      rgb(0.66, 0.66, 0.66, 0.58 + warp * 0.6 + grit * 0.3 - seam * 0.36)
      c.rough = 0.5 + grit * 0.35
      c.glow = lit * smooth(0.5, 0.68, at(soft, x + 20, y + 70))
    },
    // clear ice: white where it has split, frost in drifts, mirror-smooth between
    ice: (x, y, u, v) => {
      const warp = at(soft, x, y) - 0.5
      const gap = crack(u + warp * 0.3, v + at(soft, x + 50, y + 30) * 0.3)
      const seam = (1 - smooth(0, 0.05, gap)) * smooth(0.4, 0.6, at(soft, x + 9, y + 44))
      const frost = smooth(0.5, 0.75, at(soft, x + 70, y + 12)) * (0.5 + at(fine, x * 2, y * 2) * 0.7)
      const deep = 0.5 + 0.5 * at(soft, x * 0.5 + 21, y * 2)
      c.h = 0.5 + warp * 0.35 + frost * 0.12 - seam * 0.16
      const white = Math.min(1, seam * 0.75 + frost * 0.6)
      c.r = mix(0.3 * deep, 0.88, white)
      c.g = mix(0.6 * deep, 0.94, white)
      c.b = mix(0.76 * deep, 0.97, white)
      c.rough = 0.1 + frost * 0.55 + seam * 0.3
      c.glow = 0.05 + seam * 0.1
    },
    lamp: (x, y) => {
      const p = at(soft, x, y)
      c.h = p * 0.3
      rgb(0.93, 0.8, 0.58, 0.8 + p * 0.25)
      c.rough = 0.8
      c.glow = 0.75 + p * 0.25
    },
  }

  const put = paint[id]
  const colour = new Uint8Array(n * n * 4)
  const relief = new Uint8Array(n * n * 4)
  const h = new Float32Array(n * n)
  const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255)
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i++) {
      c.metal = c.glow = 0
      put(x, y, (x + 0.5) / n, (y + 0.5) / n)
      h[i] = c.h
      colour[i * 4] = byte(c.r)
      colour[i * 4 + 1] = byte(c.g)
      colour[i * 4 + 2] = byte(c.b)
      colour[i * 4 + 3] = byte(c.glow)
      relief[i * 4 + 2] = byte(c.rough)
      relief[i * 4 + 3] = byte(c.metal)
    }
  }
  // slopes from the heights, the same however fine the picture is
  const k = n / 64
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i++) {
      const sx = (h[y * n + ((x + n - 1) % n)] - h[y * n + ((x + 1) % n)]) * k
      const sy = (h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x]) * k
      const l = Math.hypot(sx, sy, 1)
      relief[i * 4] = byte(0.5 + (sx / l) * 0.5)
      relief[i * 4 + 1] = byte(0.5 + (sy / l) * 0.5)
    }
  }
  return { colour, relief }
}

/** How each faction tints what it builds with (0xrrggbb), and the light in its seams. */
export interface YardPalette {
  wood: number
  stone: number
  sand: number
  vein: number
  iron: number
  hide: number
  cloth: number
  trim: number
  paint: readonly [number, number, number, number]
  glow: readonly [number, number, number]
}
export const PALETTES: Readonly<Record<FactionId, YardPalette>> = {
  stone: {
    wood: 0xc9b594, stone: 0xc4c2b2, sand: 0xd8cbb0, vein: 0x8f9484, iron: 0xd6d2c4, hide: 0xd9b48c, cloth: 0x4c7a3c, trim: 0xb9a25c,
    paint: [0xd9b23c, 0x3f7f38, 0xe0dac6, 0x2b3329], glow: [0.24, 0.72, 0.12],
  },
  tide: {
    wood: 0xc6c4bc, stone: 0xdfe8ee, sand: 0xd8dad4, vein: 0xb4dcf0, iron: 0xd9e6f0, hide: 0x9fa9b8, cloth: 0x2a6fae, trim: 0xc7d6df,
    paint: [0xe6c25a, 0x2470b4, 0xe9eef0, 0x16304e], glow: [0.2, 0.85, 1.5],
  },
  flame: {
    wood: 0x82685a, stone: 0x5f5a5a, sand: 0x8d7f76, vein: 0x4a4242, iron: 0x9c9290, hide: 0x9a6450, cloth: 0xa3242a, trim: 0xb8863c,
    paint: [0xe8b03a, 0xb3282b, 0xdccfb8, 0x241b1b], glow: [2.6, 0.62, 0.08],
  },
  gale: {
    wood: 0xe0cfb2, stone: 0xe8e4da, sand: 0xe0d6c0, vein: 0xe6e3dc, iron: 0xe4d8bc, hide: 0xe0bd94, cloth: 0xdf9a3e, trim: 0xd9b56a,
    paint: [0xe0a63a, 0x5f8fb4, 0xf1eee4, 0x4b5661], glow: [0.75, 1.0, 1.15],
  },
}

export interface Surfaces {
  readonly size: number
  readonly colour: THREE.DataArrayTexture
  readonly relief: THREE.DataArrayTexture
}
const shelf = new Map<number, { surfaces: Surfaces; users: number }>()

/** The painted layers at this size; every yard on the page shares them. Give them back with `release`. */
export function takeSurfaces(size: number): { surfaces: Surfaces; release: () => void } {
  let entry = shelf.get(size)
  if (!entry) {
    const px = size * size * 4
    const colour = new Uint8Array(px * LAYER_IDS.length)
    const relief = new Uint8Array(px * LAYER_IDS.length)
    LAYER_IDS.forEach((id, i) => {
      const p = paintLayer(id, size)
      colour.set(p.colour, px * i)
      relief.set(p.relief, px * i)
    })
    const texture = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace): THREE.DataArrayTexture => {
      const t = new THREE.DataArrayTexture(data, size, size, LAYER_IDS.length)
      t.format = THREE.RGBAFormat
      t.colorSpace = space
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.magFilter = THREE.LinearFilter
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.anisotropy = 4
      t.needsUpdate = true
      return t
    }
    entry = { surfaces: { size, colour: texture(colour, THREE.SRGBColorSpace), relief: texture(relief, THREE.NoColorSpace) }, users: 0 }
    shelf.set(size, entry)
  }
  const mine = entry
  mine.users++
  let held = true
  return {
    surfaces: mine.surfaces,
    release: () => {
      if (!held) return
      held = false
      if (--mine.users > 0) return
      mine.surfaces.colour.dispose()
      mine.surfaces.relief.dispose()
      shelf.delete(size)
    },
  }
}
/** Sizes held now (for the tests). */
export const surfacesHeld = (): number => shelf.size

/**
 * The yard's one material. A shape says per corner which layer it is (`aLayer`) and its tint (`color`); a target also
 * says what the elements left on it (`aMark`: scorch, wet, dust) and the light of the last blow (`aFlash`).
 */
export function yardMaterial(surfaces: Surfaces, faction: FactionId): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  m.name = `training-targets-${faction}`
  const own = {
    uYtColour: { value: surfaces.colour },
    uYtRelief: { value: surfaces.relief },
    uYtGlow: { value: new THREE.Vector3(...PALETTES[faction].glow) },
  }
  m.userData.uniforms = own
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aLayer;
varying vec3 vYtUv;
varying vec3 vYtMark;
varying vec3 vYtFlash;
#ifdef USE_INSTANCING
attribute vec3 aMark;
attribute vec3 aFlash;
#endif`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
vYtUv = vec3(uv, aLayer);
#ifdef USE_INSTANCING
vYtMark = aMark;
vYtFlash = aFlash;
#else
vYtMark = vec3(0.0);
vYtFlash = vec3(0.0);
#endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2DArray uYtColour;
uniform sampler2DArray uYtRelief;
uniform vec3 uYtGlow;
varying vec3 vYtUv;
varying vec3 vYtMark;
varying vec3 vYtFlash;
vec3 ytTilt(vec3 eye, vec3 n, vec2 uv, vec2 slope) {
  vec3 q0 = dFdx(eye);
  vec3 q1 = dFdy(eye);
  vec2 s0 = dFdx(uv);
  vec2 s1 = dFdy(uv);
  vec3 a = cross(q1, n);
  vec3 b = cross(n, q0);
  vec3 t = a * s0.x + b * s1.x;
  vec3 w = a * s0.y + b * s1.y;
  float d = max(dot(t, t), dot(w, w));
  float k = d == 0.0 ? 0.0 : inversesqrt(d);
  return normalize(t * (slope.x * k) + w * (slope.y * k) + n * sqrt(max(0.05, 1.0 - dot(slope, slope))));
}`)
      .replace('#include <map_fragment>', `
vec3 ytAt = vec3(vYtUv.xy, floor(vYtUv.z + 0.5));
vec4 ytC = texture(uYtColour, ytAt);
vec4 ytR = texture(uYtRelief, ytAt);
diffuseColor.rgb *= ytC.rgb;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
// burnt where the relief is proud, damp all over, dust in the hollows
float ytHigh = clamp(ytC.g * 1.6, 0.0, 1.0);
float ytBurn = vYtMark.x * smoothstep(0.0, 0.7, vYtMark.x * 1.3 - ytHigh * 0.35);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.01, 0.009), clamp(ytBurn, 0.0, 0.86));
diffuseColor.rgb *= 1.0 - 0.45 * vYtMark.y;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.3, 0.22), 0.6 * vYtMark.z * (1.0 - 0.6 * ytHigh));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(ytR.b, 0.16, 0.72 * vYtMark.y) + 0.2 * vYtMark.z, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ytR.a * (1.0 - 0.7 * vYtMark.x) * (1.0 - 0.5 * vYtMark.z);')
      .replace('#include <normal_fragment_maps>', 'normal = ytTilt(-vViewPosition, normal, vYtUv.xy, (ytR.rg * 2.0 - 1.0) * faceDirection);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float ytLamp = step(10.5, ytAt.z);
totalEmissiveRadiance += ytC.a * mix(uYtGlow * (1.0 + 2.2 * max(vYtFlash.r, max(vYtFlash.g, vYtFlash.b))), vec3(1.5, 0.78, 0.3), ytLamp);
totalEmissiveRadiance += vYtFlash * (0.1 + 0.5 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0));
// the last embers of a burn
totalEmissiveRadiance += vec3(1.6, 0.32, 0.04) * smoothstep(0.55, 1.0, vYtMark.x) * smoothstep(0.62, 0.9, ytR.r) * 0.6;`)
  }
  m.customProgramCacheKey = () => 'eb-training-targets'
  return m
}
