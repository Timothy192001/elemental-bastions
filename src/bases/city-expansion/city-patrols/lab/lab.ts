// Dev only (npm run dev, then /src/bases/city-expansion/city-patrols/lab/). Not in the build: nothing imports it.
// ?faction=stone|flame|gale|tide  &level=1..5  &army=0..66  &quality=low|medium|high  &hour=0..24  &seed=1
// WASD walks the player's marker, G calls the relief, 1-5 set the city's level. window.lab steps it by hand for pictures.
import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import type { FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { createCityPatrols, type PatrolQuality, type WatchEvent } from '../index.ts'

const ask = new URLSearchParams(location.search)
const num = (key: string, or: number): number => Number(ask.get(key) ?? or)
const faction = (ask.get('faction') as FactionId | null) ?? 'stone'
const quality = (ask.get('quality') as PatrolQuality | null) ?? 'high'
const hour = num('hour', 10)
const night = hour > 18 || hour < 6

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = night ? 1.1 : 0.8
renderer.shadowMap.enabled = quality !== 'low'
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
const sunAt = new THREE.Vector3(0.62, 0.6, -0.42).normalize()
const sky = new Sky()
sky.scale.setScalar(900)
Object.assign(sky.material.uniforms.turbidity, { value: 3 })
Object.assign(sky.material.uniforms.rayleigh, { value: 1.1 })
sky.material.uniforms.sunPosition.value.copy(sunAt)
const dome = new THREE.Scene()
dome.add(sky, new THREE.Mesh(new THREE.CircleGeometry(400, 24).rotateX(-Math.PI / 2).translate(0, -3, 0), new THREE.MeshBasicMaterial({ color: 0x4a4335 })))
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(dome, 0.02, 0.1, 2000).texture
scene.environmentIntensity = night ? 0.07 : 0.55
const air = night ? 0x141c2c : 0x9db4c4
scene.background = new THREE.Color(air)
scene.fog = new THREE.Fog(air, 60, 260)
const sun = new THREE.DirectionalLight(night ? 0x8fa8dc : 0xfff0d8, night ? 0.7 : 3.4)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
sun.shadow.bias = -0.0004
scene.add(sun, sun.target)

const layout = starterBaseLayout(faction, num('seed', 1))
const flat = (color: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.95 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), flat(0x6f675a))
ground.receiveShadow = true
scene.add(ground)
const raise = (area: readonly { x: number; z: number }[], height: number, color: number): void => {
  const shape = new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z)))
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2), flat(color))
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
}
for (const s of layout.solids) raise(s.area, s.height, 0x8d867a)
for (const w of layout.walls.segments) raise(w.area, layout.walls.height, 0x857d70)
for (const z of layout.zones) raise(z.area, 0.01, 0x7f7667)
for (const p of layout.paths) {
  const k = p.width / 2 / Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
  const [dx, dz] = [p.end.x - p.start.x, p.end.z - p.start.z]
  raise([[1, 0], [1, 1], [-1, 1], [-1, 0]].map(([s, t]) => ({ x: p.start.x + dx * t + dz * k * s, z: p.start.z + dz * t - dx * k * s })), 0.015, 0x8d8474)
}

const player = { x: 0, y: 0, z: 2 }
const marker = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 6, 12).translate(0, 0.88, 0), flat(0xd8a13a))
marker.castShadow = true
marker.visible = !ask.has('hand')
scene.add(marker)

const events: WatchEvent[] = []
const patrols = createCityPatrols({
  faction, layout, quality, hour: hour, state: { cityLevel: num('level', 5), armySize: num('army', 66) }, onEvent: (e) => events.push(e),
})
scene.add(patrols.root)

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600)
const see = (from: number[], to: number[], fov = 50): void => {
  camera.position.set(from[0], from[1], from[2])
  camera.lookAt(to[0], to[1], to[2])
  camera.fov = fov
  camera.updateProjectionMatrix()
  const span = Math.min(40, Math.max(4, Math.hypot(from[0] - to[0], from[2] - to[2]) * 1.2))
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 200 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.target.position.set(to[0], 0, to[2])
  sun.position.copy(sun.target.position).addScaledVector(sunAt, 90)
}
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()
see([0, 6, 12], [0, 1, 32])

const keys = new Set<string>()
addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase())
  if (e.key.toLowerCase() === 'g') patrols.changeGuard()
  if (/^[1-5]$/.test(e.key)) patrols.setState({ cityLevel: Number(e.key), armySize: 66 })
})
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (ask.has('hand')) return
  player.x += ((keys.has('a') ? 1 : 0) - (keys.has('d') ? 1 : 0)) * dt * 5
  player.z += ((keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0)) * dt * 5
  marker.position.set(player.x, player.y, player.z)
  see([player.x, 5, player.z - 8], [player.x, 1.2, player.z + 4])
  patrols.update(dt, camera, player)
  renderer.render(scene, camera)
})

const lab = {
  patrols, events, player, see, scene, camera, renderer,
  run(seconds: number, at: typeof player | null = null, step = 1 / 30) {
    for (let t = 0; t < seconds - 1e-6; t += step) patrols.watch.update(step, at)
  },
  draw() {
    patrols.update(0, camera, null)
    renderer.info.reset()
    renderer.render(scene, camera)
    return { ...patrols.info(), calls: renderer.info.render.calls, drawn: renderer.info.render.triangles }
  },
}
declare global { interface Window { patrolLab: typeof lab } }
window.patrolLab = lab
