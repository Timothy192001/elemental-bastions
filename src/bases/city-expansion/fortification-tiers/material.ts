// The fortress's two materials: one for everything solid and one for cloth in the wind. Both are lit standard
// materials that read colour, normal, roughness and glow from texture arrays by a layer each corner carries.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { FORT_PALETTES, SURF, paintFortSurfaces } from './textures.ts'

export interface FortMaterials {
  solid: THREE.MeshStandardMaterial
  cloth: THREE.MeshStandardMaterial
  /** Seconds, for wind and embers. */
  time: { value: number }
  /** How bright coals and crystal are: about 0.8 by day, 2 at night. */
  glow: { value: number }
}

const VERT = /* glsl */ `#include <common>
attribute float aSurf;
varying float vSurf;
varying vec2 vTile;
varying vec3 vRing;
varying vec3 vUpN;
uniform float uTime;`

const FRAG = /* glsl */ `#include <common>
uniform sampler2DArray uColour;
uniform sampler2DArray uDetail;
uniform vec3 uGlowColour;
uniform vec4 uSettle;
uniform float uGlow;
uniform float uTime;
varying float vSurf;
varying vec2 vTile;
varying vec3 vRing;
varying vec3 vUpN;
float ftHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ftSoft(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ftHash(i), ftHash(i + vec3(1,0,0)), f.x), mix(ftHash(i + vec3(0,1,0)), ftHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(ftHash(i + vec3(0,0,1)), ftHash(i + vec3(1,0,1)), f.x), mix(ftHash(i + vec3(0,1,1)), ftHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 ftBump(vec3 eye, vec3 n, vec2 st, vec2 slope) {
  vec3 q0 = dFdx(eye); vec3 q1 = dFdy(eye);
  vec2 s0 = dFdx(st); vec2 s1 = dFdy(st);
  vec3 a = cross(q1, n); vec3 b = cross(n, q0);
  vec3 t = a * s0.x + b * s1.x; vec3 u = a * s0.y + b * s1.y;
  float d = max(dot(t, t), dot(u, u));
  float s = d == 0.0 ? 0.0 : inversesqrt(d);
  vec2 m = slope * 2.0 - 1.0;
  return normalize(t * s * m.x + u * s * m.y + n * sqrt(max(0.05, 1.0 - dot(m, m))));
}`

// Slow noise over the whole ring hides the tiles' repeat; rain streaks run down, and ledges gather what falls.
const FRAG_MAP = /* glsl */ `
float ftLayer = floor(vSurf + 0.5);
vec4 ftCol = texture(uColour, vec3(vTile, ftLayer));
if (ftCol.a < 0.5) discard;
vec4 ftDet = texture(uDetail, vec3(vTile, ftLayer));
bool ftStone = ftLayer < 2.5 || ftLayer == ${SURF.deck}.0;
float ftWorn = ftSoft(vRing * 0.13) * 0.6 + ftSoft(vRing * vec3(1.1, 0.16, 1.1)) * 0.4;
float ftRest = 0.0;
if (ftStone || ftLayer == ${SURF.roof}.0) {
  ftCol.rgb *= 0.7 + 0.56 * ftWorn;
  float ftUp = smoothstep(0.55, 0.95, normalize(vUpN).y);
  float ftFoot = (1.0 - smoothstep(0.0, 2.6, vRing.y)) * 0.6;
  ftRest = clamp((ftUp * (ftLayer == ${SURF.deck}.0 ? 0.35 : ftLayer == ${SURF.roof}.0 ? 0.45 : 0.9) + ftFoot) * smoothstep(0.42, 0.66, ftSoft(vRing * 0.9) * 0.6 + ftSoft(vRing * 4.3) * 0.4), 0.0, 1.0) * uSettle.a;
  ftCol.rgb = mix(ftCol.rgb, uSettle.rgb * (0.7 + 0.6 * ftDet.b * ftWorn), ftRest);
} else {
  ftCol.rgb *= 0.85 + 0.3 * ftWorn;
}
diffuseColor.rgb *= ftCol.rgb;`

