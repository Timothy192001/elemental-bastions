// Real (scanned, CC0) materials (realism upgrade, Stage 2): one shared helper that makes a lit material from a
// processed Poly Haven set (public/textures/real/<set>/, see tools/assets/process.mjs and CREDITS.md).
// - Triplanar, world-space mapping: no stretched texture on walls, cliffs or mountains, whatever their UVs.
// - A fine detail normal (the same set at DIRT.detailScale x the tiling) that fades out past 15-30 m.
// - A dirt band at the foot (darker near `footY` + the ground under the vertex, given per vertex by the attribute
//   `aFoot` (height of the foot) when present, else the material's `footY`), and a slight sun-bleach on top.
// - Element marks from real-plan.ts ELEMENT_WEAR (moss, soot, salt, a pale clean look).
// - Tier rule (real-plan.ts REAL_TIER): High colour + normal + roughness, Medium colour + normal at half size,
//   Low colour only at 256 (no normal or roughness work in the shader at all).
// Textures load lazily (when the first material of a set is made), are shared, and are freed by `disposeReal()`
// (call it on a map switch). Each set / tier / wear combination has its own program key.
import * as THREE from 'three'
import { DIRT, ELEMENT_WEAR, REAL_SETS, type RealSet, type RealTier, type WearKind, texturePlan } from './real-plan.ts'

