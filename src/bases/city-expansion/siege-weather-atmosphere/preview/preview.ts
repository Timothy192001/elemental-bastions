// Dev only, never in the build: npm run dev, then
//   /src/bases/city-expansion/siege-weather-atmosphere/preview/?faction=tide&quality=high&siege=0
// Drag to look round. `window.siegeWeatherLab` is for scripts (pictures, counts).
import * as THREE from 'three'
import '../../../../game/atmosphere.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { LAYOUT, starterBaseLayout } from '../../../layout/index.ts'
import { createSiegeWeather, isSiegeWeatherQuality, type SiegeWeather, type SiegeWeatherQuality } from '../index.ts'

const LAND: Record<FactionId, { ground: number; wall: number; roof: number; horizon: number; zenith: number; sun: number; fog: number }> = {
  tide: { ground: 0xd8e2ea, wall: 0xbfd0dc, roof: 0x3f6f96, horizon: 0xc9dbe8, zenith: 0x4f82b4, sun: 0xfff0dc, fog: 0xbfd2e0 },
  stone: { ground: 0xb48a5c, wall: 0xb39a78, roof: 0x4d6650, horizon: 0xf0cd98, zenith: 0x4f86bc, sun: 0xffd9a0, fog: 0xd9b98a },
  flame: { ground: 0x453a36, wall: 0x635552, roof: 0x4a2422, horizon: 0xc98a66, zenith: 0x44536e, sun: 0xffc090, fog: 0x9c7768 },
  gale: { ground: 0x7e9650, wall: 0xd9d2c0, roof: 0x6a8296, horizon: 0xcfe2f0, zenith: 0x2f74bd, sun: 0xfff4e0, fog: 0xc0d4e2 },
}

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 700)
const sun = new THREE.DirectionalLight(0xffffff, 3.4)
sun.position.set(34, 40, 30)
const fill = new THREE.HemisphereLight(0xc4d8ec, 0x8a7458, 1.5)
const fog = new THREE.Fog(0xffffff, 60, 420)
scene.fog = fog
scene.add(sun, fill)

const skyColors = { uH: { value: new THREE.Color() }, uZ: { value: new THREE.Color() } }
const sky = new THREE.Mesh(new THREE.SphereGeometry(360, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: skyColors,
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vP; uniform vec3 uH; uniform vec3 uZ;
    void main(){ float h = max(normalize(vP).y, 0.0); gl_FragColor = vec4(mix(uH, uZ, 1.0 - exp(-h * 3.2)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
}))
scene.add(sky)

let yard = new THREE.Group()
let weather: SiegeWeather | null = null
let yaw = 0.35
let pitch = 0.1
const eye = new THREE.Vector3(3, 2.4, -14)

/** The faction's starter base as plain blocks: enough to judge scale, light and what passes over the walls. */
function build(faction: FactionId): void {
  scene.remove(yard)
  yard.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose()
  })
  yard = new THREE.Group()
  const land = LAND[faction]
  const wall = new THREE.MeshStandardMaterial({ color: land.wall, roughness: 0.95 })
  const roof = new THREE.MeshStandardMaterial({ color: land.roof, roughness: 0.8 })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: land.ground, roughness: 1 }))
  yard.add(floor)
  const base = starterBaseLayout(faction, 1)
  const block = (area: readonly { x: number; z: number }[], h: number, m: THREE.Material, y = 0): void => {
    const shape = new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z)))
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), m)
    mesh.position.y = y
    yard.add(mesh)
  }
  for (const s of base.walls.segments) block(s.area, LAYOUT.wallHeight, wall)
  for (const s of base.solids) {
    block(s.area, s.height, wall)
    if (s.height > 2.5) block(s.area, 0.5, roof, s.height)
  }
  scene.add(yard)
  sun.color.set(land.sun)
  fog.color.set(land.fog)
  skyColors.uH.value.set(land.horizon)
  skyColors.uZ.value.set(land.zenith)
}

function show(faction: FactionId, quality: SiegeWeatherQuality, siege: number): void {
  weather?.dispose()
  build(faction)
  weather = createSiegeWeather({ scene, faction, quality, sun, fill, fog, sunDirection: sun.position })
  weather.setSiegeIntensity(siege, true)
}

function draw(): void {
  const [w, h] = [innerWidth, innerHeight]
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(w, h, false)
  renderer.toneMappingExposure = weather?.grade.exposure ?? 1
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  camera.position.copy(eye)
  camera.lookAt(eye.x + Math.sin(yaw) * Math.cos(pitch), eye.y + Math.sin(pitch), eye.z + Math.cos(yaw) * Math.cos(pitch))
  renderer.render(scene, camera)
}

const q = new URLSearchParams(location.search)
const form = document.querySelector('form') as HTMLFormElement
const field = (name: string): HTMLInputElement => form.elements.namedItem(name) as HTMLInputElement
for (const f of FACTION_IDS) (form.elements.namedItem('faction') as HTMLSelectElement).add(new Option(f, f))
const asked = q.get('faction') as FactionId
field('faction').value = FACTION_IDS.includes(asked) ? asked : 'tide'
field('quality').value = isSiegeWeatherQuality(q.get('quality')) ? (q.get('quality') as string) : 'high'
field('siege').value = q.get('siege') ?? '0'
const fromForm = (): void => show(field('faction').value as FactionId, field('quality').value as SiegeWeatherQuality, Number(field('siege').value))
fromForm()
field('faction').addEventListener('change', fromForm)
field('quality').addEventListener('change', () => weather?.setQuality(field('quality').value as SiegeWeatherQuality))
field('siege').addEventListener('input', () => weather?.setSiegeIntensity(Number(field('siege').value)))

let running = true
let last = performance.now()
renderer.setAnimationLoop((now) => {
  if (!running) return
  weather?.update((now - last) / 1000)
  last = now
  draw()
})
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!e.buttons) return
  yaw -= e.movementX * 0.004
  pitch = Math.max(-0.6, Math.min(1.5, pitch + e.movementY * 0.004))
})

const counts = (): object => ({
  ...weather?.info(), programs: renderer.info.programs?.length, calls: renderer.info.render.calls,
  textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries,
  sun: sun.intensity, fill: fill.intensity, fogNear: fog.near, fogFar: fog.far, fogColor: fog.color.getHex(),
})

Object.assign(window, {
  siegeWeatherLab: {
    show,
    /** Runs `seconds` of weather, then draws once. */
    shot(seconds: number, look: { yaw?: number; pitch?: number; eye?: [number, number, number] } = {}) {
      running = false
      form.hidden = true
      form.style.display = 'none'
      yaw = look.yaw ?? yaw
      pitch = look.pitch ?? pitch
      if (look.eye) eye.set(...look.eye)
      for (let t = 0; t < seconds; t += 0.05) weather?.update(0.05)
      draw()
      return counts()
    },
    siege: (k: number) => weather?.setSiegeIntensity(k),
    quality: (v: SiegeWeatherQuality) => weather?.setQuality(v),
    clear() {
      weather?.dispose()
      weather = null
      draw()
      return counts()
    },
  },
})
