// Dev only (npm run dev, then /src/bases/city-expansion/market-economy-live/lab/): the starter base's court with its
// caravan. Not in the build. ?visitor=flame&seed=1&low&nobody. Drag to look round, E to trade. Pictures and checks:
// lab/shots.cjs, through window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { newWallet, type Wallet } from '../../../economy/wallet/index.ts'
import { LAYOUT, starterBaseLayout } from '../../../layout/index.ts'
import { CARAVAN_ZONE, caravanAt, createCaravanSystem, type CaravanEvent, type CaravanTrade, type MerchantCaravanSystem } from '../index.ts'
import { surfacesHeld } from '../materials.ts'

const query = new URLSearchParams(location.search)
const pick = (k: string): FactionId => FACTION_IDS.find((f) => f === query.get(k)) ?? 'stone'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.fog = new THREE.Fog(0xa9bccb, 40, 160)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.6
const sun = new THREE.DirectionalLight(0xffe7c4, 3.1)
sun.position.set(14, 20, 42)
sun.target.position.set(0, 0, 28)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 })
const sky = new THREE.HemisphereLight(0xcfe0f4, 0x6e6250, 0.75)
scene.add(sun, sun.target, sky)

// the court: ground, walls and gate towers of the starter base, plain
const layout = starterBaseLayout('stone', 1)
const tex = new THREE.TextureLoader().load('/textures/monastery_stone_floor_col.jpg')
tex.wrapS = tex.wrapT = THREE.RepeatWrapping
tex.repeat.setScalar(50)
tex.colorSpace = THREE.SRGBColorSpace
const land = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, color: 0xb8b0a0, roughness: 0.95 }))
land.receiveShadow = true
scene.add(land)
const wallMat = new THREE.MeshStandardMaterial({ color: 0x8d8778, roughness: 0.95 })
const block = (points: readonly { x: number; z: number }[], height: number): void => {
  const xs = points.map((p) => p.x), zs = points.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, height, z1 - z0), wallMat)
  m.position.set((x0 + x1) / 2, height / 2, (z0 + z1) / 2)
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}
for (const w of layout.walls.segments) if (w.id.startsWith('front')) block(w.area, LAYOUT.wallHeight)
for (const s of layout.solids) if (s.zone === 'war-gate') block(s.area, s.height)

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300)
let wallet: Wallet = newWallet({ gold: 4200, essence: 85 })
let trade: CaravanTrade | null = null
let clock = Date.now()
let caravans: MerchantCaravanSystem
const events: CaravanEvent['kind'][] = []

/** A clock reading at which this visitor's caravan stands. */
function whenTrading(f: FactionId, seed: number, visitor: FactionId): number {
  for (let t = 20000 * 86400_000 + 9 * 3600_000; ; t += 60_000) {
    const m = caravanAt(f, seed, t, { in: 60, out: 60 })
    if (m.phase === 'trading' && m.visit.visitor === visitor && m.since > 30 && m.left > 240) return t
  }
}
function put(visitor: FactionId, seed: number, low: boolean, nobody: boolean): void {
  caravans?.dispose()
  clock = whenTrading('stone', seed, visitor)
  caravans = createCaravanSystem({
    faction: 'stone', seed, detail: low ? 'low' : 'high', person: nobody ? null : undefined, now: () => clock,
    host: { read: () => ({ wallet, trade, caps: { gold: 6000, essence: 1200 } }), commit: (next) => { ({ wallet, trade } = next); return true } },
    onEvent: (e) => events.push(e.kind),
  })
  scene.add(caravans.group)
}
put(pick('visitor'), Number(query.get('seed') ?? 1), query.has('low'), query.has('nobody'))

function size(): void {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()
let player: { x: number; z: number } | undefined
let turn = 0.4, high = 0.35, far = 14
renderer.domElement.addEventListener('pointermove', (e) => { if (e.buttons) { turn -= e.movementX * 0.006; high = Math.min(1.4, Math.max(0.05, high + e.movementY * 0.004)) } })
renderer.domElement.addEventListener('wheel', (e) => { far = Math.min(40, Math.max(3, far + e.deltaY * 0.01)) })
addEventListener('keydown', (e) => { if (e.code === 'KeyE') caravans.interact(CARAVAN_ZONE) })

const step = (dt: number): void => { clock += dt * 1000; caravans.update(dt, player) }
let held = false, last = performance.now()
renderer.setAnimationLoop((t) => {
  if (held) return
  step(Math.min(0.05, Math.max(0.001, (t - last) / 1000)))
  last = t
  camera.position.set(Math.sin(turn) * Math.cos(high) * far, Math.sin(high) * far + 0.5, 27 + Math.cos(turn) * Math.cos(high) * far)
  camera.lookAt(0, 1, 27)
  renderer.render(scene, camera)
})

const lab = {
  put,
  get caravans() { return caravans },
  get wallet() { return wallet },
  get trade() { return trade },
  events,
  zone: CARAVAN_ZONE,
  hold(on: boolean) { held = on },
  stand(at?: { x: number; z: number }) { player = at },
  /** Turns the clock to `seconds` after the visit's arrival. */
  since(seconds: number) { clock = caravans.visit.arrives + seconds * 1000; caravans.update(0, player) },
  run(seconds: number) { for (let i = 0; i < Math.round(seconds * 30); i++) step(1 / 30) },
  shoot(from: number[], to: number[], fov = 45) {
    held = true
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(from[0], from[1], from[2])
    camera.lookAt(to[0], to[1], to[2])
    renderer.info.reset()
    renderer.render(scene, camera)
  },
  /** A picture from beside wagon `i`: `from` and `to` in the wagon's own space. */
  beside(i: number, from: number[], to: number[], fov = 45) {
    const beds = caravans.group.getObjectByName('caravan-wagon-wood') as THREE.InstancedMesh
    const m = new THREE.Matrix4()
    beds.getMatrixAt(i, m)
    const p = new THREE.Vector3(...(from as [number, number, number])).applyMatrix4(m), q = new THREE.Vector3(...(to as [number, number, number])).applyMatrix4(m)
    this.shoot(p.toArray(), q.toArray(), fov)
  },
  night(on: boolean) {
    sun.intensity = on ? 0.35 : 3.1
    sun.color.setHex(on ? 0x9db8e8 : 0xffe7c4)
    sky.intensity = on ? 0.25 : 0.75
    scene.environmentIntensity = on ? 0.1 : 0.6
    scene.background = new THREE.Color(on ? 0x0d1420 : 0xa9bccb)
    scene.fog!.color.set(on ? 0x0d1420 : 0xa9bccb)
    caravans.setDaylight(on ? 0 : 1)
  },
  info: () => ({ ...caravans.info(), calls: renderer.info.render.calls, drawn: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length, surfaces: surfacesHeld() }),
}
declare global { interface Window { lab: typeof lab } }
window.lab = lab
