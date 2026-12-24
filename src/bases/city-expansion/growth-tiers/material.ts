// The one material a city is drawn with: a lit standard material that reads its surface from texture arrays, by a
// number each corner carries. A second copy for the ground can be cut off at a line that runs outward as the city grows.
import * as THREE from 'three'
import { SURFACE, paintRipples, paintSurfaces, CITY_PALETTES } from './surfaces.ts'
import type { FactionId } from '../../core/index.ts'

export interface CityTextures {
  colour: THREE.DataArrayTexture
  detail: THREE.DataArrayTexture
  ripples: THREE.DataTexture
}

export function makeCityTextures(faction: FactionId, size: number): CityTextures {
  const s = paintSurfaces(faction, size)
  const array = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace): THREE.DataArrayTexture => {
    const t = new THREE.DataArrayTexture(data, s.size, s.size, s.layers)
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
  const ripples = new THREE.DataTexture(paintRipples(128), 128, 128)
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  ripples.magFilter = THREE.LinearFilter
  ripples.minFilter = THREE.LinearMipmapLinearFilter
  ripples.generateMipmaps = true
  ripples.needsUpdate = true
  return { colour: array(s.colour, THREE.SRGBColorSpace), detail: array(s.detail, THREE.NoColorSpace), ripples }
}

export interface CityMaterial {
  material: THREE.MeshStandardMaterial
  /** How bright windows and coals are: about 0.5 by day, 2 at night. */
  glow: { value: number }
  /** Drawn only between these two distances from the middle (square rings, like the walls). */
  clip: { value: THREE.Vector2 }
  /** Slides the surfaces along, in tiles: for what flows. */
  flow: { value: THREE.Vector2 }
}

const VERT_PARS = /* glsl */ `#include <common>
attribute float aSurf;
varying float vSurf;
varying vec2 vTile;
varying vec3 vCity;`

const VERT_BODY = /* glsl */ `#include <project_vertex>
vSurf = aSurf;
vTile = uv;
vec4 ebCity = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  ebCity = instanceMatrix * ebCity;
#endif
vCity = ebCity.xyz;`

const FRAG_PARS = /* glsl */ `#include <common>
uniform sampler2DArray uColour;
uniform sampler2DArray uDetail;
uniform vec3 uGlowColour;
uniform vec3 uGrass;
uniform float uGlow;
uniform vec2 uClip;
uniform vec2 uFlow;
varying float vSurf;
varying vec2 vTile;
varying vec3 vCity;
float ebHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ebSoft(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ebHash(i), ebHash(i + vec3(1,0,0)), f.x), mix(ebHash(i + vec3(0,1,0)), ebHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(ebHash(i + vec3(0,0,1)), ebHash(i + vec3(1,0,1)), f.x), mix(ebHash(i + vec3(0,1,1)), ebHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 ebBump(vec3 eye, vec3 n, vec2 st, vec2 slope, float k) {
  vec3 q0 = dFdx(eye); vec3 q1 = dFdy(eye);
  vec2 s0 = dFdx(st); vec2 s1 = dFdy(st);
  vec3 a = cross(q1, n); vec3 b = cross(n, q0);
  vec3 t = a * s0.x + b * s1.x; vec3 u = a * s0.y + b * s1.y;
  float d = max(dot(t, t), dot(u, u));
  float s = d == 0.0 ? 0.0 : inversesqrt(d);
  vec2 m = slope * 2.0 - 1.0;
  return normalize(t * s * m.x * k + u * s * m.y * k + n * sqrt(max(0.05, 1.0 - dot(m, m))));
}`

