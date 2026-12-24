// The one material all soldiers share: standard PBR, with the bones, dyes and close-up surface (weave, wool, hide, skin,
// hammered metal, grain) read in the shader, so the whole garrison is one instanced draw call.
import * as THREE from 'three'
import { makeRng } from '../../../core/index.ts'
import { BONES } from './rig.ts'
import { SLOTS } from './look.ts'

/** Which close-up surface a part has. */
export const LAYER = { weave: 0, wool: 1, hide: 2, skin: 3, metal: 4, grain: 5 } as const
export const LAYERS = 6
/** Texture repeats per metre, how strongly the surface tilts the light. */
const SCALE = [9, 6, 7, 11, 5, 5], BUMP = [0.55, 0.7, 0.6, 0.18, 0.35, 0.6]
export const TEXELS = BONES.length * 3 + SLOTS

/** RGBA per texel: tilt x, tilt y, roughness, tone (0.5 = as dyed). Tiles without a seam. Pure numbers, no canvas. */
export function surfaceBytes(size: number, seed = 5): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 4 * LAYERS)
  const rnd = makeRng(seed)
  const TAU = Math.PI * 2
  /** Smooth noise that repeats after `n` cells. */
  const noise = (nx: number, ny: number): ((u: number, v: number) => number) => {
    const g = Array.from({ length: nx * ny }, () => rnd())
    return (u, v) => {
      const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
      const a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy)
      const at = (p: number, q: number): number => g[(((q % ny) + ny) % ny) * nx + (((p % nx) + nx) % nx)]
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    }
  }
  const slub = noise(5, 32), slub2 = noise(32, 5), felt = noise(24, 24), felt2 = noise(48, 48), wide = noise(5, 5), fine = noise(64, 64)
  const streak = noise(40, 3), streak2 = noise(22, 5), dent = noise(9, 9), scratch = noise(3, 56)
  const pits = Array.from({ length: 90 }, () => [rnd(), rnd()])
  // Hide: how near the border between two pebbles of the grain.
  const pebble = (u: number, v: number): number => {
    let a = 9, b = 9
    for (const [x, y] of pits) {
      const dx = Math.abs(u - x), dy = Math.abs(v - y), d = Math.hypot(Math.min(dx, 1 - dx), Math.min(dy, 1 - dy))
      if (d < a) {
        b = a
        a = d
      } else if (d < b) b = d
    }
    return Math.min(1, (b - a) * 22)
  }
  const kinds: ((u: number, v: number) => [height: number, rough: number, tone: number])[] = [
    (u, v) => {
      // A plain weave, sixteen threads each way, over and under, some thicker than others.
      const x = Math.sin(u * 16 * TAU), y = Math.sin(v * 16 * TAU), over = Math.cos(u * 8 * TAU) * Math.cos(v * 8 * TAU) > 0
      const h = over ? 0.6 + 0.4 * x : 0.6 + 0.4 * y
      const s = (slub(u, v) + slub2(u, v)) * 0.5
      return [h * 0.6 + s * 0.8, 0.5 + s * 0.2, 0.4 + h * 0.1 + s * 0.12 + wide(u, v) * 0.06]
    },
    (u, v) => {
      const f = felt(u, v) * 0.6 + felt2(u, v) * 0.4
      return [f * 1.3, 0.55 + f * 0.15, 0.38 + f * 0.17 + wide(u, v) * 0.1]
    },
    (u, v) => {
      const p = pebble(u, v), w = wide(u, v)
      return [p * 0.8 + w * 0.5, 0.62 - w * 0.3 + (1 - p) * 0.1, 0.36 + p * 0.09 + w * 0.13]
    },
    (u, v) => {
      const f = fine(u, v), w = wide(u, v)
      return [f * 0.5 + felt2(u, v) * 0.3, 0.44 + f * 0.1, 0.46 + w * 0.06 + f * 0.03]
    },
    (u, v) => {
      const s = scratch(u, v), k = dent(u, v)
      return [k * 1.6 + s * 0.2, 0.36 + s * 0.24 + wide(u, v) * 0.16, 0.4 + k * 0.1 + wide(u, v) * 0.1]
    },
    (u, v) => {
      const s = streak(u, v) * 0.6 + streak2(u, v) * 0.4
      return [s * 1.4, 0.45 + s * 0.2, 0.32 + s * 0.32]
    },
  ]
  const h = new Float32Array(size * size)
  const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)))
  kinds.forEach((kind, layer) => {
    const base = layer * size * size * 4
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [height, rough, tone] = kind(x / size, y / size), i = y * size + x
      h[i] = height
      out[base + i * 4 + 2] = byte(rough)
      out[base + i * 4 + 3] = byte(tone)
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)]
      const dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]
      out[base + i * 4] = byte(0.5 - dx * 0.5)
      out[base + i * 4 + 1] = byte(0.5 - dy * 0.5)
    }
  })
  return out
}

