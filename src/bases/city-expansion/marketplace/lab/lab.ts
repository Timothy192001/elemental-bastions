// Dev only (npm run dev, then /src/bases/city-expansion/marketplace/lab/): one Marketplace to look at and walk in. Not
// in the build. ?faction=flame&seed=3&low=1&nobody=1. WASD or the arrows to walk, drag to look, E or a tap to trade.
// Pictures: lab/shots.cjs, through window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { newWallet, type Wallet } from '../../../economy/wallet/index.ts'
import { BaseWalker, noInput } from '../../../walker/index.ts'
import { createMarketplace, type MarketState, type MarketplaceModule } from '../index.ts'
import { surfacesHeld } from '../materials.ts'

const query = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === query.get('faction')) ?? 'stone'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.fog = new THREE.Fog(0xa9bccb, 40, 160)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.65
const sun = new THREE.DirectionalLight(0xffe7c4, 3.1)
sun.position.set(13, 19, 15)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 })
const sky = new THREE.HemisphereLight(0xcfe0f4, 0x6e6250, 0.75)
scene.add(sun, sky)
const land = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
land.receiveShadow = true
scene.add(land)
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300)

let wallet: Wallet = newWallet({ gold: 1240, essence: 85, shards: 23 })
let state: MarketState | null = null
let clock: number | null = null
let market: MarketplaceModule
let walker: BaseWalker
let buildMs = 0
let pinned = false
const input = noInput()
const prompt = document.createElement('button')
prompt.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);min-height:48px;padding:0 22px;border:0;border-radius:10px;background:#1b1713;color:#f3e6c8;font:600 16px sans-serif'
prompt.hidden = true
prompt.onclick = () => walker.interactions.tap()
document.body.append(prompt)

function put(f: FactionId, seed: number, low: boolean, nobody: boolean): void {
  market?.dispose()
  const t = performance.now()
  market = createMarketplace({
    faction: f, seed, detail: low ? 'low' : 'high', merchant: nobody ? null : undefined,
    host: {
      read: () => ({ wallet, market: state, caps: { gold: 6000, essence: 1200 } }),
      commit: (next) => { ({ wallet, market: state } = next); return true },
      now: () => clock ?? Date.now(),
    },
  })
  buildMs = performance.now() - t
  scene.add(market.group)
  walker = new BaseWalker({
    colliders: market.colliders, points: [...market.interactions], spawn: market.layout.entrance,
    onInteract: (zone) => void market.interact(zone),
    onPrompt: (p) => { prompt.hidden = !p; prompt.textContent = p?.label ?? '' },
  })
}
put(faction, Number(query.get('seed') ?? 1), query.has('low'), query.has('nobody'))

const keys = new Set<string>()
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'KeyE' && !e.repeat) input.interact = true })
addEventListener('keyup', (e) => keys.delete(e.code))
let drag: { x: number; y: number } | null = null
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY } })
addEventListener('pointerup', () => { drag = null })
addEventListener('pointermove', (e) => {
  if (!drag) return
  input.lookX += (e.clientX - drag.x) * 0.006
  input.lookY += (e.clientY - drag.y) * 0.006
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
  const down = (...codes: string[]): number => (codes.some((c) => keys.has(c)) ? 1 : 0)
  if (!market.ui?.isOpen) {
    input.moveX = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')
    input.moveY = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
    walker.update(dt, input)
  }
  Object.assign(input, { interact: false, lookX: 0, lookY: 0, wheel: 0 })
  const { x, z } = walker.state
  if (!pinned) {
    const yaw = walker.orbit.yaw
    camera.position.set(x - Math.sin(yaw) * 0.1, 1.66, z - Math.cos(yaw) * 0.1)
    camera.lookAt(x + Math.sin(yaw) * 5, 1.6, z + Math.cos(yaw) * 5)
  }
  market.update(dt, { x, z })
}

let last = performance.now()
let held = false
renderer.setAnimationLoop((t) => {
  if (held) return
  step(Math.min(0.05, Math.max(0.001, (t - last) / 1000)))
  last = t
  renderer.render(scene, camera)
})

const lab = {
  put,
  get market() { return market },
  get walker() { return walker },
  get wallet() { return wallet },
  get state() { return state },
  setClock(ms: number | null) { clock = ms },
  hold(on: boolean) { held = on },
  night(on: boolean) {
    sun.intensity = on ? 0.35 : 3.1
    sun.color.setHex(on ? 0x9db8e8 : 0xffe7c4)
    sky.intensity = on ? 0.25 : 0.75
    scene.environmentIntensity = on ? 0.1 : 0.65
    scene.background = new THREE.Color(on ? 0x0d1420 : 0xa9bccb)
    scene.fog!.color.set(on ? 0x0d1420 : 0xa9bccb)
    market.setDaylight(on ? 0 : 1)
  },
  /** A still from a fixed camera, `seconds` further on; the visitor stands at `at`. */
  shoot(from: number[], to: number[], seconds = 1, fov = 45, at?: number[]) {
    held = pinned = true
    if (at) { walker.state.x = at[0]; walker.state.z = at[1] }
    for (let i = 0; i < seconds * 30; i++) step(1 / 30)
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(from[0], from[1], from[2])
    camera.lookAt(to[0], to[1], to[2])
    renderer.render(scene, camera)
  },
  info: () => ({ ...market.info(), buildMs: Math.round(buildMs), calls: renderer.info.render.calls, drawn: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length, surfaces: surfacesHeld() }),
}
declare global { interface Window { lab: typeof lab } }
window.lab = lab
