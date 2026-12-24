// What the watch is drawn with: three's own lit material with the joints, the gear and a grain added, the shadow that goes
// with it, the emblem's texture, and the torches' flames and light on the ground.
import {
  CanvasTexture, Color, CustomBlending, DataTexture, DoubleSide, FloatType, LinearFilter, MeshDepthMaterial, MeshStandardMaterial, NearestFilter,
  OneFactor, OneMinusSrcAlphaFactor, RGBADepthPacking, RGBAFormat, ShaderMaterial, type IUniform, type Texture,
} from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import type { FactionId } from '../../core/index.ts'
import { emblemSvg } from '../../factions/picker/index.ts'
import { FIGURE, JOINT, JOINTS, ROWS, bakePoses } from './poses.ts'
import { STUFF, WATCH_LOOKS } from './soldier.ts'

export interface Shared {
  poses: DataTexture
  emblem: Texture
  time: IUniform<number>
}

export function makeShared(faction: FactionId): Shared {
  const poses = new DataTexture(bakePoses().data, JOINTS * 3, ROWS, RGBAFormat, FloatType)
  poses.magFilter = poses.minFilter = NearestFilter
  poses.needsUpdate = true
  return { poses, emblem: emblemTexture(faction), time: { value: 0 } }
}

/** The faction's emblem in white on nothing. It fills in once its picture is ready; until then the cloth is plain. */
function emblemTexture(faction: FactionId): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const tex = new CanvasTexture(canvas)
  tex.minFilter = LinearFilter
  tex.generateMipmaps = false
  const img = new Image()
  img.onload = () => {
    canvas.getContext('2d')?.drawImage(img, 12, 12, 232, 232)
    tex.needsUpdate = true
  }
  const svg = emblemSvg(faction).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="232" height="232" color="#fff" ')
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
  return tex
}

// Per soldier: iPose (row, next row, share of the next, how far blended in), iWas (the same for what it did before; its
// last number is where the head is turned), iWho (gear, seed, shown, 0).
const JOINTS_GLSL = /* glsl */ `
attribute vec4 aJoint;
attribute vec4 aStuff;
attribute vec4 iPose;
attribute vec4 iWas;
attribute vec4 iWho;
uniform highp sampler2D uPoses;
uniform float uTime;
mat4 ebJoint(float j, float row) {
  ivec2 at = ivec2(int(j + 0.5) * 3, int(row + 0.5));
  vec4 a = texelFetch(uPoses, at, 0);
  vec4 b = texelFetch(uPoses, at + ivec2(1, 0), 0);
  vec4 c = texelFetch(uPoses, at + ivec2(2, 0), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
mat4 ebHold(float j) {
#ifdef EB_PLAIN
  return ebJoint(j, iPose.x);
#else
  mat4 m = ebJoint(j, iPose.x) * (1.0 - iPose.z) + ebJoint(j, iPose.y) * iPose.z;
  if (iPose.w < 0.999) m = m * iPose.w + (ebJoint(j, iWas.x) * (1.0 - iWas.z) + ebJoint(j, iWas.y) * iWas.z) * (1.0 - iPose.w);
  return m;
#endif
}
mat4 ebBody() {
  float share = aJoint.z / 255.0;
#ifdef EB_PLAIN
  return ebHold(share > 0.5 ? aJoint.y : aJoint.x);
#else
  mat4 m = ebHold(aJoint.x);
  if (share > 0.002) m = m * (1.0 - share) + ebHold(aJoint.y) * share;
  return m;
#endif
}
bool ebWears() {
  int bit = int(aJoint.w + 0.5);
  return bit == 0 || (int(iWho.x + 0.5) & bit) != 0;
}
/** The head turned toward whoever it looks at. */
float ebTurn() { return aJoint.x > ${JOINT.head}.0 - 0.5 && aJoint.x < ${JOINT.head}.0 + 0.5 ? iWas.w : 0.0; }
vec3 ebLook(vec3 p, float a) {
  float s = sin(a), c = cos(a);
  return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
}
/** Cloth in the wind: how far out, and the slope there. */
vec3 ebWave(vec3 p, float k, out vec2 slope) {
  float t = uTime + iWho.y * 9.0;
  float g = 0.7 + 0.3 * sin(t * 0.47) * sin(t * 0.31 + 1.3);
  float a = p.y * 5.2 + t * 2.7 + p.x * 2.4;
  float b = p.y * 11.0 + t * 4.6 - p.x * 6.0;
  slope = vec2(cos(a) * 2.4 * 0.055 - cos(b) * 6.0 * 0.014, cos(a) * 5.2 * 0.055 + cos(b) * 11.0 * 0.014) * k * g;
  return p + vec3(sin(t * 1.3 + p.y * 2.0) * 0.02 * k, 0.0, (sin(a) * 0.055 + sin(b) * 0.014 + 0.09 * k * g) * k * g);
}
`

