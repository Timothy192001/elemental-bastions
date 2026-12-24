// Dev-only viewer for the fortress pieces, outside the game build. `npm run dev`, then
// http://127.0.0.1:47321/src/bases/city-details/walls-gates-towers/lab/?faction=tide&tier=fortified
// Drive it through window.fortLab: show(faction, tier, detail), view(from, to), open(k), portcullis(k), info().
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { buildCityPerimeter, DAMAGE_TIERS, perimeterFromLayout, type CityPerimeter, type DamageTier } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8bccd)
scene.fog = new THREE.Fog(0xa8bccd, 90, 420)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.35
const sun = new THREE.DirectionalLight(0xffe6c4, 3)
sun.position.set(48, 62, 74)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.06
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 240 })
scene.add(sun, new THREE.HemisphereLight(0xcfe0f4, 0x6a5f4c, 0.9))
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x746b57, roughness: 0.95 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 900)
camera.position.set(0, 7, 78)
camera.lookAt(0, 6, 40)

let city: CityPerimeter | null = null

function frame(time = performance.now() / 1000): { calls: number; triangles: number } {
  city?.update(time)
  renderer.render(scene, camera)
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
}

const lab = {
  show(faction: FactionId, tier: DamageTier = 'intact', detail: 'full' | 'lite' = 'full', seed = 3) {
    city?.dispose()
    city = buildCityPerimeter(perimeterFromLayout(starterBaseLayout(faction, seed), { damageTier: tier, detail }))
    scene.add(city.group)
    return city.stats
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
    return frame(1.3)
  },
  open: (k: number) => city?.setOpen(k),
  portcullis: (k: number) => city?.setPortcullis(k),
  info: () => city && { stats: city.stats, modules: city.modules, geometries: renderer.info.memory.geometries },
  sun: (x: number, y: number, z: number) => sun.position.set(x, y, z),
}
declare global {
  interface Window {
    fortLab: typeof lab
  }
}
window.fortLab = lab

const asked = new URLSearchParams(location.search)
lab.show(
  FACTION_IDS.find((f) => f === asked.get('faction')) ?? 'stone',
  DAMAGE_TIERS.find((t) => t === asked.get('tier')) ?? 'intact',
)
if (!asked.has('still')) renderer.setAnimationLoop(() => frame())
