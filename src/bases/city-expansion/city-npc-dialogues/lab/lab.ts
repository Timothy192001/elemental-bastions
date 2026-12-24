// Dev page: the real walkable city with the callouts in it. `?faction=flame&siege=1`. `window.lab`.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createBaseHero } from '../../../hero/index.ts'
import { CityWorld } from '../../../integration/city-details/city.ts'
import { CITY_SEED } from '../../../integration/city-details/plan.ts'
import { BaseWalker, WalkerControls, WalkerPrompt, placeWalker } from '../../../walker/index.ts'
import { createStationCallouts, stationsFromLayout, type Callout, type CalloutPerson } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('stone' as FactionId)
const app = document.getElementById('app')!
const renderer = new THREE.WebGLRenderer({ canvas: app.querySelector('canvas')!, antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const world = new CityWorld({ faction, seed: CITY_SEED, quality: 'low', time: 'midday' } as ConstructorParameters<typeof CityWorld>[0])
const controls = new WalkerControls(app)
const log: Callout[] = []
const flags = { siegeSoon: q.has('siege'), busy: false }

const hero = await createBaseHero(faction, null)
await world.build(() => new Promise((go) => setTimeout(go)))
if (hero) world.scene.add(hero.root)
const { layout, points } = world.plan
const prompt = new WalkerPrompt(app, () => walker.tap())
const walker: BaseWalker = new BaseWalker({ colliders: world.colliders(), points, spawn: layout.spawn, groundAt: world.floor.body, onPrompt: prompt.show, onInteract: () => {} })
world.onColliders = () => walker.setColliders(world.colliders())
// (what the city would hand over itself once this is wired in)
const citizens = (): readonly CalloutPerson[] => (world as unknown as { active: { citizens: { citizens: readonly CalloutPerson[] } } }).active.citizens.citizens
const callouts = createStationCallouts({
  faction, stations: stationsFromLayout(layout), parent: app, groundAt: world.floor.body, people: citizens, seed: 1,
  onCallout: (c) => log.push(c),
})

const fit = (): void => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()

function step(dt: number): void {
  walker.update(dt, controls.read(dt))
  placeWalker(walker, hero?.root ?? new THREE.Group(), camera)
  if (hero) {
    walker.locomotion(hero.state)
    hero.state.baseY = 0
    hero.state.groundAt = world.floor.drawn
    hero.update(dt, 0)
  }
  camera.updateMatrixWorld()
  world.update(dt, walker.state, camera, renderer)
  callouts.update(dt, { x: walker.state.x, z: walker.state.z, ...flags }, camera)
}

const lab = {
  log, flags, callouts, stations: stationsFromLayout(layout),
  hold: false,
  /** Puts the hero somewhere, looking along `yaw`, and lets time pass; then draws once. */
  at(x: number, z: number, yaw: number, seconds = 0.6): void {
    Object.assign(walker.state, { x, z, yaw })
    walker.orbit.yaw = yaw
    lab.run(seconds)
  },
  run(seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 30) step(1 / 30)
    renderer.render(world.scene, camera)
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
