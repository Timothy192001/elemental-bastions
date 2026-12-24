// One lit standard material for everything the network draws. It reads colour, normal, roughness and glow from two
// texture arrays, by the layer each corner carries. Shared by every network of a faction and texture size.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { ROAD_THEMES } from './theme.ts'
import { SURF, SURFACE_LAYERS, paintRoadSurfaces } from './textures.ts'

export interface RoadMaterial {
  material: THREE.MeshStandardMaterial
  /** Seconds, for whatever flows. */
  time: { value: number }
  /** How bright lamps and embers are: about 0.8 by day, 2 at night. */
  glow: { value: number }
}

const VERT = /* glsl */ `#include <common>
attribute float aSurf;
varying float vSurf;
varying vec2 vTile;
varying vec3 vSpot;
varying vec3 vUpN;`

const FRAG = /* glsl */ `#include <common>
uniform sampler2DArray uColour;
uniform sampler2DArray uDetail;
uniform vec3 uGlowColour;
uniform vec4 uSettle;
uniform float uGlow;
uniform float uTime;
varying float vSurf;
varying vec2 vTile;
varying vec3 vSpot;
varying vec3 vUpN;
float rnHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rnSoft(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rnHash(i), rnHash(i + vec3(1,0,0)), f.x), mix(rnHash(i + vec3(0,1,0)), rnHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(rnHash(i + vec3(0,0,1)), rnHash(i + vec3(1,0,1)), f.x), mix(rnHash(i + vec3(0,1,1)), rnHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 rnBump(vec3 eye, vec3 n, vec2 st, vec2 slope) {
  vec3 q0 = dFdx(eye); vec3 q1 = dFdy(eye);
  vec2 s0 = dFdx(st); vec2 s1 = dFdy(st);
  vec3 a = cross(q1, n); vec3 b = cross(n, q0);
  vec3 t = a * s0.x + b * s1.x; vec3 u = a * s0.y + b * s1.y;
  float d = max(dot(t, t), dot(u, u));
  float s = d == 0.0 ? 0.0 : inversesqrt(d);
  vec2 m = slope * 2.0 - 1.0;
  return normalize(t * s * m.x + u * s * m.y + n * sqrt(max(0.05, 1.0 - dot(m, m))));
}`

// Slow noise over the whole city hides the tiles' repeat; what falls gathers in patches, most of all off the roadway.
const FRAG_MAP = /* glsl */ `
float rnLayer = floor(vSurf + 0.5);
bool rnFluid = rnLayer == ${SURF.fluid}.0;
bool rnStone = rnLayer < ${SURF.metal}.0 || rnLayer == ${SURF.medallion}.0;
vec2 rnSt = vTile;
vec4 rnCol; vec4 rnDet;
if (rnFluid) {
  // Two sheets sliding over each other.
  vec2 rnA = rnSt + uTime * uFlow; vec2 rnB = rnSt * 0.63 + 0.37 - uTime * uFlow.yx * 0.7;
  rnCol = 0.5 * (texture(uColour, vec3(rnA, rnLayer)) + texture(uColour, vec3(rnB, rnLayer)));
  vec4 rnD1 = texture(uDetail, vec3(rnA, rnLayer)); vec4 rnD2 = texture(uDetail, vec3(rnB, rnLayer));
  rnDet = vec4(0.5 * (rnD1.rg + rnD2.rg), 0.5 * (rnD1.b + rnD2.b), max(rnD1.a, rnD2.a * uFlow2));
} else {
  rnCol = texture(uColour, vec3(rnSt, rnLayer));
  rnDet = texture(uDetail, vec3(rnSt, rnLayer));
}
float rnWorn = rnSoft(vSpot * 0.11) * 0.6 + rnSoft(vSpot * vec3(0.9, 0.2, 0.9)) * 0.4;
float rnRest = 0.0;
float rnUp = smoothstep(0.55, 0.95, normalize(vUpN).y);
if (rnStone) {
  rnCol.rgb *= 0.74 + 0.5 * rnWorn;
  float rnPatch = smoothstep(0.38, 0.8, rnSoft(vSpot * 0.55 + 3.1) * 0.55 + rnSoft(vSpot * 2.9) * 0.28 + rnSoft(vSpot * 11.0) * 0.17);
  float rnShare = rnLayer == ${SURF.cobble}.0 ? 0.62 : rnLayer == ${SURF.kerb}.0 ? 0.6 : rnLayer == ${SURF.rock}.0 ? 0.9 : 0.36;
  float rnLow = (1.0 - rnUp) * 0.42 * (1.0 - smoothstep(-0.4, 1.4, vSpot.y));
  // Joints fill before faces do.
  rnRest = clamp((rnUp * rnShare + rnLow) * rnPatch * uSettle.a * (1.5 - dot(rnCol.rgb, vec3(0.9))), 0.0, 0.85);
  rnCol.rgb = mix(rnCol.rgb, uSettle.rgb * (0.6 + 0.7 * rnWorn), rnRest);
}
diffuseColor.rgb *= rnCol.rgb;`

