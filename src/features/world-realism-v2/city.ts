// One walkable city: its surfaces, its light, and what is in its air. Made while the city is built, behind its loading
// page and before it compiles its shaders; gone with it.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { Contacts, Drift, Haze, type AirNow } from './air.ts'
import { Dresser } from './layer.ts'
import { aroundDraw, CityLight } from './light.ts'
import { BUDGET } from './looks.ts'
import { paintSurfaces } from './textures.ts'

export interface RealCity {
  step(dt: number): void
  /** the settings drawer's share of the particles, 0..1 */
  particles(share: number): void
  /** for checks */
  info(): { layers: number; objects: number; people: number }
  dispose(): void
}

const pause = (): Promise<void> => new Promise((go) => setTimeout(go, 0))

/** Paints the surfaces beside the city's own work; the answer dresses the city once it stands. */
export async function prepareCity(world: CityWorld): Promise<(gone: () => void) => RealCity> {
  const { pixels, fine } = BUDGET[world.quality]
  const surface = await paintSurfaces(pixels, pause)
  return (gone) => dressCity(world, surface, fine, gone)
}

function dressCity(world: CityWorld, surface: THREE.DataArrayTexture, fine: boolean, gone: () => void): RealCity {
  const { scene, plan, quality } = world
  const { faction, seed } = plan
  const budget = BUDGET[quality]
  const look = () => world['air'].look
  const light = CityLight.of(scene, faction, () => look().moon)
  const dresser = new Dresser(surface, fine, light?.shade)
  dresser.dress(scene)
  const haze = new Haze()
  const drift = new Drift(faction, budget.motes, seed, world['o'].calm ?? 0)
  const contacts = new Contacts(budget.people)
  scene.add(haze.mesh, drift.mesh, contacts.mesh)

  // ---- light and air, as each picture is drawn
  const sun = scene.getObjectByName('city-sun') as THREE.DirectionalLight | undefined
  const now: AirNow = { fog: new THREE.Color(), sun: new THREE.Color(), toSun: new THREE.Vector3(), day: 1 }
  const stop = aroundDraw(scene, (renderer) => {
    light?.wear(renderer)
    if (scene.fog) now.fog.copy(scene.fog.color)
    if (sun) {
      now.sun.copy(sun.color).multiplyScalar(sun.intensity)
      now.toSun.copy(sun.position).sub(sun.target.position)
    }
    now.day = 1 - look().moon
    haze.update(now)
    drift.update(now)
  }, () => light?.bare())

  // ---- the raid brings ramparts, guns and soldiers, and a yard of its own that was empty when it was added
  const ranks = new Map<THREE.Object3D, THREE.InstancedMesh[]>()
  const added = ({ child }: { child: THREE.Object3D }): void => {
    // whatever comes later (other features' banners, stalls and monuments, the player's buildings) comes before its first
    // picture; people of flesh and cloth have shaders of their own
    if (child.name !== 'city-defense') {
      if (!child.getObjectByProperty('isSkinnedMesh', true)) dresser.dress(child)
      return
    }
    const men: THREE.InstancedMesh[] = []
    child.traverse((o) => {
      // (the first of a garrison's meshes is its bodies, feet at their origin)
      if (o.name === 'wall-defense-garrison' && o.children[0] instanceof THREE.InstancedMesh) men.push(o.children[0])
    })
    ranks.set(child, men)
    dresser.dress(scene)
  }
  const removed = ({ child }: { child: THREE.Object3D }): void => void ranks.delete(child)
  const roots = [scene, ...scene.children.filter((o) => o.name === 'outpost' || o.name === 'city')]
  for (const r of roots) r.addEventListener('childadded', added)
  scene.addEventListener('childremoved', removed)

  const stand = (): void => {
    contacts.begin()
    for (const p of world.people()) contacts.add(p.x, world.floor.drawn(p.x, p.z), p.z, 0.46)
    for (const men of ranks.values()) for (const body of men) {
      const m = body.instanceMatrix.array
      for (let i = 0; i < body.count; i++) contacts.add(m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14], 0.44)
    }
    contacts.end()
  }

  let over = false
  let odd = false
  const off = (): void => {
    if (over) return
    over = true
    for (const r of roots) r.removeEventListener('childadded', added)
    scene.removeEventListener('childremoved', removed)
    ranks.clear()
    stop()
    haze.dispose()
    drift.dispose()
    contacts.dispose()
    dresser.dispose()
    if (world.dispose === close) delete (world as Partial<Pick<CityWorld, 'dispose'>>).dispose
    gone()
  }
  // it goes with its city, whoever closes that
  const { dispose } = world
  const close = (): void => {
    off()
    dispose.call(world)
  }
  world.dispose = close

  return {
    step(dt) {
      drift.step(dt, look().wind)
      // (they walk: every other frame is a few centimetres)
      if ((odd = !odd)) stand()
    },
    particles: (share) => drift.share(share),
    info: () => ({ layers: dresser.size, objects: 3, people: contacts.mesh.count }),
    dispose: off,
  }
}