export interface RealOptions {
  tier: RealTier
  /** element marks (default none) */
  wear?: WearKind
  /** the surface colour (the texture only adds detail around it; default white, so vertex colours set it) */
  tint?: THREE.ColorRepresentation
  /** world metres per texture repeat (default the set's own) */
  tile?: number
  /** world height of the foot for the dirt band when the geometry has no `aFoot` (default -1000: no band) */
  footY?: number
  /** the geometry carries a per-vertex foot height `aFoot` (withFootAttribute) */
  footAttr?: boolean
  /** extra shader edits after this one (the backdrop's far haze, say); must not change the program key alone */
  extra?: (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void
  /** added to the program key when `extra` changes the program */
  extraKey?: string
  /** only where the surface is steep: the texture fades out between these normal-y values (e.g. [0.7, 0.9]: rock on
   *  slopes, plain colour on flat ground). Default: everywhere. */
  slope?: [number, number]
  /** above this world height the texture shows everywhere (bare high rock); default never */
  bareAbove?: number
  /** horizontal rock strata on steep faces: band strength 0..1 (default 0) */
  strata?: number
  /** extra MeshStandardMaterial parameters (vertexColors, side, ...) */
  params?: THREE.MeshStandardMaterialParameters
}

const loader = new THREE.TextureLoader()
const cache = new Map<string, THREE.Texture>()

function tex(url: string, color: boolean): THREE.Texture {
  let t = cache.get(url)
  if (!t) {
    t = loader.load(url)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = 4
    cache.set(url, t)
  }
  return t
}

/** Frees every real texture (map switch). Materials made before keep working only after they are rebuilt. */
export function disposeReal(): void {
  for (const t of cache.values()) t.dispose()
  cache.clear()
}

/** How many real textures are loaded (for the test hook / notes). */
export function realInfo(): { textures: number; files: string[] } {
  return { textures: cache.size, files: [...cache.keys()] }
}

const VERT_HEAD = /* glsl */ `
varying vec3 vRealW;
varying vec3 vRealN;
varying float vRealFoot;
#ifdef REAL_FOOT_ATTR
attribute float aFoot;
#endif
`
const VERT_BODY = /* glsl */ `
vRealW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRealN = normalize(mat3(modelMatrix) * objectNormal);
#ifdef USE_INSTANCING
vRealW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
vRealN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#endif
#ifdef REAL_FOOT_ATTR
vRealFoot = aFoot;
#else
vRealFoot = uRealFootY;
#endif
`

const FRAG_HEAD = /* glsl */ `
varying vec3 vRealW;
varying vec3 vRealN;
varying float vRealFoot;
uniform sampler2D uRealCol;
uniform float uRealTile;
uniform vec3 uRealTint;
uniform vec3 uRealMean;
uniform vec2 uRealSlope;
uniform float uRealBare;
uniform float uRealStrata;
uniform vec3 uRealWearCol;
uniform float uRealWear;
#ifdef REAL_NOR
uniform sampler2D uRealNor;
#endif
#ifdef REAL_ROUGH
uniform sampler2D uRealRough;
#endif
vec3 realW3;
vec3 realTri(vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  return w / max(w.x + w.y + w.z, 1e-4);
}
vec4 realSample(sampler2D s, vec3 p, vec3 w) {
  return texture2D(s, p.zy) * w.x + texture2D(s, p.xz) * w.y + texture2D(s, p.xy) * w.z;
}
#ifdef REAL_NOR
// whiteout-blended triplanar normal, in world space
vec3 realNormal(vec3 p, vec3 n, vec3 w, float k) {
  vec3 tx = texture2D(uRealNor, p.zy).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(uRealNor, p.xz).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(uRealNor, p.xy).xyz * 2.0 - 1.0;
  tx.xy *= k; ty.xy *= k; tz.xy *= k;
  tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
  ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
  tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
  return normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
}
#endif
`

const FRAG_MAP = /* glsl */ `
vec3 realN = normalize(vRealN);
realW3 = realTri(realN);
vec3 realP = vRealW / uRealTile;
vec3 realC = min(realSample(uRealCol, realP, realW3).rgb / uRealMean, vec3(2.5)) * uRealTint;
// dirt at the foot, bleach on top
float realH = vRealW.y - vRealFoot;
float realT = clamp(realH / ${DIRT.band.toFixed(2)}, 0.0, 1.0);
realC *= mix(${DIRT.dark.toFixed(2)}, 1.0, realT * realT * (3.0 - 2.0 * realT));
realC = mix(realC, realC + ${DIRT.bleach.toFixed(2)}, smoothstep(${DIRT.bleachFrom.toFixed(2)}, 1.0, realN.y) * 0.5);
// element marks
#if REAL_WEAR_WHERE == 1
float realWear = uRealWear * (1.0 - smoothstep(0.0, 3.0, realH));
#elif REAL_WEAR_WHERE == 2
float realWear = uRealWear * smoothstep(0.35, 0.9, realN.y);
#else
float realWear = uRealWear * 0.6;
#endif
// break the marks up with the texture's own light and dark
realWear *= smoothstep(0.15, 0.75, 1.0 - dot(realC, vec3(0.33)) + 0.25);
realC = mix(realC, uRealWearCol, clamp(realWear, 0.0, 1.0));
// steep-only sets fade to the plain surface on flat ground; bands of strata on steep faces
float realSteep = max(1.0 - smoothstep(uRealSlope.x, uRealSlope.y, realN.y), smoothstep(uRealBare, uRealBare + 30.0, vRealW.y));
// strata: soft dark bands about 30 m apart, warped and broken by the texture itself so they never read as stripes
float realBand = sin(vRealW.y * 0.21 + sin(vRealW.x * 0.009 + vRealW.z * 0.007) * 6.0 + dot(realC, vec3(0.6)));
realC *= 1.0 - uRealStrata * realSteep * smoothstep(0.55, 1.0, realBand) * 0.22;
diffuseColor.rgb *= mix(vec3(1.0), realC, realSteep);
`

const FRAG_ROUGH = /* glsl */ `
float roughnessFactor = roughness;
#ifdef REAL_ROUGH
roughnessFactor *= realSample(uRealRough, vRealW / uRealTile, realW3).g * 1.4;
#endif
`

const FRAG_NORMAL = /* glsl */ `
#ifdef REAL_NOR
{
  float realD = length(vRealW - cameraPosition);
  float realK = 1.0 - smoothstep(${DIRT.detailFrom.toFixed(1)}, ${DIRT.detailTo.toFixed(1)}, realD);
  vec3 realWN = realNormal(vRealW / uRealTile, normalize(vRealN), realW3, 1.0);
  if (realK > 0.0) {
    vec3 fine = realNormal(vRealW * ${DIRT.detailScale.toFixed(1)} / uRealTile, realWN, realW3, 0.6);
    realWN = normalize(mix(realWN, fine, realK * 0.5));
  }
  normal = normalize((viewMatrix * vec4(realWN, 0.0)).xyz);
  #ifdef DOUBLE_SIDED
  normal *= faceDirection;
  #endif
}
#endif
`

/** A lit material from a real set. Lazy textures; see the header for what it does per tier. */
export function realMaterial(set: RealSet, o: RealOptions): THREE.MeshStandardMaterial {
  const plan = texturePlan(set, o.tier)
  const wear = ELEMENT_WEAR[o.wear ?? 'none']
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o.params })
  const uniforms = {
    uRealCol: { value: tex(plan.col!, true) },
    uRealNor: { value: plan.nor ? tex(plan.nor, false) : null },
    uRealRough: { value: plan.rough ? tex(plan.rough, false) : null },
    uRealTile: { value: o.tile ?? REAL_SETS[set].tile },
    uRealTint: { value: new THREE.Color(o.tint ?? 0xffffff) },
    uRealMean: { value: new THREE.Vector3(...REAL_SETS[set].mean) },
    uRealWearCol: { value: new THREE.Color().setRGB(wear.color[0], wear.color[1], wear.color[2]) },
    uRealWear: { value: wear.amount },
    uRealFootY: { value: o.footY ?? -1000 },
    uRealSlope: { value: new THREE.Vector2(...(o.slope ?? [2, 3])) },
    uRealBare: { value: o.bareAbove ?? 1e6 },
    uRealStrata: { value: o.strata ?? 0 },
  }
  const where = wear.where === 'low' ? 1 : wear.where === 'up' ? 2 : 0
  m.userData.real = { set, tier: o.tier, uniforms }
  m.onBeforeCompile = (sh, renderer) => {
    Object.assign(sh.uniforms, uniforms)
    const defs = [`#define REAL_WEAR_WHERE ${where}`]
    if (plan.nor) defs.push('#define REAL_NOR')
    if (plan.rough) defs.push('#define REAL_ROUGH')
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${o.footAttr ? '#define REAL_FOOT_ATTR' : ''}\n${VERT_HEAD}\nuniform float uRealFootY;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${VERT_BODY}`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${defs.join('\n')}\n${FRAG_HEAD}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAG_MAP}`)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
    o.extra?.(sh, renderer)
  }
  m.customProgramCacheKey = () => `eb-real|${set}|${o.tier}|${where}|${o.footAttr ? 1 : 0}|${o.extraKey ?? ''}`
  return m
}

