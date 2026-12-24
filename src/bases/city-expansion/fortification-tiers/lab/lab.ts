// Dev page, not in the build: `npm run dev`, then /src/bases/city-expansion/fortification-tiers/lab/
// ?faction=tide&tier=5&seed=3&quality=low&view=front|air|gate|wall|corner|inside|turret&open=1&half=37
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { buildFortificationRing } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'stone' as FactionId
const tier = Number(q.get('tier') ?? 5)
const quality = q.get('quality') === 'low' ? 'low' : 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb4c6)
scene.fog = new THREE.Fog(0x9fb4c6, 120, 420)
scene.add(new THREE.HemisphereLight(0xcfe0f2, 0x5a5142, 1.5))
const sun = new THREE.DirectionalLight(0xffe2b8, 3.4)
sun.position.set(70, 75, 95)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.normalBias = 0.08
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, far: 320 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.CircleGeometry(500, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d6a4c, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)

const started = performance.now()
const half = Number(q.get('half') ?? 37)
const ring = buildFortificationRing({ faction, tier, seed: Number(q.get('seed') ?? 1), quality, gateOpen: q.get('open') === '1', halfWidth: half, halfDepth: half + 3 })
const buildMs = performance.now() - started
scene.add(ring.root)
const { gate, corner, wall } = ring.specs
const D = ring.plan.halfDepth
const W = ring.plan.halfWidth
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1200)
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
const c = ring.plan.towers.find((t) => t.id === 'corner-front-right')!
const views: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  air: [V(70, 62, D + 85), V(0, 2, 0)],
  front: [V(24, 5 + tier * 2.4, D + 26 + tier * 9), V(0, gate.height * 0.55, D)],
  gate: [V(4, 1.8, D + gate.depth + 10 + tier * 2.4), V(0, gate.crown * 0.75, D)],
  wall: [V(W * 0.55, 2, D + wall.thickness + 10 + tier * 1.4), V(W * 0.55 + 6, wall.walk * 0.55, D)],
  corner: [V(c.x + 14 + tier * 4, 4 + tier * 2, c.z + 14 + tier * 4), V(c.x, corner.platform * 0.5, c.z)],
  inside: [V(-14, 5, D - 24 - tier * 2), V(2, gate.height * 0.4, D)],
  turret: [V(c.x + 7, corner.platform + 6, c.z + 8), V(c.x, corner.platform + 2.6, c.z)],
}
// `at=x,y,z,tx,ty,tz` looks from one point to another instead.
const spot = q.get('at')?.split(',').map(Number)
if (spot?.length === 6) views.front = [V(spot[0], spot[1], spot[2]), V(spot[3], spot[4], spot[5])]
const [eye, look] = views[q.get('view') ?? 'front'] ?? views.front
camera.position.copy(eye)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.copy(look)
controls.update()

let last = performance.now()
function frame(now: number): void {
  ring.update((now - last) / 1000)
  last = now
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
addEventListener('keydown', (e) => {
  if (e.key === 'g') ring.setGate(!ring.gate.opening)
  if (e.key >= '1' && e.key <= '5') ring.setTier(Number(e.key))
})
Object.assign(window, { lab: { ring, camera, controls, renderer, buildMs, info: () => ({ ...ring.info(), buildMs, drawn: renderer.info.render.calls, programs: renderer.info.programs?.length }) } })
