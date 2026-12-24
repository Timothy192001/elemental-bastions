import * as THREE from 'three'
import { FACTION_TOKENS, type FactionId } from '../faction-tokens.ts'

export const STONEWORK = {
  flame: ['obsidian', 'bronze'], tide: ['glacier', 'slate'],
  stone: ['granite', 'moss'], gale: ['limestone', 'cedar'],
} as const
type Kind = (typeof STONEWORK)[FactionId][number] | 'weave'
const size = 256
const count = size * size
const index = (x: number, y: number) => (x & 255) + (y & 255) * size
const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x)))
const { lerp, smoothstep } = THREE.MathUtils

function texture(pixels: Uint8Array<ArrayBuffer>, color = false) {
  const map = new THREE.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 2
  if (color) map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

// Periodic height field. The same cut or seam drives colour, tangent
// normal and highlight width, including across the wrapping boundary.
function generate(kind: Kind, base: string, roughness: number, wear: string) {
  const color = new Uint8Array(count * 4)
  const normal = new Uint8Array(count * 4)
  const rough = new Uint8Array(count * 4)
  const height = new Float32Array(count)
  const rgb = new THREE.Color(base).convertLinearToSRGB().multiplyScalar(255)
  const worn = new THREE.Color(wear).convertLinearToSRGB().multiplyScalar(255)
  let seed = 917 + kind.charCodeAt(1)
  const field = Float32Array.from(height, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - 0.5
  })
  function noise(x: number, y: number, w: number, h = w) {
    const a = Math.floor(x / w) * w, b = Math.floor(y / h) * h
    const t = smoothstep(x - a, 0, w)
    return lerp(lerp(field[index(a, b)], field[index(a + w, b)], t),
      lerp(field[index(a, b + h)], field[index(a + w, b + h)], t), smoothstep(y - b, 0, h))
  }

  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = index(x, y)
    const grit = field[i], cloud = noise(x, y, 32), grain = noise(x, y, 4)
    const vein = 1 - smoothstep(Math.abs(cloud + 0.16 * grain), 0.006, 0.065)
    let shade = 1 + cloud * 0.12 + grain * 0.16 + grit * 0.12
    let h = 0.26 * grain + 0.16 * grit
    let r = roughness + 0.1 * grain + 0.07 * grit
    let mask = 0
    switch (kind) {
      case 'obsidian':
        h = 0.16 * Math.round(cloud * 6) - vein * 0.36 + grit * 0.04
        r -= 0.16 * Math.abs(cloud)
        shade += 0.32 * cloud - 0.45 * vein
        break
      case 'bronze': {
        const dent = Math.abs(noise(x, y, 8))
        h = dent * 1.9 + grit * 0.07
        mask = smoothstep(dent, 0.19, 0.45)
        r += 0.12 - 0.55 * dent
        break
      }
      case 'glacier':
        mask = 0.9 * vein
        h = 0.07 * Math.floor((cloud + 0.05 * grain) * 12) - 0.16 * vein
        shade += 0.18 * cloud
        r += 0.16 * vein - 0.08
        break
      case 'slate': {
        const layer = noise(x + y, y + cloud * 6, 64, 4)
        shade += 0.38 * layer
        h = 0.42 * layer + grit * 0.04
        r += 0.17 * cloud
        break
      }
      case 'granite':
        shade += 0.44 * noise(x, y, 2) + 0.24 * grit
        h += 0.11 * noise(x, y, 16, 2)
        break
      case 'moss':
        mask = smoothstep(cloud + 0.15 * grit, 0.06, 0.32) * 0.8 + vein * 0.29
        h -= vein * 0.36
        r += mask * 0.08
        break
      case 'limestone':
        shade -= 0.22 * smoothstep(grain + grit, 0.51, 0.92)
        h += 0.19 * noise(x, y, 64, 8)
        break
      case 'cedar': {
        const fibre = Math.sin((x + 11 * cloud + grain) * Math.PI / 4)
        shade += fibre * 0.105 + 0.27 * noise(x, y, 2, 32)
        h = fibre * 0.105 + 0.14 * grain
        mask = 0.32 * smoothstep(cloud, 0.1, 0.45)
        break
      }
      case 'weave': {
        const warp = ((x >> 2) ^ (y >> 2)) & 1
        h = 0.22 * Math.sin(((warp ? x : y) - 0.5) * Math.PI / 2) + grit * 0.08
        r -= 0.23 * h
        shade += h * 0.4
        break
      }
    }
    height[i] = h
    const at = i * 4
    color[at] = byte(lerp(rgb.r, worn.r, mask) * shade)
    color[at + 1] = byte(lerp(rgb.g, worn.g, mask) * shade)
    color[at + 2] = byte(lerp(rgb.b, worn.b, mask) * shade)
    color[at + 3] = rough[at + 3] = 255
    rough[at] = rough[at + 1] = rough[at + 2] = byte(255 * Math.min(0.98, Math.max(0.18, r)))
  }
  for (let i = 0; i < count; i++) {
    const x = i & 255, y = i >> 8
    const dx = height[index(x - 1, y)] - height[index(x + 1, y)]
    const dy = height[index(x, y - 1)] - height[index(x, y + 1)]
    const scale = 127 / Math.sqrt(1 + dx * dx + dy * dy)
    normal[i * 4] = byte(128 + scale * dx)
    normal[i * 4 + 1] = byte(128 + scale * dy)
    normal[i * 4 + 2] = byte(128 + scale)
    normal[i * 4 + 3] = rough[i * 4] // one fetch for the detail layer on existing cloth
  }
  return { map: texture(color, true), normalMap: texture(normal), roughnessMap: texture(rough) }
}

