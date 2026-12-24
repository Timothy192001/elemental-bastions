// The materials heraldry is drawn with: one each for banners, flags and shields, plus the wood and metal they hang from.
// Everything in a city shares one skin, so a new design shows everywhere at once and costs no new program.
import { DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, RepeatWrapping, SRGBColorSpace, Vector2, type WebGLProgramParametersWithUniforms } from 'three'
import { makeRng } from '../../core/index.ts'
import type { HeraldryPixels } from './paint.ts'
import { HERALDRY_KINDS, type HeraldryKind } from './shapes.ts'
import { wrapPixels, type HeraldryMaps } from './textures.ts'

/** How cloth moves, in cloth widths (a banner is 1 wide and 2 long). */
export const WAVE = {
  banner: { fold: 0.028, sway: 0.05, ripple: 0.022, speed: 1.5 },
  flag: { fold: 0, sway: 0.13, ripple: 0.035, speed: 4.2 },
}

/** Moves the cloth in the vertex shader, and turns its normals with it so folds catch the light. Its shadow moves the same way. */
function waving(mat: MeshStandardMaterial | MeshDepthMaterial, kind: 'banner' | 'flag', time: { value: number }, wind: { value: number }): void {
  const w = WAVE[kind]
  const f = (n: number): string => n.toFixed(4)
  // `u` is 0 where the cloth is tied and 1 at its free end
  const shape = kind === 'banner'
    ? `float u = -p.y * 0.5;
  float gust = 0.55 + 0.45 * sin(t * 0.37 + ph);
  float fold = ${f(w.fold)} * (0.35 + 0.65 * u) * (sin(p.x * 15.0 + ph) + 0.5 * sin(p.x * 26.0 + p.y * 1.7 + ph * 2.0));
  float sway = ${f(w.sway)} * u * u * gust * (1.0 + sin(t * ${f(w.speed)} - p.y * 1.4 + ph));
  float ripple = ${f(w.ripple)} * u * gust * sin(t * ${f(w.speed * 2.1)} + p.y * 7.0 + p.x * 2.5 + ph);
  return fold + (sway + ripple) * uEbheWind;`
    : `float u = p.x / 1.6;
  float a = u * 8.2 - t * ${f(w.speed)} + ph;
  float big = ${f(w.sway)} * sqrt(u + 0.0001) * u * sin(a + p.y * 1.1);
  float small = ${f(w.ripple)} * u * sin(a * 2.3 + p.y * 4.0);
  return big * (0.4 + 0.6 * uEbheWind) + small * uEbheWind;`
  mat.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uEbheTime = time
    sh.uniforms.uEbheWind = wind
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uEbheTime;
uniform float uEbheWind;
float ebheWave(vec2 p, float ph) {
  float t = uEbheTime;
  ${shape}
}
float ebhePhase() {
#ifdef USE_INSTANCING
  return instanceMatrix[3].x * 0.83 + instanceMatrix[3].z * 1.31 + instanceMatrix[3].y * 0.4;
#else
  return modelMatrix[3].x * 0.83 + modelMatrix[3].z * 1.31 + modelMatrix[3].y * 0.4;
#endif
}`)
      .replace('#include <beginnormal_vertex>', `float ebPh = ebhePhase();
float ebZ = ebheWave(position.xy, ebPh);
vec3 objectNormal = normalize(vec3(
  (ebZ - ebheWave(position.xy + vec2(0.01, 0.0), ebPh)) * 100.0,
  (ebZ - ebheWave(position.xy + vec2(0.0, 0.01), ebPh)) * 100.0, 1.0));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.xy, position.z + ebheWave(position.xy, ebhePhase()));')
  }
  mat.customProgramCacheKey = () => `ebhe-${kind}-${mat.type}`
}

/** A small repeating picture, worked out once per skin. */
function tile(w: number, h: number, color: boolean, at: (x: number, y: number) => readonly [number, number, number]): DataTexture {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 4) {
      const c = at(x, y)
      for (let k = 0; k < 3; k++) data[o + k] = Math.min(255, Math.max(0, c[k]))
      data[o + 3] = 255
    }
  }
  const t = new DataTexture(data, w, h)
  if (color) t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}

const TAU = Math.PI * 2

