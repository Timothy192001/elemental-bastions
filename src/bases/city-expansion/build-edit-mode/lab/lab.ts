// Dev page (npm run dev, then /src/bases/city-expansion/build-edit-mode/lab/?faction=flame&time=night): the real walkable
// city with the edit mode in it, wired as the README says. Not in the build. `window.lab`.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { CityWorld } from '../../../integration/city-details/city.ts'
import { CITY_QUALITY, CITY_SEED, type CityQuality } from '../../../integration/city-details/plan.ts'
import { BaseWalker, WalkerControls, placeWalker } from '../../../walker/index.ts'
import { adoptCity, createBuildEditMode } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('stone' as FactionId)
const quality = (q.get('quality') ?? 'low') as CityQuality
const time = (q.get('time') ?? 'midday') as ConstructorParameters<typeof CityWorld>[0]['time']
const app = document.getElementById('app')!
const button = document.getElementById('build') as HTMLButtonElement
const renderer = new THREE.WebGLRenderer({ canvas: app.querySelector('canvas')!, antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = CITY_QUALITY[quality].shadows
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const errors: string[] = []

const world = new CityWorld({ faction, seed: CITY_SEED, quality, time })
const adopted = adoptCity(world.plan)
await world.build(() => new Promise((go) => setTimeout(go)))
const controls = new WalkerControls(app)
const { spawn } = world.plan.layout
const hero = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1), new THREE.MeshStandardMaterial({ color: 0xd8c9a0 }))
hero.geometry.translate(0, 0.9, 0)
world.scene.add(hero)
const solids = (): ReturnType<CityWorld['colliders']> => [...world.colliders(), ...edit.colliders()]
const edit = createBuildEditMode({
  faction, seed: CITY_SEED, scene: world.scene, camera, root: app, city: adopted, solids: world.colliders(), groundAt: world.groundAt,
  hero: () => walker.state,
  quality: { shadows: CITY_QUALITY[quality].shadows, low: quality === 'low', ranges: CITY_QUALITY[quality].ranges },
  night: () => (time === 'night' ? 1 : 0),
  onClose: () => {
    walker.setColliders(solids())
    controls.enable(true)
  },
})
const walker = new BaseWalker({ colliders: solids(), points: world.plan.points, spawn, groundAt: world.groundAt, onInteract: () => {} })
world.onColliders = () => walker.setColliders(solids())
const build = (): void => {
  controls.enable(false)
  edit.open()
}
button.hidden = false
button.addEventListener('click', build)

const fit = (): void => {
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()

function step(dt: number): void {
  if (!edit.active) {
    walker.update(dt, controls.read(dt))
    placeWalker(walker, hero, camera)
    camera.updateMatrixWorld()
  }
  edit.update(dt)
  world.update(dt, walker.state, camera, renderer)
}

const lab = {
  edit, world, walker, camera, adopted, errors, build, solids,
  /** The page draws nothing by itself while this is on. */
  hold: q.has('hold'),
  run(seconds: number, draw = true): void {
    for (let t = 0; t < seconds; t += 1 / 30) step(1 / 30)
    if (draw) renderer.render(world.scene, camera)
  },
  info: () => ({ ...renderer.info.render, ...renderer.info.memory, programs: renderer.info.programs?.length }),
  /** Where a place on the ground is on the page. */
  page(x: number, z: number, y = 0): [number, number] {
    const v = new THREE.Vector3(x, y, z).project(camera)
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]
  },
}
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (lab.hold) return
  step(dt)
  renderer.render(world.scene, camera)
})
;(window as unknown as { lab: typeof lab }).lab = lab