export function surfaceTexture(size: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(surfaceBytes(size), size, size, LAYERS)
  t.format = THREE.RGBAFormat
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  t.needsUpdate = true
  return t
}

/** One row per soldier: the bones (three texels each), then the dyes (alpha 0: not worn). */
export function rosterTexture(rows: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(TEXELS * rows * 4), TEXELS, rows, THREE.RGBAFormat, THREE.FloatType)
  t.magFilter = t.minFilter = THREE.NearestFilter
  t.needsUpdate = true
  return t
}

const BONE_GLSL = /* glsl */ `
uniform highp sampler2D uRoster;
attribute vec3 aBone;
attribute vec2 aPart;
attribute float aRow;
mat4 ebBoneAt(int b) {
  int x = b * 3;
  vec4 r0 = texelFetch(uRoster, ivec2(x, int(aRow + .5)), 0), r1 = texelFetch(uRoster, ivec2(x + 1, int(aRow + .5)), 0), r2 = texelFetch(uRoster, ivec2(x + 2, int(aRow + .5)), 0);
  return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.);
}
mat4 ebBones() {
  mat4 m = ebBoneAt(int(aBone.x + .5));
  if (aBone.z > .002) m = m * (1. - aBone.z) + ebBoneAt(int(aBone.y + .5)) * aBone.z;
  return m;
}
vec4 ebDye() { return texelFetch(uRoster, ivec2(${BONES.length * 3} + int(aPart.x + .5), int(aRow + .5)), 0); }
`
const FOLD_AWAY = 'if (ebD.a < .5) transformed = vec3(0., -50., 0.);'

export function soldierMaterial(roster: THREE.Texture, surface: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: THREE.DoubleSide })
  mat.name = 'eb-army'
  mat.customProgramCacheKey = () => 'eb-army'
  mat.onBeforeCompile = (s) => {
    s.uniforms.uRoster = { value: roster }
    s.uniforms.uSurface = { value: surface }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
${BONE_GLSL}
attribute vec4 aSurf;
varying vec4 vDye; varying vec4 vSurf; varying vec2 vCloth;`)
      .replace('#include <beginnormal_vertex>', `mat4 ebM = ebBones(); vec4 ebD = ebDye();
vDye = vec4(ebD.rgb, aPart.y); vSurf = aSurf; vCloth = uv;
vec3 objectNormal = mat3(ebM) * normal;`)
      .replace('#include <begin_vertex>', `vec3 transformed = (ebM * vec4(position, 1.)).xyz; ${FOLD_AWAY}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform mediump sampler2DArray uSurface;
varying vec4 vDye; varying vec4 vSurf; varying vec2 vCloth;
const float EB_SCALE[${LAYERS}] = float[${LAYERS}](${SCALE.map((x) => x.toFixed(2)).join(',')});
const float EB_BUMP[${LAYERS}] = float[${LAYERS}](${BUMP.map((x) => x.toFixed(2)).join(',')});`)
      .replace('#include <map_fragment>', `int ebL = int(vSurf.z + .5);
vec2 ebUv = vCloth * EB_SCALE[ebL];
vec4 ebS = texture(uSurface, vec3(ebUv, float(ebL)));
diffuseColor.rgb = vDye.rgb * (.22 + ebS.a * 1.3) * mix(.3, 1., vDye.a);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.x + (ebS.b - .5) * .55, .06, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // The surface's own tilt, laid along the cloth's threads.
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(ebUv), s1 = dFdy(ebUv);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B));
  if (det > 0.) {
    vec2 t = (ebS.rg * 2. - 1.) * EB_BUMP[ebL];
    normal = normalize(normal + (T * t.x + B * t.y) * inversesqrt(det) * faceDirection);
  }
}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vDye.rgb * vSurf.w;')
      // Folds and hollows see less of the sky.
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= vDye.a; reflectedLight.indirectSpecular *= vDye.a;`)
  }
  return mat
}

export function soldierDepthMaterial(roster: THREE.Texture): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  mat.customProgramCacheKey = () => 'eb-army-depth'
  mat.onBeforeCompile = (s) => {
    s.uniforms.uRoster = { value: roster }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BONE_GLSL}`)
      .replace('#include <begin_vertex>', `vec4 ebD = ebDye(); vec3 transformed = (ebBones() * vec4(position, 1.)).xyz; ${FOLD_AWAY}`)
  }
  return mat
}