/** Oak: rings drawn out along the length (v), and its slope as a normal map. */
function woodTextures(): [DataTexture, DataTexture] {
  const rng = makeRng(77)
  const waves = Array.from({ length: 14 }, (_, i) => ({ n: 1 + i * 2 + Math.floor(rng() * 3), m: 1 + Math.floor(rng() * 2), p: rng() * TAU, a: 1 / (1 + i * 0.35) }))
  const grain = (x: number, y: number): number =>
    waves.reduce((s, q) => s + q.a * Math.sin((x / 64) * TAU * q.n + Math.sin((y / 128) * TAU * q.m + q.p) * 1.1 + q.p), 0) / 5
  return [
    tile(64, 128, true, (x, y) => {
      const g = 0.86 + grain(x, y) * 0.2
      return [112 * g, 79 * g, 51 * g]
    }),
    tile(64, 128, false, (x, y) => [127.5 - (grain(x + 1, y) - grain(x - 1, y)) * 90, 127.5, 232]),
  ]
}

/** Hammered metal: shallow dents and rubbed patches, as roughness (green) with full metalness (blue). */
function hammered(): DataTexture {
  const rng = makeRng(78)
  const dents = Array.from({ length: 60 }, () => ({ x: rng() * 64, y: rng() * 64, r: 4 + rng() * 6, k: rng() - 0.4 }))
  return tile(64, 64, false, (x, y) => {
    let v = 0.46
    for (const d of dents) {
      const dx = Math.min(Math.abs(x - d.x), 64 - Math.abs(x - d.x))
      const dy = Math.min(Math.abs(y - d.y), 64 - Math.abs(y - d.y))
      v += d.k * 0.16 * Math.max(0, 1 - Math.hypot(dx, dy) / d.r)
    }
    return [255, v * 255, 235]
  })
}

export class HeraldrySkin {
  readonly banner: MeshStandardMaterial
  readonly flag: MeshStandardMaterial
  readonly shield: MeshStandardMaterial
  /** What the cloth's shadows are drawn with: `mesh.customDepthMaterial`. */
  readonly shadow: Readonly<Record<'banner' | 'flag', MeshDepthMaterial>>
  readonly wood: MeshStandardMaterial
  readonly metal: MeshStandardMaterial
  private readonly time = { value: 0 }
  private readonly wind = { value: 1 }
  private readonly maps: Record<HeraldryKind, HeraldryMaps>
  private readonly tiles: DataTexture[]

  constructor(pixels: Readonly<Record<HeraldryKind, HeraldryPixels>>) {
    this.maps = { banner: wrapPixels(pixels.banner), flag: wrapPixels(pixels.flag), shield: wrapPixels(pixels.shield) }
    const painted = (kind: HeraldryKind): MeshStandardMaterial => {
      const m = this.maps[kind]
      const mat = new MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.ormMap, metalnessMap: m.ormMap, roughness: 1, metalness: 1 })
      mat.name = `heraldry-${kind}`
      if (kind !== 'shield') {
        mat.side = DoubleSide
        mat.alphaTest = 0.5
        waving(mat, kind, this.time, this.wind)
      }
      return mat
    }
    this.banner = painted('banner')
    this.flag = painted('flag')
    this.shield = painted('shield')
    const shade = (kind: 'banner' | 'flag'): MeshDepthMaterial => {
      const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: this.maps[kind].map, alphaTest: 0.5, side: DoubleSide })
      waving(mat, kind, this.time, this.wind)
      return mat
    }
    this.shadow = { banner: shade('banner'), flag: shade('flag') }
    const [woodMap, woodNormal] = woodTextures()
    const metalMap = hammered()
    this.tiles = [woodMap, woodNormal, metalMap]
    this.wood = new MeshStandardMaterial({ map: woodMap, normalMap: woodNormal, normalScale: new Vector2(0.7, 0.7), roughness: 0.78, metalness: 0 })
    this.wood.name = 'heraldry-wood'
    this.metal = new MeshStandardMaterial({ color: 0x8b8781, roughnessMap: metalMap, metalnessMap: metalMap, roughness: 1, metalness: 1 })
    this.metal.name = 'heraldry-metal'
  }

  refresh(kind: HeraldryKind): void {
    this.maps[kind].refresh()
  }

  /** The colour of poles' tips, brackets and shield rims. */
  setMetal(color: number): void {
    this.metal.color.setHex(color)
  }

  /** `time` in seconds; `wind` 0 (still) to about 1.5 (a storm). */
  setWind(time: number, wind = 1): void {
    this.time.value = time
    this.wind.value = wind
  }

  dispose(): void {
    for (const k of HERALDRY_KINDS) {
      this.maps[k].dispose()
      this[k].dispose()
    }
    this.shadow.banner.dispose()
    this.shadow.flag.dispose()
    this.wood.dispose()
    this.metal.dispose()
    this.tiles.forEach((t) => t.dispose())
  }
}
