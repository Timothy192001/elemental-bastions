// The three materials of a flora system (wood, leaves, stone) and the wind that wood and leaves bend by.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { CUT, leafLevels, paintLeaves, paintSurface, type Sheet, type Surface } from './surfaces.ts'
import { FLORA_DETAIL, type FloraDetail, type FloraTheme } from './theme.ts'

export interface WindUniforms {
  uFloraTime: { value: number }
  uFloraWind: { value: number }
  uFloraDir: { value: THREE.Vector2 }
}

// Every copy of a plant leans the way the wind goes in the world, whichever way it was turned; a gust runs over the
// ground, so two trees side by side are never in step.
const WIND_PARS = `
attribute vec3 aSway;
uniform float uFloraTime;
uniform float uFloraWind;
uniform vec2 uFloraDir;
`
const wind = (leaves: boolean): string => `
{
  #ifdef USE_INSTANCING
    mat4 floraM = modelMatrix * instanceMatrix;
  #else
    mat4 floraM = modelMatrix;
  #endif
  mat3 floraR = mat3(floraM);
  float floraP = dot(floraM[3].xz, uFloraDir) * 0.16 + dot(floraM[3].xz, vec2(-uFloraDir.y, uFloraDir.x)) * 0.05;
  float floraG = 0.5 + 0.5 * sin(uFloraTime * 0.55 - floraP);
  float floraL = uFloraWind * (0.3 + 0.7 * floraG * floraG + 0.16 * sin(uFloraTime * 1.9 - floraP * 2.0));
  vec3 floraV = vec3(uFloraDir.x, -0.12, uFloraDir.y) * (aSway.x * floraL);
  ${leaves ? 'floraV += vec3(sin(uFloraTime * 2.7 + aSway.z), 0.6 * sin(uFloraTime * 3.4 + aSway.z * 1.7), cos(uFloraTime * 2.3 + aSway.z)) * (aSway.y * uFloraWind * (0.45 + 0.55 * floraG));' : ''}
  transformed += (floraV * floraR) / max(dot(floraR[0], floraR[0]), 1e-6);
}
`

function blow(mat: THREE.Material, u: WindUniforms, leaves: boolean, key: string, more?: (sh: { vertexShader: string; fragmentShader: string }) => void): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = WIND_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + wind(leaves))
    more?.(sh)
  }
  mat.customProgramCacheKey = () => key
}

