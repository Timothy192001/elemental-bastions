import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Shot } from '../../bases/city-expansion/wall-defense/siegeShots.ts'
import { carve, type Tiles } from './tiles.ts'
import { dressDistrict } from './materials.ts'
import { Glow } from './glow.ts'

const empty: readonly Shot[] = []
const light = {
  flame: { rim: 0xff993f, sun: 0.96, fill: 1.14, haze: 1.09 },
  tide: { rim: 0x96eaff, sun: 1.06, fill: 0.91, haze: 1.13 },
  stone: { rim: 0xffc477, sun: 1.02, fill: 0.87, haze: 1.08 },
  gale: { rim: 0xffedbe, sun: 0.88, fill: 0.94, haze: 1.35 },
}

type Off = () => void
type World = Pick<CityWorld, 'scene' | 'plan' | 'quality'>

// Only this instance is wrapped. Resolve inherited callbacks at draw time:
// other features start and stop observing the prototype throughout a visit.
function listen(scene: THREE.Scene, draw: (camera: THREE.Camera) => void, restore: Off) {
  const proto = THREE.Scene.prototype
  const prior = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
  const post = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
  let live = true
  const before: THREE.Scene['onBeforeRender'] = (r, s, c, g, m, group) => {
    const parent = prior ?? proto.onBeforeRender
    parent.call(scene, r, s, c, g, m, group)
    if (live) draw(c)
  }
  const after: THREE.Scene['onAfterRender'] = (r, s, c, g, m, group) => {
    if (live) restore()
    const parent = post ?? proto.onAfterRender
    parent.call(scene, r, s, c, g, m, group)
  }
  scene.onBeforeRender = before
  scene.onAfterRender = after
  return () => {
    live = false
    if (scene.onBeforeRender === before) {
      if (prior) scene.onBeforeRender = prior
      else delete (scene as Partial<THREE.Scene>).onBeforeRender
    }
    if (scene.onAfterRender === after) {
      if (post) scene.onAfterRender = post
      else delete (scene as Partial<THREE.Scene>).onAfterRender
    }
  }
}

export async function prepareCity(world: World) {
  const path = await carve(world.plan.faction, false)
  const yard = await carve(world.plan.faction, true)
  return (raid: () => CityDefense | null) => dressCity(world, raid, path, yard)
}

function dressCity(world: World, raid: () => CityDefense | null, path: Tiles, yard: Tiles): Off {
  const { scene, plan, quality } = world
  const f = plan.faction, look = light[f]
  const glow = new Glow(f, plan.places.fires, quality === 'low')
  const original = dressDistrict(scene, f, path, yard)
  const districts = new Map<THREE.Object3D, Off>()
  let defense: THREE.Object3D | undefined
  let shots: readonly Shot[] | undefined
  const added = ({ child }: { child: THREE.Object3D }) => {
    if (child.name === 'city-defense') {
      defense = child
      // The defend district is added empty and populated just before the raid.
      const camp = scene.getObjectByName('defend')
      if (camp && !districts.has(camp)) districts.set(camp, dressDistrict(camp, f, path, yard))
    } else if (child.name !== 'faction-monument-' + f &&
      !child.children.some(o => o instanceof THREE.Mesh && o.material.name === 'city-field')) return
    districts.set(child, dressDistrict(child, f, path, yard))
  }
  const removed = ({ child }: { child: THREE.Object3D }) => {
    if (child === defense) defense = shots = undefined
    districts.get(child)?.()
    districts.delete(child)
    // Three reuses its childremoved event. Removing a second object in
    // this handler clears the first event's child for the next listener.
    // During scene.clear wait for our mesh itself to be detached.
    if (child === glow.mesh) dispose()
  }
  scene.add(glow.mesh)
  scene.addEventListener('childadded', added)
  scene.addEventListener('childremoved', removed)

  const air = scene.getObjectByName('city-atmosphere')
  const rim = air?.getObjectByName('city-rim') as THREE.DirectionalLight
  const hemi = air?.getObjectByName('city-sky') as THREE.HemisphereLight
  const sun = air?.getObjectByName('city-sun') as THREE.DirectionalLight
  const fog = scene.fog
  const lamps = air?.children.filter((o): o is THREE.PointLight =>
    o instanceof THREE.PointLight && o.name.startsWith('city-fire-light-')) ?? []
  const dome = scene.children.find(o => o.name === 'city-sky')?.children.find(o =>
    o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined
  const sky = dome?.material.uniforms.uMid?.value as THREE.Vector3 | undefined
  const accent = new THREE.Color(look.rim)
  const was = {
    rim: 0, sun: 0, fill: 0, density: 0, color: new THREE.Color(), mid: new THREE.Vector3(),
    intensity: 0, fire: new THREE.Color(), position: new THREE.Vector3(),
  }
  let borrowed: THREE.PointLight | undefined
  let worn = false
  function restore() {
    if (!worn) return
    worn = false
    rim.intensity = was.rim
    rim.color.copy(was.color)
    sun.intensity = was.sun
    hemi.intensity = was.fill
    if (fog instanceof THREE.FogExp2) fog.density = was.density
    sky?.copy(was.mid)
    if (borrowed) {
      borrowed.position.copy(was.position)
      borrowed.updateMatrixWorld(true)
      borrowed.color.copy(was.fire)
      borrowed.intensity = was.intensity
      borrowed = undefined
    }
  }

  function draw(camera: THREE.Camera) {
    restore()
    if (defense && !shots) {
      const current = raid()
      if (current?.group === defense) shots = current.walls.shots.flying
    }
    glow.draw(shots ?? empty, camera.position)
    if (!sun || !rim || !hemi) return
    worn = true
    was.rim = rim.intensity
    was.color.copy(rim.color)
    was.sun = sun.intensity
    glow.lampLevel.value = 1.15 - 0.67 * THREE.MathUtils.smoothstep(was.sun, 1, 5.6)
    was.fill = hemi.intensity
    rim.color.lerp(accent, defense ? 0.66 : 0.44)
    rim.intensity *= defense ? 1.72 : f === 'tide' ? 1.54 : 1.28
    sun.intensity *= look.sun
    hemi.intensity *= look.fill
    if (fog instanceof THREE.FogExp2) {
      was.density = fog.density
      fog.density *= defense ? 0.84 : look.haze
    }
    if (sky) {
      was.mid.copy(sky)
      if (defense) sky.multiplyScalar(0.86)
    }
    // Lend the weakest non-shadow slot to the strongest nearby muzzle.
    // Scene matrices have already been updated when Three calls us.
    if (glow.flash > 0) {
      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i]
        if (!lamp.castShadow && (!borrowed || lamp.intensity < borrowed.intensity)) borrowed = lamp
      }
      if (borrowed) {
        was.position.copy(borrowed.position)
        was.fire.copy(borrowed.color)
        was.intensity = borrowed.intensity
        borrowed.position.copy(glow.muzzle)
        borrowed.updateMatrixWorld(true)
        borrowed.color.copy(glow.fire)
        borrowed.intensity = 145 * glow.flash * glow.flash
      }
    }
  }

  const stop = listen(scene, draw, restore)
  let gone = false
  function dispose() {
    if (gone) return
    gone = true
    scene.removeEventListener('childadded', added)
    scene.removeEventListener('childremoved', removed)
    stop()
    restore()
    for (const undo of districts.values()) undo()
    districts.clear()
    original()
    glow.dispose()
    for (const t of [...Object.values(path), ...Object.values(yard)]) t.dispose()
  }
  return dispose
}
