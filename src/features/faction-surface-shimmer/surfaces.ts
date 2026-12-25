// Lays the lines of glsl.ts over materials that stand in a scene already. Nothing is added to the scene: a material keeps
// its pictures and whatever shader others gave it, and all of them read one set of uniforms.
import * as THREE from 'three'
import { shimmerShader } from './glsl.ts'
import type { SurfaceKind } from './looks.ts'

export interface ShimmerUniforms {
  fsTime: THREE.IUniform<number>
  /** the horizon's colour: what a flat surface mirrors */
  fsSky: THREE.IUniform<THREE.Color>
  /** how much light and heat swell, 0..1 */
  fsSwell: THREE.IUniform<number>
  /** where an arena's paving is dusty: x, z, radius, 1 for everywhere */
  fsHome: THREE.IUniform<THREE.Vector4>
  /** the fountain's basins: how far out the water falls in (which tells them apart), and their rim (m) */
  fsRims: THREE.IUniform<THREE.Vector2[]>
}

export const shimmerUniforms = (swell: number): ShimmerUniforms => ({
  fsTime: { value: 0 },
  fsSky: { value: new THREE.Color(0.6, 0.66, 0.72) },
  fsSwell: { value: swell },
  fsHome: { value: new THREE.Vector4(0, 0, 1, 1) },
  fsRims: { value: Array.from({ length: 4 }, () => new THREE.Vector2(-9, 1)) },
})

type Kind = (mesh: THREE.Mesh) => SurfaceKind | null

export class Surfaces {
  /** what was changed, for checks */
  readonly dressed = new Map<THREE.Material, SurfaceKind>()
  readonly uniforms: ShimmerUniforms
  private readonly kind: Kind
  private readonly lite: boolean
  private readonly undo = new Map<THREE.Material, () => void>()
  private readonly edged = new Set<THREE.BufferGeometry>()
  private rims = 0

  constructor(kind: Kind, uniforms: ShimmerUniforms, lite: boolean) {
    this.kind = kind
    this.uniforms = uniforms
    this.lite = lite
  }

  dress(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return
      const kind = this.dressed.get(o.material) ?? this.kind(o)
      if (!kind) return
      if (kind === 'pool') this.basins(o.geometry)
      if ((kind === 'channel' || kind === 'rill') && o.geometry instanceof THREE.RingGeometry) this.edge(o.geometry)
      if (!this.dressed.has(o.material)) this.change(o.material, kind)
    })
  }

  private change(m: THREE.Material, kind: SurfaceKind): void {
    const { uniforms, lite } = this
    const { onBeforeCompile: before, customProgramCacheKey: key } = m
    const own = [Object.hasOwn(m, 'onBeforeCompile'), Object.hasOwn(m, 'customProgramCacheKey')]
    const id = `${key.call(m)}|surface-shimmer-${kind}${lite ? '-lite' : ''}`
    const compile: THREE.Material['onBeforeCompile'] = (s, renderer) => {
      before.call(m, s, renderer)
      Object.assign(s.uniforms, uniforms)
      shimmerShader(s, kind, lite)
    }
    const name = (): string => id
    m.onBeforeCompile = compile
    m.customProgramCacheKey = name
    m.needsUpdate = true
    this.dressed.set(m, kind)
    this.undo.set(m, () => {
      // (somebody may have built on it since: then it stays as it is)
      if (m.onBeforeCompile !== compile || m.customProgramCacheKey !== name) return
      m.onBeforeCompile = before
      m.customProgramCacheKey = key
      if (!own[0]) delete (m as Partial<THREE.Material>).onBeforeCompile
      if (!own[1]) delete (m as Partial<THREE.Material>).customProgramCacheKey
      m.needsUpdate = true
    })
  }

  /** A flat ring's corners learn how far they are from its inner side, and how wide it is (m). */
  private edge(g: THREE.RingGeometry): void {
    if (this.edged.has(g)) return
    const { position } = g.attributes
    const { innerRadius, outerRadius } = g.parameters
    const middle = (innerRadius + outerRadius) / 2
    const at = new Float32Array(position.count * 2)
    // (one of them is squeezed along z: which side a corner is on is told by its place in the list, inner ones first)
    const flat = g.parameters.phiSegments === 1
    for (let i = 0; i < position.count; i++) {
      const outer = flat ? i >= position.count / 2 : Math.hypot(position.getX(i), position.getZ(i)) > middle
      at[i * 2] = outer ? outerRadius - innerRadius : 0
      at[i * 2 + 1] = outerRadius - innerRadius
    }
    g.setAttribute('fsEdge', new THREE.BufferAttribute(at, 2))
    this.edged.add(g)
  }

  /** The rims of the basins in a water geometry: its `aFlow` is x and z from the middle, and where water falls in. */
  private basins(g: THREE.BufferGeometry): void {
    const flow = g.getAttribute('aFlow')
    if (!flow || this.edged.has(g)) return
    this.edged.add(g)
    const { value: rims } = this.uniforms.fsRims
    for (let i = 0; i < flow.count; i++) {
      const fall = flow.getZ(i)
      const r = Math.hypot(flow.getX(i), flow.getY(i))
      const known = rims.slice(0, this.rims).find((v) => Math.abs(v.x - fall) < 0.02)
      if (known) known.y = Math.max(known.y, r)
      else if (this.rims < rims.length) rims[this.rims++].set(fall, r)
    }
  }

  /** What stood in `root` is gone, or about to be freed. */
  forget(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return
      this.dressed.delete(o.material)
      this.undo.delete(o.material)
    })
  }

  dispose(): void {
    for (const off of this.undo.values()) off()
    for (const g of this.edged) if (g.hasAttribute('fsEdge')) g.deleteAttribute('fsEdge')
    this.undo.clear()
    this.edged.clear()
    this.dressed.clear()
  }
}
