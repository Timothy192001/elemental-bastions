// One hero's cloth: the layer on their materials, and what swings loose on their bones.
//
// The swinging is `RobeMotion` (src/bases/city-expansion/robe-secondary-physics): spring chains for the coat's panels,
// hem, sash, hood and hair that are kept out of the legs. It takes the place of the lighter `SecondaryRig` on this body,
// so nothing swings twice. `sleeves.ts` adds sleeves, cuffs and a cloak's own bones.
import * as THREE from 'three'
import { BREEZE, type SecondaryRig } from '../../character/secondary-motion/index.ts'
import { RobeMotion, WindRampartField } from '../../bases/city-expansion/robe-secondary-physics/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { SHAPE, isWoven, unweave, weaveInto, type ClothUniforms } from './cloth-shader.ts'
import { shapeOf, shapeOnto } from './cloth-shape.ts'
import { Sleeves } from './sleeves.ts'
import { THREAD, clothOf } from './rules.ts'

/** What is needed of a `Captain`. */
export interface Figure {
  readonly root: THREE.Object3D
  readonly lod: { readonly level: number; parts(): { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[] }
}

/** The wind the game itself has for this body, gusts and blows included, in the shape `RobeMotion` asks for. */
export class GivenWind extends WindRampartField {
  x = 0
  z = 0

  override update(): void {}

  override sample(_x: number, _y: number, _z: number, _place: number, out: { [n: number]: number }, at = 0): void {
    const k = this.reduceMotion ? 0.4 : 1
    out[at] = this.x * k
    out[at + 1] = 0
    out[at + 2] = this.z * k
  }
}

/** Every shape that carries the attribute now, and for how many heroes. */
const shapes = new Map<THREE.BufferGeometry, number>()

export class HeroRobe {
  readonly figure: Figure
  readonly faction: FactionId
  readonly wind = new GivenWind()
  /** seconds since it was last moved */
  idle = 0
  private rig: SecondaryRig | null = null
  private motion: RobeMotion | null = null
  private sleeves: Sleeves | null = null
  private readonly u: ClothUniforms
  private readonly mats = new Set<THREE.Material>()
  private readonly shaped = new Set<THREE.BufferGeometry>()
  private level = -1
  private look = 0
  private dressed = false

  constructor(figure: Figure, faction: FactionId) {
    this.figure = figure
    this.faction = faction
    const [r, g, b] = THREAD[faction]
    this.u = { ebcfWeave: { value: null }, ebcfThread: { value: new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace) } }
  }

  /** Threads, folds and stitches from now on. */
  dress(weave: THREE.Texture): void {
    this.dressed = true
    this.u.ebcfWeave.value = weave
    // (worked out from the whole shape: a coarser level knows only some of its corners)
    for (const { mesh, geo } of this.figure.lod.parts()) if (isCloth(mesh)) shapeOf(geo, mesh.skeleton.bones.map((x) => x.name))
    this.refresh()
  }

  /** Clothes come later (a cloak, another outfit), levels of detail change, and other layers put a material back. */
  private refresh(): void {
    this.figure.root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh || Array.isArray(mesh.material)) return
      const kind = clothOf(mesh.material.name)
      if (!kind) return
      if (!isWoven(mesh.material)) weaveInto(mesh.material, kind, this.u)
      this.mats.add(mesh.material)
      if (kind === 'trim') return
      shapeOnto(mesh)
      const g = mesh.geometry
      if (g.attributes[SHAPE] && !this.shaped.has(g)) {
        this.shaped.add(g)
        shapes.set(g, (shapes.get(g) ?? 0) + 1)
      }
    })
  }

  /** In place of `rig.update`, at the moment the body has just been posed. */
  move(rig: SecondaryRig, dt: number, wind: { readonly x: number; readonly z: number }): void {
    if (rig !== this.rig) this.hang(rig)
    this.idle = 0
    this.wind.x = wind.x
    this.wind.z = wind.z
    const { level } = this.figure.lod
    if (this.motion) this.motion.update(dt, level)
    else rig.update(dt, wind)
    this.sleeves?.update(dt, wind)
    if (this.dressed && ((this.look -= dt) <= 0 || level !== this.level)) {
      this.look = 0.5
      this.level = level
      this.refresh()
    }
  }

  private hang(rig: SecondaryRig): void {
    this.rest()
    this.rig = rig
    const { root } = this.figure
    this.motion = RobeMotion.find(root, { faction: this.faction, wind: this.wind, instead: rig })
    let skeleton: THREE.Skeleton | null = null
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isSkinnedMesh && m.skeleton.bones.length > (skeleton?.bones.length ?? 0)) skeleton = m.skeleton
    })
    this.sleeves = skeleton && Sleeves.find(skeleton, BREEZE[this.faction].weight)
  }

  /** Every bone back in the pose it was given; the game's own layer goes on from there. */
  rest(): void {
    this.motion?.reset()
    this.sleeves?.reset()
    this.motion = this.sleeves = this.rig = null
  }

  /** As it was before this feature met it. */
  undress(): void {
    this.rest()
    for (const m of this.mats) unweave(m)
    this.mats.clear()
    for (const g of this.shaped) {
      const n = (shapes.get(g) ?? 1) - 1
      if (n > 0) shapes.set(g, n)
      else {
        shapes.delete(g)
        g.deleteAttribute(SHAPE)
      }
    }
    this.shaped.clear()
    this.dressed = false
  }

  info(): { faction: FactionId; bones: number; materials: string[]; swings: { name: string; off: number }[]; sleeves: { name: string; out: number; side: number }[] } {
    return {
      faction: this.faction,
      bones: (this.motion?.count ?? 0) + (this.sleeves?.count ?? 0),
      materials: [...this.mats].filter(isWoven).map((m) => m.name),
      swings: this.motion?.swings ?? [],
      sleeves: this.sleeves?.swings ?? [],
    }
  }
}

const isCloth = (m: THREE.SkinnedMesh): boolean => {
  const kind = Array.isArray(m.material) ? null : clothOf(m.material.name)
  return kind !== null && kind !== 'trim'
}
