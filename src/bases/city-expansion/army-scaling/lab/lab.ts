// Dev only (npm run dev, then /src/bases/city-expansion/army-scaling/lab/). Not in the build: nothing imports it.
// ?faction=stone|flame|gale|tide  &level=1..5  &barracks=1..10  &skill=0..5 (every track)  &quality=low|medium|high
// It runs by itself; window.lab steps it by hand for pictures.
import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { GARRISON_TRACKS, createGarrison, type ArmyQuality, type GarrisonAllocation } from '../index.ts'

const ask = new URLSearchParams(location.search)
const num = (key: string, or: number): number => Number(ask.get(key) ?? or)
const quality = (ask.get('quality') as ArmyQuality | null) ?? 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.8
renderer.shadowMap.enabled = quality !== 'low'
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
const sunAt = new THREE.Vector3(0.62, 0.62, 0.48).normalize()
const sky = new Sky()
sky.scale.setScalar(900)
Object.assign(sky.material.uniforms.turbidity, { value: 3 })
Object.assign(sky.material.uniforms.rayleigh, { value: 1.1 })
sky.material.uniforms.sunPosition.value.copy(sunAt)
const dome = new THREE.Scene()
dome.add(sky, new THREE.Mesh(new THREE.CircleGeometry(400, 24).rotateX(-Math.PI / 2).translate(0, -3, 0), new THREE.MeshBasicMaterial({ color: 0x4a4335 })))
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(dome, 0.02, 0.1, 2000).texture
scene.environmentIntensity = 0.55
scene.background = new THREE.Color(0x9db4c4)
scene.fog = new THREE.Fog(0x9db4c4, 60, 260)
const sun = new THREE.DirectionalLight(0xfff0d8, 3.4)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
sun.shadow.bias = -0.0004
scene.add(sun, sun.target)

const faction = (ask.get('faction') as FactionId | null) ?? 'stone'
const seed = num('seed', 1)
const layout = starterBaseLayout(faction, seed)
const flat = (color: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.95 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), flat(0x7a7060))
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
for (const z of layout.zones) raise(z.area, 0.01, 0x8d8371)
for (const p of layout.paths) {
  const dx = p.end.x - p.start.x
  const dz = p.end.z - p.start.z
  const k = p.width / 2 / Math.hypot(dx, dz)
  raise([[1, 0], [1, 1], [-1, 1], [-1, 0]].map(([s, t]) => ({ x: p.start.x + dx * t + dz * k * s, z: p.start.z + dz * t - dx * k * s })), 0.015, 0x9a917f)
}

const make = (f: FactionId) => createGarrison({
  faction: f, seed, layout, quality,
  state: {
    cityLevel: num('level', 5), barracksLevel: num('barracks', 10),
    allocation: Object.fromEntries(GARRISON_TRACKS.map((t) => [t, num('skill', 0)])) as GarrisonAllocation,
  },
})
let army = make(faction)
scene.add(army.group)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600)
const player = { x: 0, z: 2 }
const see = (from: number[], to: number[], fov = 50): void => {
  camera.position.set(from[0], from[1], from[2])
  camera.lookAt(to[0], to[1], to[2])
  camera.fov = fov
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  // A tight shadow box round what is looked at.
  const span = Math.min(45, Math.max(4, camera.position.distanceTo(new THREE.Vector3(to[0], to[1], to[2])) * 1.2))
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
see([4, 14, 44], [0, 0, 8])
let auto = !ask.has('hand')
let last = performance.now()
renderer.setAnimationLoop((now) => {
  if (auto) {
    army.update((now - last) / 1000, camera, player)
    renderer.render(scene, camera)
  }
  last = now
})
const lab = {
  factions: FACTION_IDS, player, see,
  get army() { return army },
  wear(f: FactionId) {
    army.dispose()
    army = make(f)
    scene.add(army.group)
  },
  run(seconds: number, step = 1 / 60) {
    for (let t = 0; t < seconds - 1e-6; t += step) army.update(step, camera, player)
  },
  draw() {
    army.update(0, camera, player)
    renderer.render(scene, camera)
    return { ...army.info(), calls: renderer.info.render.calls, drawn: renderer.info.render.triangles }
  },
}
declare global { interface Window { garrisonLab: typeof lab } }
window.garrisonLab = lab
