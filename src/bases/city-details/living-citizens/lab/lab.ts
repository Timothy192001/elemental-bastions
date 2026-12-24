// Dev only (npm run dev, then /src/bases/city-details/living-citizens/lab/). Not in the build: nothing imports it.
// ?faction=stone|flame|gale|tide  &view=trades (a row of each trade) | city (a whole starter base)  &quality=low|high
// It runs by itself; window.lab steps it by hand for pictures.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { createLivingCitizensSystem, starterCitizenWaypoints, type CitizenWaypoint } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.5))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
scene.add(sun, sun.target)
const city = ask.get('view') === 'city'
const faction = (ask.get('faction') as FactionId | null) ?? 'stone'
const layout = starterBaseLayout(faction, 1)
const span = city ? 45 : 5
Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: 160 })
sun.position.set(span * 0.7, span * 1.4, span * 1.1)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
if (city) for (const s of layout.solids) {
  const shape = new THREE.Shape(s.area.map((p) => new THREE.Vector2(p.x, -p.z)))
  const block = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: s.height, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0x9a938a, roughness: 0.95 }))
  block.rotation.x = -Math.PI / 2
  block.castShadow = block.receiveShadow = true
  scene.add(block)
}
const row: CitizenWaypoint[] = [
  { id: 'a', x: 3.4, z: 0, yaw: 0, role: 'merchant', activity: 'work' },
  { id: 'b', x: 1.6, z: 0, yaw: 0, role: 'smith', activity: 'work' },
  { id: 'c', x: 0.1, z: 0, yaw: 0, role: 'guard', activity: 'idle' },
  { id: 'd', x: -1.3, z: 0, yaw: 0, role: 'recruit', activity: 'work' },
  { id: 'e', x: -2.7, z: 0, yaw: 0.5, activity: 'converse' },
  { id: 'f', x: -3.7, z: 0.4, yaw: 0, activity: 'converse' },
  { id: 'g', x: -4.9, z: -1.4, activity: 'converse' },
]
const make = (f: FactionId) => createLivingCitizensSystem({
  faction: f, waypoints: city ? starterCitizenWaypoints(layout) : row, seed: Number(ask.get('seed') ?? 3), maxCount: Number(ask.get('count') ?? (city ? 18 : 7)),
  quality: ask.get('quality') === 'low' ? 'low' : 'high',
})
let people = make(faction)
scene.add(people.group)
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 300)
const player = new THREE.Vector3(0, 0, city ? 14 : 9)
const see = (from: number[], to: number[]): void => {
  camera.position.set(from[0], from[1], from[2])
  camera.lookAt(to[0], to[1], to[2])
}
if (city) see([30, 26, 40], [0, 0, 0])
else see([0, 1.9, 8.6], [-0.4, 0.9, 0])
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()
let auto = !ask.has('hand'), last = performance.now()
renderer.setAnimationLoop((now) => {
  if (auto) {
    people.update((now - last) / 1000, player)
    renderer.render(scene, camera)
  }
  last = now
})
const lab = {
  factions: FACTION_IDS, player, see,
  get people() { return people },
  wear(f: FactionId) {
    people.dispose()
    people = make(f)
    scene.add(people.group)
  },
  hand() { auto = false },
  run(seconds: number, step = 1 / 60) {
    for (let t = 0; t < seconds; t += step) people.update(step, player)
  },
  draw() {
    renderer.render(scene, camera)
    return { ...people.info(), calls: renderer.info.render.calls }
  },
}
declare global { interface Window { citizensLab: typeof lab } }
window.citizensLab = lab
