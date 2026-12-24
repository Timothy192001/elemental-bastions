// Dev page for the Blacksmith Forge (`npm run dev`, then /src/bases/city-expansion/forge-detail/lab/?faction=stone&seed=1).
// Walk with WASD, E at the anvil. `window.lab` steps and aims it for pictures. Not part of the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { SLOT_IDS, type Bench } from '../bench.ts'
import { createBlacksmithForge, newBench, triggerForgeSparkBurst } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const seed = Number(q.get('seed') ?? 1)
const quality = q.get('quality') === 'low' ? 'low' : 'high'
// ?tier=3: every piece at that tier; ?tier=mix: from none to the highest
const tier = q.get('tier') ?? 'mix'
let bench: Bench = newBench(faction, { gold: 4000, essence: 900 }, Number(q.get('level') ?? 6))
bench = { ...bench, items: Object.fromEntries(SLOT_IDS.map((slot, i) => [`${faction}-${slot}`, { tier: tier === 'mix' ? [3, 5, 2, 4, 0, 5, 1, 3, 2][i] : Number(tier), design: 'even' as const }]).filter(([, p]) => (p as { tier: number }).tier > 0)) }

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.fog = new THREE.Fog(0xa9bccb, 40, 160)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
scene.add(new THREE.HemisphereLight(0xcfe0ee, 0x6b5a45, 0.7))
const sun = new THREE.DirectionalLight(0xffe7c4, 3.2)
sun.position.set(11, 17, 9)
sun.castShadow = true
sun.shadow.mapSize.setScalar(2048)
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 })
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
scene.add(sun)
const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
ground.position.y = -0.04
ground.receiveShadow = true
scene.add(ground)

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300)
const player = { x: -0.7, z: 7 }
let pinned = false
const heard = { strikes: 0, quenches: 0, forged: 0 }
const forge = createBlacksmithForge({
  faction, seed, quality, prompt: document.body, host: { read: () => bench, write: (b) => void (bench = b) },
  onStrike: () => heard.strikes++, onQuench: () => heard.quenches++, onForged: () => heard.forged++,
  onOpen: () => showcase(), onClose: () => void (pinned = false),
})
scene.add(forge.group)
function showcase(): void {
  const v = forge.showcaseView(camera.aspect)
  lab.view([v.position.x, v.position.y, v.position.z], [v.target.x, v.target.y, v.target.z], v.fov)
}

const keys = new Set<string>()
addEventListener('keydown', (e) => keys.add(e.code))
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

function step(dt: number): void {
  if (!forge.isOpen) {
    player.x += ((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)) * dt * 5
    player.z += ((keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0)) * dt * 5
  }
  forge.update(dt, player)
}
function draw(): void {
  if (!pinned) {
    camera.position.set(player.x, 3, player.z + 4)
    camera.lookAt(player.x, 1.2, player.z - 4)
  }
  renderer.render(scene, camera)
}
let last = 0
let running = !q.has('still')
function frame(t: number): void {
  if (running) {
    step(Math.min(0.1, (t - last) / 1000))
    draw()
  }
  last = t
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

const lab = {
  forge, scene, camera, renderer, player,
  heard, showcase,
  bench: () => bench,
  set: (b: Bench) => void (bench = b),
  run: (on: boolean) => void (running = on),
  /** Let `seconds` pass in even steps, then draw. */
  play(seconds: number, dt = 1 / 30): void {
    for (let t = 0; t < seconds - 1e-6; t += dt) step(Math.min(dt, seconds - t))
    draw()
  },
  burst: (k?: number) => triggerForgeSparkBurst(forge, k),
  view(from: [number, number, number], to: [number, number, number], fov = 50): void {
    pinned = true
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(...from)
    camera.lookAt(...to)
    draw()
  },
  info: () => ({ ...forge.info(), render: { ...renderer.info.render }, programs: renderer.info.programs?.length, memory: { ...renderer.info.memory } }),
}
declare global {
  interface Window { lab: typeof lab }
}
window.lab = lab
