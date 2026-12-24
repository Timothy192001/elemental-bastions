// The one lit material a whole district is drawn with: standard PBR that reads colour, bumps, roughness and metal from
// two texture arrays by the surface number each corner carries. One program, one material, so a model is one draw call.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { SURFACE, paintRipples, paintSurfaces } from './surfaces.ts'
import { DISTRICT_THEMES } from './theme.ts'

export interface DistrictMaterials {
  solid: THREE.MeshStandardMaterial
  fluid: THREE.MeshStandardMaterial
  /** Shadows of leaves and cloth with their real outline. */
  depth: THREE.MeshDepthMaterial
  /** Seconds, for wind and water. */
  setTime(seconds: number): void
  /** How bright windows, lamps and coals are: about 0.5 by day, 2 at night. */
  setGlow(k: number): void
  dispose(): void
}

const VERT_PARS = /* glsl */ `#include <common>
attribute vec2 aSurf;
uniform float uTime;
varying float vSurf;
varying vec2 vTile;
varying vec3 vPlace;`

/** aSurf.y is how many metres the wind may move a corner. */
const VERT_SWAY = /* glsl */ `#include <begin_vertex>
vSurf = aSurf.x;
vTile = uv;
vec4 ebPlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  ebPlace = instanceMatrix * ebPlace;
#endif
vPlace = (modelMatrix * ebPlace).xyz;
if (aSurf.y > 0.0) {
  float ebPhase = dot(vPlace, vec3(0.35, 0.6, 0.27));
  float ebWind = 0.65 + 0.35 * sin(uTime * 0.43 + vPlace.x * 0.03);
  transformed.x += aSurf.y * ebWind * (sin(uTime * 1.9 + ebPhase) * 0.6 + sin(uTime * 3.7 + ebPhase * 2.3) * 0.25);
  transformed.z += aSurf.y * ebWind * sin(uTime * 1.6 + ebPhase * 1.4 + 1.0) * 0.7;
}`

// Render, cloth and leaves take a house's own colour whole, everything else only a breath of it.
const VERT_COLOR = /* glsl */ `vColor = color;
#ifdef USE_INSTANCING_COLOR
  float ebOwn = (aSurf.x == ${SURFACE.render}.0 || aSurf.x == ${SURFACE.cloth}.0 || aSurf.x == ${SURFACE.leaves}.0) ? 1.0 : 0.14;
  vColor *= mix(vec3(1.0), instanceColor, ebOwn);
#endif`

const FRAG_PARS = /* glsl */ `#include <common>
uniform mediump sampler2DArray uColour;
uniform mediump sampler2DArray uDetail;
uniform vec3 uGlowColour;
uniform float uGlow;
varying float vSurf;
varying vec2 vTile;
varying vec3 vPlace;
float ebHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ebSoft(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ebHash(i), ebHash(i + vec3(1,0,0)), f.x), mix(ebHash(i + vec3(0,1,0)), ebHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(ebHash(i + vec3(0,0,1)), ebHash(i + vec3(1,0,1)), f.x), mix(ebHash(i + vec3(0,1,1)), ebHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 ebBump(vec3 eye, vec3 n, vec2 st, vec2 slope) {
  vec3 q0 = dFdx(eye); vec3 q1 = dFdy(eye);
  vec2 s0 = dFdx(st); vec2 s1 = dFdy(st);
  vec3 a = cross(q1, n); vec3 b = cross(n, q0);
  vec3 t = a * s0.x + b * s1.x; vec3 u = a * s0.y + b * s1.y;
  float d = max(dot(t, t), dot(u, u));
  float s = d == 0.0 ? 0.0 : inversesqrt(d);
  vec2 m = slope * 2.0 - 1.0;
  return normalize(t * s * m.x + u * s * m.y + n * sqrt(max(0.05, 1.0 - dot(m, m))));
}`

const FRAG_MAP = /* glsl */ `
float ebLayer = floor(vSurf + 0.5);
vec4 ebCol = texture(uColour, vec3(vTile, ebLayer));
bool ebLeaf = ebLayer == ${SURFACE.leaves}.0;
if (ebLeaf && ebCol.a < 0.4) discard;
vec4 ebDet = texture(uDetail, vec3(vTile, ebLayer));
float ebWorn = ebSoft(vPlace * vec3(0.23, 0.4, 0.23)) * 0.6 + ebSoft(vPlace * vec3(1.1, 0.35, 1.1)) * 0.4;
diffuseColor.rgb *= ebCol.rgb * (0.74 + 0.52 * ebWorn);`

