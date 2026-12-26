// The pedestals in one walkable base: in the starter base's own group, so they are shown and hidden with it. They stand
// still: nothing of theirs runs in a frame, no light, three draw calls.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { grain } from '../faction-monuments/carving.ts'
import { solids } from './place.ts'
import type { Relic } from './rules.ts'
import { raise, type Skin } from './shapes.ts'

export type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'dispose' | 'onColliders'>

const SKINS: readonly Skin[] = ['hewn', 'metal', 'glow']

export class RelicYard {
  readonly group = new THREE.Group()
  private readonly world: World
  private readonly solids: readonly BaseCollider[] = solids()
  private readonly meshes = new Map<Skin, THREE.Mesh<THREE.BufferGeometry, THREE.Material>>()
  private readonly map = grain()
  private readonly ended: () => void
  private readonly undo: () => void
  private gone = false

  /** `ended`: told when the base itself goes. */
  constructor(world: World, won: readonly Relic[], ended: () => void = () => undefined) {
    this.world = world
    this.ended = ended
    const root = world.scene.children.find((o) => o.name === 'outpost')
    if (!root) throw new Error('no starter base here')
    const { map, group } = this
    const { shadows } = CITY_QUALITY[world.quality]
    const skins: Record<Skin, THREE.Material> = {
      hewn: new THREE.MeshStandardMaterial({ name: 'relic-hewn', vertexColors: true, map, bumpMap: map, bumpScale: 1.2, roughness: 0.78 }),
      metal: new THREE.MeshStandardMaterial({ name: 'relic-metal', vertexColors: true, map, roughness: 0.4, metalness: 0.75 }),
      glow: new THREE.MeshBasicMaterial({ name: 'relic-glow', vertexColors: true }),
    }
    group.name = 'siege-relics'
    for (const skin of SKINS) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), skins[skin])
      mesh.name = `siege-relics-${skin}`
      mesh.castShadow = shadows && skin !== 'glow'
      mesh.receiveShadow = skin !== 'glow'
      this.meshes.set(skin, mesh)
      group.add(mesh)
    }
    this.show(won)
    root.add(group)
    this.undo = this.stand()
  }

  /** Puts these relics up: as the base is built, and when one has been won since. */
  show(won: readonly Relic[]): void {
    if (this.gone) return
    const made = raise(this.world.plan.faction, won)
    for (const [skin, mesh] of this.meshes) {
      const g = made.get(skin)
      // (nothing glows before the first relic; its material is compiled with the others all the same)
      mesh.visible = !!g
      if (!g) continue
      mesh.geometry.dispose()
      mesh.geometry = g
    }
  }

  /** Solid in the starter base's yard alone. */
  private stand(): () => void {
    const { world } = this
    const { colliders, dispose } = world
    const solid: World['colliders'] = () => (this.gone || world.view !== 'outpost' ? colliders.call(world) : [...colliders.call(world), ...this.solids])
    const ends: World['dispose'] = () => {
      this.clear()
      this.ended()
      dispose.call(world)
    }
    Object.assign(world, { colliders: solid, dispose: ends })
    return () => {
      // (whoever wrapped them after this keeps them: ours only pass on from here)
      if (world.colliders === solid) world.colliders = colliders
      if (world.dispose === ends) world.dispose = dispose
    }
  }

  /** The base goes on without them, the ground free again. */
  dispose(): void {
    if (this.gone) return
    this.clear()
    this.world.onColliders?.()
  }

  private clear(): void {
    if (this.gone) return
    this.gone = true
    this.undo()
    this.group.removeFromParent()
    for (const { geometry, material } of this.meshes.values()) {
      geometry.dispose()
      material.dispose()
    }
    this.map.dispose()
  }
}
