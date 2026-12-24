// Dev page for the barracks (`npm run dev`, then /src/bases/city-expansion/garrison-barracks/lab/?faction=stone&seed=1).
// Walk with WASD, E at a squad or at the armory. `window.lab` steps and aims it for pictures. Not part of the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createBarracks, defaultBanner, sampleBook, type GarrisonBook, type GearTier } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const seed = Number(q.get('seed') ?? 1)
const quality = q.get('quality') === 'low' ? 'low' : 'high'
const tier = Math.min(5, Math.max(1, Number(q.get('tier') ?? 1))) as GearTier

let book: GarrisonBook = sampleBook(faction, Number(q.get('troops') ?? 6))
if (tier > 1) for (const kind of ['infantry', 'skirmisher', 'shield', 'breaker'] as const) {
  book.garrison.squads[`${kind}-1`] = { weapon: tier, armor: tier, post: 'reserve', banner: defaultBanner(faction, kind) }
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.fog = new THREE.Fog(0xa9bccb, 50, 190)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
scene.add(new THREE.HemisphereLight(0xcfe0ee, 0x6b5a45, 0.7))
const sun = new THREE.DirectionalLight(0xffe7c4, 3.2)
sun.position.set(-9, 21, 17)
sun.castShadow = true
sun.shadow.mapSize.setScalar(2048)
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 })
sun.shadow.bias = -0.0005
sun.shadow.normalBias = 0.025
scene.add(sun)
const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
ground.position.y = -0.04
ground.receiveShadow = true
scene.add(ground)

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300)
const player = { x: 0, z: 16 }
let pinned = false
const barracks = createBarracks({ faction, seed, quality, prompt: document.body, host: { read: () => book, write: (b) => void (book = b) } })
scene.add(barracks.group)

const keys = new Set<string>()
addEventListener('keydown', (e) => keys.add(e.code))
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

function step(dt: number): void {
  if (!barracks.isOpen) {
    player.x += ((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)) * dt * 5
    player.z += ((keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0)) * dt * 5
  }
  barracks.update(dt, player)
}
function draw(): void {
  if (!pinned) {
    camera.position.set(player.x, 3, player.z + 4)
    camera.lookAt(player.x, 1.2, player.z - 4)
  }
  renderer.render(scene, camera)
}
let last = 0
const running = !q.has('still')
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
  /** Another barracks made, drawn and taken away again: what the card holds must not grow. */
  async again(): Promise<{ geometries: number; textures: number }> {
    const b = createBarracks({ faction, seed: seed + 1, quality })
    scene.add(b.group)
    await b.ready
    b.update(0.1)
    draw()
    b.dispose()
    draw()
    return { ...renderer.info.memory }
  },
  barracks, scene, camera, renderer, player, draw,
  book: () => book,
  setBook: (b: GarrisonBook) => void (book = b),
  /** Let `seconds` pass in even steps. */
  play(seconds: number, dt = 1 / 30): void {
    for (let t = 0; t < seconds - 1e-6; t += dt) step(Math.min(dt, seconds - t))
  },
  view(from: [number, number, number], to: [number, number, number], fov = 50): void {
    pinned = true
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(...from)
    camera.lookAt(...to)
    draw()
  },
  info: () => ({ ...barracks.info(), render: { ...renderer.info.render }, programs: renderer.info.programs?.length, memory: { ...renderer.info.memory } }),
}
declare global {
  interface Window { lab: typeof lab }
}
window.lab = lab
