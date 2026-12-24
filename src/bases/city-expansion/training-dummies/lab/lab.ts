// A dev page for the target yard (`npm run dev`, then /src/bases/city-expansion/training-dummies/lab/). Not in the build.
// ?faction=tide&seed=3&quality=low&size=20. Click or tap a target to strike it (1-5: fists, stone, tide, flame, gale),
// Space shoots down every lane, drag turns the view. `window.lab` for pictures.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createTrainingTargets, type StrikeKind } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const quality = q.get('quality') === 'low' ? 'low' : 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9db3c4)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.4
const sun = new THREE.DirectionalLight(0xfff0d8, 3)
sun.position.set(9, 16, 11)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 })
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
scene.add(sun, new THREE.HemisphereLight(0xbfd4ea, 0x6b5a45, 0.7))
const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300)

const size = Number(q.get('size')) || undefined
const yard = createTrainingTargets({ faction, seed: Number(q.get('seed')) || 1, quality, width: size, depth: size, yaw: Number(q.get('yaw')) || 0 })
scene.add(yard.group)

const eye = { yaw: 0.35, pitch: 0.42, far: 17, x: 0, y: 1, z: 0 }
function look(): void {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  camera.position.set(eye.x + Math.sin(eye.yaw) * Math.cos(eye.pitch) * eye.far, eye.y + Math.sin(eye.pitch) * eye.far, eye.z + Math.cos(eye.yaw) * Math.cos(eye.pitch) * eye.far)
  camera.lookAt(eye.x, eye.y, eye.z)
}
look()
addEventListener('resize', look)

const ORDER: readonly (FactionId | null)[] = [null, 'stone', 'tide', 'flame', 'gale']
let element: FactionId | null = faction
let blows = 0
let moved = 0
addEventListener('keydown', (e) => {
  if (/^[1-5]$/.test(e.key)) element = ORDER[Number(e.key) - 1]
  if (e.key === ' ') for (let i = 0; i < yard.laneCount; i++) yard.volley(i, { element }, { x: (Math.random() - 0.5) * 0.7, y: (Math.random() - 0.5) * 0.7 })
})
renderer.domElement.addEventListener('pointerdown', () => (moved = 0))
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!e.buttons) return
  moved += Math.abs(e.movementX) + Math.abs(e.movementY)
  eye.yaw -= e.movementX * 0.006
  eye.pitch = Math.min(1.4, Math.max(0.05, eye.pitch + e.movementY * 0.005))
  look()
})
renderer.domElement.addEventListener('wheel', (e) => {
  eye.far = Math.min(40, Math.max(2, eye.far * (1 + e.deltaY * 0.001)))
  look()
})
renderer.domElement.addEventListener('pointerup', (e) => {
  if (moved > 8) return
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera)
  let best = null
  let bestD = 0.8
  for (const u of yard.units) {
    const d = ray.ray.distanceToPoint(new THREE.Vector3(u.x, u.aimY, u.z))
    if (d < bestD) {
      best = u
      bestD = d
    }
  }
  if (!best) return
  const strike: StrikeKind = (['light', 'light', 'heavy', 'light', 'finisher'] as const)[blows++ % 5]
  yard.hitTarget(best.id, { element, power: 30, strike, dir: ray.ray.direction })
})

let free = true
const frame = (dt: number): void => {
  yard.update(dt, camera.position)
  renderer.render(scene, camera)
}
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (free) frame(dt)
})

const lab = {
  yard,
  /** Stops the page's own clock; `step` draws from then on. */
  hold: () => void (free = false),
  step: (seconds: number, dt = 1 / 60) => {
    for (let t = 0; t < seconds - 1e-6; t += dt) yard.update(dt)
    renderer.render(scene, camera)
  },
  view: (x: number, y: number, z: number, yaw: number, pitch: number, far: number) => {
    Object.assign(eye, { x, y, z, yaw, pitch, far })
    look()
  },
  calls: () => ({ ...renderer.info.render, programs: renderer.info.programs?.length, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }),
}
declare global {
  interface Window { lab: typeof lab }
}
window.lab = lab
