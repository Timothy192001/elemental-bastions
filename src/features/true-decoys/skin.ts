// The look of what is left behind, one program for all five: the body's own surface, held in its last pose, turned to stone,
// cinder, water or wind, and how each goes. `uK` runs from 0 to 1. The vertices come out of the skinning in the world, for the
// meshes that wear this stand at the origin (decoy.ts).
import * as THREE from 'three'
import { KINDS, type Kind } from './rules.ts'

const NOISE = /* glsl */ `
float tdHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float tdNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(tdHash(i), tdHash(i + vec3(1, 0, 0)), f.x), mix(tdHash(i + vec3(0, 1, 0)), tdHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(tdHash(i + vec3(0, 0, 1)), tdHash(i + vec3(1, 0, 1)), f.x), mix(tdHash(i + vec3(0, 1, 1)), tdHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`

const VERTEX_HEAD = /* glsl */ `
uniform float uK;
uniform int uKind;
uniform vec3 uFoot;
varying vec3 vTd;
varying float vTdMix;
flat varying float vTdCell;
${NOISE}
`

// `at`: where the point was on the body, from between the feet; `transformed` is moved from there.
const VERTEX = /* glsl */ `
#include <skinning_vertex>
{
  vec3 at = transformed - uFoot;
  vTd = at;
  vTdMix = vTdCell = 0.0;
  if (uKind == 0) {
    // stone: lumps, and each drops when its time has come, those above first
    vec3 cell = floor(at * 3.9 + 0.35 * vec3(tdNoise(at * 7.0), tdNoise(at * 7.0 + 9.0), tdNoise(at * 7.0 + 17.0)));
    float h = tdHash(cell + 3.7);
    vTdMix = vTdCell = h;
    float t = max(0.0, uK - 0.3 - 0.24 * h - 0.14 * clamp(1.0 - at.y / 1.8, 0.0, 1.0));
    vec3 mid = (cell + 0.5) / 3.9;
    vec3 d = at - mid;
    float a = min(t, 0.35) * 9.0 * (h - 0.5);
    d = vec3(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a), d.z);
    vec2 away = mid.xz + (vec2(h, fract(h * 7.3)) - 0.5) * 0.5;
    mid.xz += away * min(t, 0.32) * 1.7;
    float lies = 0.05 + 0.09 * fract(h * 13.1);
    mid.y = t > 0.0 ? max(min(mid.y, lies), mid.y - 5.6 * t * t * (1.0 + h) ) : mid.y;
    transformed = uFoot + mid + d * (1.0 - 0.3 * smoothstep(0.0, 0.3, t));
    transformed.y -= 0.3 * smoothstep(0.86, 1.0, uK);
  } else if (uKind == 1) {
    // cinder: what the fire has loosened lifts off
    float loose = smoothstep(0.25, 1.0, uK) * tdNoise(at * 9.0);
    transformed += vec3(at.x * 0.25, 0.32, at.z * 0.25) * loose * loose;
  } else if (uKind == 2) {
    // water: it stands a moment, then nothing holds it up
    float s = smoothstep(0.16, 1.0, uK);
    float fall = s * s;
    float wave = sin(at.y * 11.0 - uK * 22.0 + at.x * 5.0) * 0.022 * (0.4 + s);
    transformed.xz += at.xz * (0.95 * fall * (1.25 - 0.5 * at.y)) + normalize(at.xz + 0.001) * (wave + 0.3 * fall * tdNoise(at * 4.0));
    transformed.y = uFoot.y + 0.02 + at.y * (1.0 - fall) + wave * 0.4;
  } else if (uKind == 3) {
    // wind: wound up and drawn out, the head first
    float s = smoothstep(0.08, 1.0, uK);
    float a = s * s * (1.4 + 2.6 * at.y);
    float wide = 1.0 + 0.9 * s * s;
    transformed.xz = uFoot.xz + mat2(cos(a), sin(a), -sin(a), cos(a)) * at.xz * wide;
    transformed.y += s * s * (0.3 + 0.7 * at.y);
  }
}
`

const FRAGMENT_HEAD = /* glsl */ `
uniform float uK;
uniform int uKind;
uniform vec3 uTint;
varying vec3 vTd;
varying float vTdMix;
flat varying float vTdCell;
${NOISE}
`

