// A theme kit: one city's seven materials, painted on first use and shared by everyone who asks for the same style.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { paintInSteps, paintSurface, type SurfaceMaps } from './patterns.ts'
import { getCityThemePreset } from './presets.ts'
import {
  SURFACE_IDS,
  THEME_VARIANTS,
  VARIANT_WEAR,
  type CityThemePreset,
  type SurfaceId,
  type ThemeConfig,
  type ThemeVariant,
} from './types.ts'

export interface MaterialOptions {
  /** Multiply by the geometry's own `color` attribute (tints and baked shade in merged meshes). */
  vertexColors?: boolean
  /** Cloth always is. */
  doubleSide?: boolean
}

export interface CityThemeKit {
  readonly faction: FactionId
  readonly seed: number
  readonly variant: ThemeVariant
  readonly textureSize: number
  /** The preset with the config's own colours put in. */
  readonly preset: CityThemePreset
  /** The material of a surface; the same object every time, so meshes can be merged and batched on it. */
  material(surface: SurfaceId, options?: MaterialOptions): THREE.MeshStandardMaterial
  /** Paint surfaces ahead of time, a few milliseconds at a go, so a running match does not stutter. */
  warm(surfaces?: readonly SurfaceId[]): Promise<void>
}

type Bytes = Uint8ClampedArray<ArrayBuffer>

interface TextureSet {
  map: THREE.Texture
  normal: THREE.Texture
  orm: THREE.Texture
  emissive: THREE.Texture | null
}

/** Milliseconds `warm` works before it lets a frame through. */
const WARM_SLICE = 5

/** The bytes on a canvas; a plain data texture where there is none (tests in node). */
function toTexture(bytes: Bytes, size: number, colour: boolean, anisotropy: number): THREE.Texture {
  const canvas = makeCanvas(size)
  const ctx = canvas?.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined
  let tex: THREE.Texture
  if (canvas && ctx) {
    ctx.putImageData(new ImageData(bytes, size, size), 0, 0)
    tex = new THREE.CanvasTexture(canvas)
  } else {
    tex = new THREE.DataTexture(new Uint8Array(bytes.buffer), size, size)
  }
  // Row 0 is v = 0 in both kinds.
  tex.flipY = false
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = anisotropy
  tex.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function makeCanvas(size: number): OffscreenCanvas | HTMLCanvasElement | null {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = c.height = size
    return c
  }
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : null
}

function defaultSize(): number {
  return typeof matchMedia === 'function' && !matchMedia('(pointer: coarse)').matches ? 512 : 256
}

function tidySize(size: number): number {
  return Number.isFinite(size) ? 2 ** Math.min(10, Math.max(6, Math.round(Math.log2(Math.max(1, size))))) : 256
}

class Kit implements CityThemeKit {
  readonly faction: FactionId
  readonly seed: number
  readonly variant: ThemeVariant
  readonly textureSize: number
  readonly preset: CityThemePreset
  readonly key: string
  /** How many callers hold it. */
  holders = 0
  private anisotropy: number
  private textures = new Map<SurfaceId, TextureSet>()
  private made = new Map<string, THREE.MeshStandardMaterial>()

  constructor(config: ThemeConfig) {
    if (!FACTION_IDS.includes(config.faction)) throw new Error(`No city theme for ${String(config.faction)}`)
    const preset = getCityThemePreset(config.faction)
    this.faction = config.faction
    this.seed = (config.seed ?? 1) >>> 0
    this.variant = config.variant && THEME_VARIANTS.includes(config.variant) ? config.variant : 'weathered'
    this.textureSize = tidySize(config.textureSize ?? defaultSize())
    this.anisotropy = config.anisotropy ?? 4
    this.preset = config.palette ? { ...preset, palette: { ...preset.palette, ...config.palette } } : preset
    this.key = [this.faction, this.variant, this.seed, this.textureSize, this.anisotropy, ...Object.values(this.preset.palette)].join('|')
  }

  private maps(surface: SurfaceId): TextureSet {
    let set = this.textures.get(surface)
    if (!set) {
      set = this.keep(surface, paintSurface(this.preset, surface, this.seed, VARIANT_WEAR[this.variant], this.textureSize))
    }
    return set
  }

  private keep(surface: SurfaceId, m: SurfaceMaps): TextureSet {
    const make = (bytes: Bytes, colour: boolean): THREE.Texture => toTexture(bytes, m.size, colour, this.anisotropy)
    const set = { map: make(m.albedo, true), normal: make(m.normal, false), orm: make(m.orm, false), emissive: m.emissive && make(m.emissive, false) }
    this.textures.set(surface, set)
    return set
  }

  material(surface: SurfaceId, options: MaterialOptions = {}): THREE.MeshStandardMaterial {
    if (this.holders <= 0) throw new Error('This city theme kit has been disposed')
    const both = surface === 'cloth' || options.doubleSide === true
    const tinted = options.vertexColors === true
    const id = `${surface}|${both}|${tinted}`
    let mat = this.made.get(id)
    if (!mat) {
      const m = this.maps(surface)
      // Every surface has the same set of maps (metalness 0 is in the picture), so they share one shader program.
      mat = new THREE.MeshStandardMaterial({
        name: `${this.faction}-${surface}`,
        map: m.map,
        normalMap: m.normal,
        roughnessMap: m.orm,
        metalnessMap: m.orm,
        aoMap: m.orm,
        roughness: 1,
        metalness: 1,
        vertexColors: tinted,
        side: both ? THREE.DoubleSide : THREE.FrontSide,
      })
      if (m.emissive) {
        mat.emissive.setHex(this.preset.palette.glow)
        mat.emissiveMap = m.emissive
        mat.emissiveIntensity = 1.6
      }
      mat.userData.citySurface = surface
      this.made.set(id, mat)
    }
    return mat
  }

  async warm(surfaces: readonly SurfaceId[] = SURFACE_IDS): Promise<void> {
    const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0))
    for (const s of surfaces) {
      const work = paintInSteps(this.preset, s, this.seed, VARIANT_WEAR[this.variant], this.textureSize)
      let since = performance.now()
      // Somebody may ask for the surface, or give the kit back, during a pause.
      while (this.holders > 0 && !this.textures.has(s)) {
        const step = work.next()
        if (step.done) this.keep(s, step.value)
        else if (performance.now() - since > WARM_SLICE) {
          await pause()
          since = performance.now()
        }
      }
      if (this.holders <= 0) return
      this.material(s)
      await pause()
    }
  }

  free(): void {
    for (const m of this.made.values()) m.dispose()
    for (const t of this.textures.values()) {
      t.map.dispose()
      t.normal.dispose()
      t.orm.dispose()
      t.emissive?.dispose()
    }
    this.made.clear()
    this.textures.clear()
  }
}

const kits = new Map<string, Kit>()

/**
 * A city's materials: `createCityThemeKit('flame')`, or a full config. The same style asked for again is the
 * same kit, held once more; give each one back with `disposeThemeKit`.
 */
export function createCityThemeKit(config: FactionId | ThemeConfig): CityThemeKit {
  const fresh = new Kit(typeof config === 'string' ? { faction: config } : config)
  const kit = kits.get(fresh.key) ?? fresh
  kits.set(kit.key, kit)
  kit.holders++
  return kit
}

/** Give a kit back. Its materials and textures are freed with the last holder; true when that was this one. */
export function disposeThemeKit(kit: CityThemeKit): boolean {
  if (!(kit instanceof Kit) || kit.holders <= 0) return false
  if (--kit.holders > 0) return false
  kit.free()
  kits.delete(kit.key)
  return true
}
