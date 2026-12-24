// The hub in the game's own world, without the game: npm run dev, then
//   /src/bases/city-expansion/walkable-hub/lab/?faction=flame     (stone | tide | flame | gale)
// `window.lab` steps it by hand for pictures and checks. Not in the build.
import * as THREE from 'three'
import '../../../../game/atmosphere.ts'
import { SKIES, sunDirection } from '../../../../game/sky.ts'
import { buildWorld } from '../../../../game/world.ts'
import { FACTION_IDS } from '../../../core/index.ts'
import { createWalkableHub } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'flame'
const app = document.getElementById('app') as HTMLElement
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
app.append(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const sky = SKIES.gold
scene.background = new THREE.Color(0x8fb2d0)
scene.fog = new THREE.Fog(sky.fogColor, sky.fogNear, sky.fogFar)
renderer.toneMappingExposure = sky.exposure
const to = sunDirection(sky)
const sun = new THREE.DirectionalLight(sky.sunColor, sky.sunIntensity)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 220 })
scene.add(sun, sun.target, new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemiIntensity))
// a plain sky to be reflected (the game makes its own)
const pmrem = new THREE.PMREMGenerator(renderer)
const dome = new THREE.Scene()
dome.background = new THREE.Color(0x9fb8cc)
scene.environment = pmrem.fromScene(dome).texture
scene.environmentIntensity = sky.envIntensity

const world = buildWorld(scene)
const said: string[] = []
const hub = createWalkableHub({
  scene, camera, element: app, faction,
  onAction: (s, a) => said.push(`action ${s} ${a}`),
  onOpen: (s) => said.push(`open ${s}`),
  onClose: (s, by) => said.push(`close ${s} ${by}`),
  onJump: (k) => said.push(k),
  onStep: (s) => said.push(`step ${s.surface} ${s.pace}`),
  status: (s) => (s === 'marketplace' ? '1,250 gold' : null),
})

function size(): void {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

let time = 0
function step(dt: number): void {
  time += dt
  hub.update(dt)
  world.update(time, camera.position)
  const p = hub.walker
  sun.target.position.set(p.x, hub.site.floorY + p.base, p.z)
  sun.position.set(p.x + to[0] * 90, hub.site.floorY + p.base + to[1] * 90, p.z + to[2] * 90)
}
let auto = q.get('auto') !== '0'
let last = performance.now()
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (auto) {
    step(dt)
    renderer.render(scene, camera)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

Object.assign(window, {
  lab: {
    hub, said, camera, renderer, scene, THREE,
    auto: (on: boolean) => (auto = on),
    /** `seconds` of game time at 60 steps a second, then one picture */
    run(seconds: number) {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60)
      renderer.render(scene, camera)
      const w = hub.walker
      return { x: +w.x.toFixed(2), z: +w.z.toFixed(2), feet: +w.feet.toFixed(2), speed: +w.speed.toFixed(2), near: hub.near, open: hub.open }
    },
    draw: () => renderer.render(scene, camera),
  },
})
