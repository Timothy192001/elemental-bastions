// The three stations on a starter base's plan, without the game: npm run dev, then
//   /src/bases/city-expansion/station-life/lab/index.html?faction=tide&quality=high     (stone | tide | flame | gale)
// W A S D walks the marker the merchants take for the player, drag turns the view. `window.lab` steps it by hand for
// pictures (?still). Not in the build.
import * as THREE from 'three'
import { FACTION_IDS } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { createStationLife, stationsOf, type Quality, type StationEvent, type StationLife } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'stone'
const quality = (['low', 'medium', 'high'] as const).find((v) => v === q.get('quality')) ?? 'high'
const night = q.has('night')
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(night ? 0x141a2a : 0x9fb9cc)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400)
const sun = new THREE.DirectionalLight(night ? 0x8fa8d8 : 0xffe6c4, night ? 1.4 : 3.2)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 })
scene.add(sun, sun.target, new THREE.HemisphereLight(night ? 0x5a6f9c : 0xbdd4ea, 0x6b5d4a, night ? 1.6 : 1.5))

const layout = starterBaseLayout(faction, Number(q.get('seed') ?? 1))
const flat = (color: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 1 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), flat(layout.theme.palette.ground))
ground.receiveShadow = true
scene.add(ground)
// the plan's houses as plain blocks (what this module draws itself is left out)
for (const s of layout.solids) {
  if (/stall|anvil/.test(s.id)) continue
  const shape = new THREE.Shape(s.area.map((p) => new THREE.Vector2(p.x, -p.z)))
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: s.height, bevelEnabled: false }).rotateX(-Math.PI / 2), flat(layout.theme.palette.wall))
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}

const said: StationEvent[] = []
const begin = (): StationLife => createStationLife({ faction, layout, quality, onEvent: (e) => { said.push(e); if (said.length > 200) said.shift() } })
let life = begin()
scene.add(life.root)
const player = new THREE.Vector3(layout.spawn.x, 0, layout.spawn.z)
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 12).rotateX(Math.PI), flat(0xffffff))
scene.add(marker)
const keys = new Set<string>()
addEventListener('keydown', (e) => keys.add(e.code))
addEventListener('keyup', (e) => keys.delete(e.code))
let turn = 0
let still = q.has('still')
let pinned = still
addEventListener('pointermove', (e) => { if (e.buttons) turn -= e.movementX * 0.005 })

function size(): void {
  renderer.setPixelRatio(q.has('still') ? 1 : Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

function step(dt: number): void {
  const on = (a: string, b: string): number => Number(keys.has(a)) - Number(keys.has(b))
  const [f, s] = [on('KeyW', 'KeyS'), on('KeyA', 'KeyD')]
  player.x += (Math.sin(turn) * f + Math.cos(turn) * s) * 5 * dt
  player.z += (Math.cos(turn) * f - Math.sin(turn) * s) * 5 * dt
  marker.position.set(player.x, 2.3, player.z)
  if (!pinned) {
    camera.position.set(player.x - Math.sin(turn) * 6, 3, player.z - Math.cos(turn) * 6)
    camera.lookAt(player.x, 1.3, player.z)
  }
  life.update(dt, camera, pinned && !lab.walks ? null : player)
}
function draw(): void {
  const c = pinned ? lab.target : player
  sun.target.position.copy(c)
  sun.position.copy(c).add(new THREE.Vector3(18, 32, 22))
  renderer.render(scene, camera)
}

const lab = {
  layout, said, sites: stationsOf(layout), camera, renderer, scene, player, THREE,
  walks: false,
  restart() {
    life.dispose()
    life = begin()
    scene.add(life.root)
  },
  target: new THREE.Vector3(),
  view(eye: [number, number, number], at: [number, number, number]) {
    pinned = true
    camera.position.set(...eye)
    lab.target.set(...at)
    camera.lookAt(lab.target)
  },
  run(seconds: number) {
    for (let t = seconds; t > 1e-6; t -= 1 / 60) step(1 / 60)
    draw()
  },
  quality: (v: Quality) => life.setQuality(v),
  info: () => ({ ...life.info(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  /** ms of script a frame, everything awake and in sight. */
  cost(frames = 600) {
    const t = performance.now()
    for (let i = 0; i < frames; i++) life.update(1 / 60, camera, player)
    return (performance.now() - t) / frames
  },
}
Object.assign(window, { lab })

let last = performance.now()
function frame(now: number): void {
  if (!still) {
    step(Math.min(0.1, (now - last) / 1000))
    draw()
  }
  last = now
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