const POSITION_GLSL = /* glsl */ `
vec3 transformed = position;
vec2 ebSlopeP;
if (aStuff.y > 0.5) transformed = ebWave(transformed, aStuff.y / 255.0, ebSlopeP);
transformed = ebLook(transformed, ebTurn());
transformed = ebWears() ? (ebM * vec4(transformed, 1.0)).xyz : vec3(0.0);`

export function soldierMaterial(faction: FactionId, shared: Shared, plain: boolean): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 1, metalness: 1 })
  mat.name = `city-patrol-${faction}`
  if (plain) mat.defines = { ...mat.defines, EB_PLAIN: '' }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPoses: { value: shared.poses }, uEmblem: { value: shared.emblem }, uTime: shared.time, uMark: { value: new Color(WATCH_LOOKS[faction].mark) },
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${JOINTS_GLSL}
attribute vec4 aPaint;
varying vec4 vPaint;
varying vec3 vWho;
varying vec2 vMark;
varying vec3 vOwn;
flat varying float vStuff;
mat4 ebM;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
ebM = ebBody();
if (aStuff.y > 0.5) { vec2 ebSlope; ebWave(position, aStuff.y / 255.0, ebSlope); objectNormal = normalize(vec3(-ebSlope, 1.0)); }
objectNormal = mat3(ebM) * ebLook(objectNormal, ebTurn());`)
      .replace('#include <begin_vertex>', `${POSITION_GLSL}
