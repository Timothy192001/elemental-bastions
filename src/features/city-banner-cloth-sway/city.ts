// One walkable city's cloth: planned and painted while the city is built, hung in its two views, gone with it.
import * as THREE from 'three'
import { planFlora } from '../../bases/city-details/flora-foliage/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY, outpostLots } from '../../bases/integration/city-details/plan.ts'
import { clothGeometry, clothMaterials } from './cloth.ts'
import { DETAIL } from './looks.ts'
import { planCloth, type ViewId } from './places.ts'
import { weaveCloth } from './weave.ts'

type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'dispose'>

/** Paints the cloth; the answer hangs it and gives back what takes it all away. */
export async function prepareCloth(world: World, time: THREE.IUniform<number>): Promise<() => () => void> {
  const { plan, quality, scene } = world
  const maps = await weaveCloth(plan.faction, DETAIL[quality].picture)
  // (the trees grow in the Giant City only)
  const { trees, accents } = planFlora({ faction: plan.faction, seed: plan.seed }, plan.site, quality)
  return () => {
    const { cloth, shadow } = clothMaterials(maps, time)
    const { shadows } = CITY_QUALITY[quality]
    const meshes: THREE.Mesh[] = []
    for (const view of ['outpost', 'city'] as ViewId[]) {
      // (the city shows one view at a time, so one of the two is drawn)
      const parent = scene.children.find((o) => o.name === view)
      if (!parent) continue
      const hangs = planCloth(plan.layout, view, view === 'city' ? plan.lots : outpostLots(plan), view === 'city' ? [...trees, ...accents] : [])
      const mesh = new THREE.Mesh(clothGeometry(plan.faction, hangs, quality), cloth)
      mesh.name = `banner-cloth-${view}`
      mesh.customDepthMaterial = shadow
      mesh.castShadow = mesh.receiveShadow = shadows
      // (all round the city: some of it is always near the view)
      mesh.frustumCulled = false
      parent.add(mesh)
      meshes.push(mesh)
    }
    const { dispose } = world
    const off = (): void => {
      for (const m of meshes.splice(0)) {
        m.removeFromParent()
        m.geometry.dispose()
      }
      cloth.dispose()
      shadow.dispose()
      maps.dispose()
      if (world.dispose === close) delete (world as Partial<World>).dispose
    }
    // it goes with its city, whoever closes it
    const close = (): void => {
      off()
      dispose.call(world)
    }
    world.dispose = close
    return off
  }
}
