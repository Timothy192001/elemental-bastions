// Everything the army is drawn with. The soldiers use three's own physically based material with the skeleton
// and the surface layers added, so sun, sky reflections, shadows and fog fall on them as on anything else.
import {
  AdditiveBlending, Color, CustomBlending, DataTexture, DoubleSide, FloatType, MeshDepthMaterial, MeshStandardMaterial, NearestFilter,
  OneFactor, OneMinusSrcAlphaFactor, RGBADepthPacking, RGBAFormat, ShaderMaterial, Vector2, Vector4, type DataArrayTexture, type IUniform,
} from 'three'
import type { FactionId } from '../../core/index.ts'
import { ARMY_LOOKS } from './looks.ts'
import { BONES, ROWS, bakeClips } from './rig.ts'
import { LAYER, makeBannerCloth, makeSurfaces, type BannerCloth } from './surfaces.ts'

interface Textures {
  surfaces: DataArrayTexture
  bones: DataTexture
  banner: BannerCloth
}

const shelf = new Map<string, { textures: Textures; users: number }>()

/** One set of textures per faction and size, however many cities use it; `release` frees it after the last. */
export function borrowTextures(faction: FactionId, size: number): { textures: Textures; release: () => void } {
  const key = `${faction}/${size}`
  let entry = shelf.get(key)
  if (!entry) {
    const bones = new DataTexture(bakeClips(), BONES * 3, ROWS, RGBAFormat, FloatType)
    bones.magFilter = bones.minFilter = NearestFilter
    bones.needsUpdate = true
    const { ground, mark } = ARMY_LOOKS[faction].banner
    entry = { textures: { surfaces: makeSurfaces(faction, size), bones, banner: makeBannerCloth(faction, ground, mark, size) }, users: 0 }
    shelf.set(key, entry)
  }
  const held = entry
  held.users++
  let done = false
  return {
    textures: held.textures,
    release: () => {
      if (done) return
      done = true
      if (--held.users > 0) return
      shelf.delete(key)
      const t = held.textures
      for (const tex of [t.surfaces, t.bones, t.banner.color, t.banner.normal]) tex.dispose()
    },
  }
}

export const texturesInUse = (): number => shelf.size

const SKIN = /* glsl */ `
attribute vec4 aBone;
attribute vec4 aAnim;
attribute vec4 aLook;
uniform highp sampler2D uBones;
mat4 ebBone(float bone, float row) {
  ivec2 at = ivec2(int(bone + 0.5) * 3, int(row + 0.5));
  vec4 a = texelFetch(uBones, at, 0);
  vec4 b = texelFetch(uBones, at + ivec2(1, 0), 0);
  vec4 c = texelFetch(uBones, at + ivec2(2, 0), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
mat4 ebRow(float row) {
#ifdef EB_FAR
  return ebBone(aBone.z > 127.5 ? aBone.y : aBone.x, row);
#else
  mat4 m = ebBone(aBone.x, row);
  if (aBone.z > 0.5) {
    float k = aBone.z / 255.0;
    m = m * (1.0 - k) + ebBone(aBone.y, row) * k;
  }
  return m;
#endif
}
mat4 ebSkin() {
#ifdef EB_FAR
  return ebRow(aAnim.z > 0.5 ? aAnim.y : aAnim.x);
#else
  mat4 m = ebRow(aAnim.x);
  if (aAnim.z > 0.004) m = m * (1.0 - aAnim.z) + ebRow(aAnim.y) * aAnim.z;
  return m;
#endif
}
`

export function soldierMaterial(faction: FactionId, textures: Textures, far: boolean): MeshStandardMaterial {
  const look = ARMY_LOOKS[faction]
  // Two-sided: skirts, cloaks and the plates' open edges show their backs.
  const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 1, metalness: 1 })
  mat.name = `garrison-${faction}`
  if (far) mat.defines = { ...mat.defines, EB_FAR: '' }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uBones: { value: textures.bones }, uSurfaces: { value: textures.surfaces },
      uElite: { value: new Color(look.elite) }, uMark: { value: new Color(look.banner.mark) }, uAura: { value: new Color(look.aura) },
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${SKIN}
attribute vec4 aPaint;
attribute vec4 aSurf;
varying vec4 vPaint;
varying vec4 vSurf;
varying vec4 vLook;
varying vec3 vCloth;
mat4 ebM;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
ebM = ebSkin();
objectNormal = mat3(ebM) * objectNormal;`)
      .replace('#include <begin_vertex>', `vec3 transformed = (ebM * vec4(position, 1.0)).xyz;
