// The art pack's four surfaces (`src/art/surface-textures.ts`) laid over the city's materials. Every module keeps its
// own shapes, UVs and baked shade; only the pictures change. The pack is painted in its own colours, so each copy is
// tinted until its average is the colour of the picture it replaces: a faction's stone stays that faction's stone.
import * as THREE from 'three'
import { surfaceTextures, type SurfaceKind } from '../../../art/surface-textures.ts'
import type { CityThemeKit, SurfaceId } from '../../city-details/theme-kits/index.ts'

export interface Finish {
  kind: SurfaceKind
  /** The pack's planks run along U. Set where a module lays its timber along V. */
  turned?: boolean
}

/** Module materials by name (walls-gates-towers and modular-buildings). Anything else stays as it is. */
export const FINISHES: Readonly<Record<string, Finish>> = {
  'fort-masonry': { kind: 'ashlar' },
  'fort-timber': { kind: 'timber', turned: true },
  'fort-iron': { kind: 'forged' },
  'eb-building-ashlar': { kind: 'ashlar' },
  'eb-building-rubble': { kind: 'ashlar' },
  'eb-building-wood': { kind: 'timber' },
  'eb-building-metal': { kind: 'forged' },
}

/** The theme kit's surfaces: the yard, the forge, the market, buildable structures and the upper wards. */
export const KIT_FINISHES: Readonly<Partial<Record<SurfaceId, Finish>>> = {
  masonry: { kind: 'ashlar' },
  paver: { kind: 'flagstone' },
  timber: { kind: 'timber', turned: true },
  metal: { kind: 'forged' },
}

type Rgb = readonly [number, number, number]
type Maps = ReturnType<typeof surfaceTextures>

const KINDS: readonly SurfaceKind[] = ['flagstone', 'ashlar', 'timber', 'forged']
const linear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/** The average colour of sRGB bytes (RGBA), in linear light. A prime stride keeps off the pattern's own rows. */
export function meanColour(data: ArrayLike<number>): Rgb {
  const sum = [0, 0, 0]
  let n = 0
  for (let i = 0; i + 3 < data.length; i += 4 * 7, n++) for (let k = 0; k < 3; k++) sum[k] += linear[data[i + k]]
  return n ? [sum[0] / n, sum[1] / n, sum[2] / n] : [1, 1, 1]
}

/** What to multiply a picture averaging `from` by so that it averages `to`. */
export function tintBetween(from: Rgb, to: Rgb): Rgb {
  const at = (k: number): number => Math.min(4, to[k] / Math.max(0.002, from[k]))
  return [at(0), at(1), at(2)]
}

function bytesOf(map: THREE.Texture): ArrayLike<number> | null {
  const image = map.image as { data?: ArrayLike<number>; width: number; height: number; getContext?: HTMLCanvasElement['getContext'] } | null
  if (image?.data) return image.data
  return image?.getContext?.('2d')?.getImageData(0, 0, image.width, image.height).data ?? null
}

export class ArtSurfaces {
  private readonly sets = new Map<SurfaceKind, { maps: Maps; mean: Rgb }>()
  /** Timber's maps a quarter turn round. The picture itself is shared, so it is uploaded once. */
  private readonly turned = new Map<THREE.Texture, THREE.Texture>()
  private readonly dressed = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  /** what came out of `dress`: never dressed a second time */
  private readonly made = new WeakSet<THREE.Material>()

  /** Paints the pack, a surface at a time. Without a page (tests in node) nothing is painted and nothing changes. */
  async paint(seed: number, rest: () => Promise<void>): Promise<void> {
    if (typeof document === 'undefined') return
    for (const [i, kind] of KINDS.entries()) {
      await rest()
      const maps = surfaceTextures(kind, seed + i * 101)
      this.sets.set(kind, { maps, mean: meanColour(bytesOf(maps.map) ?? []) })
    }
  }

  /** Flagstones for the courtyard's own shader, tinted like the faction's paving. */
  paving(kit: CityThemeKit): { maps: Maps; tint: THREE.Color } | null {
    const set = this.sets.get('flagstone')
    return set ? { maps: set.maps, tint: this.dress(kit.material('paver'), { kind: 'flagstone' }).color } : null
  }

  /** The same material in the pack's surface; the original is not touched, for other cities share it. */
  dress(source: THREE.MeshStandardMaterial, finish: Finish): THREE.MeshStandardMaterial {
    const set = this.sets.get(finish.kind)
    if (!set || this.made.has(source)) return source
    let m = this.dressed.get(source)
    if (m) return m
    const face = (t: THREE.Texture): THREE.Texture => (finish.turned ? this.turn(t) : t)
    const bytes = source.map && bytesOf(source.map)
    m = source.clone()
    // (it keeps its name: the raid's gate looks up what the walls wear by it)
    this.made.add(m)
    m.map = face(set.maps.map)
    m.normalMap = face(set.maps.normalMap)
    m.normalScale.setScalar(1)
    m.roughnessMap = face(set.maps.roughnessMap)
    m.roughness = 1
    // the pack's roughness is grey: read as metalness it would turn stone to steel
    m.metalnessMap = m.aoMap = null
    m.metalness = finish.kind === 'forged' ? 0.72 : 0
    if (bytes) {
      const [r, g, b] = tintBetween(set.mean, meanColour(bytes))
      m.color.setRGB(source.color.r * r, source.color.g * g, source.color.b * b)
    }
    this.dressed.set(source, m)
    return m
  }

  /** A theme kit whose stone, paving, timber and metal come out of the pack. */
  kit(plain: CityThemeKit): CityThemeKit {
    const { faction, seed, variant, textureSize, preset } = plain
    return {
      faction, seed, variant, textureSize, preset,
      material: (surface, options) => {
        const m = plain.material(surface, options)
        const finish = KIT_FINISHES[surface]
        return finish ? this.dress(m, finish) : m
      },
      warm: (surfaces) => plain.warm(surfaces),
    }
  }

  /** Dresses everything under `root` whose material `FINISHES` names. Returns how many meshes changed. */
  apply(root: THREE.Object3D): number {
    let changed = 0
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const swap = (m: THREE.Material): THREE.Material => {
        const finish = FINISHES[m.name]
        return finish && m instanceof THREE.MeshStandardMaterial ? this.dress(m, finish) : m
      }
      const old = o.material as THREE.Material | THREE.Material[]
      const next = Array.isArray(old) ? old.map(swap) : swap(old)
      if (Array.isArray(next) ? next.some((m, i) => m !== (old as THREE.Material[])[i]) : next !== old) changed++
      o.material = next
    })
    return changed
  }

  private turn(t: THREE.Texture): THREE.Texture {
    let copy = this.turned.get(t)
    if (!copy) {
      copy = t.clone()
      copy.rotation = Math.PI / 2
      this.turned.set(t, copy)
    }
    return copy
  }

  dispose(): void {
    for (const m of this.dressed.values()) m.dispose()
    for (const t of this.turned.values()) t.dispose()
    for (const { maps } of this.sets.values()) for (const t of Object.values(maps)) t.dispose()
    this.dressed.clear()
    this.turned.clear()
    this.sets.clear()
  }
}
