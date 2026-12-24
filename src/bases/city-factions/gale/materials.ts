// The city's materials. Textures are painted once per size and shared by every city that is up; materials belong to
// one city, so two cities can wear different colours.
import * as THREE from 'three'
import { GALE_SURFACES, paintCloud, paintSurface, type GaleSurface } from './textures.ts'
import { GALE_TEXTURE, type GalePalette, type GaleTheme } from './theme.ts'
import { omega, WIND } from './motion.ts'

interface SurfaceTextures {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
  orm: THREE.DataTexture
}

interface TextureSet {
  size: number
  holders: number
  surfaces: Record<GaleSurface, SurfaceTextures>
  cloud: THREE.DataTexture
}

const sets = new Map<number, TextureSet>()

function texture(bytes: Uint8Array<ArrayBuffer>, size: number, colour: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (colour) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

function takeTextures(size: number): TextureSet {
  let set = sets.get(size)
  if (!set) {
    const surfaces = {} as Record<GaleSurface, SurfaceTextures>
    for (const s of GALE_SURFACES) {
      const b = paintSurface(s, size)
      surfaces[s] = { map: texture(b.albedo, size, true), normalMap: texture(b.normal, size, false), orm: texture(b.orm, size, false) }
    }
    set = { size, holders: 0, surfaces, cloud: texture(paintCloud(128), 128, false) }
    sets.set(size, set)
  }
  set.holders++
  return set
}

function giveTextures(set: TextureSet): void {
  if (--set.holders > 0) return
  sets.delete(set.size)
  set.cloud.dispose()
  for (const s of Object.values(set.surfaces)) {
    s.map.dispose()
    s.normalMap.dispose()
    s.orm.dispose()
  }
}

/** How many texture sets are in memory (for checks). */
export const texturesHeld = (): number => sets.size

const f = (x: number): string => {
  const s = String(Number(x.toFixed(5)))
  return s.includes('.') ? s : `${s}.0`
}

// Cloth and chimes, moved on the graphics card. `aSway`: how free this corner is (0 at the rope .. 1), how far the
// wind leans it, how far it flutters (m). `aFall`: which way "freer" runs, for the light on the folds.
const SWAY_PARS = /* glsl */ `
uniform float uTime;
uniform float uWind;
attribute vec3 aSway;
attribute vec2 aFall;
void galeSway(out vec3 shift, out float slope) {
  #ifdef USE_INSTANCING
    vec3 at = instanceMatrix[3].xyz;
  #else
    vec3 at = vec3(0.0);
  #endif
  float ph = dot(at.xz, vec2(0.055, 0.041));
  float own = at.x * 1.7 + at.y * 2.3 + at.z * 1.1;
  float gust = (0.85 + 0.28 * sin(uTime * ${f(omega(WIND.gust))} - ph) + 0.14 * sin(uTime * ${f(omega(WIND.gust2))} - ph * 2.3)) * uWind;
  float k = aSway.x;
  float a = k * 5.6 - uTime * ${f(omega(WIND.flutter))} + own;
  float b = k * 9.7 + aSway.x * uv.y * 2.6 - uTime * ${f(omega(WIND.ripple))} + own * 1.6;
  float amp = aSway.z * gust;
  shift = vec3(0.0, 0.0, aSway.y * gust * k * k + amp * k * (sin(a) + 0.38 * sin(b)));
  slope = 2.0 * aSway.y * gust * k + amp * (sin(a) + 0.38 * sin(b) + k * (5.6 * cos(a) + 3.7 * cos(b)));
}
`

export interface GaleUniforms {
  uTime: { value: number }
  uWind: { value: number }
}

function patchSway(mat: THREE.Material, uniforms: GaleUniforms, lit: boolean): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SWAY_PARS}`)
    if (lit) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', `vec3 galeShift; float galeSlope; galeSway(galeShift, galeSlope);
          vec3 objectNormal = normalize(vec3(-galeSlope * aFall, 1.0));
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`)
        .replace('#include <begin_vertex>', 'vec3 transformed = position + galeShift;')
      // sun through thin cloth
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.16;')
    } else {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        'vec3 galeShift; float galeSlope; galeSway(galeShift, galeSlope);\nvec3 transformed = position + galeShift;')
    }
  }
  mat.customProgramCacheKey = () => (lit ? 'eb-gale-cloth' : 'eb-gale-cloth-depth')
}

// Chimes: every tube hangs from its own eye and swings as one stiff piece. `aSway`: metres below the hook, and the
// tube's own beat.
function patchHang(mat: THREE.Material, uniforms: GaleUniforms): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;\nattribute vec2 aHang;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        #ifdef USE_INSTANCING
          float own = instanceMatrix[3].x * 1.3 + instanceMatrix[3].z * 2.1;
        #else
          float own = 0.0;
        #endif
        float beat = uTime * ${f(omega(WIND.chime))} + own + aHang.y;
        transformed.x += aHang.x * uWind * (0.09 + 0.12 * sin(beat));
        transformed.z += aHang.x * uWind * (0.07 + 0.1 * cos(beat * 1.0 + aHang.y * 1.7));`)
  }
  mat.customProgramCacheKey = () => 'eb-gale-chime'
}