vPaint = aPaint;
vSurf = vec4(floor(aSurf.x * 255.0 + 0.5), aSurf.yzw);
vLook = vec4(aLook.xyz, aAnim.w);
vCloth = vec3(uv, position.y);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2DArray uSurfaces;
uniform vec3 uElite;
uniform vec3 uMark;
uniform vec3 uAura;
varying vec4 vPaint;
varying vec4 vSurf;
varying vec4 vLook;
varying vec3 vCloth;
vec4 ebTex;
float ebElite;`)
      .replace('#include <map_fragment>', `
if (vLook.z < 0.996 && vLook.z < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;
ebTex = texture(uSurfaces, vec3(vCloth.xy, vSurf.x));
ebElite = vPaint.w * vLook.x;
vec3 ebBase = mix(pow(vPaint.rgb, vec3(2.2)), uElite, ebElite);
if (vSurf.x > ${LAYER.emblem}.0 - 0.5) {
  float sign = smoothstep(0.52, 0.7, ebTex.a);
  ebBase = mix(ebBase * min(1.15, ebTex.a * 2.3), mix(uMark, uElite, vLook.x * 0.6) * ebTex.a, sign);
} else {
  ebBase *= ebTex.a;
}
// No two suits have worn alike, and the road's dust climbs the boots.
ebBase *= 0.9 + 0.2 * fract(vLook.w * 17.3);
ebBase = mix(ebBase, vec3(0.2, 0.165, 0.12), 0.45 * (1.0 - smoothstep(0.02, 0.42, vCloth.z)) * (1.0 - 0.6 * vLook.x) * step(vSurf.x, 5.5) * step(0.0, vCloth.z));
diffuseColor.rgb = ebBase * vSurf.w;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(ebTex.b + (vSurf.z - 0.5) - 0.12 * ebElite, 0.08, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = mix(vSurf.y, 1.0, ebElite);`)
      .replace('#include <normal_fragment_maps>', `
#ifndef EB_FAR
{
  vec3 ebQ0 = dFdx(-vViewPosition), ebQ1 = dFdy(-vViewPosition);
  vec2 ebS0 = dFdx(vCloth.xy), ebS1 = dFdy(vCloth.xy);
  vec3 ebP1 = cross(ebQ1, normal), ebP0 = cross(normal, ebQ0);
  vec3 ebT = ebP1 * ebS0.x + ebP0 * ebS1.x;
  vec3 ebB = ebP1 * ebS0.y + ebP0 * ebS1.y;
  float ebDet = max(dot(ebT, ebT), dot(ebB, ebB));
  vec2 ebXY = ebTex.rg * 2.0 - 1.0;
  if (ebDet > 0.0) normal = normalize((ebT * ebXY.x + ebB * ebXY.y) * inversesqrt(ebDet) * faceDirection + normal * sqrt(max(0.1, 1.0 - dot(ebXY, ebXY))));
}
#endif`)
      .replace('#include <emissivemap_fragment>', `
totalEmissiveRadiance = uAura * vLook.y * (0.16 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.5) + 0.035 * ebElite);`)
      .replace('#include <aomap_fragment>', `
reflectedLight.indirectDiffuse *= vSurf.w;
reflectedLight.indirectSpecular *= vSurf.w * vSurf.w;`)
  }
  mat.customProgramCacheKey = () => (far ? 'eb-garrison-far' : 'eb-garrison')
  return mat
}

export function soldierShadow(textures: Textures): MeshDepthMaterial {
  const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: textures.bones }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SKIN}`)
      // Somebody still arriving or leaving throws no shadow until they are half there.
      .replace('#include <begin_vertex>', `vec3 transformed = aLook.z < 0.5 ? vec3(0.0) : (ebSkin() * vec4(position, 1.0)).xyz;`)
  }
  mat.customProgramCacheKey = () => 'eb-garrison-shadow'
  return mat
}

export interface ClothMaterials {
  cloth: MeshStandardMaterial
  shadow: MeshDepthMaterial
  time: IUniform<number>
}

/** The banner's cloth, hung from its top edge and stirred by the wind. */
export function bannerMaterial(textures: Textures): ClothMaterials {
  const time: IUniform<number> = { value: 0 }
  const WAVE = /* glsl */ `
