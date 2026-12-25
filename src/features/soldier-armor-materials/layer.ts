// The two layers in the soldiers' shaders. Both work on what the material has reached just before the light is added up:
// colour, roughness and metalness. They add no light and no texture unit beyond the townsfolk's own surface picture.
import * as THREE from 'three'
import { LAYER } from '../../bases/city-details/living-citizens/material.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { BONE } from '../../bases/city-details/living-citizens/rig.ts'
import { KIND } from './rules.ts'

export const LOOK = {
  /** how wide a rim is rubbed bright (m), and the borders of cloth and shield */
  rubbed: 0.007, hem: 0.016, board: 0.03,
  /** what mud and dust leave below the knee: colour, and the most of it */
  mud: [0.17, 0.125, 0.082], muddy: 0.5,
} as const

const f = (n: number): string => n.toFixed(4)
const v3 = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`
const K = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, String(v)])) as Record<keyof typeof KIND, string>
const L = Object.fromEntries(Object.entries(LAYER).map(([k, v]) => [k, String(v)])) as Record<keyof typeof LAYER, string>

const BELOW = '#include <normal_fragment_begin>'
const TILT = '#include <normal_fragment_maps>'

/** The blotches (0..1, about half) and fine streaks (0..1) both layers wear by, from the picture's hammered metal. */
const WORN = /* glsl */ `
vec2 solWorn(vec4 s) { return clamp(vec2((s.a - 0.4) * 5.0, (s.b - 0.36) * 2.5), 0.0, 1.0); }
`

// ---------- the garrison: one plain material, everything comes from here ----------

export const GARRISON_KEY = '|soldier-armor-garrison'
const GARRISON_VERTEX = `attribute vec2 aSoldier;
attribute vec3 aRim;
varying vec2 vSoldier;
varying vec3 vRim;
varying vec3 vSolAt;
varying vec3 vSolUp;
`
const GARRISON_HEAD = /* glsl */ `uniform float uSoldier;
uniform vec3 uSolTrim;
uniform mediump sampler2DArray uSolSurface;
varying vec2 vSoldier; // what it is made of, and how high its part hangs
varying vec3 vRim;
varying vec3 vSolAt;
varying vec3 vSolUp;
${WORN}`
const GARRISON = /* glsl */ `
int solKind = int(vSoldier.x + 0.5);
vec2 solTilt = vec2(0.0);
vec2 solX = vec2(0.0), solY = vec2(0.0);
if (solKind != ${K.plain} && uSoldier > 0.0) {
  // the surface is laid on by the metre from whichever side a face looks (its slopes are taken before the choice: no seam)
  vec3 dx = dFdx(vSolAt), dy = dFdy(vSolAt), up = abs(vSolUp);
  vec2 uv;
  if (up.y > max(up.x, up.z)) { uv = vSolAt.xz; solX = dx.xz; solY = dy.xz; }
  else if (up.x > up.z) { uv = vSolAt.zy; solX = dx.zy; solY = dy.zy; }
  else { uv = vSolAt.xy; solX = dx.xy; solY = dy.xy; }
  bool cloth = solKind == ${K.cloth} || solKind == ${K.hem};
  bool metal = solKind == ${K.steel} || solKind == ${K.blade};
  float layer = cloth ? ${L.weave}.0 : solKind == ${K.leather} ? ${L.hide}.0 : solKind == ${K.skin} ? ${L.skin}.0 : metal ? ${L.metal}.0 : ${L.grain}.0;
  float scale = cloth ? 6.0 : solKind == ${K.leather} ? 7.0 : metal ? 4.0 : 5.0;
  vec4 s = textureGrad(uSolSurface, vec3(uv * scale, layer), solX * scale, solY * scale);
  vec2 worn = solWorn(textureGrad(uSolSurface, vec3(uv * 1.7 + 0.37, ${L.metal}.0), solX * 1.7, solY * 1.7));
  float rim = min(vRim.x, min(vRim.y, vRim.z));
  float high = vSolAt.y + vSoldier.y;
  // a line of the rim is never drawn finer than a pixel: from far off it fades instead of crawling
  float px = max(length(dx), length(dy));
  vec3 c = diffuseColor.rgb;
  float rough = 0.6, shine = 0.0, bump = 0.5;
  float rubbed = 1.0 - smoothstep(${f(LOOK.rubbed)} * (0.25 + 1.5 * worn.x), ${f(LOOK.rubbed)} * (0.6 + 2.2 * worn.x) + px, rim);
  float tone = 0.3 + s.a * 1.25;
  if (cloth) {
    // sun-bleached in patches, darker in the threads
    c *= tone;
    c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 1.2 + c * 0.35, 0.3 * worn.x);
    rough = 0.84 + 0.12 * s.b;
    bump = 0.6;
  } else if (solKind == ${K.leather}) {
    c *= tone * (0.95 + 0.6 * worn.x);
    c = mix(c, vec3(0.2, 0.125, 0.07), 0.55 * rubbed + 0.12 * worn.y * worn.x);
    rough = clamp(0.66 - 0.26 * worn.x + (s.b - 0.5) * 0.4, 0.3, 0.9);
    bump = 0.7;
  } else if (metal) {
    bool keen = solKind == ${K.blade};
    // hammered plate: grey steel, browned where the damp sits, bright where it is rubbed
    c *= (keen ? 0.95 : 1.3) * (0.5 + s.a * 0.9);
    float brown = keen ? 0.0 : smoothstep(0.45, 0.9, worn.x) * (1.0 - rubbed);
    c = mix(c, vec3(0.2, 0.135, 0.09), 0.4 * brown);
    c = mix(c, vec3(0.55, 0.56, 0.57), 0.55 * rubbed);
    shine = 0.92 - 0.45 * brown;
    rough = clamp((keen ? 0.24 : 0.4) + (s.b - 0.5) * 0.4 + 0.25 * brown - 0.12 * rubbed, 0.16, 0.85);
    bump = keen ? 0.08 : 0.28;
  } else if (solKind == ${K.board}) {
    // paint on wood: its grain shows through, and it has chipped away in places
    float chip = smoothstep(0.92, 1.0, worn.x * 0.72 + worn.y * 0.36 + 0.14 * rubbed);
    c = mix(c * (0.62 + s.a * 0.6) * (1.0 - 0.14 * worn.x), vec3(0.15, 0.1, 0.06) * tone, 0.7 * chip);
    rough = 0.46 + 0.36 * chip + 0.1 * s.b;
    bump = 0.35;
  } else if (solKind == ${K.wood}) {
    c *= tone;
    rough = 0.72;
  } else bump = 0.15;
  // the faction's trim: a woven border on skirts and cape, a metal band round the shield
  float wide = solKind == ${K.hem} ? ${f(LOOK.hem)} : solKind == ${K.board} ? ${f(LOOK.board)} : 0.0;
  if (wide > 0.0) {
    float band = 1.0 - smoothstep(wide - 0.5 * px, wide + 0.5 * px + 0.0005, rim);
    // threadbare here and there
    band *= 0.9 - 0.25 * smoothstep(0.6, 1.0, worn.x);
    bool woven = solKind == ${K.hem};
    c = mix(c, uSolTrim * (0.5 + s.a * 0.8), band);
    shine = mix(shine, woven ? 0.25 : 0.85, band);
    rough = mix(rough, (woven ? 0.6 : 0.36) + 0.2 * worn.x, band);
  }
  if (solKind != ${K.skin}) {
    float mud = ${f(LOOK.muddy)} * smoothstep(0.75, 0.0, high) * smoothstep(0.1, 0.8, worn.x * 0.7 + worn.y * 0.4 + 0.25 * (1.0 - high));
    c = mix(c, ${v3(LOOK.mud)}, mud);
    rough = mix(rough, 0.95, mud);
    shine *= 1.0 - mud;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, c, uSoldier);
  roughnessFactor = mix(roughnessFactor, rough, uSoldier);
  metalnessFactor = mix(metalnessFactor, shine, uSoldier);
  solTilt = (s.rg * 2.0 - 1.0) * bump * uSoldier;
}
`
const GARRISON_TILT = /* glsl */ `
if (solTilt.x != 0.0 || solTilt.y != 0.0) {
  // along the threads, as living-citizens tilts its own
  vec3 q1p = cross(dFdy(-vViewPosition), normal), q0p = cross(normal, dFdx(-vViewPosition));
  vec3 T = q1p * solX.x + q0p * solY.x, B = q1p * solX.y + q0p * solY.y;
  float det = max(dot(T, T), dot(B, B));
  if (det > 0.0) normal = normalize(normal + (T * solTilt.x + B * solTilt.y) * inversesqrt(det) * faceDirection);
}
`

// ---------- guards and recruits of the city: they have weave, hide and hammered metal already; this is the wear ----------

export const WATCH_KEY = '|soldier-armor-watch'
const WATCH_VERTEX = `varying vec2 vSolWatch;
`
const WATCH_HEAD = /* glsl */ `uniform float uSoldier;
varying vec2 vSolWatch; // height above the feet (far up for what is carried), and 1 on the faction's trim
${WORN}`
const WATCH = /* glsl */ `
if (uSoldier > 0.0 && ebL != ${L.skin} && vSurf.w < 0.01) {
  vec2 worn = solWorn(texture(uSurface, vec3(vCloth * 1.9 + 0.37, ${L.metal}.0)));
  vec3 c = diffuseColor.rgb;
  float rough = roughnessFactor, shine = metalnessFactor;
  if (vSolWatch.y > 0.5) {
    // metal thread in the trim
    shine = max(shine, 0.3);
    rough = min(rough, 0.55) + 0.2 * worn.x;
    c *= 1.12 - 0.2 * worn.x;
  } else if (ebL == ${L.metal}) {
    float brown = smoothstep(0.5, 0.95, worn.x);
    c = mix(c * 1.06, vec3(0.2, 0.135, 0.09), 0.34 * brown);
    rough += 0.2 * brown - 0.1 * worn.y * (1.0 - brown);
    shine *= 1.0 - 0.4 * brown;
  } else if (ebL == ${L.hide}) {
    c *= 0.85 + 0.5 * worn.x;
    rough -= 0.16 * worn.x;
  } else if (ebL == ${L.weave} || ebL == ${L.wool}) {
    c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 1.2 + c * 0.35, 0.26 * worn.x);
  }
  float mud = ${f(LOOK.muddy)} * smoothstep(0.7, 0.0, vSolWatch.x) * smoothstep(0.1, 0.8, worn.x * 0.7 + worn.y * 0.4 + 0.25 * (1.0 - vSolWatch.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(c, ${v3(LOOK.mud)} * mix(0.3, 1.0, vDye.a), mud), uSoldier);
  roughnessFactor = mix(roughnessFactor, clamp(mix(rough, 0.95, mud), 0.12, 1.0), uSoldier);
  metalnessFactor = mix(metalnessFactor, shine * (1.0 - mud), uSoldier);
}
`

export interface ShaderSource {
  uniforms: Record<string, THREE.IUniform>
  vertexShader: string
  fragmentShader: string
}
type Uniforms = Record<string, THREE.IUniform>

export function addGarrison(sh: ShaderSource, uniforms: Uniforms): void {
  Object.assign(sh.uniforms, uniforms)
  sh.vertexShader = GARRISON_VERTEX + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vSoldier = aSoldier; vRim = aRim; vSolAt = position; vSolUp = normal;`)
  sh.fragmentShader = GARRISON_HEAD + sh.fragmentShader.replace(BELOW, GARRISON + BELOW).replace(TILT, TILT + GARRISON_TILT)
}

