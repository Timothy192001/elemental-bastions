// The champions' ground by itself, every faction from the first sign to the scar. `?before`: as it was. `?ground=stone`, `?night`, `?row=0..3` (near).
import * as THREE from 'three'
import { BOSS_ATTACKS, BossGroundFx, placeZone, type BossZone } from '../../../bases/city-expansion/faction-siege-bosses/index.ts'
import { FACTION_IDS } from '../../../bases/core/index.ts'
import { overGround } from '../ground.ts'

const q = new URLSearchParams(location.search)
const [stone, night] = [q.get('ground') === 'stone', q.has('night')]
if (!q.has('before')) overGround(() => false)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(night ? 0x0a0f18 : 0x8fa6b5)
scene.add(new THREE.HemisphereLight(night ? 0x5a6c90 : 0xdfe8ff, night ? 0x2a2620 : 0x8a7a60, night ? 0.7 : 1.6), new THREE.DirectionalLight(night ? 0x9db4e0 : 0xfff0d8, night ? 0.35 : 2))
const map = await new THREE.TextureLoader().loadAsync(stone ? '/textures/monastery_stone_floor_col.jpg' : '/textures/sparse_grass_col.jpg').catch(() => null)
if (map) {
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(34, 34)
  map.colorSpace = THREE.SRGBColorSpace
}
const hill = (x: number, z: number): number => Math.sin(x * 0.25) * 0.15 + Math.cos(z * 0.3) * 0.12
const g = new THREE.PlaneGeometry(160, 160, 160, 160).rotateX(-Math.PI / 2)
const p = g.getAttribute('position')
for (let i = 0; i < p.count; i++) p.setY(i, hill(p.getX(i), p.getZ(i)))
g.computeVertexNormals()
scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : 0x5c6a34, roughness: 1 })))

const GAP = 19
const FACTIONS = FACTION_IDS
FACTIONS.forEach((faction, row) => {
  const fx = new BossGroundFx(faction, hill, 'low')
  scene.add(fx.root)
  fx.update(1) // (past its first half second, in which everything is seen)
  const z = (row - 1.5) * GAP
  // the slam at three moments, just struck, a scar, and the faction's second attack
  const slam = (x: number): BossZone => ({ ...placeZone(BOSS_ATTACKS[faction][0].zones[0], 0, 0, 0), x, z })
  const second = BOSS_ATTACKS[faction][1]
  const plan = second.zones.map((o) => placeZone(o, 2.5 * GAP, z - (second.zones[0].shape === 'disc' ? 0 : 8), 0))
  const T = 1.6
  // (the clock is one: what is to be seen late is laid early)
  fx.warn([slam(-1.5 * GAP - GAP)], 6 + T * 0.75)
  fx.warn([slam(1.5 * GAP)], 3)
  for (let i = 0; i < 180; i++) fx.update(1 / 60)
  for (let i = 0; i < 120; i++) fx.update(1 / 60)
  fx.warn([slam(-1.5 * GAP)], T)
  for (let i = 0; i < 50; i++) fx.update(1 / 60)
  fx.warn([slam(-0.5 * GAP)], 0.32)
  fx.warn(plan, T * 0.85)
  fx.warn([slam(0.5 * GAP)], 0.18)
  for (let i = 0; i < 18; i++) fx.update(1 / 60)
})
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 400)
const row = q.get('row')
const col = Number(q.get('col') ?? 1)
if (row) {
  const [x, z] = [(col - 2.5) * GAP, (Number(row) - 1.5) * GAP]
  camera.position.set(x, 4.2, z + 10)
  camera.lookAt(x, 0.6, z)
} else {
  camera.position.set(0, 88, 62)
  camera.lookAt(0, 0, 2)
}
renderer.render(scene, camera)
const lost = renderer.info.programs?.filter((o) => (o as unknown as { diagnostics?: unknown }).diagnostics).length
;(window as unknown as { lab: unknown }).lab = { ready: true, lost, programs: renderer.info.programs?.length }
