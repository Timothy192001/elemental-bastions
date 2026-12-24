// What the crowns are cut from. Each stone has a small tiling picture painted in code (slope, tone, roughness), laid on
// from three sides in the crown's own space, so a curling wave or a horn never shows a seam or a stretched course.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { createCityThemeKit, disposeThemeKit, type CityThemeKit } from '../../city-details/theme-kits/index.ts'
import { clamp01, mix, smooth, type SlotId } from './carving.ts'

export type StoneKind = 'granite' | 'marble' | 'ice' | 'basalt' | 'obsidian' | 'limestone' | 'bronze'

export interface StoneLook {
  kind: StoneKind
  /** The darkest and the lightest of the stone. */
  dark: number
  light: number
  rough: number
  metal?: number
  /** Strength of the fine relief. */
  bump: number
  /** Metres one repeat covers. */
  tile: number
  /** What settles on ledges and in hollows, and how much of it. */
  growth: number
  settled: number
  /** Light let through and scattered inside: ice, a little in marble. */
  through?: number
  clear?: number
  /** Heat of its own, seen where the stone is palest: a crusted melt. */
  heat?: number
}

export interface CrownLook {
  body: StoneLook
  accent: StoneLook
  metal: StoneLook
  /** Only Flame's gate has a fire in it. */
  glow?: StoneLook
}

export const CROWN_LOOKS: Readonly<Record<FactionId, CrownLook>> = {
  stone: {
    body: { kind: 'granite', dark: 0x5c5e53, light: 0xa3a290, rough: 0.88, bump: 0.34, tile: 1.3, growth: 0x46502c, settled: 0.75 },
    accent: { kind: 'granite', dark: 0x3b403c, light: 0x6a6e66, rough: 0.72, bump: 0.45, tile: 1.1, growth: 0x46502c, settled: 0.5 },
    metal: { kind: 'bronze', dark: 0x50371a, light: 0x9a7234, rough: 0.5, metal: 0.9, bump: 0.5, tile: 0.7, growth: 0x4b5a3c, settled: 0.25 },
  },
  tide: {
    body: { kind: 'marble', dark: 0x9fb1b6, light: 0xe2e9e8, rough: 0.42, bump: 0.3, tile: 1.8, growth: 0xeaf4f8, settled: 0.35, through: 0x9fc4d0, clear: 0.12 },
    accent: { kind: 'ice', dark: 0x1f6f9e, light: 0xbfe2ef, rough: 0.24, bump: 0.3, tile: 2.6, growth: 0xf3fafd, settled: 0.62, through: 0x3fb2e6, clear: 0.55 },
    metal: { kind: 'bronze', dark: 0x4a3c22, light: 0x8f7340, rough: 0.46, metal: 0.9, bump: 0.5, tile: 0.7, growth: 0x4f9484, settled: 0.7 },
  },
  flame: {
    body: { kind: 'basalt', dark: 0x2a2525, light: 0x5d5350, rough: 0.78, bump: 0.5, tile: 1.2, growth: 0x1c1716, settled: 0.35 },
    accent: { kind: 'obsidian', dark: 0x08070a, light: 0x241d24, rough: 0.13, bump: 0.32, tile: 1.5, growth: 0x4a423f, settled: 0.16 },
    metal: { kind: 'bronze', dark: 0x5e3010, light: 0xb87a30, rough: 0.4, metal: 0.95, bump: 0.5, tile: 0.7, growth: 0x2b1c14, settled: 0.25 },
    glow: { kind: 'basalt', dark: 0x0a0503, light: 0x2a120a, rough: 0.7, bump: 0.8, tile: 0.8, growth: 0x120a08, settled: 0, heat: 0xff4208 },
  },
  gale: {
    body: { kind: 'limestone', dark: 0xb3a88f, light: 0xe9e1cd, rough: 0.9, bump: 0.4, tile: 1.6, growth: 0x9a9268, settled: 0.3, through: 0xd9c9a4, clear: 0.05 },
    accent: { kind: 'limestone', dark: 0x8f866f, light: 0xc9bfa6, rough: 0.92, bump: 0.4, tile: 1.4, growth: 0x8a8562, settled: 0.4 },
    metal: { kind: 'bronze', dark: 0x5f4622, light: 0xa8803f, rough: 0.44, metal: 0.92, bump: 0.4, tile: 0.7, growth: 0x67a094, settled: 0.35 },
  },
}

// ---------- the pictures ----------