uniform float uTime;
vec3 ebWave(vec3 p, float phase) {
  float down = clamp(-p.y / 2.0, 0.0, 1.0);
  float t = uTime + phase;
  float gust = 0.65 + 0.35 * sin(t * 0.43) * sin(t * 0.29 + 1.3);
  float w = sin(p.y * 3.1 + t * 2.3 + p.x * 1.7) * 0.075 + sin(p.y * 7.0 + t * 3.9 - p.x * 4.0) * 0.022;
  p.z += (w + 0.2 * gust * down) * down * gust * 1.25;
  p.x += sin(t * 1.4 + p.y * 2.2) * 0.022 * down;
  return p;
}
`
  const cloth = new MeshStandardMaterial({ map: textures.banner.color, normalMap: textures.banner.normal, side: DoubleSide, roughness: 0.92, metalness: 0 })
  cloth.normalScale = new Vector2(0.5, 0.5)
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WAVE}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvNormalMapUv = uv * vec2(12.0, 26.0);`)
      .replace('#include <beginnormal_vertex>', `
float ebPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
vec3 ebHere = ebWave(position, ebPhase);
vec3 objectNormal = normalize(cross(ebWave(position + vec3(0.02, 0.0, 0.0), ebPhase) - ebHere, ebWave(position + vec3(0.0, 0.02, 0.0), ebPhase) - ebHere));`)
      .replace('#include <begin_vertex>', `vec3 transformed = ebHere;`)
  }
  cloth.customProgramCacheKey = () => 'eb-garrison-banner'
  const shadow = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide })
  shadow.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WAVE}`)
      .replace('#include <begin_vertex>', `vec3 transformed = ebWave(position, instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9);`)
  }
  shadow.customProgramCacheKey = () => 'eb-garrison-banner-shadow'
  return { cloth, shadow, time }
}

/** The dark under each pair of boots, and the glow a veteran's aura lays round it: one blend does both. */
export function groundMaterial(faction: FactionId): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uAura: { value: new Color(ARMY_LOOKS[faction].aura) } },
    vertexShader: /* glsl */ `
attribute vec2 aMark;
varying vec2 vAt;
varying vec2 vMark;
void main() {
  vAt = uv * 2.0 - 1.0;
  vMark = aMark;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uAura;
varying vec2 vAt;
varying vec2 vMark;
void main() {
  float d = length(vAt);
  float k = max(0.0, 1.0 - d);
  float dark = min(1.0, k * k * 1.5) * 0.6 * vMark.x;
  // Light pooled about the feet, strongest just outside their dark; no edge anywhere.
  gl_FragColor = vec4(uAura * k * k * (1.0 - k) * 0.17 * vMark.y, dark);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
}

/** How each faction's motes move: rise (m/s), turns round the body, size, stretch along their way. */
const MOTES: Readonly<Record<FactionId, readonly [number, number, number, number]>> = {
  stone: [0.16, 0.12, 0.013, 1], flame: [0.6, 0.16, 0.012, 1.8], gale: [0.24, 0.75, 0.01, 6], tide: [0.24, 0.24, 0.015, 1.2],
}

export function moteMaterial(faction: FactionId): { material: ShaderMaterial; time: IUniform<number> } {
  const time: IUniform<number> = { value: 0 }
  const material = new ShaderMaterial({
    uniforms: { uTime: time, uAura: { value: new Color(ARMY_LOOKS[faction].aura) }, uMote: { value: new Vector4(...MOTES[faction]) } },
    vertexShader: /* glsl */ `
attribute vec4 aAt;
attribute vec2 aSeed;
uniform float uTime;
uniform vec4 uMote;
varying vec2 vAt;
varying float vGlow;
vec3 ebPath(float t) {
  float a = 6.2832 * (aSeed.x * 7.0 + t * uMote.y * 3.0) + sin(t * 5.0 + aSeed.x * 40.0) * 0.4;
  float r = 0.36 + 0.2 * fract(aSeed.x * 31.0) + 0.05 * sin(t * 9.0 + aSeed.y * 6.0);
  return aAt.xyz + vec3(cos(a) * r, 0.1 + t * (0.7 + uMote.x * 2.2), sin(a) * r);
}
void main() {
  float t = fract(uTime * (0.16 + 0.4 * uMote.x) * (0.8 + 0.4 * aSeed.x) + aSeed.y);
  vec4 here = modelViewMatrix * vec4(ebPath(t), 1.0);
  vec4 next = modelViewMatrix * vec4(ebPath(t + 0.02), 1.0);
  vec2 way = normalize(next.xy - here.xy + vec2(1e-5));
  float size = uMote.z * (0.6 + 0.8 * fract(aSeed.x * 13.0));
  here.xy += way * position.y * size * uMote.w + vec2(way.y, -way.x) * position.x * size;
  vAt = position.xy;
  vGlow = aAt.w * smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.55, 1.0, t)) * (0.7 + 0.3 * sin(uTime * 9.0 + aSeed.x * 60.0));
  gl_Position = projectionMatrix * here;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uAura;
varying vec2 vAt;
varying float vGlow;
void main() {
  float k = max(0.0, 1.0 - dot(vAt, vAt));
  gl_FragColor = vec4(uAura * (0.5 + 1.3 * k * k) * k * vGlow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  })
  return { material, time }
}
