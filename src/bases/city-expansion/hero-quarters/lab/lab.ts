// Dev page for the Hero Quarters (`npm run dev`, then
// /src/bases/city-expansion/hero-quarters/lab/?faction=stone&level=3). WASD and the mouse walk the real base hero about, E
// uses what they stand at, + and - change the city's level. `window.lab` steps and aims it. Not part of the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { WIND_CLOCK } from '../../../../game/wind.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { SHARD_REWARDS, looksOf, normalizeCosmetics } from '../../../progression/cosmetics/index.ts'
import { BaseWalker, WalkerControls, WalkerPrompt, noInput, placeWalker } from '../../../walker/index.ts'
import { createHeroQuarters, newRecord, normalizeRecord, normalizeWear, weaponsOf, type HeroWear, type QuartersBook } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const detail = q.get('detail') === 'low' ? 'low' : 'high'
const still = q.has('still')

/** A player with everything, or (`?new`) one on the first day. */
function sample(): QuartersBook {
  const fresh = q.has('new')
  const gear = Object.fromEntries(fresh ? [] : weaponsOf(faction).map((w, i) => [w.id, i ? 3 : 5])) as QuartersBook['gear']
  const cosmetics = normalizeCosmetics({ owned: fresh ? [] : [...looksOf(faction, 'skin'), ...looksOf(faction, 'robe')].map((l) => l.id), claimed: fresh ? [] : SHARD_REWARDS.map((r) => r.id) })
  const wear: HeroWear = { ...normalizeWear(null, faction, gear), cosmetics }
  const record = fresh ? newRecord() : normalizeRecord({ siegesWon: 44, siegesHeld: 12, duelsWon: 30, streak: Number(q.get('streak') ?? 7), bestStreak: 11, bestRating: 2600, beaten: FACTION_IDS })
  return { level: Number(q.get('level') ?? 1), wear, gear, record }
}
const book = sample()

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
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 })
sun.shadow.bias = -0.0005
sun.shadow.normalBias = 0.025
scene.add(sun)
const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
ground.position.y = -0.04
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300)

const make = () => createHeroQuarters({ faction, detail, seed: Number(q.get('seed') ?? 1), screen: document.body, host: { read: () => book, write: (w) => void (book.wear = w) } })
const quarters = make()
scene.add(quarters.group)
let prompt: WalkerPrompt | null = null
const walker = new BaseWalker({
  colliders: quarters.colliders(), points: quarters.interactionPoints(), spawn: { x: 0, z: 9.8, yaw: Math.PI },
  onInteract: (zone) => {
    quarters.interact(zone)
    walker.interactions.setPoints(quarters.interactionPoints())
  },
  onPrompt: (p) => prompt?.show(p),
})
prompt = new WalkerPrompt(document.body, () => walker.tap())
const controls = new WalkerControls(renderer.domElement)

let hero: BaseHero | null = null
const heroReady = createBaseHero(faction).then((h) => {
  hero = h
  if (!h) return false
  scene.add(h.root)
  quarters.attachHero(h)
  return true
})
function setLevel(n: number): void {
  book.level = Math.min(5, Math.max(1, n))
  if (quarters.refresh()) walker.setColliders(quarters.colliders())
  walker.interactions.setPoints(quarters.interactionPoints())
}
addEventListener('keydown', (e) => {
  if (e.key === '+' || e.key === '=') setLevel(book.level + 1)
  if (e.key === '-') setLevel(book.level - 1)
})
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

let pinned = false
function step(dt: number, input = noInput()): void {
  WIND_CLOCK.value += dt
  walker.update(dt, input)
  quarters.update(dt, walker.state)
  if (!hero) return
  walker.locomotion(hero.state)
  hero.root.position.set(walker.state.x, 0, walker.state.z)
  hero.root.rotation.y = walker.state.yaw
  hero.update(dt)
}
function draw(): void {
  if (!pinned && hero) placeWalker(walker, hero.root, camera)
  renderer.render(scene, camera)
}
let last = 0
function frame(t: number): void {
  if (!still) {
    const dt = Math.min(0.05, (t - last) / 1000)
    if (dt > 0) step(dt, controls.read(dt))
    draw()
  }
  last = t
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

const lab = {
  quarters, walker, scene, camera, renderer, book, draw, setLevel, step,
  ready: Promise.all([quarters.ready, heroReady]),
  hero: () => hero,
  play(seconds: number, dt = 1 / 30): void {
    for (let t = 0; t < seconds - 1e-6; t += dt) step(Math.min(dt, seconds - t))
  },
  /** Stand the hero somewhere, looking along `yaw`. */
  stand(x: number, z: number, yaw: number): void {
    Object.assign(walker.state, { x, z, yaw, vx: 0, vz: 0 })
    step(1 / 30)
  },
  view(from: [number, number, number], to: [number, number, number], fov = 50): void {
    pinned = true
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(...from)
    camera.lookAt(...to)
    draw()
  },
  follow: () => void (pinned = false),
  /** Another one made, drawn and taken away: what the card holds must not grow. */
  async again(): Promise<{ geometries: number; textures: number }> {
    const o = make()
    scene.add(o.group)
    await o.ready
    o.update(0.1)
    draw()
    o.dispose()
    draw()
    return { ...renderer.info.memory }
  },
  /** Triangles by mesh name. */
  tris(): Record<string, number> {
    const out: Record<string, number> = {}
    quarters.group.traverseVisible((o) => {
      const m = o as THREE.InstancedMesh
      if (!m.isMesh) return
      const g = m.geometry
      const n = (g.index ? Math.min(g.index.count, g.drawRange.count) : g.getAttribute('position').count) / 3
      out[m.name || m.parent!.name] = (out[m.name || m.parent!.name] ?? 0) + n * (m.isInstancedMesh ? m.count : 1)
    })
    return out
  },
  info: () => ({ ...quarters.info(), render: { ...renderer.info.render }, programs: renderer.info.programs?.length, memory: { ...renderer.info.memory } }),
}
declare global {
  interface Window { lab: typeof lab }
}
window.lab = lab