type Maps = ReturnType<typeof generate>

export class Surfaces {
  private readonly cache = new Map<Kind, Maps>()

  get(faction: FactionId, slot: 0 | 1): Maps {
    const kind = STONEWORK[faction][slot]
    const hit = this.cache.get(kind)
    if (hit) return hit
    const { materials, details } = FACTION_TOKENS[faction]
    const source = slot === 0 ? materials.primaryStone : faction === 'flame' ? materials.metal : materials.trim
    const base = kind === 'moss' ? '#b0a68d' : kind === 'slate' ? '#475868' : source.albedo
    const maps = generate(kind, base, kind === 'obsidian' ? 0.43 : source.roughness,
      kind === 'bronze' ? '#ad7548' : details.weathering)
    this.cache.set(kind, maps)
    return maps
  }

  weave(): Maps {
    let maps = this.cache.get('weave')
    if (!maps) {
      maps = generate('weave', '#dfdbd1', 0.79, '#ffffff')
      this.cache.set('weave', maps)
    }
    return maps
  }

  dispose(): void {
    for (const set of this.cache.values()) for (const map of Object.values(set)) map.dispose()
    this.cache.clear()
  }
}

// Preserve the artist's large folds, dye and the wardrobe's shader hooks.
// One additional texture sample carries both thread direction and roughness.
export function wovenRobe(mat: THREE.MeshPhysicalMaterial, maps: Maps, faction: FactionId) {
  const compile = mat.onBeforeCompile
  const key = mat.customProgramCacheKey
  const prior = mat.customProgramCacheKey()
  const sheen = mat.sheenColor.clone()
  const intensity = mat.envMapIntensity
  const rim = new THREE.Color(FACTION_TOKENS[faction].day.lighting.rim.color)
  mat.sheenColor.lerp(rim, 0.085)
  mat.envMapIntensity *= 1.08
  mat.customProgramCacheKey = () => prior + '|ebav-weave'
  mat.onBeforeCompile = (shader, renderer) => {
    compile.call(mat, shader, renderer)
    shader.uniforms.ebavThreads = { value: maps.normalMap }
    shader.fragmentShader = 'uniform sampler2D ebavThreads;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec4 threads = texture2D(ebavThreads, vMapUv * 5.0);
        roughnessFactor = mix(roughnessFactor, threads.a, 0.34);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_NORMALMAP_TANGENTSPACE
          normal = normalize(normal + tbn * vec3((threads.rg - 0.5) * 0.46, 0.0));
        #endif`)
  }
  mat.needsUpdate = true
  return () => {
    mat.onBeforeCompile = compile
    mat.customProgramCacheKey = key
    mat.sheenColor.copy(sheen)
    mat.envMapIntensity = intensity
    mat.needsUpdate = true
  }
}
