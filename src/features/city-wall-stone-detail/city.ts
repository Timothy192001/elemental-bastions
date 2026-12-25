// One walkable city's walls: dressed once it is built, and again when the raid brings its ramparts.
import type * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { dressWalls } from './dress.ts'
import { carveWall } from './masonry.ts'

type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'dispose'>

/** Pixels a side of the carved stone. */
export const SIZE = { low: 256, medium: 512, high: 512 } as const

/** Carves the stone; the answer dresses the walls with it and gives back what takes it off. */
export async function prepareWalls(world: World): Promise<() => () => void> {
  const tiles = await carveWall(world.plan.faction, SIZE[world.quality])
  return () => {
    const { scene, plan } = world
    const undo = new Map<THREE.Object3D, () => void>([[scene, dressWalls(scene, plan.faction, tiles)]])
    const added = ({ child }: { child: THREE.Object3D }): void => {
      if (child.name === 'city-defense') undo.set(child, dressWalls(child, plan.faction, tiles))
    }
    const removed = ({ child }: { child: THREE.Object3D }): void => {
      undo.get(child)?.()
      undo.delete(child)
    }
    scene.addEventListener('childadded', added)
    scene.addEventListener('childremoved', removed)
    const off = (): void => {
      scene.removeEventListener('childadded', added)
      scene.removeEventListener('childremoved', removed)
      for (const f of undo.values()) f()
      undo.clear()
      tiles.dispose()
      if (world.dispose === close) delete (world as Partial<World>).dispose
    }
    // the stone goes with its city, whoever closes it
    const { dispose } = world
    const close = (): void => {
      off()
      dispose.call(world)
    }
    world.dispose = close
    return off
  }
}
