// Puts the gate's timber and iron in the place of the blocks: the same meshes, so whatever moves, hides or breaks them still
// does. The surfaces are the building kit's shared ones, which the siege's keep has already loaded; they are never let go of here.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { surfaceMaterial } from '../../bases/city-details/modular-buildings/surfaces.ts'
import { LINK, linksOn } from './rules.ts'
import { doors, forge, gantry, link, winch, type Made } from './shapes.ts'

/** What is read of the siege's world (private there; the test says so if it changes). */
export interface World {
  doorMesh: THREE.Mesh | null
  match: { o: { defender: FactionId } }
  d: { tier: 'low' | 'medium' | 'high' }
  buildWalls(tone: object): void
  dispose(): void
}
/** And of the portcullis's looks (`PortcullisLooks`; the same goes). */
export interface Looks {
  group: THREE.Group
  shapes: THREE.BufferGeometry[]
  stage: number
  leaf: THREE.InstancedMesh
  frame: THREE.Mesh
  chains: THREE.InstancedMesh
  wheel: THREE.Mesh
  place(): void
  update(dt: number): void
  dispose(): void
}
export interface Dressed { dispose(): void }

/** `mesh` is drawn in wood from now on, and its iron goes where it goes. */
function clad(mesh: THREE.Mesh, made: Made, name: string): THREE.Mesh {
  mesh.geometry = made.wood
  mesh.material = surfaceMaterial('wood')
  const iron = new THREE.Mesh(made.metal, surfaceMaterial('metal'))
  iron.name = name
  iron.castShadow = mesh.castShadow
  iron.receiveShadow = mesh.receiveShadow
  mesh.add(iron)
  return iron
}

export function dressDoors(w: World, level: number): Dressed | null {
  const mesh = w.doorMesh
  if (!mesh) return null
  const { geometry, material } = mesh
  geometry.computeBoundingBox()
  const made = doors(w.match.o.defender, geometry.boundingBox!, level)
  const iron = clad(mesh, made, 'gate-timber-doors')
  return {
    dispose: () => {
      iron.removeFromParent()
      made.wood.dispose()
      made.metal.dispose()
      mesh.geometry = geometry
      mesh.material = material
    },
  }
}

/** The other feature's cloth, once it has taken the boards for flags. */
const WOVEN = 'siege-woven-gate'

export class Ironwork implements Dressed {
  readonly links: THREE.InstancedMesh
  private readonly own: THREE.BufferGeometry[] = []
  private readonly m = new THREE.Matrix4()
  private readonly turned = [new THREE.Matrix4(), new THREE.Matrix4().makeRotationY(Math.PI / 2)] as const

  constructor(private readonly of: Looks, faction: FactionId, level: number) {
    const metal = surfaceMaterial('metal')
    // the leaf, at each stage of its wear: changed in place, so that the next blow finds the right one
    const at = of.shapes.indexOf(of.leaf.geometry)
    for (let i = 0; i < of.shapes.length; i++) {
      const forged = forge(of.shapes[i], faction)
      of.shapes[i].dispose()
      of.shapes[i] = forged
    }
    of.leaf.geometry = of.shapes[Math.max(0, at)]
    of.leaf.material = metal

    const cloth = of.frame.children.some((c) => c.name === WOVEN)
    for (const [mesh, made, name] of [[of.frame, gantry(faction, level, !cloth), 'gate-timber-gantry'], [of.wheel, winch(faction, level), 'gate-timber-winch']] as const) {
      mesh.geometry.dispose()
      clad(mesh, made, name)
      this.own.push(made.metal)
    }

    // links for the four stretched boxes, which go on saying where the chains are and are drawn no more
    const g = link(faction)
    this.own.push(g)
    this.links = new THREE.InstancedMesh(g, metal, LINK.most)
    this.links.name = 'gate-timber-links'
    this.links.castShadow = of.chains.castShadow
    this.links.receiveShadow = of.chains.receiveShadow
    this.links.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.links.boundingSphere = of.chains.boundingSphere
    of.chains.count = 0
    of.group.add(this.links)
    this.hang()
  }

  /** Links up every chain from where it holds the leaf, so that they move with it. Allocates nothing. */
  hang(): void {
    const { chains } = this.of
    this.links.visible = chains.visible
    const a = chains.instanceMatrix.array
    let n = 0
    for (let c = 0; c * 16 < a.length; c++) {
      const count = linksOn(a[c * 16 + 5])
      for (let i = 0; i < count && n < LINK.most; i++) {
        const m = this.m.copy(this.turned[i & 1])
        m.elements[12] = a[c * 16 + 12]
        m.elements[13] = a[c * 16 + 13] + (i + 0.5) * LINK.pitch
        m.elements[14] = a[c * 16 + 14]
        this.links.setMatrixAt(n++, m)
      }
    }
    this.links.count = n
    this.links.instanceMatrix.needsUpdate = true
  }

  /** What the portcullis does not know of; it lets go of the rest itself. */
  dispose(): void {
    for (const g of this.own.splice(0)) g.dispose()
    this.links.dispose()
  }
}

/** Dresses every portcullis from now on, one that already hangs too, with its next frame. `whose`: the side whose gate it is, and
 *  how finely it is drawn. The function it returns dresses no more; what is dressed stays so until its siege ends. */
export function over(P: Looks, whose: () => readonly [FactionId, number]): () => void {
  const worn = new WeakMap<Looks, Ironwork | null>()
  const { place, update, dispose } = P
  let live = 0
  let on = true
  const dress = (of: Looks): void => {
    if (!on || worn.has(of)) return
    worn.set(of, null)
    try {
      worn.set(of, new Ironwork(of, ...whose()))
      live++
    } catch (e) {
      console.warn('siege-gate-timber: this portcullis stays as it was.', e)
    }
  }
  const mine: Pick<Looks, 'place' | 'update' | 'dispose'> = {
    // (it is placed once as it is made, and whenever it moves)
    place(this: Looks) {
      place.call(this)
      const had = worn.get(this)
      if (had) had.hang()
      else dress(this)
    },
    update(this: Looks, dt) {
      dress(this)
      update.call(this, dt)
      const w = worn.get(this)
      if (w && w.links.visible !== this.chains.visible) w.links.visible = this.chains.visible
    },
    dispose(this: Looks) {
      const w = worn.get(this)
      dispose.call(this)
      worn.delete(this)
      if (!w) return
      w.dispose()
      live--
      if (!on && !live) back()
    },
  }
  const back = (): void => {
    if (P.place === mine.place) P.place = place
    if (P.update === mine.update) P.update = update
    if (P.dispose === mine.dispose) P.dispose = dispose
  }
  Object.assign(P, mine)
  return () => {
    on = false
    if (!live) back()
  }
}
