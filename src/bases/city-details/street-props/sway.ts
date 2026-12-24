// What hangs, swings: lanterns, price boards, buckets and the canopies' hems. Every vertex carries the point it hangs
// from and how far it may swing (`aHang`), and the turn is worked out on the card from one clock, so a street of
// swinging lanterns costs no uploads and no draw calls. `swingAt` is the same rule in plain numbers.
import * as THREE from 'three'
import type { AtlasTextures } from './atlas.ts'

export const SWAY = {
  /** the most a thing with `k` = 1 turns, in radians, in the usual wind */
  angle: 0.11,
  /** radians a second */
  slow: 1.35,
  quick: 2.9,
  /** how fast the phase runs over the ground (radians a metre), so neighbours do not swing as one */
  spread: 1.7,
} as const

/** The turn about the x and z axes at a hanging point `(x, z)` on the ground plan. */
export function swingAt(time: number, x: number, z: number, k: number, wind = 1): { ax: number; az: number } {
  const p = (x + z * 0.73) * SWAY.spread
  const a = SWAY.angle * k * wind
  return {
    ax: a * (Math.sin(time * SWAY.slow + p) * 0.7 + Math.sin(time * SWAY.quick + p * 1.9) * 0.3),
    az: a * (Math.sin(time * SWAY.slow * 0.83 + p * 1.3 + 1.1) * 0.7 + Math.sin(time * SWAY.quick * 1.12 + p * 0.7) * 0.3),
  }
}

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n))

const PARS = `
attribute vec4 aHang;
uniform float uTime;
uniform float uWind;
void ebHang(inout vec3 v, vec3 about) {
  if (aHang.w <= 0.0) return;
  vec4 o = vec4(aHang.x, aHang.y, aHang.z, 1.0);
  #ifdef USE_INSTANCING
    o = instanceMatrix * o;
  #endif
  o = modelMatrix * o;
  float p = (o.x + o.z * 0.73) * ${f(SWAY.spread)};
  float a = ${f(SWAY.angle)} * aHang.w * uWind;
  float ax = a * (sin(uTime * ${f(SWAY.slow)} + p) * 0.7 + sin(uTime * ${f(SWAY.quick)} + p * 1.9) * 0.3);
  float az = a * (sin(uTime * ${f(SWAY.slow * 0.83)} + p * 1.3 + 1.1) * 0.7 + sin(uTime * ${f(SWAY.quick * 1.12)} + p * 0.7) * 0.3);
  vec3 d = v - about;
  d.yz = vec2(d.y * cos(ax) - d.z * sin(ax), d.y * sin(ax) + d.z * cos(ax));
  d.xy = vec2(d.x * cos(az) - d.y * sin(az), d.x * sin(az) + d.y * cos(az));
  v = about + d;
}
`

export interface SwayUniforms {
  uTime: { value: number }
  uWind: { value: number }
}

function swing(sh: { vertexShader: string; uniforms: Record<string, unknown> }, u: SwayUniforms): void {
  Object.assign(sh.uniforms, u)
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>${PARS}`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nebHang(objectNormal, vec3(0.0));')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nebHang(transformed, aHang.xyz);')
}

/** The one material of every prop. `emissiveIntensity` is how brightly lanterns and coals glow. */
export function propMaterial(maps: AtlasTextures, u: SwayUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: maps.color,
    normalMap: maps.normal,
    roughnessMap: maps.surface,
    metalnessMap: maps.surface,
    roughness: 1,
    metalness: 1,
    vertexColors: true,
    emissive: 0xffffff,
    emissiveIntensity: 1.6,
  })
  mat.name = 'street-props'
  mat.onBeforeCompile = (sh) => {
    swing(sh, u)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      // the hollows of the relief, from the sheet's red channel (three.js reads occlusion for sky light only)
      .replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_ROUGHNESSMAP\n  diffuseColor.rgb *= texture2D(roughnessMap, vRoughnessMapUv).r;\n#endif')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb * vGlow;')
  }
  mat.customProgramCacheKey = () => 'eb-street-props'
  return mat
}

/** The same swing for the sun's shadows. */
export function propDepthMaterial(u: SwayUniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  mat.onBeforeCompile = (sh) => swing(sh, u)
  mat.customProgramCacheKey = () => 'eb-street-props-depth'
  return mat
}
