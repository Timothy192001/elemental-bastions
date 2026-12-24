// The one PBR material of a faction's street things: its surfaces from two texture arrays, weather on whatever looks up
// (frost, moss, ash, dust), glow without lights, and cloth, chimes and ropes moved by the wind in the vertex shader.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { WIND_DIR } from './catalog.ts'
import { FACTION_SURFACES, paintSurfaces, type Surface } from './surfaces.ts'

/** What settles on the tops of things: colour (sRGB) and how rough it is. */
const WEATHER: Readonly<Record<FactionId, readonly [color: number, rough: number]>> = {
  tide: [0xe8f4fa, 0.62],
  stone: [0x55702c, 0.96],
  flame: [0x5a5250, 0.98],
  gale: [0xb7b08c, 0.92],
}

const VERTEX_PARS = /* glsl */ `
attribute vec4 aFx; // layer, glow, how far the wind moves it (m), weather
uniform float uTime;
uniform vec3 uWind; // direction, strength
varying vec2 vEbUv;
varying vec3 vEbFx;
varying float vEbPhase;
flat varying float vEbLayer;
`
const VERTEX = /* glsl */ `
vEbLayer = aFx.x;
vEbFx = vec3(aFx.y, aFx.w, 0.0);
vEbUv = uv;
vEbPhase = 0.0;
#ifdef USE_INSTANCING
{
  vec2 ebAt = instanceMatrix[3].xz;
  float ebP = dot(ebAt, vec2(0.37, 0.61));
  vEbPhase = ebP;
  if (abs(aFx.z) > 0.0001) {
    float ebK = abs(aFx.z);
    float ebGust = 0.55 + 0.45 * sin(uTime * 0.55 - dot(ebAt, uWind.xy) * 0.09);
    // Below 0: hangs from one point and swings. Above 0: cloth, with waves running along it.
    float ebS = aFx.z < 0.0
      ? sin(uTime * 1.7 + ebP * 6.0) * 0.7 + 0.25
      : 0.55 + 0.45 * sin(uTime * 3.1 + ebP * 5.0 - transformed.y * 2.2 - transformed.x * 1.7);
    float ebT = aFx.z < 0.0
      ? sin(uTime * 1.31 + ebP * 9.0) * 0.4
      : sin(uTime * 4.3 + ebP * 3.0 + transformed.y * 3.0 + transformed.x * 3.4) * 0.6;
    vec3 ebMove = vec3(uWind.x * ebS - uWind.y * ebT, 0.12 * ebT, uWind.y * ebS + uWind.x * ebT) * ebK * ebGust * uWind.z;
    transformed += transpose(mat3(instanceMatrix)) * ebMove;
  }
}
#endif
`
const FRAGMENT_PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uColor;
uniform sampler2DArray uDetail;
uniform float uTime;
uniform float uGlow;
uniform float uDyed;
uniform vec4 uWeather; // colour, roughness
varying vec2 vEbUv;
varying vec3 vEbFx;
varying float vEbPhase;
flat varying float vEbLayer;
vec4 ebCol;
vec4 ebDet;
float ebWeather;
vec3 ebAlbedo;
`
const COLOR = /* glsl */ `
#include <color_fragment>
{
  vec3 ebAt = vec3(vEbUv, floor(vEbLayer + 0.5));
  ebCol = texture(uColor, ebAt);
  ebDet = texture(uDetail, ebAt);
  if (abs(ebAt.z - uDyed) < 0.5) ebCol.rgb *= 2.0;
  diffuseColor.rgb *= ebCol.rgb;
  ebAlbedo = diffuseColor.rgb;
  float ebUp = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
  // It gathers in the hollows first and only on what looks up.
  ebWeather = smoothstep(0.42, 0.78, ebUp * 0.55 + (1.0 - ebDet.a) * 0.4 + (1.0 - ebCol.g) * 0.35 - 0.62 + vEbFx.y);
  ebWeather *= step(0.001, vEbFx.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, uWeather.rgb * (0.75 + 0.5 * ebCol.g), ebWeather * 0.88);
}
`
const NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  // The slope is stored along u and v; screen derivatives say which way those run here.
  vec2 ebSlope = (ebDet.xy - 0.5) * 3.2 * (1.0 - ebWeather * 0.5);
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vEbUv), s1 = dFdy(vEbUv);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 ebT = q1p * s0.x + q0p * s1.x;
  vec3 ebB = q1p * s0.y + q0p * s1.y;
  float ebD = max(dot(ebT, ebT), dot(ebB, ebB));
  if (ebD > 0.0) {
    float ebI = inversesqrt(ebD) * faceDirection;
    normal = normalize(normal + (ebT * ebSlope.x + ebB * ebSlope.y) * ebI);
  }
}
`
const EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
{
  float ebF = 0.86 + 0.09 * sin(uTime * 7.3 + vEbPhase * 11.0) + 0.05 * sin(uTime * 17.0 + vEbPhase * 23.0 + vEbUv.x * 6.0);
  totalEmissiveRadiance += ebAlbedo * vEbFx.x * uGlow * ebF;
}
`

export type MicroUniforms = Record<'uTime' | 'uGlow' | 'uDyed', { value: number }> & {
  uWind: { value: THREE.Vector3 }
  uWeather: { value: THREE.Vector4 }
  uColor: { value: THREE.DataArrayTexture }
  uDetail: { value: THREE.DataArrayTexture }
}

export interface MicroMaterial {
  material: THREE.MeshStandardMaterial
  /** For shadows, so that a cloth's shadow moves with it. */
  depth: THREE.MeshDepthMaterial
  uniforms: MicroUniforms
  bytes: number
  dispose(): void
}

function arrayTexture(data: Uint8Array, size: number, layers: number, srgb: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, layers)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

export function layerOf(faction: FactionId, s: Surface): number {
  const i = FACTION_SURFACES[faction].indexOf(s)
  if (i < 0) throw new Error(`${faction} has no ${s}`)
  return i
}

export function makeMicroMaterial(faction: FactionId, size: number): MicroMaterial {
  const data = paintSurfaces(faction, size)
  const color = arrayTexture(data.color, size, data.layers, true)
  const detail = arrayTexture(data.detail, size, data.layers, false)
  const [hex, rough] = WEATHER[faction]
  const w = new THREE.Color(hex)
  const uniforms: MicroUniforms = {
    uTime: { value: 0 },
    uGlow: { value: 1 },
    uDyed: { value: FACTION_SURFACES[faction].indexOf('dyed') },
    uWind: { value: new THREE.Vector3(WIND_DIR[0], WIND_DIR[1], 1) },
    uWeather: { value: new THREE.Vector4(w.r, w.g, w.b, rough) },
    uColor: { value: color },
    uDetail: { value: detail },
  }
  const move = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX}`)
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  material.name = `micro-${faction}`
  material.onBeforeCompile = (shader) => {
    move(shader)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(ebDet.b, uWeather.a, ebWeather);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ebCol.a * (1.0 - ebWeather);')
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <emissivemap_fragment>', EMISSIVE)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= ebDet.a; reflectedLight.indirectSpecular *= ebDet.a;')
  }
  // The same for every faction: only textures and numbers differ, so one program does for all four.
  material.customProgramCacheKey = () => 'eb-micro'
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = move
  depth.customProgramCacheKey = () => 'eb-micro-depth'
  return {
    material, depth, uniforms,
    bytes: Math.round((data.color.length + data.detail.length) * (4 / 3)),
    dispose() {
      material.dispose()
      depth.dispose()
      color.dispose()
      detail.dispose()
    },
  }
}