export function makeMaterials(faction: FactionId, size: number): DistrictMaterials {
  const theme = DISTRICT_THEMES[faction]
  const painted = paintSurfaces(faction, size)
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
  const uTime = { value: 0 }
  const uGlow = { value: 0.4 }

  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  solid.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uColour: { value: colour }, uDetail: { value: detail }, uGlowColour: { value: new THREE.Color(theme.glow) }, uGlow, uTime })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', VERT_PARS)
      .replace('#include <begin_vertex>', VERT_SWAY)
      .replace('#include <color_vertex>', VERT_COLOR)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', FRAG_PARS)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(ebDet.b + (ebWorn - 0.5) * 0.16, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ebDet.a;')
      .replace('#include <normal_fragment_maps>', 'normal = ebBump(-vViewPosition, normal, vTile, ebDet.rg);')
      .replace('#include <emissivemap_fragment>', 'if (!ebLeaf) totalEmissiveRadiance += uGlowColour * ebCol.a * uGlow * (0.45 + 1.1 * ebSoft(floor(vPlace * 0.42)));')
  }
  solid.customProgramCacheKey = () => 'eb-outer-district'

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uColour: { value: colour }, uTime })
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <begin_vertex>', VERT_SWAY)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uColour;\nvarying float vSurf;\nvarying vec2 vTile;')
      .replace('#include <map_fragment>', `if (floor(vSurf + 0.5) == ${SURFACE.leaves}.0 && texture(uColour, vec3(vTile, ${SURFACE.leaves}.0)).a < 0.4) discard;`)
  }
  depth.customProgramCacheKey = () => 'eb-outer-district-depth'

  // Flame's channels carry what the forges let run: crusts drifting on something still hot.
  const ripples = new THREE.DataTexture(paintRipples(128), 128, 128)
  let crust: THREE.DataTexture | null = null
  for (const t of [ripples]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
  }
  const fluid = new THREE.MeshStandardMaterial({ color: theme.fluid, vertexColors: true, roughness: 0.08, metalness: 0, normalMap: ripples, normalScale: new THREE.Vector2(0.28, 0.28) })
  if (faction !== 'flame') {
    // Clear at one's feet, sky further off.
    fluid.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.62, 0.66), clamp((vColor.r - 1.0) * 0.22, 0.0, 0.8));`).replace('#include <opaque_fragment>', `
        float ebLow = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        outgoingLight = mix(outgoingLight, vec3(0.42, 0.55, 0.66), ebLow * 0.72);
        #include <opaque_fragment>`)
    }
    fluid.customProgramCacheKey = () => 'eb-outer-water'
  }
  if (faction === 'flame') {
    const from = SURFACE.ember * size * size * 4
    const bytes = painted.colour.slice(from, from + size * size * 4)
    for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255
    crust = new THREE.DataTexture(bytes, size, size)
    crust.colorSpace = THREE.SRGBColorSpace
    crust.wrapS = crust.wrapT = THREE.RepeatWrapping
    crust.magFilter = THREE.LinearFilter
    crust.minFilter = THREE.LinearMipmapLinearFilter
    crust.generateMipmaps = true
    crust.needsUpdate = true
    fluid.color.set(0x3a2a26)
    fluid.roughness = 0.75
    fluid.map = crust
    fluid.emissive.set(0xffffff)
    fluid.emissiveMap = crust
    fluid.emissiveIntensity = 1.3
  }
  return {
    solid, fluid, depth,
    setTime(seconds) {
      uTime.value = seconds
      const k = faction === 'flame' ? 0.012 : 0.05
      ripples.offset.set((seconds * k) % 1, (seconds * k * 1.7) % 1)
      crust?.offset.copy(ripples.offset)
    },
    setGlow(k) {
      uGlow.value = k
      if (crust) fluid.emissiveIntensity = 0.9 + k * 0.7
    },
    dispose() {
      for (const x of [colour, detail, ripples, crust, solid, fluid, depth]) x?.dispose()
    },
  }
}
