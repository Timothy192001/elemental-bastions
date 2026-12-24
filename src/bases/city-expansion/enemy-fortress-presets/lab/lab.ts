// Dev-only viewer, outside the game build. `npm run dev`, then
// http://127.0.0.1:47321/src/bases/city-expansion/enemy-fortress-presets/lab/?faction=tide
// Drag to turn, wheel to go nearer. window.fortressLab: show(faction, detail), view(from, to), fall(id), rise(id), gate(id, k),
// marks(on) (spawns, turrets, capture zone), info().
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { buildEnemyFortress, enemyFortress, type FortressModel } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)

const LOOK: Readonly<Record<FactionId, { sky: number; land: number; sun: number; from: [number, number, number]; power: number; exposure: number }>> = {
  stone: { sky: 0xb9c7cf, land: 0x6b6f48, sun: 0xffe4bd, from: [58, 62, 70], power: 3.2, exposure: 1 },
  flame: { sky: 0x8a6256, land: 0x453833, sun: 0xffb68c, from: [70, 44, 60], power: 4, exposure: 1.3 },
  gale: { sky: 0xb4cde4, land: 0x9a925f, sun: 0xfff0d2, from: [52, 70, 74], power: 3.1, exposure: 0.92 },
  tide: { sky: 0xb7ccda, land: 0xc6d6de, sun: 0xfff0e0, from: [-56, 52, 76], power: 2.8, exposure: 0.88 },
}

const scene = new THREE.Scene()
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.35
const sun = new THREE.DirectionalLight(0xffffff, 3)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.normalBias = 0.06
Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 260 })
const land = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ roughness: 0.96 }))
land.rotation.x = -Math.PI / 2
land.position.y = -0.03
land.receiveShadow = true
scene.add(sun, new THREE.HemisphereLight(0xcfe0f4, 0x6a5f4c, 0.9), land)
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.3, 900)
camera.position.set(46, 40, 96)
const orbit = new OrbitControls(camera, renderer.domElement)
orbit.target.set(0, 4, 0)

let faction: FactionId = 'stone'
let model: FortressModel | null = null
const marks = new THREE.Group()
marks.visible = false
scene.add(marks)

function pin(x: number, y: number, z: number, color: number, r: number, h: number): void {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), new THREE.MeshBasicMaterial({ color }))
  m.position.set(x, y + h / 2, z)
  marks.add(m)
}

const lab = {
  show(next: FactionId, detail: 'full' | 'lite' = 'full') {
    model?.dispose()
    faction = next
    const fort = enemyFortress(faction)
    const look = LOOK[faction]
    scene.background = new THREE.Color(look.sky)
    scene.fog = new THREE.Fog(look.sky, 130, 520)
    ;(land.material as THREE.MeshStandardMaterial).color.set(look.land)
    sun.color.set(look.sun)
    sun.intensity = look.power
    sun.position.set(...look.from)
    renderer.toneMappingExposure = look.exposure
    const t = performance.now()
    model = buildEnemyFortress(fort, { detail })
    const ms = performance.now() - t
    scene.add(model.group)
    marks.clear()
    for (const s of fort.spawns) pin(s.x, s.y, s.z, s.role === 'champion' ? 0xffd040 : s.role === 'relief' ? 0xff70d0 : 0xff4040, 0.4, 2)
    for (const m of fort.turrets) pin(m.x, m.y - 0.6, m.z, 0x40a0ff, 0.6, 1.2)
    const { x, y, z } = fort.capture
    pin(x, y, z, 0x40ff80, 0.5, 5)
    return { ...model.stats(), ms: Math.round(ms) }
  },
  view(from: [number, number, number], to: [number, number, number], time = 1.3) {
    renderer.setAnimationLoop(null)
    camera.position.set(...from)
    camera.lookAt(...to)
    model?.update(time)
    renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries }
  },
  fall: (id: string) => model?.setBroken(id, true),
  rise: (id: string) => model?.setBroken(id, false),
  gate: (id: 'war-gate' | 'inner-gate', k: number) => model?.setGate(id, k),
  marks: (on: boolean) => {
    marks.visible = on
  },
  info: () => ({ faction, stats: model?.stats(), parts: enemyFortress(faction).parts.map((p) => p.id), programs: renderer.info.programs?.length }),
}
declare global {
  interface Window {
    fortressLab: typeof lab
  }
}
window.fortressLab = lab

const asked = new URLSearchParams(location.search)
lab.show(FACTION_IDS.find((f) => f === asked.get('faction')) ?? 'stone', asked.get('detail') === 'lite' ? 'lite' : 'full')
if (!asked.has('still')) {
  renderer.setAnimationLoop(() => {
    orbit.update()
    model?.update(performance.now() / 1000)
    renderer.render(scene, camera)
  })
}
