// The one material of all the masonry: the coliseum's own procedural ashlar (`src/art/surface-textures.ts`) on the plain
// walls, and on top of it, worked out in the shader from `aCarve`: a carved relief on the friezes and collars (a running
// scroll between rosettes, worn), flutes on the pilasters, dentils under the cornices, rough faces where it broke, and
// weather: moss on what faces the sky and dark streaks run down from every ledge. A standard material, so the sun, the
// sky's light, fog and the arenas' own grading fall on it as on everything else. One program for every arena and tier.
import * as THREE from 'three'
import { surfaceTextures } from '../../art/surface-textures.ts'
import type { Stone } from './rules.ts'

/** metres one copy of the ashlar picture covers (as the coliseum's) */
export const TILE = 4.8

export interface MasonryLook {
  /** 0..1 how deep the carving reads (the quality tier's share) */
  readonly carve: { value: number }
  readonly moss: { value: number }
  readonly streaks: { value: number }
}

/** The ashlar maps where there is a page to paint them on; plain ones in node (the tests). */
function maps(): { map: THREE.Texture; normalMap: THREE.Texture; owned: THREE.Texture[] } {
  if (typeof document !== 'undefined') {
    const { map, normalMap, roughnessMap } = surfaceTextures('ashlar', 219)
    roughnessMap.dispose()
    return { map, normalMap, owned: [map, normalMap] }
  }
  const map = new THREE.DataTexture(new Uint8Array([150, 140, 125, 255]), 1, 1)
  const normalMap = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
  map.needsUpdate = normalMap.needsUpdate = true
  return { map, normalMap, owned: [map, normalMap] }
}

const COMMON_V = /* glsl */ `
attribute vec2 aCarve;
varying vec2 vCarve;
varying vec2 vAadUv;
varying vec3 vAadW;
varying vec3 vAadN;`

const COMMON_F = /* glsl */ `
varying vec2 vCarve;
varying vec2 vAadUv;
varying vec3 vAadW;
varying vec3 vAadN;
uniform float uCarve, uMoss, uStreaks;
float aadH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aadNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aadH(i), aadH(i + vec2(1.0, 0.0)), u.x), mix(aadH(i + vec2(0.0, 1.0)), aadH(i + vec2(1.0, 1.0)), u.x), u.y);
}
float aadBand(float a, float b, float s, float x) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
// The relief's height, 0 the ground it is cut back to .. 1 the face: fillets at both edges, a running scroll whose
// stems curl round, a rosette between every two turns. u in metres along, v 0..1 across the band.
float aadRelief(float u, float v, float wear) {
  float edge = 1.0 - aadBand(0.13, 0.87, 0.018, v);
  float groove = aadBand(0.115, 0.15, 0.01, v) + aadBand(0.85, 0.885, 0.01, v);
  float L = 1.25;
  float t = u / L;
  float cell = floor(t);
  float x = fract(t);
  // the stem: a wave from edge to edge of the field, and its curls
  float stem = 0.5 + 0.22 * sin(6.2831853 * t);
  float tube = 1.0 - smoothstep(0.035, 0.07, abs(v - stem));
  vec2 c1 = vec2(0.25, 0.5 + 0.12), c2 = vec2(0.75, 0.5 - 0.12);
  vec2 q1 = vec2((x - c1.x) * L, (v - c1.y) * 0.9);
  vec2 q2 = vec2((x - c2.x) * L, (v - c2.y) * 0.9);
  float r1 = length(q1), r2 = length(q2);
  float a1 = atan(q1.y, q1.x), a2 = atan(q2.y, q2.x);
  // a curl: a spiral line closing in
  float s1 = abs(fract((r1 * 9.0 - a1 / 6.2831853) + 0.5) - 0.5);
  float s2 = abs(fract((r2 * 9.0 + a2 / 6.2831853) + 0.5) - 0.5);
  float curl = max((1.0 - smoothstep(0.12, 0.22, s1)) * (1.0 - smoothstep(0.17, 0.2, r1)), (1.0 - smoothstep(0.12, 0.22, s2)) * (1.0 - smoothstep(0.17, 0.2, r2)));
  // the rosette at every turn's end: petals round a boss
  vec2 qr = vec2((x - 0.0 + (x > 0.5 ? -1.0 : 0.0)) * L, (v - 0.5) * 0.9);
  float rr = length(qr);
  float ar = atan(qr.y, qr.x);
  float petals = (1.0 - smoothstep(0.16, 0.2, rr * (1.0 + 0.32 * cos(ar * 8.0)))) * (0.7 + 0.3 * cos(ar * 8.0));
  float boss = 1.0 - smoothstep(0.045, 0.065, rr);
  float rosette = max(petals * 0.85, boss);
  float art = max(max(tube, curl * 0.9), rosette) * (1.0 - edge);
  // weathered: the high parts worn round, some of it gone
  float lost = smoothstep(0.55, 0.85, aadNoise(vec2(u * 0.9, v * 2.0 + cell * 3.1)) * wear + 0.25);
  return clamp(edge * (1.0 - groove) + art * (1.0 - 0.7 * lost) * 0.85 + 0.12 * (1.0 - edge), 0.0, 1.0);
}
// flutes across a face: rounded grooves between narrow fillets (period in metres)
float aadFlute(float u) { float x = (fract(u / 0.17) - 0.5) * 2.4; return sqrt(max(0.0, 1.0 - x * x)); }
float aadDentil(float u, float v) {
  float x = fract(u / 0.26);
  return mix(0.1, 1.0, aadBand(0.18, 0.82, 0.03, x) * aadBand(0.0, 0.88, 0.03, v));
}`

