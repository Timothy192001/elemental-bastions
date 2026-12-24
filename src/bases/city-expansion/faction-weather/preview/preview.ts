// Dev only, never in the build: npm run dev, then
//   /src/bases/city-expansion/faction-weather/preview/?faction=tide&seed=1&quality=high
// Drag to look round. `window.weatherLab` is for scripts (pictures, frame cost).
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../../core/index.ts'
import { createFactionWeather, type FactionWeatherSystem, type WeatherQuality } from '../index.ts'
import { NOISE_SIZE, noisePixels } from '../textures.ts'

const LAND: Record<FactionId, { color: number; rock: number; rough: number }> = {
  tide: { color: 0xe6eef5, rock: 0x8fa2b4, rough: 0.75 },
  stone: { color: 0xb98a5e, rock: 0xa9805c, rough: 0.95 },
  flame: { color: 0x2b2524, rock: 0x35302f, rough: 0.7 },
  gale: { color: 0x7d9455, rock: 0x8d9290, rough: 0.95 },
}

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 700)
const sun = new THREE.DirectionalLight()
const fill = new THREE.HemisphereLight()
const fog = new THREE.Fog(0xffffff)
scene.fog = fog
scene.add(sun, fill)

// plain ground and boulders to judge light, haze and scale against
const noise = noisePixels()
const grey = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4)
for (let i = 0; i < NOISE_SIZE * NOISE_SIZE; i++) {
  const v = 150 + (noise[i * 4] * 0.5 + noise[i * 4 + 3] * 0.5 - 128) * 0.7
  grey.set([v, v, v, 255], i * 4)
}
const grain = new THREE.DataTexture(grey, NOISE_SIZE, NOISE_SIZE)
grain.wrapS = grain.wrapT = THREE.RepeatWrapping
grain.magFilter = THREE.LinearFilter
grain.minFilter = THREE.LinearMipmapLinearFilter
grain.generateMipmaps = true
grain.anisotropy = 8
grain.repeat.set(60, 60)
grain.needsUpdate = true
const land = new THREE.MeshStandardMaterial({ map: grain, bumpMap: grain, bumpScale: 1 })
const ground = new THREE.PlaneGeometry(700, 700, 140, 140).rotateX(-Math.PI / 2)
const pos = ground.getAttribute('position')
const height = (x: number, z: number): number => {
  const out = Math.max(0, Math.hypot(x, z) - 35)
  return (Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) + 0.5 * Math.sin(x * 0.07 + z * 0.05) + 1.1) * Math.min(26, out * 0.12)
}
for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)))
ground.computeVertexNormals()
scene.add(new THREE.Mesh(ground, land))
const stone = new THREE.SphereGeometry(1, 40, 28)
const sp = stone.getAttribute('position')
for (let i = 0; i < sp.count; i++) {
  const [x, y, z] = [sp.getX(i), sp.getY(i), sp.getZ(i)]
  const k = 1 + 0.16 * Math.sin(x * 3.1 + y * 2) + 0.12 * Math.sin(z * 4.3 - y * 3) + 0.05 * Math.sin(x * 11 + z * 9)
  sp.setXYZ(i, x * k, y * k * 0.8, z * k)
}
stone.computeVertexNormals()
const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.9, bumpMap: grain, bumpScale: 1.5 })
const rocks = new THREE.InstancedMesh(stone, rockMat, 70)
const rnd = makeRng(5)
const m = new THREE.Matrix4()
for (let i = 0; i < rocks.count; i++) {
  const a = rnd() * 6.283
  const r = 9 + rnd() * 90
  const s = 0.4 + rnd() ** 3 * 4
  const [x, z] = [Math.sin(a) * r, Math.cos(a) * r]
  m.compose(new THREE.Vector3(x, height(x, z) + s * 0.2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd())), new THREE.Vector3(s, s, s))
  rocks.setMatrixAt(i, m)
}
scene.add(rocks)

let system: FactionWeatherSystem | null = null
let yaw = 0
let pitch = 0.12

function show(faction: FactionId, seed = 1, quality: WeatherQuality = 'medium'): void {
  system?.dispose()
  system = createFactionWeather({ scene, faction, seed, quality })
  const l = system.light
  sun.position.set(...l.sunDirection)
  sun.color.set(l.sunColor)
  sun.intensity = l.sunIntensity
  fill.color.set(l.skyColor)
  fill.groundColor.set(l.groundColor)
  fill.intensity = l.hemiIntensity
  fog.color.set(l.fogColor)
  fog.near = l.fogNear
  fog.far = l.fogFar
  renderer.toneMappingExposure = l.exposure
  land.color.set(LAND[faction].color)
  land.roughness = LAND[faction].rough
  rockMat.color.set(LAND[faction].rock)
  // start by looking a little to one side of the light
  yaw = Math.atan2(l.sunDirection[0], l.sunDirection[2]) + 0.35
}

function draw(): void {
  const [w, h] = [innerWidth, innerHeight]
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  camera.position.set(0, 2.2, 0)
  camera.lookAt(Math.sin(yaw) * Math.cos(pitch), 2.2 + Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
  renderer.render(scene, camera)
}

const q = new URLSearchParams(location.search)
const asked = q.get('faction') as FactionId
show(FACTION_IDS.includes(asked) ? asked : 'tide', Number(q.get('seed') ?? 1), (q.get('quality') as WeatherQuality) ?? 'high')

let running = q.get('still') === null
let last = performance.now()
renderer.setAnimationLoop((now) => {
  if (!running) return
  system?.update((now - last) / 1000)
  last = now
  draw()
})
addEventListener('pointermove', (e) => {
  if (!e.buttons) return
  yaw -= e.movementX * 0.004
  pitch = Math.max(-0.6, Math.min(1.5, pitch + e.movementY * 0.004))
})

Object.assign(window, {
  weatherLab: {
    show,
    /** Runs `seconds` of weather, then draws once looking `turn` radians from the sun. */
    shot(seconds: number, turn: number, up: number) {
      running = false
      for (let t = 0; t < seconds; t += 0.05) system?.update(0.05)
      const s = system?.light.sunDirection ?? [0, 0, 1]
      yaw = Math.atan2(s[0], s[2]) + turn
      pitch = up
      draw()
      return { ...system?.info(), programs: renderer.info.programs?.length, calls: renderer.info.render.calls, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }
    },
    quality: (v: WeatherQuality) => system?.setWeatherQuality(v),
    clear() {
      system?.dispose()
      system = null
      draw()
      return { textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, programs: renderer.info.programs?.length }
    },
  },
})
