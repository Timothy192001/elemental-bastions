// The layer on a cloth's own shader: threads, folds and creases on robe, sleeves, sash and cloak; raised stitches on the
// trim. It comes after whatever is there already (the element marks, the arena's light, the Wardrobe's dyes) and keeps all
// of it. No light, no draw call; one picture read a pixel.
import type * as THREE from 'three'
import { FOLDS, STITCH, WEAVE, type ClothKind } from './rules.ts'

export const TAG = '|ebcf-'
/** the corners' crease, crest and looseness (cloth-shape.ts); a shape without it reads as 0: threads only */
export const SHAPE = 'aEbcf'
/** the coat that `astra-visual-upgrade` has woven already gets its folds here, not a second weave */
const WOVEN = 'ebav-weave'

export interface ClothUniforms {
  ebcfWeave: { value: THREE.Texture | null }
  ebcfThread: { value: THREE.Color }
}

const f = (v: number): string => v.toFixed(4)

function cloth(sh: THREE.WebGLProgramParametersWithUniforms, kind: Exclude<ClothKind, 'trim'>, woven: boolean): void {
  const W = WEAVE[kind]
  sh.vertexShader = `attribute vec4 ${SHAPE};\nvarying vec3 vEbcf;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvEbcf = ${SHAPE}.xyz;`)
  sh.fragmentShader = `uniform sampler2D ebcfWeave;\nvarying vec3 vEbcf;\n` + sh.fragmentShader
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float ebcfHollow = vEbcf.x;
#ifdef USE_MAP
  // soft folds down the length of what hangs loose: round on top, narrow at the bottom, no two alike
  vec2 ebcfUv = vMapUv;
  float ebcfPhase = ebcfUv.x * ${f(FOLDS.every * Math.PI * 2)} + 1.1 * sin(ebcfUv.y * 1.9 + ebcfUv.x * 1.3) + 0.6 * sin(ebcfUv.x * 5.1);
  float ebcfDeep = vEbcf.z * ${f(W.folds)} * (0.6 + 0.4 * sin(ebcfUv.x * 3.7 + ebcfUv.y * 1.1));
  float ebcfLow = 0.5 - 0.5 * sin(ebcfPhase);
  // (too far off to be told apart, they are gone)
  ebcfDeep *= 1.0 - smoothstep(0.25, 0.7, fwidth(ebcfUv.x) * ${f(FOLDS.every)} * 2.0);
  float ebcfTilt = cos(ebcfPhase) * (0.5 + ebcfLow) * ebcfDeep;
  ebcfHollow = min(1.0, ebcfHollow + ebcfLow * ebcfLow * ebcfLow * ebcfDeep * 1.6);
  ${woven ? '' : `vec4 ebcfT = texture2D(ebcfWeave, ebcfUv * ${f(W.scale)});
  roughnessFactor = mix(roughnessFactor, ebcfT.a, ${f(W.rough)});`}
#endif
roughnessFactor = min(1.0, roughnessFactor + 0.08 * ebcfHollow);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
  normal = normalize(normal + tbn * vec3(${woven ? 'vec2(0.0)' : `(ebcfT.rg - 0.5) * ${f(W.tilt)}`} - vec2(ebcfTilt, 0.0), 0.0));
