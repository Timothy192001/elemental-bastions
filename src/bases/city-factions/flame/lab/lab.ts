// Dev-only viewer, outside the game build. `npm run dev`, then
// http://127.0.0.1:47321/src/bases/city-factions/flame/lab/?tier=5&faction=flame&detail=lite
// Drive it through window.flameLab: show(config), view(from, to, time), light(id), info().
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS } from '../../../core/index.ts'
import { buildFlameCitySkin, type FlameCityConfig, type FlameCitySkin, type FlameTier } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.fog = new THREE.Fog(0, 60, 320)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
const sun = new THREE.DirectionalLight(0xffffff, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.06
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 })
const sky = new THREE.HemisphereLight(0xffffff, 0x5a4c44, 1)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: 0x4d443d, roughness: 0.96 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(sun, sky, ground)
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 900)
let city: FlameCitySkin | null = null

const LIGHT = {
  day: { back: 0xa9b4bd, sun: 0xffeed8, k: 3, at: [60, 75, 70], sky: 0.9, env: 0.35 },
  dusk: { back: 0x4a3238, sun: 0xff9a5c, k: 1.9, at: [80, 26, 50], sky: 0.42, env: 0.2 },
} as const

function draw(): { calls: number; triangles: number } {
  renderer.render(scene, camera)
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
}

const lab = {
  show(config: Partial<FlameCityConfig> = {}) {
    city?.dispose()
    const from = performance.now()
    city = buildFlameCitySkin({ seed: 3, tier: 4, ...config })
    scene.add(city.group)
    return { ms: Math.round(performance.now() - from), ...city.stats }
  },
  light(id: keyof typeof LIGHT) {
    const l = LIGHT[id]
    scene.background = new THREE.Color(l.back)
    scene.fog?.color.set(l.back)
    sun.color.set(l.sun)
    sun.intensity = l.k
    sun.position.set(l.at[0], l.at[1], l.at[2])
    sky.intensity = l.sky
    scene.environmentIntensity = l.env
  },
  view(from: [number, number, number], to: [number, number, number], time = 7) {
    if (city) city.materials.clock.uTime.value = time
    camera.position.set(...from)
    camera.lookAt(...to)
    return draw()
  },
  info: () => ({ ...renderer.info.memory, programs: renderer.info.programs?.length }),
  clear() {
    city?.dispose()
    city = null
    return draw()
  },
}
declare global {
  interface Window {
    flameLab: typeof lab
  }
}
window.flameLab = lab

const asked = new URLSearchParams(location.search)
const tier = Number(asked.get('tier'))
lab.light(asked.get('light') === 'day' ? 'day' : 'dusk')
lab.show({
  tier: (tier >= 1 && tier <= 5 ? tier : 4) as FlameTier,
  faction: FACTION_IDS.find((f) => f === asked.get('faction')) ?? 'flame',
  detail: asked.get('detail') === 'lite' ? 'lite' : 'full',
})
lab.view([0, 6, 78], [0, 7, 40])
if (!asked.has('still')) {
  const clock = new THREE.Clock()
  renderer.setAnimationLoop(() => {
    city?.update(clock.getDelta())
    draw()
  })
}
