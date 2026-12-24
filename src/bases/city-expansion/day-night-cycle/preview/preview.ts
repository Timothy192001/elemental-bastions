// Dev only, never in the build: npm run dev, then
//   /src/bases/city-expansion/day-night-cycle/preview/?faction=tide&seed=1&quality=high&time=dusk
// A plain yard on the starter layout to judge light by. Drag to look round. `window.dayLab` is for scripts.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout, type Polygon } from '../../../layout/index.ts'
import { CITY_PHASES, PHASE_NAMES, cityLampSpots, createCityDayNight, type CityDayNightController, type CityLightQuality, type CityPhase } from '../index.ts'

const TONE: Record<FactionId, { wall: number; ground: number; roof: number }> = {
  stone: { wall: 0xd8bd98, ground: 0xc8b496, roof: 0x7c5136 },
  flame: { wall: 0x857a76, ground: 0x8c807a, roof: 0x3a2a28 },
  gale: { wall: 0xe4dfd2, ground: 0xcfd0c4, roof: 0x5b7286 },
  tide: { wall: 0xd2e0e8, ground: 0xc6d4dc, roof: 0x47647c },
}

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 600)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

const loader = new THREE.TextureLoader()
const picture = (name: string, color = false): THREE.Texture => {
  const t = loader.load(`/textures/${name}.jpg`)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  if (color) t.colorSpace = THREE.SRGBColorSpace
  return t
}
const wallMat = new THREE.MeshStandardMaterial({ map: picture('japanese_stone_wall_col', true), normalMap: picture('japanese_stone_wall_nor'), roughness: 0.92 })
const groundMat = new THREE.MeshStandardMaterial({ map: picture('monastery_stone_floor_col', true), roughness: 0.85 })
const roofMat = new THREE.MeshStandardMaterial({ map: picture('rock_tile_floor_col', true), roughness: 0.8 })

/** A box with its pictures at the same size on every face. */
function block(w: number, h: number, d: number, tile: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.getAttribute('uv')
  const n = g.getAttribute('normal')
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = Math.abs(n.getX(i)) > 0.5 ? [d, h] : Math.abs(n.getY(i)) > 0.5 ? [w, d] : [w, h]
    uv.setXY(i, (uv.getX(i) * a) / tile, (uv.getY(i) * b) / tile)
  }
  return g
}

let yard = new THREE.Group()
let city: CityDayNightController | null = null
let yaw = Math.PI
let pitch = 0.05
const eye = new THREE.Vector3(1.5, 2.4, 25)

function show(faction: FactionId, seed = 1, quality: CityLightQuality = 'high', time: number | CityPhase = 'dusk', dayLength = 90): void {
  city?.dispose()
  yard.traverse((o) => o instanceof THREE.Mesh && (o.geometry as THREE.BufferGeometry).dispose())
  yard.removeFromParent()
  yard = new THREE.Group()
  const layout = starterBaseLayout(faction, seed)
  const tone = TONE[faction]
  wallMat.color.set(tone.wall)
  groundMat.color.set(tone.ground)
  roofMat.color.set(tone.roof)
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    yard.add(mesh)
  }
  const ground = new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2)
  const uv = ground.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 65, uv.getY(i) * 65)
  put(ground, groundMat, 0, 0, 0)
  const solid = (area: Polygon, h: number, tile = 3): { x: number; z: number; w: number; d: number } => {
    const xs = area.map((p) => p.x)
    const zs = area.map((p) => p.z)
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    put(block(x1 - x0, h, z1 - z0, tile), wallMat, (x0 + x1) / 2, h / 2, (z0 + z1) / 2)
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }
  }
  for (const s of layout.walls.segments) {
    const b = solid(s.area, layout.walls.height)
    put(block(b.w + 0.4, 0.4, b.d + 0.4, 3), roofMat, b.x, layout.walls.height + 0.2, b.z)
  }
  for (const s of layout.solids) {
    if (s.id.startsWith('rail')) continue
    const b = solid(s.area, s.height)
    if (s.height < 4) continue
    const roof = new THREE.CylinderGeometry(0.5, 0.5 * Math.SQRT2 * 1.18, 1, 4, 1).rotateY(Math.PI / 4).toNonIndexed()
    roof.scale(b.w, 2.6, b.d)
    roof.computeVertexNormals()
    put(block(b.w + 0.7, 0.35, b.d + 0.7, 3), wallMat, b.x, s.height, b.z)
    put(roof, roofMat, b.x, s.height + 1.4, b.z)
  }
  scene.add(yard)
  city = createCityDayNight({ faction, seed, scene, quality, time, dayLength, spots: cityLampSpots(layout), wind: { x: 1.5, z: 0.6 } })
}

function draw(): void {
  const [w, h] = [innerWidth, innerHeight]
  composer.setPixelRatio(Math.min(devicePixelRatio, 2))
  composer.setSize(w, h)
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  camera.position.copy(eye)
  camera.lookAt(eye.x + Math.sin(yaw) * Math.cos(pitch), eye.y + Math.sin(pitch), eye.z + Math.cos(yaw) * Math.cos(pitch))
  if (city) renderer.toneMappingExposure = city.light.exposure
  renderer.info.reset()
  composer.render()
}
renderer.info.autoReset = false

const q = new URLSearchParams(location.search)
const asked = q.get('faction') as FactionId
const at = q.get('time')
show(FACTION_IDS.includes(asked) ? asked : 'tide', Number(q.get('seed') ?? 1), (q.get('quality') as CityLightQuality) ?? 'high', at === null ? 'golden-hour' : Number.isNaN(Number(at)) ? (at as CityPhase) : Number(at))

const nav = document.createElement('nav')
for (const p of CITY_PHASES) {
  const b = document.createElement('button')
  b.textContent = PHASE_NAMES[p]
  b.onclick = () => city?.setTimeOfDay(p, { over: 4 })
  nav.append(b)
}
document.body.append(nav)

let running = q.get('still') === null
let last = performance.now()
renderer.setAnimationLoop((now) => {
  if (!running) return
  city?.follow(eye.x + Math.sin(yaw) * 10, 0, eye.z + Math.cos(yaw) * 10)
  city?.update((now - last) / 1000)
  last = now
  draw()
})
addEventListener('pointermove', (e) => {
  if (!e.buttons) return
  yaw += e.movementX * 0.004
  pitch = Math.max(-0.6, Math.min(1.5, pitch + e.movementY * 0.004))
})

const count = (): object => ({ ...city?.info(), calls: renderer.info.render.calls, programs: renderer.info.programs?.length, ...renderer.info.memory })
Object.assign(window, {
  dayLab: {
    show,
    /** Goes to `time`, lets the lamps burn for `seconds`, and draws once from `from` toward `to`. */
    shot(time: number | CityPhase, seconds: number, from: [number, number, number], to: [number, number, number]) {
      running = false
      nav.style.display = 'none'
      eye.set(...from)
      yaw = Math.atan2(to[0] - from[0], to[2] - from[2])
      pitch = Math.atan2(to[1] - from[1], Math.hypot(to[0] - from[0], to[2] - from[2]))
      if (city) {
        city.paused = true
        city.follow(eye.x + Math.sin(yaw) * 10, 0, eye.z + Math.cos(yaw) * 10)
        city.setTimeOfDay(time)
        for (let t = 0; t < seconds; t += 0.05) city.update(0.05)
      }
      draw()
      return count()
    },
    quality: (v: CityLightQuality) => city?.setQuality(v),
    clear() {
      city?.dispose()
      city = null
      draw()
      return { ...count(), sceneFog: scene.fog === null }
    },
  },
})