const CLOUD_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
attribute vec4 aDrift; // where in its crossing it starts, crossings a period, how far it goes, how solid
varying vec2 vAt;
varying vec2 vNoise;
varying float vShow;
void main() {
  float p = fract(aDrift.x + uTime * aDrift.y / ${f(WIND.period)});
  vec4 mid = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mid.xz += vec2(${f(WIND.x)}, ${f(WIND.z)}) * (p - 0.5) * aDrift.z;
  vec4 mvPosition = modelViewMatrix * vec4(mid.xyz, 1.0);
  vec2 span = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  mvPosition.xy += position.xy * span;
  vAt = position.xy * 2.0;
  // each wisp shows its own part of the picture, and boils slowly
  vNoise = uv * vec2(0.9, 0.42) + vec2(aDrift.x * 7.3 + uTime * ${f(1 / WIND.period)}, aDrift.x * 3.1);
  float far = -mvPosition.z;
  vShow = aDrift.w * smoothstep(0.0, 0.2, p) * smoothstep(1.0, 0.8, p) * smoothstep(6.0, 26.0, far);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
const CLOUD_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uCloud;
uniform vec3 uColor;
varying vec2 vAt;
varying vec2 vNoise;
varying float vShow;
void main() {
  float body = 1.0 - dot(vAt, vAt);
  if (body <= 0.0 || vShow <= 0.003) discard;
  float a = texture2D(uCloud, vNoise).r;
  float b = texture2D(uCloud, vNoise * 2.3 + 0.37).r;
  float thick = smoothstep(0.3, 1.0, body * 0.9 + (a * 0.72 + b * 0.28 - 0.5) * 1.25);
  float lit = 0.8 + 0.2 * smoothstep(-0.7, 0.5, vAt.y + (a - 0.5) * 0.9);
  gl_FragColor = vec4(uColor * lit, thick * smoothstep(0.0, 0.35, body) * vShow);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export interface GaleMaterials {
  /** For meshes of your own: no vertex colours needed. Changing one changes only what you gave it to. */
  plain: Readonly<Record<GaleSurface, THREE.MeshStandardMaterial>>
  /** What the city itself wears (vertex-coloured). */
  city: Readonly<Record<GaleSurface, THREE.MeshStandardMaterial>>
  chime: THREE.MeshStandardMaterial
  clothDepth: THREE.MeshDepthMaterial
  cloud: THREE.ShaderMaterial
  uniforms: GaleUniforms
  recolour(palette: Partial<GalePalette>): void
  dispose(): void
}

const BUMP: Readonly<Record<GaleSurface, number>> = { stone: 0.8, cliff: 0.9, paving: 1, cedar: 1, shingle: 1, brass: 0.6, cloth: 0.5 }

export function makeGaleMaterials(theme: GaleTheme): GaleMaterials {
  const set = takeTextures(GALE_TEXTURE[theme.detail])
  const uniforms: GaleUniforms = { uTime: { value: 0 }, uWind: { value: theme.wind } }
  const make = (surface: GaleSurface, vertexColors: boolean): THREE.MeshStandardMaterial => {
    const t = set.surfaces[surface]
    const m = new THREE.MeshStandardMaterial({
      name: `gale-${surface}`, color: theme.palette[surface], map: t.map, normalMap: t.normalMap, aoMap: t.orm,
      roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, vertexColors,
      side: surface === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
    })
    m.normalScale.setScalar(BUMP[surface])
    if (surface === 'brass') m.metalness = 0.85
    // rock casts from both faces, so no light leaks in along its edges
    if (surface === 'cliff') m.shadowSide = THREE.DoubleSide
    return m
  }
  const all = (colours: boolean) => Object.fromEntries(GALE_SURFACES.map((s) => [s, make(s, colours)])) as Record<GaleSurface, THREE.MeshStandardMaterial>
  const plain = all(false)
  const city = all(true)
  // flags carry their dye per copy instead
  city.cloth.vertexColors = false
  city.cloth.color.set(0xffffff)
  patchSway(city.cloth, uniforms, true)
  const chime = make('brass', false)
  patchHang(chime, uniforms)
  const clothDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  patchSway(clothDepth, uniforms, false)
  const cloud = new THREE.ShaderMaterial({
    name: 'gale-cloud', vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: uniforms.uTime, uCloud: { value: set.cloud }, uColor: { value: new THREE.Color(theme.palette.cloud) } },
  })
  let gone = false
  return {
    plain, city, chime, clothDepth, cloud, uniforms,
    recolour(palette) {
      for (const [key, colour] of Object.entries(palette)) {
        if (typeof colour !== 'number') continue
        if (key === 'cloud') (cloud.uniforms.uColor.value as THREE.Color).set(colour)
        else if (key in plain) {
          const s = key as GaleSurface
          plain[s].color.set(colour)
          if (s !== 'cloth') city[s].color.set(colour)
          if (s === 'brass') chime.color.set(colour)
        }
      }
    },
    dispose() {
      if (gone) return
      gone = true
      for (const m of [...Object.values(plain), ...Object.values(city), chime, clothDepth, cloud]) m.dispose()
      giveTextures(set)
    },
  }
}