type Field = (u: number, v: number) => number

/** Smooth noise in 0..1, repeating every `cells` across a 0..1 square. */
function tiles(seed: number, cells: number): Field {
  const rng = makeRng(seed)
  const g = Float32Array.from({ length: cells * cells }, () => rng())
  const wrap = (i: number): number => ((i % cells) + cells) % cells
  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const i = Math.floor(x)
    const j = Math.floor(y)
    const fx = smooth(0, 1, x - i)
    const fy = smooth(0, 1, y - j)
    const at = (a: number, b: number): number => g[wrap(b) * cells + wrap(a)]
    return mix(mix(at(i, j), at(i + 1, j), fx), mix(at(i, j + 1), at(i + 1, j + 1), fx), fy)
  }
}

/** Distance to the nearest wall between scattered cells, 0 on it: cracks, crystals. */
function cells(seed: number, n: number): Field {
  const rng = makeRng(seed)
  const p = Float32Array.from({ length: n * n * 2 }, () => rng())
  return (u, v) => {
    const x = u * n
    const y = v * n
    const ci = Math.floor(x)
    const cj = Math.floor(y)
    let a = 9
    let b = 9
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (let i = ci - 1; i <= ci + 1; i++) {
        const k = ((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 2
        const d = Math.hypot(i + p[k] - x, j + p[k + 1] - y)
        if (d < a) {
          b = a
          a = d
        } else if (d < b) b = d
      }
    }
    return b - a
  }
}

/** Height, tone and roughness (1 is the look's own) of a stone at a point of its picture. */
function painter(kind: StoneKind, seed: number): (u: number, v: number) => readonly [number, number, number] {
  const [n4, n8, n16, n32, n64] = [4, 8, 16, 32, 64].map((c, i) => tiles(seed + i * 977, c))
  const body: Field = (u, v) => n4(u, v) * 0.42 + n8(u, v) * 0.28 + n16(u, v) * 0.18 + n32(u, v) * 0.12
  const vein = (u: number, v: number, wide: number): number => 1 - smooth(0, wide, Math.abs(n4(u, v) * 0.6 + n8(u, v) * 0.4 - 0.5 + (n32(u, v) - 0.5) * 0.09))
  if (kind === 'granite') {
    const grains = cells(seed + 5, 48)
    const speck = tiles(seed + 6, 96)
    return (u, v) => {
      const b = body(u, v)
      const s = speck(u, v)
      const pit = smooth(0.66, 0.85, n32(u, v)) * smooth(0.4, 0.7, n8(u, v)) * 0.6
      const mica = smooth(0.8, 0.95, s)
      return [b * 0.7 + n64(u, v) * 0.1 - pit * 0.22 + grains(u, v) * 0.05, clamp01(b * 0.75 + 0.14 + (s - 0.5) * 0.34 - pit * 0.3), 1 - mica * 0.45]
    }
  }
  if (kind === 'marble') {
    return (u, v) => {
      const b = body(u, v)
      const w = vein(u, v, 0.05)
      return [b * 0.3 - w * 0.03 + n64(u, v) * 0.02, clamp01(0.62 + (b - 0.5) * 0.9 - w * 0.5), 1 + (n16(u, v) - 0.5) * 0.4]
    }
  }
  if (kind === 'ice') {
    const crack = cells(seed + 7, 5)
    const frost = cells(seed + 8, 26)
    return (u, v) => {
      const b = body(u, v)
      const c = 1 - smooth(0, 0.035, crack(u + (n8(u, v) - 0.5) * 0.08, v + (n8(v, u) - 0.5) * 0.08))
      // clear ice in the hollows, a skin of frost over the rest
      const f = smooth(0.4, 0.62, b + (n16(u, v) - 0.5) * 0.3)
      return [b * 0.45 + f * frost(u, v) * 0.16 - c * 0.07, clamp01(0.22 + f * 0.6 + c * 0.35), 0.55 + f * 1.25]
    }
  }
  if (kind === 'basalt') {
    return (u, v) => {
      const b = body(u, v)
      const pit = smooth(0.6, 0.9, n32(u, v)) * smooth(0.4, 0.7, n8(u, v))
      return [b * 0.7 - pit * 0.2, clamp01(b * 0.95 - pit * 0.35), 1 - smooth(0.6, 0.8, b) * 0.3]
    }
  }
  if (kind === 'obsidian') {
    return (u, v) => {
      // the shell-shaped ripples of a struck face
      const r = Math.hypot(((u + 0.35) % 1) - 0.5, ((v + 0.2) % 1) - 0.5)
      const fade = 1 - smooth(0.32, 0.48, r)
      const wave = Math.sin(r * 95 + n8(u, v) * 5) * fade
      const b = body(u, v)
      return [wave * 0.055 + b * 0.16, clamp01(b * 0.8 + smooth(0.7, 0.9, n16(u, v)) * 0.3), 1 + smooth(0.5, 0.75, b) * 1.3]
    }
  }
  if (kind === 'limestone') {
    return (u, v) => {
      const b = body(u, v)
      const bed = Math.sin((v * 11 + n4(u, v) * 1.6) * Math.PI * 2)
      const pit = smooth(0.68, 0.95, n32(u, v)) * smooth(0.5, 0.75, n8(u, v))
      return [b * 0.45 + bed * 0.03 + n64(u, v) * 0.05 - pit * 0.2, clamp01(0.55 + (b - 0.5) * 1.1 + bed * 0.07 - pit * 0.4), 1]
    }
  }
  const dents = cells(seed + 9, 14)
  return (u, v) => {
    const b = body(u, v)
    return [dents(u, v) * 0.22 + b * 0.2, clamp01(0.3 + b * 0.75), 0.8 + n16(u, v) * 0.6]
  }
}

/** Slope in r and g, tone in b, roughness in a (half of what it multiplies by). */
export function paintStone(kind: StoneKind, size: number, seed: number): Uint8Array<ArrayBuffer> {
  const paint = painter(kind, seed)
  const height = new Float32Array(size * size)
  const out = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const [h, tone, rough] = paint(i / size, j / size)
      const k = j * size + i
      height[k] = h
      out[k * 4 + 2] = Math.round(tone * 255)
      out[k * 4 + 3] = Math.round(clamp01(rough / 2) * 255)
    }
  }
  const steep = size / 24
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const at = (a: number, b: number): number => height[((b + size) % size) * size + ((a + size) % size)]
      const k = (j * size + i) * 4
      out[k] = Math.round(clamp01(0.5 + (at(i - 1, j) - at(i + 1, j)) * steep * 0.5) * 255)
      out[k + 1] = Math.round(clamp01(0.5 + (at(i, j - 1) - at(i, j + 1)) * steep * 0.5) * 255)
    }
  }
  return out
}