const tex = (data: Uint8Array, size: number, height: number, color: boolean): THREE.DataTexture => {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, size, height, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

const tiled = (data: Uint8Array, size: number, color: boolean): THREE.DataTexture => {
  const t = tex(data, size, size, color)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  return t
}

function leafTexture(sheet: Sheet, data: Uint8Array, color: boolean): THREE.DataTexture {
  const t = tex(data, sheet.width, sheet.height, color)
  // three.js uploads a data texture's own smaller copies when it has them.
  t.mipmaps = leafLevels(sheet, data, color) as unknown as typeof t.mipmaps
  t.generateMipmaps = false
  return t
}

interface Pictures {
  leaf: THREE.DataTexture
  leafNormal: THREE.DataTexture
  bark: THREE.DataTexture[]
  rock: THREE.DataTexture[]
  all: THREE.DataTexture[]
  users: number
}

// Two districts of one faction share their pictures; the last one to go takes them along.
const shared = new Map<string, Pictures>()

function pictures(key: string, theme: FloraTheme, detail: FloraDetail): Pictures {
  const have = shared.get(key)
  if (have) {
    have.users++
    return have
  }
  const { leafCell, surface } = FLORA_DETAIL[detail]
  const sheet = paintLeaves(theme, leafCell)
  const of = (s: Surface): THREE.DataTexture[] => [tiled(s.color, s.size, true), tiled(s.normal, s.size, false), tiled(s.rough, s.size, false), ...(s.glow ? [tiled(s.glow, s.size, true)] : [])]
  const p: Pictures = {
    leaf: leafTexture(sheet, sheet.color, true), leafNormal: leafTexture(sheet, sheet.normal, false),
    bark: of(paintSurface(theme.bark, surface)), rock: of(paintSurface('rock', surface)), all: [], users: 1,
  }
  p.all.push(p.leaf, p.leafNormal, ...p.bark, ...p.rock)
  shared.set(key, p)
  return p
}

/** How many sets of pictures are in use now (for tests and leak checks). */
export const picturesInUse = (): number => shared.size

export interface FloraMaterials {
  wood: THREE.MeshStandardMaterial
  leaves: THREE.MeshStandardMaterial
  stone: THREE.MeshStandardMaterial
  /** For the leaves' shadows: cut out and blown about like the leaves. */
  leafDepth: THREE.MeshDepthMaterial
  wind: WindUniforms
  dispose(): void
}

export function floraMaterials(faction: FactionId, theme: FloraTheme, detail: FloraDetail, windX: number, windZ: number): FloraMaterials {
  const key = JSON.stringify([faction, detail, theme.leafShape, theme.bark, theme.accent.kind, theme.colors])
  const p = pictures(key, theme, detail)
  const u: WindUniforms = { uFloraTime: { value: 0 }, uFloraWind: { value: 0 }, uFloraDir: { value: new THREE.Vector2(windX, windZ).normalize() } }

  const wood = new THREE.MeshStandardMaterial({ name: 'flora-wood', map: p.bark[0], normalMap: p.bark[1], roughnessMap: p.bark[2], roughness: 1, metalness: 0, vertexColors: true })
  const glows = p.bark[3] !== undefined && theme.ember > 0
  if (glows) {
    wood.emissiveMap = p.bark[3]
    wood.emissive.set(0xffffff)
    wood.emissiveIntensity = 1.7
  }
  blow(wood, u, false, 'eb-flora-wood', glows ? (sh) => {
    sh.vertexShader = 'varying float vFloraGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloraGlow = aSway.y;')
    // Embers breathe with the wind.
    sh.fragmentShader = 'varying float vFloraGlow;\nuniform float uFloraTime;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vFloraGlow * (0.7 + 0.3 * sin(uFloraTime * 1.3 + vMapUv.y * 4.0));')
  } : undefined)
  if (glows) wood.customProgramCacheKey = () => 'eb-flora-wood-ember'

  const leaves = new THREE.MeshStandardMaterial({
    name: 'flora-leaves', map: p.leaf, normalMap: p.leafNormal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.68, metalness: 0,
    alphaTest: CUT, side: THREE.DoubleSide, vertexColors: true,
  })
  blow(leaves, u, true, 'eb-flora-leaves', (sh) => {
    sh.fragmentShader = sh.fragmentShader
      // A crown is lit as one round thing: a card seen from behind keeps the light of its side of the tree.
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // Sun through the leaves, strongest when looked at against it.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 floraS = directionalLights[0].direction;
  float floraT = 0.22 * clamp(-dot(normal, floraS) + 0.35, 0.0, 1.0) + 0.5 * pow(clamp(-dot(geometryViewDir, floraS), 0.0, 1.0), 4.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * diffuseColor.rgb * directionalLights[0].color * floraT * 0.6;
}
#endif`)
  })

  const stone = new THREE.MeshStandardMaterial({ name: 'flora-stone', map: p.rock[0], normalMap: p.rock[1], roughnessMap: p.rock[2], roughness: 1, metalness: 0, vertexColors: true })

  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: p.leaf, alphaTest: CUT, side: THREE.DoubleSide })
  blow(leafDepth, u, true, 'eb-flora-leaf-depth')

  let gone = false
  return {
    wood, leaves, stone, leafDepth, wind: u,
    dispose() {
      if (gone) return
      gone = true
      for (const m of [wood, leaves, stone, leafDepth]) m.dispose()
      if (--p.users > 0) return
      for (const t of p.all) t.dispose()
      shared.delete(key)
    },
  }
}