#endif`)
    // (light that has bounced about in a fold has taken on the cloth's colour)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{
  float ebcfPeak = max(diffuseColor.r, max(diffuseColor.g, max(diffuseColor.b, 0.02)));
  vec3 ebcfDye = mix(vec3(0.9), diffuseColor.rgb / ebcfPeak, 0.35);
  vec3 ebcfSun = mix(vec3(1.0 + ${f(FOLDS.crest)} * vEbcf.y), ebcfDye * ${f(FOLDS.sun)}, ebcfHollow);
  vec3 ebcfSky = mix(vec3(1.0 + ${f(FOLDS.crest)} * vEbcf.y), ebcfDye * ${f(FOLDS.sky)}, ebcfHollow);
  reflectedLight.directDiffuse *= ebcfSun;
  reflectedLight.indirectDiffuse *= ebcfSky;
  reflectedLight.directSpecular *= 1.0 - 0.5 * ebcfHollow;
  reflectedLight.indirectSpecular *= 1.0 - 0.7 * ebcfHollow;
  #ifdef USE_SHEEN
    sheenSpecularDirect *= 1.0 - 0.6 * ebcfHollow;
    sheenSpecularIndirect *= 1.0 - 0.7 * ebcfHollow;
  #endif
}`)
}

function trim(sh: THREE.WebGLProgramParametersWithUniforms): void {
  const S = STITCH
  const lines = S.lines.map((l) => `ebcfD = ebcfY - ${f(l)}; if (abs(ebcfD) < abs(ebcfOff)) ebcfOff = ebcfD;`).join('\n  ')
  sh.fragmentShader = 'uniform vec3 ebcfThread;\n' + sh.fragmentShader
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
#ifdef USE_MAP
  float ebcfY = fract(vMapUv.y);
  float ebcfOff = 1.0;
  float ebcfD;
  ${lines}
  float ebcfAlong = fract(vMapUv.x * ${f(S.every)} - ${f(S.phase - 0.5)}) - 0.5;
  // (smaller than a pixel, a row of stitches is an even line)
  float ebcfNear = 1.0 - smoothstep(0.2, 0.6, fwidth(vMapUv.x) * ${f(S.every)});
  float ebcfAcross = clamp(1.0 - pow(ebcfOff / ${f(S.half)}, 2.0), 0.0, 1.0);
  float ebcfLong = clamp(1.0 - pow(abs(ebcfAlong) / ${f(S.thread / 2)}, 4.0), 0.0, 1.0);
  float ebcfStitch = ebcfAcross * mix(${f(S.thread)}, ebcfLong, ebcfNear);
  float ebcfDent = max(0.0, 1.0 - abs(ebcfOff) / ${f(S.dent)}) * step(ebcfY, ${f(S.end)});
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.45 * ebcfDent), ebcfThread, smoothstep(0.0, 0.5, ebcfStitch));
  roughnessFactor = mix(roughnessFactor, ${f(S.rough)}, ebcfStitch);
#endif`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
#ifdef USE_MAP
  metalnessFactor *= 1.0 - ebcfStitch;
#endif`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
  {
    // the thread is round, and pulls the cloth down beside it
    float ebcfSide = clamp(ebcfOff / ${f(S.half)}, -1.0, 1.0);
    vec2 ebcfN = vec2(ebcfAlong * 1.6, ebcfSide * 0.8) * ebcfStitch - vec2(0.0, sign(ebcfOff) * 0.35) * ebcfDent * (1.0 - ebcfStitch);
    normal = normalize(normal + tbn * vec3(ebcfN * ebcfNear, 0.0));
  }
#endif`)
}

/** What is on a material. It may be taken off again whoever has patched the material since. */
interface Layer {
  on: boolean
  uniforms: ClothUniforms
  compile: THREE.Material['onBeforeCompile']
  key: () => string
  before: { compile: THREE.Material['onBeforeCompile']; key: () => string }
}
const layers = new WeakMap<THREE.Material, Layer>()

/** Is the layer in the shader this material asks for? (Others put a material back to what it was before both.) */
export const isWoven = (mat: THREE.Material): boolean => !!layers.get(mat)?.on && mat.customProgramCacheKey().includes(TAG)

/** Puts the layer on, over what the material does already. Nothing happens when it is there. */
export function weaveInto(mat: THREE.Material, kind: ClothKind, u: ClothUniforms): void {
  if (isWoven(mat)) return
  const had = layers.get(mat)
  if (had && mat.customProgramCacheKey().includes(TAG)) {
    // (still there under somebody else's: it only has to work again)
    had.on = true
    had.uniforms = u
    mat.dispose()
    mat.needsUpdate = true
    return
  }
  const before = { compile: mat.onBeforeCompile, key: mat.customProgramCacheKey }
  const prior = before.key.call(mat)
  const layer: Layer = {
    on: true,
    uniforms: u,
    before,
    compile(sh, renderer) {
      before.compile.call(mat, sh, renderer)
      if (!layer.on) return
      Object.assign(sh.uniforms, layer.uniforms)
      // (asked now, not when it was put on: the other weave may have come before or after)
      if (kind === 'trim') trim(sh)
      else cloth(sh, kind, mat.customProgramCacheKey().includes(WOVEN))
    },
    key: () => (layer.on ? prior + TAG + kind : prior),
  }
  layers.set(mat, layer)
  mat.onBeforeCompile = layer.compile
  mat.customProgramCacheKey = layer.key
  mat.needsUpdate = true
}

/** Takes it off again. Under somebody else's layer it stays where it is and does nothing. */
export function unweave(mat: THREE.Material): void {
  const layer = layers.get(mat)
  if (!layer) return
  layer.on = false
  if (mat.onBeforeCompile === layer.compile) {
    layers.delete(mat)
    mat.onBeforeCompile = layer.before.compile
    mat.customProgramCacheKey = layer.before.key
  } else mat.dispose() // (theirs may have kept our key: the program that was made with it goes, the material lives on)
  mat.needsUpdate = true
}