function stoneTexture(kind: StoneKind, size: number, seed: number): THREE.DataTexture {
  const t = new THREE.DataTexture(paintStone(kind, size, seed), size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

// ---------- the shader ----------

const VERTEX = /* glsl */ `
attribute vec3 aCarved;
varying vec3 vCarved;
varying vec3 vCarvedP;
varying vec3 vCarvedN;
`

const FRAGMENT = /* glsl */ `
uniform mat3 normalMatrix;
uniform sampler2D uStone;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uGrowth;
uniform vec3 uThrough;
uniform vec4 uCut; // repeats per metre, bump, settled, clear
varying vec3 vCarved;
varying vec3 vCarvedP;
varying vec3 vCarvedN;
vec4 carvedStone;
float carvedGrowth;
vec3 carvedSlope;
void readCarved() {
  vec3 n = normalize(vCarvedN);
  vec3 w = pow(abs(n), vec3(5.0));
  w /= w.x + w.y + w.z;
  vec3 p = vCarvedP * uCut.x;
  vec4 a = texture2D(uStone, p.zy);
  vec4 b = texture2D(uStone, p.xz + 0.37);
  vec4 c = texture2D(uStone, p.xy + 0.71);
  carvedStone = a * w.x + b * w.y + c * w.z;
  carvedSlope = vec3(0.0, a.g - 0.5, a.r - 0.5) * w.x + vec3(b.r - 0.5, 0.0, b.g - 0.5) * w.y + vec3(c.rg - 0.5, 0.0) * w.z;
  // settles on ledges and in hollows, in patches
  float lie = smoothstep(0.25, 0.95, n.y) * 0.75 + (1.0 - vCarved.x) * 0.5 + vCarved.y;
  carvedGrowth = smoothstep(0.42, 0.85, lie * uCut.z + (carvedStone.b - 0.5) * 0.4 + 0.12);
}
`

const SHINE = 2.4

function carvedMaterial(name: string, look: StoneLook, map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ name, roughness: look.rough, metalness: look.metal ?? 0, emissive: look.heat ?? 0, emissiveIntensity: SHINE })
  const uniforms = {
    uStone: { value: map },
    uDark: { value: new THREE.Color(look.dark) },
    uLight: { value: new THREE.Color(look.light) },
    uGrowth: { value: new THREE.Color(look.growth) },
    uThrough: { value: new THREE.Color(look.through ?? 0) },
    uCut: { value: new THREE.Vector4(1 / look.tile, look.bump, look.settled, look.clear ?? 0) },
  }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarved = aCarved;\nvCarvedP = position;\nvCarvedN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT}`)
      .replace('#include <map_fragment>', `readCarved();
        diffuseColor.rgb = mix(mix(uDark, uLight, mix(carvedStone.b, clamp(vCarved.x * 0.85 + (carvedStone.b - 0.5) * 0.5, 0.0, 1.0), min(1.0, uCut.w * 1.8))) * vCarved.z, uGrowth, carvedGrowth);
        diffuseColor.rgb *= mix(0.45, 1.0, vCarved.x);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(roughness * carvedStone.a * 2.0, 0.92, carvedGrowth), 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1.0 - carvedGrowth);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalMatrix * carvedSlope * uCut.y * 1.7);')
      .replace('#include <emissivemap_fragment>', `float heat = smoothstep(0.3, 0.75, carvedStone.b);
        totalEmissiveRadiance *= vec3(1.0, 0.45 + heat, 0.4 + heat) * (0.12 + heat * heat);`)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= vCarved.x;
        reflectedLight.indirectSpecular *= vCarved.x;
        #if NUM_DIR_LIGHTS > 0
          // sunlight that went in elsewhere and comes out here, most where the piece is thin to the eye
          float bent = clamp((dot(normal, directionalLights[0].direction) + 0.7) / 1.7, 0.0, 1.0);
          float thin = 0.35 + 0.65 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 1.5);
          reflectedLight.directDiffuse += uThrough * directionalLights[0].color * bent * thin * uCut.w * vCarved.x * (1.0 - carvedGrowth * 0.7) * RECIPROCAL_PI;
        #endif`)
  }
  // one program for every stone of every faction
  mat.customProgramCacheKey = () => 'eb-gate-crown'
  return mat
}

