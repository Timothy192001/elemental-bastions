// Whose outfit is worn: each hero is met where they are posed (register.ts). What they put on later (the wardrobe's cape
// and shoulder plates) is found by looking again now and then.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { BodyParts } from '../../game/body-parts.ts'
import { EDGE_ATTRIBUTE, WearLayer, wearUniforms, type WearUniforms } from './layer.ts'
import { EDGED, HEM, WEAR, edges, hemOf, kindOf } from './rules.ts'

/** Seconds between two looks for something new on a body. */
export const LOOK = 0.5

/** What is needed of a `BaseHero`. */
export interface Figure {
  readonly root: THREE.Object3D
  readonly look: { readonly faction: FactionId }
  readonly captain: { readonly lod: { parts(): { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[] } }
}

type Corners = THREE.BufferAttribute | THREE.InterleavedBufferAttribute
type Piece = THREE.Mesh<THREE.BufferGeometry, THREE.Material>

const flat = (a: Corners): Float32Array => {
  const out = new Float32Array(a.count * 3)
  for (let i = 0; i < a.count; i++) {
    out[i * 3] = a.getX(i)
    out[i * 3 + 1] = a.getY(i)
    out[i * 3 + 2] = a.getZ(i)
  }
  return out
}

/** Gives shapes their edges. Heroes of a kind share their shapes, and all levels of detail share one's corners: each is
 *  worked out once. Everything is taken off again in the end. */
export class Edges {
  private readonly known = new WeakMap<Corners, THREE.BufferAttribute | null>()
  private readonly marked = new Set<THREE.BufferGeometry>()
  private readonly forget = (e: { target: THREE.BufferGeometry }): void => this.drop(e.target)

  /** `full`: the shape in its finest level, when `g` is a coarser one. */
  mark(g: THREE.BufferGeometry, full: THREE.BufferGeometry = g): void {
    const at = g.getAttribute('position')
    let edge = this.known.get(at)
    if (edge === undefined) {
      const from = full.getAttribute('position') === at ? full : g
      const normal = from.getAttribute('normal')
      edge = from.index && normal ? new THREE.BufferAttribute(edges(flat(at), flat(normal), from.index.array), 1) : null
      this.known.set(at, edge)
    }
    if (!edge) return
    if (g.getAttribute(EDGE_ATTRIBUTE) !== edge) g.setAttribute(EDGE_ATTRIBUTE, edge)
    if (this.marked.has(g)) return
    this.marked.add(g)
    g.addEventListener('dispose', this.forget)
  }

  private drop(g: THREE.BufferGeometry): void {
    g.removeEventListener('dispose', this.forget)
    this.marked.delete(g)
  }

  get size(): number {
    return this.marked.size
  }

  dispose(): void {
    for (const g of [...this.marked]) {
      this.drop(g)
      g.deleteAttribute(EDGE_ATTRIBUTE)
    }
  }
}

/** One hero's outfit with its layers. */
class Outfit {
  readonly uniforms: WearUniforms
  private readonly hero: Figure
  private readonly shapes: Edges
  private readonly layers = new Map<THREE.Material, WearLayer>()
  /** the finest level of each of the body's own meshes */
  private readonly full = new Map<THREE.Object3D, THREE.BufferGeometry>()
  private edged: Piece[] = []
  private wait = 0

  constructor(hero: Figure, shapes: Edges) {
    this.hero = hero
    this.shapes = shapes
    let hem = Infinity
    for (const { mesh, geo } of hero.captain.lod.parts()) {
      this.full.set(mesh, geo)
      const parts = geo.userData.parts as BodyParts | undefined
      const at = geo.getAttribute('position')
      if (parts && at) hem = Math.min(hem, hemOf(Float32Array.from({ length: at.count }, (_, i) => at.getY(i)), parts))
    }
    this.uniforms = wearUniforms(WEAR[hero.look.faction], hem < Infinity ? hem : HEM)
    this.look()
  }

  private look(): void {
    this.wait = LOOK
    this.edged = []
    this.hero.root.traverse((o) => {
      const m = o as Piece
      // (cloth, leather and metal all hang on the bones: what does not is no part of an outfit)
      if (!(m as unknown as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material)) return
      const kind = (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial ? kindOf(m.material.name) : null
      if (!kind) return
      if (EDGED.has(kind)) this.edged.push(m)
      const had = this.layers.get(m.material)
      if (had && !had.lost) return
      // (three.js finds a program it had for this key again, with the uniforms of whatever was compiled last)
      if (had) m.material.dispose()
      this.layers.set(m.material, new WearLayer(m.material, kind, this.uniforms))
    })
  }

  tick(dt: number): void {
    if ((this.wait -= dt) <= 0) this.look()
    // (the game goes from level to level, and the wardrobe swaps shapes: whatever is shown now needs its edges)
    for (const m of this.edged) this.shapes.mark(m.geometry, this.full.get(m))
  }

  get size(): number {
    return this.layers.size
  }

  off(): void {
    this.uniforms.uHgwOn.value = 0
    for (const l of this.layers.values()) l.off()
    this.layers.clear()
    this.edged = []
  }
}

export class Wearers<H extends Figure> {
  private readonly shapes = new Edges()
  private readonly heroes = new Map<H, Outfit>()
  /** an outfit that cannot be worn is left as it is */
  private readonly failed = new WeakSet<H>()

  /** A hero has just been posed. Never throws: this runs inside the city's own frame. */
  meet(hero: H, dt: number): void {
    if (this.failed.has(hero)) return
    try {
      let outfit = this.heroes.get(hero)
      if (!outfit) {
        // (one that stands in no scene is being measured or baked, not looked at)
        if (!hero.root.parent) return
        this.heroes.set(hero, (outfit = new Outfit(hero, this.shapes)))
      }
      outfit.tick(dt)
    } catch (e) {
      console.warn("The hero's gear could not be weathered:", e)
      this.failed.add(hero)
      this.leave(hero)
    }
  }

  leave(hero: H): void {
    this.heroes.get(hero)?.off()
    this.heroes.delete(hero)
  }

  dispose(): void {
    for (const hero of [...this.heroes.keys()]) this.leave(hero)
    this.shapes.dispose()
  }

  /** For pictures with and without it. */
  strength(k: number): void {
    for (const o of this.heroes.values()) o.uniforms.uHgwOn.value = k
  }

  /** For checks. */
  info(): { heroes: number; layers: number; shapes: number } {
    let layers = 0
    for (const o of this.heroes.values()) layers += o.size
    return { heroes: this.heroes.size, layers, shapes: this.shapes.size }
  }
}
