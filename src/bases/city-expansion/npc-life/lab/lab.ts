// Dev only (npm run dev, then /src/bases/city-expansion/npc-life/lab/): the people of a starter base on plain ground.
// ?faction=flame&seed=3&low=1. WASD to walk, drag to look, E to talk. Pictures: lab/shots.cjs, through window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { newWallet } from '../../../economy/wallet/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { newMastery, skillPoints } from '../../../progression/mastery/index.ts'
import { BaseWalker, WalkerPrompt, noInput } from '../../../walker/index.ts'
import { CityNpcLifeController, payBounty, type BountyState, type CityNews } from '../index.ts'

const query = new URLSearchParams(location.search)
const faction: FactionId = FACTION_IDS.find((f) => f === query.get('faction')) ?? 'stone'
const seed = Number(query.get('seed') ?? 1)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.fog = new THREE.Fog(0xa9bccb, 50, 160)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.4
const sun = new THREE.DirectionalLight(0xffe7c4, 2.4)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 })
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0f4, 0x6e6250, 0.8))
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300)

const layout = starterBaseLayout(faction, seed)
const flat = (points: readonly { x: number; z: number }[], y: number, h: number, color: number): void => {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.z)))
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.95 }))
  m.position.y = y
  m.castShadow = h > 0.1
  m.receiveShadow = true
  scene.add(m)
}
const land = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6f6b58, roughness: 1 }))
land.receiveShadow = true
land.position.y = -0.03
scene.add(land)
for (const z of layout.zones) flat(z.area, -0.021, 0.02, layout.theme.palette.ground)
for (const s of layout.solids) flat(s.area, 0, s.id === 'anvil' ? 0.82 : s.height, layout.theme.palette.wall)
for (const w of layout.walls.segments) flat(w.area, 0, layout.walls.height, layout.theme.palette.wall)

let wallet = newWallet({ gold: 200, essence: 20 })
let mastery = newMastery(5)
let stored: BountyState | null = null
let now = Date.now()
const news: CityNews = { baseLevel: Number(query.get('level') ?? 3), sieges: [{ won: true, at: now - 3_600_000 }] }
const life = new CityNpcLifeController({
  faction, seed, layout, quality: query.has('low') ? 'low' : 'high',
  host: {
    read: () => ({ news, bounties: stored }),
    commit(next, reward) {
      stored = next
      if (!reward) return true
      const r = payBounty({ wallet, mastery }, reward, 'City bounty', { gold: 1600, essence: 320 })
      ;({ wallet, mastery } = r)
      return r.paid
    },
    now: () => now,
  },
})
scene.add(life.group)
const walker = new BaseWalker({
  colliders: [...layout.solids.map((s) => ({ kind: 'poly' as const, points: s.area.map((p) => [p.x, p.z] as const) })), ...layout.walls.segments.map((s) => ({ kind: 'poly' as const, points: s.area.map((p) => [p.x, p.z] as const) }))],
  points: life.interactions, spawn: layout.spawn,
  onInteract: (id) => void life.interactWithNpc(id),
  onPrompt: (p) => prompt.show(life.talking ? null : p),
})
const prompt = new WalkerPrompt(document.body, () => walker.tap())
const input = noInput()
const keys = new Set<string>()
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'KeyE' && !e.repeat) input.interact = true })
addEventListener('keyup', (e) => keys.delete(e.code))
let drag: { x: number; y: number } | null = null
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY } })
addEventListener('pointerup', () => { drag = null })
addEventListener('pointermove', (e) => {
  if (!drag) return
  input.lookX += e.clientX - drag.x
  input.lookY += e.clientY - drag.y
  drag = { x: e.clientX, y: e.clientY }
})
function size(): void {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

function step(dt: number): void {
  const down = (c: string): number => (keys.has(c) ? 1 : 0)
  if (!life.talking) {
    input.moveX = down('KeyD') - down('KeyA')
    input.moveY = down('KeyW') - down('KeyS')
    walker.update(dt, input)
    life.keepApart(walker.state)
  }
  Object.assign(input, { interact: false, lookX: 0, lookY: 0, wheel: 0 })
  life.update(dt, walker.state)
}
function light(x: number, z: number): void {
  sun.target.position.set(x, 0, z)
  sun.position.set(x + 9, 17, z + 12)
}
let held = false
let last = performance.now()
renderer.setAnimationLoop((t) => {
  if (held) return
  step(Math.min(0.05, Math.max(0.001, (t - last) / 1000)))
  last = t
  const { x, z } = walker.state
  const yaw = walker.orbit.yaw
  camera.position.set(x, 1.66, z)
  camera.lookAt(x + Math.sin(yaw) * 5, 1.5, z + Math.cos(yaw) * 5)
  light(x, z)
  renderer.render(scene, camera)
})

const lab = {
  life, layout, walker,
  hold: (on: boolean) => { held = on },
  /** Step on by `seconds` with the visitor at `x, z` (null: away). */
  run(seconds: number, at: number[] | null) {
    held = true
    for (let i = 0; i < seconds * 30; i++) life.update(1 / 30, at ? { x: at[0], z: at[1] } : null)
  },
  at: (id: string) => { const p = life.interactions.find((i) => i.zoneId === `npc:${id}`)!; return [p.x, p.z] },
  draw(from: number[], to: number[], fov = 40) {
    held = true
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(from[0], from[1], from[2])
    camera.lookAt(to[0], to[1], to[2])
    light(to[0], to[2])
    renderer.render(scene, camera)
  },
  /** Everybody in a row on the plaza, each at `t` seconds of the act named for them: to look at the poses. */
  row(acts: string[], t: number, yaw = 0, look = 0) {
    held = true
    const shown = life['shown']
    shown.forEach((p, i) => Object.assign(p, { x: (i - (shown.length - 1) / 2) * 1.3, y: 0, z: 2, yaw, act: acts[i % acts.length], time: t, speed: 1.2, look, far: 3 }))
    for (let i = 0; i < 30; i++) life['people']?.update(1 / 30, shown)
  },
  purse: () => ({ gold: wallet.gold, essence: wallet.essence, points: skillPoints(mastery) }),
  nextDay: () => { now += 86_400_000 },
  info: () => ({ ...life.info(), calls: renderer.info.render.calls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
}
declare global { interface Window { lab: typeof lab } }
window.lab = lab