/** Every material a faction's crowns wear. One set does for any number of them. */
export interface CrownMaterials {
  readonly faction: FactionId
  of(slot: SlotId): THREE.MeshStandardMaterial
  /** Flame's melt breathes; the rest is still. */
  update(time: number): void
  dispose(): void
}

export interface MaterialOptions {
  seed?: number
  /** Pixels a side of each stone's picture. */
  textureSize?: number
  /** The city's own kit, for its timber. Without one the set takes a kit of its own when timber is needed. */
  kit?: CityThemeKit
}

export function createCrownMaterials(faction: FactionId, o: MaterialOptions = {}): CrownMaterials {
  const look = CROWN_LOOKS[faction]
  const seed = o.seed ?? 1
  const size = o.textureSize ?? 256
  const made = new Map<SlotId, THREE.MeshStandardMaterial>()
  const maps = new Map<StoneKind, THREE.DataTexture>()
  let own: CityThemeKit | null = null
  const make = (slot: SlotId): THREE.MeshStandardMaterial => {
    if (slot === 'timber') {
      const kit = o.kit ?? (own ??= createCityThemeKit({ faction, seed }))
      return kit.material('timber', { vertexColors: true })
    }
    const stone = look[slot]
    if (!stone) throw new Error(`${faction}'s crown has no ${slot}`)
    let map = maps.get(stone.kind)
    if (!map) maps.set(stone.kind, (map = stoneTexture(stone.kind, size, seed * 131 + 17)))
    return carvedMaterial(`${faction}-crown-${slot}`, stone, map)
  }
  return {
    faction,
    of(slot) {
      let m = made.get(slot)
      if (!m) made.set(slot, (m = make(slot)))
      return m
    },
    update(time) {
      const glow = made.get('glow')
      if (glow) glow.emissiveIntensity = SHINE * (0.86 + 0.1 * Math.sin(time * 1.3) + 0.06 * Math.sin(time * 3.1 + 1))
    },
    dispose() {
      for (const [slot, m] of made) if (slot !== 'timber') m.dispose()
      for (const t of maps.values()) t.dispose()
      if (own) disposeThemeKit(own)
      own = null
      made.clear()
      maps.clear()
    },
  }
}