const FLOW: Readonly<Record<FactionId, readonly [number, number]>> = {
  stone: [0.05, 0.03], flame: [0.004, 0.003], gale: [0.006, 0.004], tide: [0.012, 0.009],
}

interface Shared extends RoadMaterial {
  users: number
  key: string
  colour: THREE.DataArrayTexture
  detail: THREE.DataArrayTexture
}
const shelf = new Map<string, Shared>()

/** The faction's material; give it back with `returnRoadMaterial`. */
export function takeRoadMaterial(faction: FactionId, size: number): RoadMaterial {
  const key = `${faction}-${size}`
  const old = shelf.get(key)
  if (old) {
    old.users++
    return old
  }
  const painted = paintRoadSurfaces(faction, size)
  const array = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace): THREE.DataArrayTexture => {
    const t = new THREE.DataArrayTexture(data, size, size, SURFACE_LAYERS)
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
  const { palette, settleShare } = ROAD_THEMES[faction]
  const colour = array(painted.colour, THREE.SRGBColorSpace)
  const detail = array(painted.detail, THREE.NoColorSpace)
  const settle = new THREE.Color(palette.settle)
  const time = { value: 0 }
  const glow = { value: 0.8 }
  const uniforms = {
    uColour: { value: colour }, uDetail: { value: detail }, uTime: time, uGlow: glow,
    uGlowColour: { value: new THREE.Color(palette.glow) },
    uSettle: { value: new THREE.Vector4(settle.r, settle.g, settle.b, settleShare) },
    uFlow2: { value: faction === 'flame' ? 0.3 : 0.6 },
    uFlow: { value: new THREE.Vector2(...FLOW[faction]) },
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  material.name = `road-${faction}`
  const wet = faction === 'tide' || faction === 'stone'
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERT)
      .replace('#include <project_vertex>', `#include <project_vertex>
vSurf = aSurf;
vTile = uv;
vec4 rnSpot = vec4(transformed, 1.0);
vec3 rnUpN = objectNormal;
#ifdef USE_INSTANCING
  rnSpot = instanceMatrix * rnSpot;
  rnUpN = mat3(instanceMatrix) * rnUpN;
#endif
vSpot = rnSpot.xyz;
vUpN = rnUpN;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `${FRAG}\nuniform vec2 uFlow;\nuniform float uFlow2;`)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rnDet.b + (rnStone ? (rnWorn - 0.5) * 0.16 + rnRest * 0.2 : 0.0), 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = rnLayer == ${SURF.metal}.0 ? 0.6 : 0.0;`)
      .replace('#include <normal_fragment_maps>', 'normal = rnBump(-vViewPosition, normal, rnSt, rnDet.rg);')
      .replace('#include <emissivemap_fragment>', `
// Heat shows in the paving only here and there, in the channel everywhere.
float rnLit = rnStone ? 0.5 * smoothstep(0.6, 0.8, rnSoft(vSpot * 0.21 + 7.0)) : rnFluid ? 1.5 : 1.0;
// Magma runs from dull red at the crust's edge to yellow where it is open.
vec3 rnHeat = rnFluid ? mix(vec3(0.75, 0.3, 0.2), vec3(1.0, 1.9, 2.4), rnDet.a * rnDet.a) : vec3(1.0);
totalEmissiveRadiance += rnLit * uGlowColour * rnHeat * vColor.rgb * rnDet.a * uGlow * (0.6 + 0.8 * rnSoft(vSpot * 0.7 + vec3(0.0, uTime * -0.6, uTime * 0.25)));
${wet ? `if (rnFluid) {
  // The sky lies on water seen at a low angle, whether or not the scene has an environment map.
  float rnGraze = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
  totalEmissiveRadiance += vec3(0.42, 0.55, 0.66) * rnGraze * 0.55 * min(1.0, 1.4 / (0.6 + uGlow));
}` : ''}`)
  }
  material.customProgramCacheKey = () => `eb-road-bridges${wet ? '-wet' : ''}`
  const made: Shared = { material, time, glow, users: 1, key, colour, detail }
  shelf.set(key, made)
  return made
}

export function returnRoadMaterial(m: RoadMaterial): void {
  const s = m as Shared
  if (--s.users > 0) return
  shelf.delete(s.key)
  s.material.dispose()
  s.colour.dispose()
  s.detail.dispose()
}

/** How many sets of textures are alive, for tests. */
export const roadMaterialsAlive = (): number => shelf.size
