// The layer in the skin's own shader. It is put on last, over the pores and complexion (hero-skin.ts), the chosen skin tone
// (bases/hero/paint.ts), marks, rim, arena light and moonlight, and calls all of them. It adds no light: it colours the
// skin and scales or bends what the scene's own lights give, so it follows noon, dusk, night and any arena by itself.
import * as THREE from 'three'
import { TONE } from './bake.ts'

export const SKIN_LOOK = {
  /** what blood takes from the light that comes back: a factor on the skin's own colour, whatever that is */
  blush: [1.03, 0.87, 0.865],
  /** how uneven skin is by nature (share of its brightness), and how rough: a face is never one flat gloss */
  mottle: 0.06,
  micro: 0.13,
  rough: [0.43, 0.86],
  /** what the shade leaves of the sky's light (red most: light that bounces between skin and skin turns warm), and of the sun's */
  sky: [0.62, 0.72, 0.76],
  sun: [0.22, 0.3, 0.34],
  /** light through thin skin, and past the edge of the shadow */
  through: 0.45,
  scatter: [1, 0.33, 0.2],
} as const

const f = (n: number): string => n.toFixed(3)
const v3 = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`
const L = SKIN_LOOK

const VERTEX_HEAD = `attribute vec4 ${TONE};
varying vec3 vSkinTone;
varying vec3 vSkinAt;
`
const VERTEX = `#include <begin_vertex>
vSkinTone = ${TONE}.xyz;
vSkinAt = position;`

const HEAD = /* glsl */ `uniform float uSkinShade;
varying vec3 vSkinTone;
varying vec3 vSkinAt;
float skinHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
// -1..1, and nothing at all once its grain is finer than a pixel (it would crawl)
float skinNoise(vec3 p) {
  vec3 w = fwidth(p);
  float seen = 1.0 - smoothstep(0.35, 0.9, max(w.x, max(w.y, w.z)));
  if (seen <= 0.0) return 0.0;
  vec3 i = floor(p);
  vec3 q = fract(p);
  q = q * q * (3.0 - 2.0 * q);
  float a = mix(mix(skinHash(i), skinHash(i + vec3(1, 0, 0)), q.x), mix(skinHash(i + vec3(0, 1, 0)), skinHash(i + vec3(1, 1, 0)), q.x), q.y);
  float b = mix(mix(skinHash(i + vec3(0, 0, 1)), skinHash(i + vec3(1, 0, 1)), q.x), mix(skinHash(i + vec3(0, 1, 1)), skinHash(i + vec3(1, 1, 1)), q.x), q.y);
  return (mix(a, b, q.z) * 2.0 - 1.0) * seen;
}
`

const COLOUR = /* glsl */ `#include <color_fragment>
float skinPatch = skinNoise(vSkinAt * 70.0 + 40.0);
float skinGrain = skinNoise(vSkinAt * 620.0 + 90.0);
{
  float blush = clamp(vSkinTone.y * (1.0 + 0.35 * skinPatch), 0.0, 1.0);
  vec3 tone = mix(vec3(1.0), ${v3(L.blush)}, blush);
  // paler and yellower here, redder there
  tone *= 1.0 + ${f(L.mottle)} * (skinPatch * vec3(0.7, 1.0, 1.1) + 0.45 * skinGrain);
  diffuseColor.rgb *= mix(vec3(1.0), tone, uSkinShade);
}`

const ROUGH = /* glsl */ `#include <roughnessmap_fragment>
{
  // the nose and ears a little oily, the hollows dry
  float own = roughnessFactor + ${f(L.micro)} * (0.6 * skinGrain + 0.4 * skinPatch) - 0.04 * vSkinTone.y + 0.1 * vSkinTone.x;
  roughnessFactor = mix(roughnessFactor, clamp(own, ${f(L.rough[0])}, ${f(L.rough[1])}), uSkinShade);
}`

/** where three.js adds up the light, after everybody else's layers */
const ANCHOR = 'vec3 totalDiffuse ='
const LIGHT = /* glsl */ `{
  float dark = vSkinTone.x * uSkinShade;
  reflectedLight.indirectDiffuse *= 1.0 - dark * ${v3(L.sky)};
  reflectedLight.directDiffuse *= 1.0 - dark * ${v3(L.sun)};
  // no sheen in a hollow
  reflectedLight.indirectSpecular *= 1.0 - 0.9 * dark;
  reflectedLight.directSpecular *= 1.0 - 0.7 * dark;
  #if NUM_DIR_LIGHTS > 0
    // (directLight: the sun after three's light loop, what shades it included)
    vec3 toEye = normalize(vViewPosition);
    float facing = dot(normal, directLight.direction);
    float behind = pow(clamp(dot(toEye, -normalize(directLight.direction + normal * 0.35)), 0.0, 1.0), 2.5);
    float edge = max(0.0, (facing + 0.35) / 1.35) - max(0.0, facing);
    float glow = vSkinTone.z * behind * ${f(L.through)} + (0.12 * vSkinTone.y + 0.3 * vSkinTone.z) * edge;
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * ${v3(L.scatter)} * glow * (1.0 - dark) * uSkinShade * RECIPROCAL_PI;
  #endif
}
`

export const KEY = '|hero-skin-shading'

export interface ShaderSource {
  uniforms: Record<string, THREE.IUniform>
  vertexShader: string
  fragmentShader: string
}

export function addLayer(sh: ShaderSource, strength: THREE.IUniform): void {
  sh.uniforms.uSkinShade = strength
  sh.vertexShader = VERTEX_HEAD + sh.vertexShader.replace('#include <begin_vertex>', VERTEX)
  sh.fragmentShader = HEAD + sh.fragmentShader
    .replace('#include <color_fragment>', COLOUR)
    .replace('#include <roughnessmap_fragment>', ROUGH)
    .replace(ANCHOR, LIGHT + ANCHOR)
}

/** The layer on one material. `off` gives back what was there; if somebody has added theirs since, ours falls silent under it. */
export class SkinLayer {
  readonly material: THREE.Material
  private readonly strength = { value: 1 }
  private readonly compile: THREE.Material['onBeforeCompile']
  private readonly key: THREE.Material['customProgramCacheKey']
  private readonly mine: THREE.Material['onBeforeCompile']

  constructor(material: THREE.Material) {
    this.material = material
    const compile = (this.compile = material.onBeforeCompile)
    const key = (this.key = material.customProgramCacheKey)
    const { strength } = this
    this.mine = material.onBeforeCompile = (sh, renderer) => {
      compile.call(material, sh, renderer)
      addLayer(sh, strength)
    }
    // (three's own key is the text of `onBeforeCompile`, which would now be ours whatever lies below)
    const below = key === THREE.Material.prototype.customProgramCacheKey ? compile.toString() : null
    material.customProgramCacheKey = () => (below ?? key.call(material)) + KEY
    material.needsUpdate = true
  }

  /** Has somebody put back what lay below us? (hero-wardrobe does when it undresses a hero.) */
  get lost(): boolean {
    return this.material.onBeforeCompile === this.compile
  }

  off(): void {
    const { material } = this
    this.strength.value = 0
    if (material.onBeforeCompile !== this.mine) return
    material.onBeforeCompile = this.compile
    material.customProgramCacheKey = this.key
    material.needsUpdate = true
  }
}