/** The masonry material. `stone` sets moss and streaks; `carve` is set by the tier (uniform only: no new program). */
export function masonryMaterial(stone: Stone): { material: THREE.MeshStandardMaterial; look: MasonryLook; dispose: () => void } {
  const { map, normalMap, owned } = maps()
  // (the geometry's picture coordinates are metres)
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1 / TILE, 1 / TILE)
  }
  const material = new THREE.MeshStandardMaterial({
    name: 'aad-masonry', map, normalMap, roughness: 0.9, metalness: 0, vertexColors: true,
    normalScale: new THREE.Vector2(0.9, 0.9),
  })
  const look: MasonryLook = { carve: { value: 1 }, moss: { value: stone.moss }, streaks: { value: stone.streaks } }
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uCarve = look.carve
    sh.uniforms.uMoss = look.moss
    sh.uniforms.uStreaks = look.streaks
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_V}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCarve = aCarve;\nvAadUv = uv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvAadW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvAadN = normalize(mat3(modelMatrix) * objectNormal);')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_F}\nfloat aadKind, aadDressed, aadHgt, aadMossK;\nvec3 aadGeoN;`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        {
          aadKind = floor(vCarve.x + 0.5);
          aadDressed = aadKind > 0.5 ? 1.0 : 0.0;
          vec2 p = vAadUv;
          // dressed stone: smooth, the picture's colour without its joints, a fine grain
          float grain = aadNoise(p * 7.0) * 0.55 + aadNoise(p * 23.0) * 0.45;
          float cloud = aadNoise(p * 0.8 + vAadW.xz * 0.05);
          vec3 smoothStone = vec3(0.262, 0.24, 0.205) * (0.86 + 0.2 * grain) * (0.9 + 0.2 * cloud);
          diffuseColor.rgb = mix(diffuseColor.rgb, smoothStone, aadDressed);
          // what is carved: its height, faded out where it would be smaller than a pixel or two
          float fine = clamp(1.0 - max(fwidth(p.x), fwidth(p.y)) * 6.0, 0.0, 1.0) * uCarve;
          aadHgt = 1.0;
          if (aadKind > 0.5 && aadKind < 1.5) aadHgt = aadRelief(p.x, vCarve.y, 1.0);
          else if (aadKind > 2.5 && aadKind < 3.5) aadHgt = 1.0 - aadFlute(p.x);
          else if (aadKind > 3.5 && aadKind < 4.5) aadHgt = aadNoise(p * 3.1) * 0.6 + aadNoise(p * 9.0) * 0.4;
          else if (aadKind > 4.5) aadHgt = aadDentil(p.x, vCarve.y);
          aadHgt = mix(0.75, aadHgt, fine);
          // deep cuts are in shade
          diffuseColor.rgb *= mix(1.0, mix(0.5, 1.04, aadHgt), aadDressed);
          if (aadKind > 3.5 && aadKind < 4.5) diffuseColor.rgb *= 0.78 + 0.22 * grain;
          // weather: green moss where the sky falls on it and in the joints near the ground, dark streaks under ledges
          vec3 wn = normalize(vAadN);
          float patchy = aadNoise(vAadW.xz * 0.35 + vAadW.y * 0.2) * 0.6 + aadNoise(vAadW.xz * 1.7 + vAadW.y) * 0.4;
          float up = smoothstep(0.35, 0.85, wn.y);
          aadMossK = uMoss * smoothstep(0.42, 0.78, patchy * (0.55 + 0.6 * up) + (1.0 - aadHgt) * 0.35 * aadDressed) * (0.35 + 0.65 * up);
          float along = abs(wn.x) > abs(wn.z) ? vAadW.z : vAadW.x;
          float run = smoothstep(0.55, 0.92, aadNoise(vec2(along * 2.3, vAadW.y * 0.09)) * 0.7 + aadNoise(vec2(along * 7.0, vAadW.y * 0.4)) * 0.3);
          diffuseColor.rgb *= 1.0 - uStreaks * 0.38 * run * (1.0 - up);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.11, 0.035) * (0.75 + 0.6 * grain), aadMossK * 0.82);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - 0.12 * aadDressed * aadHgt + 0.08 * aadMossK, 0.45, 1.0);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\naadGeoN = normal;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          // dressed stone keeps its own face, without the picture's joints
          normal = normalize(mix(normal, aadGeoN, aadDressed));
          // the carving, from how its height changes across the screen (no tangents needed)
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          float depth = aadKind > 0.5 && aadKind < 1.5 ? 0.09 : aadKind > 4.5 ? 0.12 : aadKind > 2.5 && aadKind < 3.5 ? 0.06 : aadKind > 3.5 ? 0.07 : 0.0;
          vec3 g = sign(det) * (dFdx(aadHgt) * r1 + dFdy(aadHgt) * r2);
          vec3 bent = abs(det) * normal - depth * g;
          normal = dot(bent, bent) > 0.0 && depth > 0.0 ? normalize(bent) : normal;
        }`)
  }
  material.customProgramCacheKey = () => 'aad-masonry'
  return {
    material,
    look,
    dispose: () => {
      material.dispose()
      for (const t of owned) t.dispose()
    },
  }
}