// The slow noise breaks up the repeat of the tiles over a whole street.
const FRAG_MAP = /* glsl */ `
float ebLayer = floor(vSurf + 0.5);
float ebOut = max(abs(vCity.x), abs(vCity.z)) + (ebSoft(vCity * 0.35) - 0.5) * 3.0;
if (ebOut < uClip.x || ebOut > uClip.y) discard;
vec2 ebSt = vTile + uFlow;
vec4 ebCol = texture(uColour, vec3(ebSt, ebLayer));
if (ebCol.a < 0.42) discard;
vec4 ebDet = texture(uDetail, vec3(ebSt, ebLayer));
float ebWorn = ebSoft(vCity * 0.11) * 0.6 + ebSoft(vCity * vec3(0.7, 0.25, 0.7)) * 0.4;
if (ebLayer == ${SURFACE.ground}.0) {
  float ebLush = ebSoft(vCity * 0.06) * 0.5 + ebSoft(vCity * 0.31) * 0.28 + ebSoft(vCity * 1.7) * 0.12 + ebDet.r * 0.1;
  ebCol.rgb = mix(ebCol.rgb, uGrass * (0.55 + 0.9 * ebDet.g) * (0.8 + 0.5 * ebSoft(vCity * 6.0)), smoothstep(0.42, 0.56, ebLush) * 0.88);
}
diffuseColor.rgb *= ebCol.rgb * (0.72 + 0.52 * ebWorn);`

export function makeCityMaterial(faction: FactionId, tex: CityTextures): CityMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  const glow = { value: 0.6 }
  const clip = { value: new THREE.Vector2(-1e6, 1e6) }
  const flow = { value: new THREE.Vector2() }
  const glowColour = { value: new THREE.Color(CITY_PALETTES[faction].glow) }
  const grass = { value: new THREE.Color(CITY_PALETTES[faction].groundPatch) }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uColour: { value: tex.colour }, uDetail: { value: tex.detail }, uGlow: glow, uGlowColour: glowColour, uGrass: grass, uClip: clip, uFlow: flow,
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERT_PARS)
      // The standard material only declares `uv` as varying when it has a map, but the attribute is always there.
      .replace('#include <project_vertex>', VERT_BODY)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAG_PARS)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(ebDet.b + (ebWorn - 0.5) * 0.12, 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>',
        `float metalnessFactor = ebLayer == ${SURFACE.trim}.0 ? 0.35 : (ebLayer == ${SURFACE.iron}.0 ? 0.45 : 0.0);`)
      .replace('#include <normal_fragment_maps>', 'normal = ebBump(-vViewPosition, normal, vTile, ebDet.rg, 1.0);')
      .replace('#include <emissivemap_fragment>',
        'totalEmissiveRadiance += uGlowColour * vColor.rgb * ebDet.a * uGlow * (0.3 + 1.2 * ebSoft(vCity * 0.45));')
  }
  material.customProgramCacheKey = () => 'eb-growing-city'
  return { material, glow, clip, flow }
}

export interface CityWater {
  material: THREE.MeshStandardMaterial
  update(seconds: number): void
  setGlow(k: number): void
  dispose(): void
}

export function makeCityWater(faction: FactionId, tex: CityTextures): CityWater {
  if (faction === 'flame') {
    // Flame's channel carries the forges' run-off: dark crusts drifting on what is still hot under them.
    const run = makeCityMaterial(faction, tex)
    return {
      material: run.material,
      update(seconds) {
        run.flow.value.set((seconds * 0.012) % 1, (seconds * 0.019) % 1)
      },
      setGlow(k) {
        run.glow.value = k
      },
      dispose() {
        run.material.dispose()
      },
    }
  }
  // Its own copy to slide along; the picture itself is shared.
  const ripples = tex.ripples.clone()
  const material = new THREE.MeshStandardMaterial({
    color: CITY_PALETTES[faction].water, roughness: 0.1, metalness: 0, normalMap: ripples, normalScale: new THREE.Vector2(0.55, 0.55),
  })
  return {
    material,
    update(seconds) {
      ripples.offset.set((seconds * 0.018) % 1, (seconds * 0.027) % 1)
    },
    setGlow() {},
    dispose() {
      ripples.dispose()
      material.dispose()
    },
  }
}
