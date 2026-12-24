// What a faction's props share: the atlas, one material, one clock and each mesh, built once when first asked for.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { ATLAS, giveAtlas, takeAtlas } from './atlas.ts'
import { buildPropGeometry, PROPS, type PropDetail, type PropKind } from './props.ts'
import { propDepthMaterial, propMaterial, type SwayUniforms } from './sway.ts'
import { resolveTheme, type ThemeConfig } from './theme.ts'

export interface LibraryOptions {
  /** the faction, or a whole theme */
  theme: FactionId | ThemeConfig
  /** used when `theme` is only a faction (1) */
  seed?: number
  /** edge of the painted sheet in pixels; 512 on phones, 1024 elsewhere unless told */
  textureSize?: number
}

export const onPhone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export class StreetPropLibrary {
  readonly theme: ThemeConfig
  readonly material: THREE.MeshStandardMaterial
  readonly depthMaterial: THREE.MeshDepthMaterial
  private readonly uniforms: SwayUniforms = { uTime: { value: 0 }, uWind: { value: 1 } }
  private readonly shapes = new Map<string, THREE.BufferGeometry>()
  private readonly size: number
  private gone = false

  constructor(opts: LibraryOptions) {
    this.theme = resolveTheme(opts.theme, opts.seed)
    this.size = opts.textureSize ?? (onPhone() ? ATLAS.phoneSize : ATLAS.size)
    this.material = propMaterial(takeAtlas(this.size), this.uniforms)
    this.depthMaterial = propDepthMaterial(this.uniforms)
  }

  geometry(kind: PropKind, variant = 0, detail: PropDetail = 'near'): THREE.BufferGeometry {
    const n = PROPS[kind].variants
    const v = ((variant % n) + n) % n
    const key = `${kind}:${v}:${detail}`
    let g = this.shapes.get(key)
    if (!g) {
      g = buildPropGeometry(kind, this.theme, v, detail)
      this.shapes.set(key, g)
    }
    return g
  }

  /** Move the hanging things to `time` (s, the game's clock); `wind` 1 is the usual breeze, 0 still air. */
  update(time: number, wind = 1): void {
    this.uniforms.uTime.value = time
    this.uniforms.uWind.value = wind
  }

  /** How brightly lanterns and coals glow (1.6 by day; more reads as night). */
  setGlow(k: number): void {
    this.material.emissiveIntensity = k
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const g of this.shapes.values()) g.dispose()
    this.shapes.clear()
    this.material.dispose()
    this.depthMaterial.dispose()
    giveAtlas(this.size)
  }
}

export interface SinglePropOptions extends Partial<LibraryOptions> {
  variant?: number
  detail?: PropDetail
  /** share a library's material and meshes; without one the prop owns its own */
  library?: StreetPropLibrary
}

export interface StreetProp {
  kind: PropKind
  /** stands on y = 0, facing +z */
  object: THREE.Mesh
  update(time: number, wind?: number): void
  dispose(): void
}

/** One prop on its own: a hero piece, a shop window, a cutscene. For a street use `StreetPropCluster`. */
export function createStreetProp(kind: PropKind, opts: SinglePropOptions): StreetProp {
  const lib = opts.library ?? new StreetPropLibrary({ ...opts, theme: opts.theme ?? 'stone' })
  const mesh = new THREE.Mesh(lib.geometry(kind, opts.variant, opts.detail), lib.material)
  mesh.name = `street-prop-${kind}`
  mesh.customDepthMaterial = lib.depthMaterial
  mesh.castShadow = mesh.receiveShadow = true
  return {
    kind,
    object: mesh,
    update: (time, wind) => lib.update(time, wind),
    dispose: () => {
      mesh.removeFromParent()
      if (!opts.library) lib.dispose()
    },
  }
}
