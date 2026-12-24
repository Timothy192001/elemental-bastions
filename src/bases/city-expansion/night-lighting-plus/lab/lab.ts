// Dev page (npm run dev, then /src/bases/city-expansion/night-lighting-plus/lab/): the real walkable city with the night
// lighting on it, wired as the README says. ?faction=stone|tide|flame|gale &q=low|medium|high &time=night &off (without
// it, to compare) &live (draws by itself, with buttons). Not in the build.
import * as THREE from 'three'
import type { CityAtmosphere, TimeOfDay } from '../../../city-details/lighting-atmosphere/index.ts'
import type { FactionId } from '../../../core/index.ts'
import { createBaseHero } from '../../../hero/index.ts'
import { CityWorld } from '../../../integration/city-details/city.ts'
import { CITY_QUALITY, type CityQuality } from '../../../integration/city-details/plan.ts'
import { createNightLighting, type NightLighting } from '../index.ts'

const params = new URLSearchParams(location.search)
const quality = (params.get('q') ?? 'medium') as CityQuality
const faction = (params.get('faction') ?? 'stone') as FactionId
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = CITY_QUALITY[quality].shadows
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.info.autoReset = false
renderer.setPixelRatio(params.has('live') ? Math.min(devicePixelRatio, 1.5) : 1)
document.body.append(renderer.domElement)
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const fit = (): void => {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()

const world = new CityWorld({ faction, seed: 1, quality, time: (params.get('time') ?? 'night') as TimeOfDay, night: false })
const player = { x: 0, y: 0, z: 17, radius: 0.35 }
let hero: Awaited<ReturnType<typeof createBaseHero>> = null
let night: NightLighting | null = null

const step = (dt: number): void => {
  if (hero) {
    hero.root.position.set(player.x, player.y, player.z)
    hero.update(dt, 0)
  }
  camera.updateMatrixWorld()
  world.update(Math.min(0.05, dt), player, camera, renderer)
  night?.update(dt, { camera, player, people: [player, ...world.people().filter((p) => p.kind === 'citizen')] })
}
const draw = (): void => {
  renderer.info.reset()
  renderer.render(world.scene, camera)
}

const ready = (async () => {
  await world.build(() => new Promise((go) => setTimeout(go, 0)))
  hero = await createBaseHero(faction)
  if (hero) world.scene.add(hero.root)
  player.y = world.plan.heightAt(player.x, player.z)
  if (!params.has('off')) {
    const { air } = world as unknown as { air: CityAtmosphere }
    night = createNightLighting({ air, quality, groundAt: world.plan.heightAt })
    const edged: THREE.Object3D[] = []
    world.scene.traverse((o) => {
      if (o.name === 'living-citizens' || o.name === 'street-props' || o.name.startsWith('eb-guardian')) edged.push(o)
    })
    for (const o of edged) night.rim(o)
    if (hero) night.rim(hero.root)
  }
})()

const lab = {
  programs: () => (renderer.info.programs ?? []).map((p) => (p as unknown as { name: string }).name),
  ready,
  world,
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
  },
  stand(x: number, z: number, yaw = 0) {
    Object.assign(player, { x, z, y: world.plan.heightAt(x, z) })
    if (hero) hero.root.rotation.y = yaw
  },
  time: (t: TimeOfDay) => world.setTime(t, 0),
  run(seconds: number, dt = 1 / 30) {
    for (let t = 0; t < seconds; t += dt) step(dt)
    draw()
  },
  info: () => ({ hero: !!hero, night: night?.info() ?? null, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length ?? 0, points: world.plan.points.map((p) => [p.label, p.x, p.z]), fires: world.plan.places.fires.map((f) => [f.id, +f.x.toFixed(1), +f.z.toFixed(1)]) }),
  dispose() {
    night?.dispose()
    world.dispose()
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
lab.view([0, 3, 24], [0, 1.4, 10])

if (params.has('live')) {
  const bar = document.getElementById('bar')!
  for (const t of ['goldenHour', 'twilight', 'night'] as const) {
    const b = document.createElement('button')
    b.textContent = t
    b.onclick = () => world.setTime(t, 4)
    bar.append(b)
  }
  void ready.then(() => {
    let last = performance.now()
    let turn = 0
    renderer.setAnimationLoop((now) => {
      const dt = (now - last) / 1000
      last = now
      turn += Math.min(0.05, dt) * 0.12
      lab.stand(Math.sin(turn) * 5, 10 + Math.cos(turn) * 7, turn + Math.PI / 2)
      lab.view([player.x - Math.cos(turn) * 5.5, player.y + 2.6, player.z + Math.sin(turn) * 5.5], [player.x, player.y + 1.4, player.z])
      step(dt)
      draw()
    })
  })
}