/** How the cloth hangs: pinned along its top, and freer the further down. */
const SWAY = /* glsl */ `
  float ftFree = 1.0 - uv.y;
  float ftPhase = uTime * 1.9 + aPhase;
  float ftA = uv.y * 6.0 + ftPhase;
  float ftB = uv.x * 3.4 + uv.y * 2.2 + ftPhase * 0.63;
  float ftAmp = ftFree * (0.75 + 0.35 * sin(uTime * 0.41 + aPhase));`

export function makeFortMaterials(faction: FactionId, size: number): { materials: FortMaterials; dispose(): void } {
  const painted = paintFortSurfaces(faction, size)
  const array = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace): THREE.DataArrayTexture => {
    const t = new THREE.DataArrayTexture(data, painted.size, painted.size, painted.layers)
    t.format = THREE.RGBAFormat
    t.colorSpace = space
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const colour = array(painted.colour, THREE.SRGBColorSpace)
  const detail = array(painted.detail, THREE.NoColorSpace)
  const pal = FORT_PALETTES[faction]
  const time = { value: 0 }
  const glow = { value: 0.8 }
  const settle = new THREE.Color(pal.settle)
  const uniforms = {
    uColour: { value: colour }, uDetail: { value: detail }, uTime: time, uGlow: glow,
    uGlowColour: { value: new THREE.Color(pal.glow) },
    uSettle: { value: new THREE.Vector4(settle.r, settle.g, settle.b, faction === 'gale' ? 0.45 : 0.8) },
  }

  const make = (cloth: boolean): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: cloth ? THREE.DoubleSide : THREE.FrontSide })
    mat.name = cloth ? 'fort-cloth' : 'fort-solid'
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', VERT + (cloth ? '\nattribute float aPhase;' : ''))
        .replace('#include <project_vertex>', `#include <project_vertex>
vSurf = aSurf;
vTile = uv;
vec4 ftRing = vec4(transformed, 1.0);
vec3 ftUpN = objectNormal;
#ifdef USE_INSTANCING
  ftRing = instanceMatrix * ftRing;
  ftUpN = mat3(instanceMatrix) * ftUpN;
#endif
vRing = ftRing.xyz;
vUpN = ftUpN;`)
      if (cloth) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <beginnormal_vertex>', `${SWAY}
  vec3 objectNormal = normalize(vec3(-0.16 * ftAmp * 3.4 * cos(ftB) * 0.5, 0.0, 1.0) + vec3(0.0, -0.14 * ftAmp * cos(ftA) * 2.0, 0.0));`)
          .replace('#include <begin_vertex>', `vec3 transformed = position;
  transformed.z += ftAmp * (0.16 * sin(ftB) + 0.14 * sin(ftA) + 0.12);
  transformed.x += ftAmp * 0.05 * sin(ftPhase * 0.5);`)
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FRAG)
        .replace('#include <map_fragment>', FRAG_MAP)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(ftDet.b + (ftWorn - 0.5) * 0.14 + ftRest * 0.2, 0.08, 1.0);')
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ftLayer == ${SURF.iron}.0 ? 0.55 : 0.0;`)
        .replace('#include <normal_fragment_maps>', 'normal = ftBump(-vViewPosition, normal, vTile, ftDet.rg);')
        .replace('#include <emissivemap_fragment>',
          // Heat shows in a wall's seams only here and there, on the ring's own slow noise and not the tile's.
          `float ftLit = ftLayer == ${SURF.masonry}.0 ? 0.55 * smoothstep(0.56, 0.78, ftSoft(vRing * 0.23 + 7.0)) : 1.0;
totalEmissiveRadiance += ftLit * uGlowColour * vColor.rgb * ftDet.a * uGlow * (0.45 + 1.1 * ftSoft(vRing * 0.8 + vec3(0.0, uTime * -0.7, uTime * 0.3)));`)
    }
    mat.customProgramCacheKey = () => (cloth ? 'eb-fort-cloth' : 'eb-fort-solid')
    return mat
  }
  const materials: FortMaterials = { solid: make(false), cloth: make(true), time, glow }
  return {
    materials,
    dispose() {
      materials.solid.dispose()
      materials.cloth.dispose()
      colour.dispose()
      detail.dispose()
    },
  }
}