/** Use a per-vertex foot height (`aFoot`) for the dirt band instead of one `footY` (walls on sloped ground). */
export function withFootAttribute(g: THREE.BufferGeometry, footAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const foot = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) foot[i] = footAt(p.getX(i), p.getZ(i))
  g.setAttribute('aFoot', new THREE.BufferAttribute(foot, 1))
  g.userData.realFoot = true
  return g
}

/** A quality-tier change mid-match: swap each texture to the new tier's size without touching the program (no
 *  shader rebuild, which freezes a phone). Maps the material was built without stay off; maps the new tier would
 *  drop (a normal on Low) stay on at their smallest size. */
export function retierReal(m: THREE.Material, tier: RealTier): void {
  const r = m.userData.real as { set: RealSet; uniforms: Record<string, { value: unknown }> } | undefined
  if (!r) return
  const want = texturePlan(r.set, tier)
  const low = texturePlan(r.set, 'medium')
  const pick = (key: 'col' | 'nor' | 'rough') => want[key] ?? low[key] ?? texturePlan(r.set, 'high')[key]
  const u = r.uniforms
  u.uRealCol.value = tex(pick('col')!, true)
  if (u.uRealNor.value) u.uRealNor.value = tex(pick('nor')!, false)
  if (u.uRealRough.value) u.uRealRough.value = tex(pick('rough')!, false)
}