vPaint = aPaint;
vWho = iWho.yzw;
vMark = uv;
vOwn = position;
vStuff = aStuff.x;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uEmblem;
uniform vec3 uMark;
varying vec4 vPaint;
varying vec3 vWho;
varying vec2 vMark;
varying vec3 vOwn;
flat varying float vStuff;
float ebHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ebGrain(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ebHash(i), ebHash(i + vec3(1, 0, 0)), f.x), mix(ebHash(i + vec3(0, 1, 0)), ebHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(ebHash(i + vec3(0, 0, 1)), ebHash(i + vec3(1, 0, 1)), f.x), mix(ebHash(i + vec3(0, 1, 1)), ebHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float ebRough = 0.8;
float ebMetal = 0.0;
float ebNear = 0.0;`)
      .replace('#include <map_fragment>', `
if (vWho.y < 0.995 && vWho.y < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;
vec3 ebColor = pow(vPaint.rgb, vec3(2.2));
#ifndef EB_PLAIN
ebNear = 1.0 - smoothstep(5.0, 16.0, length(vViewPosition));
#endif
// Worn plate: broad smudges, fine scratches; cloth: a weave; leather: a coarse grain; wood: lines along it.
float ebBroad = ebGrain(vOwn * 9.0 + vWho.x * 40.0);
if (vStuff < ${STUFF.metal}.5) {
  float s = ebNear > 0.0 ? ebGrain(vec3(vOwn.x * 60.0, vOwn.y * 380.0, vOwn.z * 60.0)) : 0.5;
  ebColor *= 0.8 + 0.3 * ebBroad + 0.12 * (s - 0.5) * ebNear;
  ebRough = 0.36 + 0.24 * ebBroad + 0.12 * (s - 0.5) * ebNear;
  ebMetal = 0.86;
} else if (vStuff < ${STUFF.cloth}.5) {
  float w = ebNear > 0.0 ? sin(vOwn.x * 1700.0 + vOwn.z * 1700.0) * sin(vOwn.y * 1700.0) : 0.0;
  ebColor *= 0.82 + 0.3 * ebBroad + 0.1 * w * (1.0 - smoothstep(1.5, 5.0, length(vViewPosition))) * ebNear;
  ebRough = 0.93;
} else if (vStuff < ${STUFF.leather}.5) {
  ebColor *= 0.72 + 0.35 * ebBroad + (ebNear > 0.0 ? 0.22 * (ebGrain(vOwn * 190.0) - 0.5) * ebNear : 0.0);
  ebRough = 0.62 + 0.15 * ebBroad;
} else if (vStuff < ${STUFF.wood}.5) {
  ebColor *= 0.8 + 0.4 * ebGrain(vec3(vOwn.x * 130.0, vOwn.y * 7.0, vOwn.z * 130.0));
  ebRough = 0.72;
}
if (vMark.x > 0.0 && vMark.x < 1.0 && vMark.y > 0.0 && vMark.y < 1.0) ebColor = mix(ebColor, uMark * (0.85 + 0.2 * ebBroad), smoothstep(0.25, 0.6, texture2D(uEmblem, vMark).a));
// The road's dust climbs the boots.
ebColor = mix(ebColor, vec3(0.19, 0.155, 0.11), 0.5 * (1.0 - smoothstep(0.02, 0.36, vOwn.y)) * step(0.0, vOwn.y) * step(vStuff, 2.5) * step(vMark.x, -0.5));
diffuseColor.rgb = ebColor * vPaint.a;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(ebRough, 0.1, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ebMetal;')
      .replace('#include <aomap_fragment>', `
reflectedLight.indirectDiffuse *= vPaint.a;
reflectedLight.indirectSpecular *= vPaint.a * vPaint.a;`)
  }
  mat.customProgramCacheKey = () => (plain ? 'eb-city-patrol-plain' : 'eb-city-patrol')
  return mat
}

export function soldierShadow(shared: Shared): MeshDepthMaterial {
  const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPoses = { value: shared.poses }
    shader.uniforms.uTime = shared.time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${JOINTS_GLSL}`)
      .replace('#include <begin_vertex>', `mat4 ebM = ebBody();\n${POSITION_GLSL}\nif (iWho.z < 0.5) transformed = vec3(0.0);`)
  }
  mat.customProgramCacheKey = () => 'eb-city-patrol-shadow'
  return mat
}

/** The dark under each pair of boots (`iMark.x`) and a torch's light round its bearer (`iMark.y`), in one blend. */
export function groundMaterial(faction: FactionId): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uFlame: { value: new Color(WATCH_LOOKS[faction].flame) } },
    vertexShader: /* glsl */ `
attribute vec2 iMark;
varying vec2 vAt;
varying vec2 vMark;
void main() {
  vAt = uv * 2.0 - 1.0;
  vMark = iMark;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uFlame;
varying vec2 vAt;
varying vec2 vMark;
void main() {
  float k = max(0.0, 1.0 - length(vAt));
  gl_FragColor = vec4(uFlame * k * k * 0.17 * vMark.y, min(1.0, k * k * 1.6) * 0.6 * vMark.x);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
}

/** A torch's flame and the sparks off it: cards turned to the camera, upright in the world, trailing behind whoever carries them. */
export function flameMaterial(faction: FactionId, time: IUniform<number>): ShaderMaterial {
  return new ShaderMaterial({
    ...OVER_AND_GLOW,
    uniforms: { uTime: time, uNoise: noiseUniform(), uFlame: { value: new Color(WATCH_LOOKS[faction].flame) }, uCold: { value: faction === 'tide' ? 1 : 0 } },
    side: DoubleSide,
    vertexShader: /* glsl */ `
attribute vec4 iAt;
attribute vec4 iWind;
attribute float aSpark;
uniform float uTime;
varying vec2 vAt;
varying float vSpark;
varying float vSeed;
varying float vLit;
void main() {
  vAt = position.xy;
  vSpark = aSpark;
  vSeed = iWind.w;
  vLit = iAt.w;
  vec3 at = iAt.xyz;
  vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
  if (aSpark < 0.5) {
    float up = position.y * 0.62 * (0.55 + 0.45 * iAt.w);
    at += right * position.x * 0.17 + vec3(0.0, up, 0.0);
    at += iWind.xyz * up * up * 1.4;
  } else {
    float t = fract(uTime * (0.5 + 0.13 * aSpark) + aSpark * 0.37 + iWind.w);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float a = aSpark * 2.4 + iWind.w * 20.0 + t * 5.0;
    at += vec3(sin(a) * 0.09 * (0.4 + t), 0.2 + t * 1.15, cos(a) * 0.09 * (0.4 + t)) + iWind.xyz * t * 1.3;
    at += (right * position.x + up * (position.y - 0.5) * 2.0) * 0.011 * (1.0 - t) * iAt.w;
    vSeed = t;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}`,
    fragmentShader: /* glsl */ `
${FLOW_GLSL}
uniform float uTime;
uniform vec3 uFlame;
uniform float uCold;
varying vec2 vAt;
varying float vSpark;
varying float vSeed;
varying float vLit;
void main() {
  vec3 col;
  float a;
  if (vSpark > 0.5) {
    a = max(0.0, 1.0 - length(vec2(vAt.x, vAt.y * 2.0 - 1.0))) * (1.0 - vSeed) * vLit;
    col = uFlame * 3.0 * a;
  } else {
    float y = vAt.y;
    float n = ebNoise(vec2(vAt.x * 0.14 + vSeed, y * 0.22 - uTime * 0.62)).r - 0.5;
    float m = ebNoise(vec2(vAt.x * 0.3 - vSeed, y * 0.45 - uTime * 1.05)).g - 0.5;
    float x = vAt.x + (n * 0.9 + m * 0.35) * y;
    float wide = 0.72 * pow(max(0.0, 1.0 - y), 0.62) * smoothstep(-0.02, 0.2, y);
    float body = 1.0 - abs(x) / max(0.02, wide);
    float heat = clamp(body * 0.95 + m * 0.5 - y * 0.22, 0.0, 1.0);
    a = smoothstep(0.02, 0.35, heat) * vLit;
    col = ebFire(0.32 + 0.68 * heat);
    // Tide's torches burn pale and blue.
    col = mix(col, uFlame * uFlame * (0.25 + 1.5 * heat * heat), uCold) * a;
    a *= 0.75;
  }
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}

export const FIGURE_TOP = FIGURE.neck + 0.4