/** What is not there any more, and the colour of what is. */
const FRAGMENT_COLOUR = /* glsl */ `
#include <color_fragment>
float tdGlow = 0.0;
if (uKind == 0) {
  // (between two lumps there is nothing once they part: those are the cracks)
  if (uK > 0.24 && abs(vTdMix - vTdCell) > 0.002) discard;
  if (uK > 0.9 && tdHash(floor(vTd * 60.0)) < (uK - 0.9) * 10.0) discard;
  float grain = tdNoise(vTd * 42.0), broad = tdNoise(vTd * 6.0);
  float seam = 1.0 - smoothstep(0.0, 0.06, abs(tdNoise(vTd * 8.0 + 4.0) - 0.5));
  diffuseColor.rgb = mix(vec3(0.1, 0.082, 0.062), vec3(0.27, 0.225, 0.17), broad * 0.65 + grain * 0.35) * (1.0 - 0.6 * seam);
} else if (uKind == 1) {
  float burnt = 0.55 * clamp(vTd.y / 1.8, 0.0, 1.0) + 0.45 * tdNoise(vTd * 8.0) - 0.9 * smoothstep(0.08, 1.0, uK) + 0.04;
  if (burnt < 0.0) discard;
  float vein = 1.0 - smoothstep(0.0, 0.05, abs(tdNoise(vTd * 11.0) - 0.5));
  diffuseColor.rgb = mix(vec3(0.012), vec3(0.06, 0.05, 0.045), tdNoise(vTd * 30.0));
  tdGlow = (1.0 - smoothstep(0.0, 0.09, burnt)) * 2.4 + vein * 0.75 * (1.0 - uK);
} else if (uKind == 3) {
  // (torn into strands that lie round the body)
  float strand = tdNoise(vec3(atan(vTd.x, vTd.z) * 1.1, vTd.y * 27.0 - uK * 3.0, 1.0)) * 0.75 + 0.25 * tdNoise(vTd * 20.0);
  if (strand < uK * 0.8 - 0.04) discard;
}
`

const FRAGMENT_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
if (uKind == 0) {
  float e = 0.02, n = tdNoise(vTd * 26.0);
  vec3 bump = vec3(tdNoise((vTd + vec3(e, 0, 0)) * 26.0) - n, tdNoise((vTd + vec3(0, e, 0)) * 26.0) - n, tdNoise((vTd + vec3(0, 0, e)) * 26.0) - n);
  normal = normalize(normal - (viewMatrix * vec4(bump, 0.0)).xyz * 0.9);
} else if (uKind == 2) {
  vec3 p = vec3(vTd.x * 9.0, vTd.y * 6.0 + uK * 9.0, vTd.z * 9.0);
  normal = normalize(normal + (vec3(tdNoise(p), tdNoise(p + 5.0), tdNoise(p + 11.0)) - 0.5) * 0.7);
}
`

const FRAGMENT_LIGHT = /* glsl */ `
#include <emissivemap_fragment>
{
  float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
  if (uKind == 1) totalEmissiveRadiance += vec3(1.0, 0.27, 0.045) * tdGlow;
  else if (uKind == 2) {
    diffuseColor.rgb = mix(uTint * 0.4, vec3(0.75, 0.9, 1.0), rim * rim * rim);
    diffuseColor.a = (0.62 + 0.38 * rim) * (1.0 - smoothstep(0.72, 1.0, uK));
    totalEmissiveRadiance += uTint * 0.1 * rim;
  } else if (uKind == 3) {
    diffuseColor.rgb = mix(uTint * 0.62, vec3(0.92, 1.0, 0.93), rim * rim);
    diffuseColor.a = (0.5 + 0.5 * rim) * (1.0 - smoothstep(0.55, 1.0, uK));
  } else if (uKind == 4) {
    // (seen in full sun on pale paving too, so it covers and does not only add light)
    diffuseColor.rgb = uTint * 0.45;
    diffuseColor.a = (0.2 + 0.75 * rim * rim) * (1.0 - uK);
    totalEmissiveRadiance += uTint * 0.4 * rim;
  }
}
`

export interface Skin {
  readonly mat: THREE.MeshStandardMaterial
  readonly k: { value: number }
  readonly foot: { value: THREE.Vector3 }
  readonly tint: { value: THREE.Color }
}

/** The five share their program: they differ by uniforms alone, so it is made once, behind the loading screen. */
export function makeSkin(kind: Kind, hex: number): Skin {
  const k = { value: 0 }
  const foot = { value: new THREE.Vector3() }
  const tint = { value: new THREE.Color(hex) }
  const mat = new THREE.MeshStandardMaterial({ name: `true-decoy-${kind}`, roughness: kind === 'water' ? 0.08 : 0.92, transparent: true, side: THREE.DoubleSide })
  // (or three.js draws each of them twice, and asks for its shader anew both times)
  mat.forceSinglePass = true
  // (as the fighters' own clothes do; both sides would need a shadow shader of their own, made in the middle of a fight)
  mat.shadowSide = THREE.BackSide
  mat.customProgramCacheKey = () => 'eb-true-decoy'
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uK: k, uFoot: foot, uTint: tint, uKind: { value: KINDS.indexOf(kind) } })
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <skinning_vertex>', VERTEX)
    shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader
      .replace('#include <color_fragment>', FRAGMENT_COLOUR)
      .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
      .replace('#include <emissivemap_fragment>', FRAGMENT_LIGHT)
  }
  // (lab/check.cjs looks at any moment of it)
  Object.assign(mat.userData, { k, foot })
  return { mat, k, foot, tint }
}
