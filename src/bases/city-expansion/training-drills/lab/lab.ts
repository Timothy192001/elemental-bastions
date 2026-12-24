// Dev page: the real walkable city with the drills at the middle dummy. `?faction=flame`. `window.lab`.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createBaseHero } from '../../../hero/index.ts'
import { CityWorld } from '../../../integration/city-details/city.ts'
import { CITY_SEED } from '../../../integration/city-details/plan.ts'
import { BaseWalker, WalkerControls, WalkerPrompt, placeWalker } from '../../../walker/index.ts'
import { DRILL_ZONE, createTrainingDrills, withDrillPoint, yardSpots } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('flame' as FactionId)
const app = document.getElementById('app')!
const renderer = new THREE.WebGLRenderer({ canvas: app.querySelector('canvas')!, antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const world = new CityWorld({ faction, seed: CITY_SEED, quality: 'low', time: 'midday' })
const controls = new WalkerControls(app)

const hero = await createBaseHero(faction, null)
if (!hero) throw new Error('no hero')
await world.build(() => new Promise((go) => setTimeout(go)))
world.scene.add(hero.root)
const { layout } = world.plan
const spots = yardSpots(layout)!
const drills = createTrainingDrills({
  hero, faction, layout, camera, parent: app, groundAt: (x, z) => world.groundAt(x, z),
  onClose: (at) => {
    Object.assign(walker.state, at)
    walker.orbit.yaw = at.yaw
    controls.enable(true)
  },
})
const prompt = new WalkerPrompt(app, () => walker.tap())
const walker: BaseWalker = new BaseWalker({
  colliders: world.colliders(), points: withDrillPoint(world.plan.points, layout), spawn: layout.spawn, groundAt: world.groundAt,
  onPrompt: prompt.show,
  onInteract: (zone) => {
    if (zone === DRILL_ZONE && drills.open(walker.state)) {
      controls.enable(false)
      prompt.show(null)
    }
  },
})
world.onColliders = () => walker.setColliders(world.colliders())

const fit = (): void => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()

function step(dt: number): void {
  if (drills.isOpen) {
    drills.update(dt)
    const at = drills.place
    if (at) world.update(dt, { ...walker.state, ...at }, camera, renderer)
    return
  }
  walker.update(dt, controls.read(dt))
  if (drills.isOpen) return
  placeWalker(walker, hero!.root, camera)
  walker.locomotion(hero!.state)
  hero!.state.baseY = 0
  hero!.update(dt, 0)
  camera.updateMatrixWorld()
  world.update(dt, walker.state, camera, renderer)
}

const lab = {
  drills, spots, hero, walker, renderer,
  hold: false,
  /** Puts the hero at the door of the drills. */
  door(): void {
    const { x, z, yaw } = spots.door
    Object.assign(walker.state, { x, z, yaw })
    walker.orbit.yaw = yaw
    lab.run(0.5)
  },
  run(seconds: number, draw = true): void {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) step(1 / 60)
    if (draw) renderer.render(world.scene, camera)
  },
  /** Plays on by itself for so long, every press `off` seconds from its beat; `wrong`: the beats it gets wrong. */
  play(seconds: number, off = 0, wrong: readonly number[] = []): void {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
      const i = drills.info()
      if (i.showing !== 'drill') break
      if (i.next && i.next.at + off <= i.t + 1 / 120) {
        const { ask } = i.next
        const bad = wrong.includes(Object.values(i.counts).reduce((a, b) => a + b, 0))
        if (ask.kind === 'punch') bad ? drills.press({ kind: 'move', slot: 0 }) : drills.press({ kind: 'punch' })
        else if (ask.kind === 'move') drills.press({ kind: 'move', slot: (ask.slot + (bad ? 1 : 0)) % i.page.length })
        else drills.press({ kind: 'jump', dir: ask.kind === 'flip' && !bad ? ask.dir : 'front' })
      }
      step(1 / 60)
    }
    renderer.render(world.scene, camera)
  },
}
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (lab.hold || !(dt > 0)) return
  step(dt)
  renderer.render(world.scene, camera)
})
;(window as unknown as { lab: typeof lab }).lab = lab
