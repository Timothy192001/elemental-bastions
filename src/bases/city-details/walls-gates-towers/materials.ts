// The fortress materials: one set per theme and texture size, shared by every module that wears it.
import * as THREE from 'three'
import type { FortressTheme } from './themes.ts'
import { paintFlame, paintSurface, SURFACES, type SurfaceId } from './textures.ts'

export type SlotId = SurfaceId | 'glow' | 'flame'

export interface FortressMaterials {
  slots: Readonly<Record<SlotId, THREE.Material>>
  textures: readonly THREE.Texture[]
}

/** The textures' own seed: every module of a theme shares them, so a module's seed only moves its geometry. */
const TEXTURE_SEED = 7081

const cache = new Map<string, FortressMaterials>()

function texture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

export function fortressMaterials(theme: FortressTheme, size = 512): FortressMaterials {
  if (!Number.isInteger(size) || size < 64 || (size & (size - 1)) !== 0) throw new RangeError(`textureSize must be a power of two from 64, not ${size}`)
  const key = `${size}|${JSON.stringify(Object.entries(theme).sort(([a], [b]) => (a < b ? -1 : 1)))}`
  const known = cache.get(key)
  if (known) return known
  const textures: THREE.Texture[] = []
  const slots = {} as Record<SlotId, THREE.Material>
  for (const id of SURFACES) {
    const maps = paintSurface(id, theme, TEXTURE_SEED, size)
    const map = texture(maps.albedo, maps.size, true)
    const normalMap = texture(maps.normal, maps.size, false)
    const orm = texture(maps.rough, maps.size, false)
    textures.push(map, normalMap, orm)
    const metal = id === 'iron'
    slots[id] = new THREE.MeshStandardMaterial({
      name: `fort-${id}`,
      map,
      normalMap,
      roughnessMap: orm,
      metalnessMap: metal ? orm : null,
      roughness: 1,
      metalness: metal ? 1 : 0,
      vertexColors: true,
      side: id === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
    })
  }
  slots.glow = new THREE.MeshStandardMaterial({
    name: 'fort-glow',
    color: theme.glow,
    emissive: theme.glow,
    emissiveIntensity: 1.5,
    roughness: 0.6,
  })
  const fire = texture(paintFlame(theme, TEXTURE_SEED), 128, true)
  fire.wrapS = fire.wrapT = THREE.ClampToEdgeWrapping
  textures.push(fire)
  slots.flame = new THREE.MeshBasicMaterial({
    name: 'fort-flame',
    map: fire,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const made = { slots, textures }
  cache.set(key, made)
  return made
}

/** Frees every theme's textures and materials. Only once no fortress is on screen. */
export function disposeFortressMaterials(): void {
  for (const m of cache.values()) {
    for (const t of m.textures) t.dispose()
    for (const s of Object.values(m.slots)) s.dispose()
  }
  cache.clear()
}
