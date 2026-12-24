// Dev page, not in the build: `npm run dev`, then /src/bases/city-expansion/road-bridges/lab/
// ?faction=tide&tier=5&seed=3&quality=low&view=air|bridge|under|foot|square|street|start&at=x,y,z,tx,ty,tz&night=1
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { buildCityRoadsAndBridges, CITY_HALF, ROAD_THEMES, type RoadTier } from '../index.ts'
import { outlines, signedArea } from '../ortho.ts'

const q = new URLSearchParams(location.search)
const faction: FactionId = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'stone'
const tier = Number(q.get('tier') ?? 5) as RoadTier
const quality = q.get('quality') === 'low' ? 'low' : 'high'
const night = q.get('night') === '1'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const sky = night ? 0x141b2a : 0x9fb4c6
scene.background = new THREE.Color(sky)
scene.fog = new THREE.Fog(sky, 140, 620)
scene.add(new THREE.HemisphereLight(night ? 0x4a5f88 : 0xcfe0f2, 0x5a5142, night ? 0.8 : 1.4))
const sun = new THREE.DirectionalLight(night ? 0x9db4e0 : 0xffe2b8, night ? 0.7 : 3.2)
scene.add(sun, sun.target)

const started = performance.now()
const net = buildCityRoadsAndBridges({ faction, seed: Number(q.get('seed') ?? 1), tier }, { quality })
const buildMs = performance.now() - started
net.setGlow(night ? 2 : 0.8)
scene.add(net.root)

// Ground with the channels left out, and plain blocks where the buildings would stand.
const half = CITY_HALF[tier] + 30
const field = new THREE.Shape([[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, z]) => new THREE.Vector2(x, z)))
const soil = new THREE.MeshStandardMaterial({ color: { stone: 0x65633f, flame: 0x35302d, gale: 0x7d8058, tide: 0x93a1a3 }[faction], roughness: 1 })
const flat = (s: THREE.Shape): void => {
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), soil)
  soil.side = THREE.DoubleSide
  mesh.receiveShadow = true
  scene.add(mesh)
}
const points = (l: { x: number; z: number }[]): THREE.Vector2[] => l.map((p) => new THREE.Vector2(p.x, p.z))
const loops = outlines(net.groundCuts())
const inside = (outer: { x: number; z: number }[], p: { x: number; z: number }): boolean => Math.max(...outer.map((o) => Math.abs(o.x))) > Math.max(Math.abs(p.x), Math.abs(p.z))
for (const l of loops) {
  if (signedArea(l) > 0) field.holes.push(new THREE.Path(points(l)))
  else {
    // An island inside a ring channel; the channels inside it are left out of it in turn.
    const island = new THREE.Shape(points(l))
    for (const m of loops) if (signedArea(m) > 0 && inside(l, m[0])) island.holes.push(new THREE.Path(points(m)))
    flat(island)
  }
}
// Only the outermost ring is cut from the field.
field.holes = field.holes.filter((h) => h.getPoints()[0].length() >= Math.max(...field.holes.map((o) => o.getPoints()[0].length())) - 0.1)
flat(field)
const stand = new THREE.MeshStandardMaterial({ color: ROAD_THEMES[faction].palette.wall, roughness: 0.95 })
if (q.get('blocks') !== '0') for (const b of net.plan.blocks) {
  const h = b.id.startsWith('plot') ? 7 : b.id.startsWith('wall') ? 7 : 2
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.maxX - b.minX, h, b.maxZ - b.minZ), stand)
  mesh.position.set((b.minX + b.maxX) / 2, h / 2, (b.minZ + b.maxZ) / 2)
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
}

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1500)
type V = [number, number, number]
const road = net.plan.bridges.find((b) => !b.stepped && b.axis === 'z') ?? { x: 0, z: 40, gapHalf: 4 }
const foot = net.plan.bridges.find((b) => b.stepped && b.axis === 'z') ?? road
const square = net.plan.plazas[net.plan.plazas.length > 1 ? 1 : 0]
const level = ROAD_THEMES[faction].gap.level
const views: Record<string, [V, V]> = {
  air: [[half * 0.6, half * 0.75, half * 0.9], [0, 0, 0]],
  bridge: [[road.x + 15, 4.5, road.z + 13], [road.x, -0.6, road.z]],
  deck: [[road.x + 1.2, 2.1, road.z + road.gapHalf + 9], [road.x, 1.2, road.z]],
  under: [[road.x + 14, level + 1.8, road.z + 1.5], [road.x, -0.4, road.z]],
  foot: [[foot.x + 10, 3.4, foot.z + 9], [foot.x, 0, foot.z]],
  square: [[square.x + 15, 8, square.z + 17], [square.x, 0, square.z]],
  street: [[square.x + 22, 1.75, square.z + 1.4], [square.x, 1, square.z]],
  start: [[30, 34, 46], [0, 0, 2]],
}
const spot = q.get('at')?.split(',').map(Number)
const [eye, look] = spot?.length === 6 ? [[spot[0], spot[1], spot[2]] as V, [spot[3], spot[4], spot[5]] as V] : views[q.get('view') ?? 'bridge'] ?? views.bridge
camera.position.set(...eye)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(...look)
controls.update()
const reach = q.get('view') === 'air' ? half * 1.3 : q.get('view') === 'start' ? 60 : 34
sun.target.position.set(...look)
sun.position.set(look[0] + 60, 80, look[2] + 48)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.normalBias = 0.05
Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 420 })

let last = performance.now()
function frame(now: number): void {
  net.update((now - last) / 1000, camera)
  last = now
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
Object.assign(window, { lab: { net, camera, controls, renderer, info: () => ({ ...net.info(), buildMs, calls: renderer.info.render.calls, drawn: renderer.info.render.triangles }) } })