export function addWatch(sh: ShaderSource, uniforms: Uniforms): void {
  Object.assign(sh.uniforms, uniforms)
  // (its own vertex code has the bones, dye slots and rest pose; `project_vertex` is the first line after them)
  sh.vertexShader = WATCH_VERTEX + sh.vertexShader.replace('#include <project_vertex>', `vSolWatch = vec2(abs(aBone.x - ${BONE.propR}.0) < 0.5 || abs(aBone.x - ${BONE.propL}.0) < 0.5 ? 9.0 : position.y, abs(aPart.x - ${SLOT.trim}.0) < 0.5 ? 1.0 : 0.0);
#include <project_vertex>`)
  sh.fragmentShader = WATCH_HEAD + sh.fragmentShader.replace(BELOW, WATCH + BELOW)
}

/** A layer on one material, over whatever it does already. It lets go by itself when the material is thrown away. */
export class ArmourLayer {
  readonly material: THREE.Material
  private readonly compile: THREE.Material['onBeforeCompile']
  private readonly key: THREE.Material['customProgramCacheKey']
  private readonly mine: THREE.Material['onBeforeCompile']
  private readonly gone: () => void

  constructor(material: THREE.Material, key: string, add: (sh: ShaderSource, u: Uniforms) => void, uniforms: Uniforms, gone: (l: ArmourLayer) => void) {
    this.material = material
    const compile = (this.compile = material.onBeforeCompile)
    const below = (this.key = material.customProgramCacheKey)
    this.mine = material.onBeforeCompile = (sh, renderer) => {
      compile.call(material, sh, renderer)
      add(sh, uniforms)
    }
    // (three's own key is the text of `onBeforeCompile`, which would now be ours whatever lies below)
    const text = below === THREE.Material.prototype.customProgramCacheKey ? compile.toString() : null
    material.customProgramCacheKey = () => (text ?? below.call(material)) + key
    material.needsUpdate = true
    this.gone = () => {
      material.removeEventListener('dispose', this.gone)
      gone(this)
    }
    material.addEventListener('dispose', this.gone)
  }

  /** Gives back what was there. If somebody has added a layer over ours since, ours stays under it at strength 0. */
  off(): boolean {
    const { material } = this
    material.removeEventListener('dispose', this.gone)
    if (material.onBeforeCompile !== this.mine) return false
    material.onBeforeCompile = this.compile
    material.customProgramCacheKey = this.key
    material.needsUpdate = true
    return true
  }
}
