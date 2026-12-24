// The photo mode in the game's own world, without the game: npm run dev, then
//   /src/bases/city-expansion/base-photo-tour/lab/?faction=flame     (stone | tide | flame | gale; &gate=shut)
// `window.lab` steps it by hand for pictures and checks (check.cjs). Not in the build.
import * as THREE from 'three'
import '../../../../game/atmosphere.ts'
import { SKIES, sunDirection } from '../../../../game/sky.ts'
import { buildWorld } from '../../../../game/world.ts'
import { FACTION_IDS } from '../../../core/index.ts'
import { createPhotoTour, makeShot, matchCityTourSite, planTour } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'flame'
const canvas = document.getElementById('view') as HTMLCanvasElement
// (nothing kept after a frame, as in the game: that is what a snapshot has to cope with)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const sky = SKIES.gold
scene.background = new THREE.Color(0x8fb2d0)
scene.fog = new THREE.Fog(sky.fogColor, sky.fogNear, sky.fogFar)
renderer.toneMappingExposure = sky.exposure
const to = sunDirection(sky)
const site = matchCityTourSite(faction, { gate: q.get('gate') === 'shut' ? 'shut' : 'open' })
const sun = new THREE.DirectionalLight(sky.sunColor, sky.sunIntensity)
sun.position.set(site.center.x + to[0] * 120, site.floorY + to[1] * 120, site.center.z + to[2] * 120)
sun.target.position.set(site.center.x, site.floorY, site.center.z)
if (q.get('shadows') !== '0') {
  renderer.shadowMap.enabled = true
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.08
  Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 300 })
}
scene.add(sun, sun.target, new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemiIntensity))
// a plain sky to be reflected (the game makes its own)
const dome = new THREE.Scene()
dome.background = new THREE.Color(0x9fb8cc)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(dome).texture
scene.environmentIntensity = sky.envIntensity
const world = buildWorld(scene)

// a stand-in hero on the plaza, seen from behind
const { yaw } = site.gate
const hero = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1), new THREE.MeshStandardMaterial({ color: 0xc8452f }))
hero.position.set(site.center.x + Math.sin(yaw) * 8.4, site.floorY + 0.9, site.center.z + Math.cos(yaw) * 8.4)
scene.add(hero)
function follow(): void {
  camera.position.set(hero.position.x - Math.sin(yaw) * 5.3, hero.position.y + 2.2, hero.position.z - Math.cos(yaw) * 5.3)
  camera.lookAt(hero.position.x, hero.position.y + 0.5, hero.position.z)
}
follow()

const said: string[] = []
const snaps: { name: string; png: Blob }[] = []
const heard: string[] = []
const draw = (): void => renderer.render(scene, camera)
const photo = createPhotoTour({
  camera, canvas, render: draw, site: () => site, focus: () => hero.position,
  reduceMotion: () => q.get('still') === '1',
  onEnter: () => said.push('enter'),
  onExit: () => said.push('exit'),
  onSnapshot: q.has('save') ? undefined : (png, name) => void snaps.push({ png, name }),
})
document.getElementById('open')?.addEventListener('click', () => photo.enter())
// what the game would hear
addEventListener('keydown', (e) => heard.push(`down ${e.code}`))
addEventListener('keyup', (e) => heard.push(`up ${e.code}`))
document.addEventListener('pointerdown', () => heard.push('pointer'))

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
  if (!photo.active) follow()
  photo.update(dt)
  world.update(time, camera.position)
}
const auto = q.get('auto') !== '0'
let last = performance.now()
function frame(now: number): void {
  step(Math.min(0.1, (now - last) / 1000))
  last = now
  draw()
  requestAnimationFrame(frame)
}
if (auto) requestAnimationFrame(frame)

/** Flies the tour and looks for things in the camera's way: how near anything drawn comes, and whether anything drawn
 *  stands between one place and the next. Leaves, smoke and glows (see-through) do not count. */
function probe(aspect: number, every = 0.1): { nearest: number; at: number; through: string[] } {
  const path = planTour(site, { fov: camera.fov, aspect })
  scene.updateMatrixWorld(true)
  const solid: THREE.Object3D[] = []
  scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || o === hero) return
    const m = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material
    if (m.transparent || !o.layers.test(camera.layers)) return
    solid.push(o)
  })
  const ray = new THREE.Raycaster()
  ray.camera = camera
  const [a, b] = [makeShot(), makeShot()]
  const p = new THREE.Vector3()
  const d = new THREE.Vector3()
  const out = { nearest: Infinity, at: 0, through: [] as string[] }
  const look = (far: number): THREE.Intersection | undefined => {
    ray.set(p, d.normalize())
    ray.far = far
    return ray.intersectObjects(solid, false)[0]
  }
  for (let t = every; t < path.duration; t += every) {
    path.at(t - every, a)
    path.at(t, b)
    p.set(a.x, a.y, a.z)
    d.set(b.x - a.x, b.y - a.y, b.z - a.z)
    const way = d.length()
    const hit = way > 1e-3 ? look(way) : undefined
    if (hit) out.through.push(`${t.toFixed(1)} s ${hit.object.name || hit.object.type}`)
    p.set(b.x, b.y, b.z)
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]]) {
      d.set(x, y, z)
      const h = look(3)
      if (h && h.distance < out.nearest) Object.assign(out, { nearest: h.distance, at: t })
    }
  }
  return out
}

Object.assign(window, {
  lab: {
    photo, camera, said, snaps, heard, site, probe, draw,
    /** `seconds` of the host's own time at 60 steps a second, then one picture */
    run(seconds: number) {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60)
      draw()
    },
    pose: () => [...camera.position.toArray(), ...camera.quaternion.toArray(), ...camera.up.toArray(), camera.near, camera.far, camera.fov, camera.zoom],
    ready: true,
  },
})
