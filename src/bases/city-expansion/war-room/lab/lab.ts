// Dev only (npm run dev, then /src/bases/city-expansion/war-room/lab/): one War Room to look at and walk in. Not in the
// build. ?faction=flame&seed=3&low=1&night=1. WASD or the arrows to walk, drag to look, E or a tap to use. Pictures and
// checks: lab/check.cjs, through window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS } from '../../../core/index.ts'
import { troopCounts } from '../../../army/roster/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { BaseWalker, noInput } from '../../../walker/index.ts'
import { cityFromLayout, createWarRoom, updateTacticalTable, type WarRoomStatus } from '../index.ts'
import { picturesHeld } from '../materials.ts'

const query = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === query.get('faction')) ?? 'stone'
const seed = Number(query.get('seed') ?? 1)
const night = query.has('night')
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const air = night ? 0x141c2b : 0xa9bccb
scene.background = new THREE.Color(air)
scene.fog = new THREE.Fog(air, 40, 160)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = night ? 0.12 : 0.65
const sun = new THREE.DirectionalLight(night ? 0x8fa9d8 : 0xffe7c4, night ? 0.5 : 3.1)
sun.position.set(11, 17, 15)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 })
scene.add(sun, new THREE.HemisphereLight(0xcfe0f4, 0x6e6250, night ? 0.12 : 0.75))
const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 300)

let status: WarRoomStatus = {
  troops: troopCounts([{ role: 'vanguard', tier: 1, count: 18 }, { role: 'ranged', tier: 2, count: 9 }, { role: 'shieldbearer', tier: 1, count: 12 }, { role: 'breacher', tier: 3, count: 4 }]),
  capacity: 60, defense: { walls: 0.82, turretsReady: 5, turretsTotal: 6 }, trophies: 1460,
}
renderer.render(scene, camera)
/** What the lab itself holds, before there is a War Room. */
const empty = { ...renderer.info.memory }
const t0 = performance.now()
const room = createWarRoom({ faction, seed, detail: query.has('low') ? 'low' : 'high', read: () => status })
const buildMs = performance.now() - t0
room.setDaylight(night ? 0 : 1)
scene.add(room.group)

const prompt = document.createElement('button')
prompt.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);min-height:48px;padding:0 22px;border:0;border-radius:10px;background:#1b1713;color:#f3e6c8;font:600 16px sans-serif'
prompt.hidden = true
document.body.append(prompt)
const walker = new BaseWalker({
  colliders: room.colliders, points: [...room.interactions], spawn: room.layout.entrance,
  onInteract: (zone) => void room.interact(zone),
  onPrompt: (p) => { prompt.hidden = !p; prompt.textContent = p?.label ?? '' },
})
prompt.onclick = () => walker.interactions.tap()
const input = noInput()
const keys = new Set<string>()
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'KeyE' && !e.repeat) input.interact = true })
addEventListener('keyup', (e) => keys.delete(e.code))
let drag: { x: number; y: number } | null = null
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY } })
addEventListener('pointerup', () => { drag = null })
addEventListener('pointermove', (e) => {
  if (!drag) return
  input.lookX += (e.clientX - drag.x) * 0.006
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

let held = false
function step(dt: number): void {
  const down = (...codes: string[]): number => (codes.some((c) => keys.has(c)) ? 1 : 0)
  if (!room.ui?.isOpen) {
    input.moveX = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')
    input.moveY = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
    walker.update(dt, input)
  }
  Object.assign(input, { interact: false, lookX: 0, lookY: 0, wheel: 0 })
  room.update(dt)
  if (held) return
  const { x, z } = walker.state, yaw = walker.orbit.yaw
  camera.position.set(x, 1.66, z)
  camera.lookAt(x + Math.sin(yaw) * 5, 1.45, z + Math.cos(yaw) * 5)
}
let last = performance.now()
renderer.setAnimationLoop((t) => {
  const dt = Math.min(0.05, (t - last) / 1000)
  last = t
  if (held) return
  step(dt)
  renderer.render(scene, camera)
})

const lab = {
  room, walker,
  hold(on: boolean): void { held = on },
  shoot(from: [number, number, number], to: [number, number, number], fov = 50): void {
    held = true
    camera.fov = fov
    camera.position.set(...from)
    camera.lookAt(...to)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  },
  step(n: number, dt = 1 / 30): void { for (let i = 0; i < n; i++) step(dt) },
  set(s: Partial<WarRoomStatus>): void { status = { ...status, ...s }; room.refresh() },
  city(other: number, turrets: number, animate = true): void { updateTacticalTable(room, cityFromLayout(starterBaseLayout(faction, other), turrets), undefined, animate) },
  info: () => ({ ...room.info(), calls: renderer.info.render.calls, drawn: renderer.info.render.triangles, buildMs: Math.round(buildMs), pictures: picturesHeld(), programs: renderer.info.programs?.length }),
  empty,
  memory: () => ({ ...renderer.info.memory }),
}
declare global { interface Window { lab: typeof lab } }
window.lab = lab
