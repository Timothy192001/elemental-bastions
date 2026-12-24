// Dev only (`npm run dev`, then /src/bases/city-expansion/city-water-reflections/lab/?faction=tide&what=court): the
// liquids in a small courtyard, or on the channels of a whole city's ground. Nothing imports this, so it is not in the
// build. `window.lab` is for scripts (check.cjs).
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createCityGroundLayout } from '../../../city-details/ground-cobbles-paths/index.ts'
import { createCityLiquids, dressCityCanals, type LiquidQuality, type LiquidSurface } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 900)
const controls = new OrbitControls(camera, renderer.domElement)
const hemi = new THREE.HemisphereLight(0xcfe2f2, 0x6d6553, 0.9)
const sun = new THREE.DirectionalLight(0xffe6c4, 3.2)
sun.position.set(-16, 20, -26)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 90 })
sun.shadow.normalBias = 0.04
scene.add(hemi, sun)

// a plain sky for the water to mirror
const dome = new THREE.Mesh(
  new THREE.SphereGeometry(600, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uLow: { value: new THREE.Color(0xb9cbd6) }, uTop: { value: new THREE.Color(0x4f86b8) } },
    vertexShader: 'varying vec3 v;\nvoid main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 v; uniform vec3 uLow, uTop;\nvoid main() { gl_FragColor = vec4(mix(uLow, uTop, pow(max(normalize(v).y, 0.0), 0.6)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }),
)
const maker = new THREE.PMREMGenerator(renderer)
{
  const only = new THREE.Scene()
  only.add(dome)
  scene.environment = maker.fromScene(only, 0.02, 1, 1300).texture
}
scene.environmentIntensity = 0.6
scene.add(dome)
scene.fog = new THREE.FogExp2(0xb9cbd6, 0.0035)

const STONE: Record<FactionId, number> = { stone: 0x7d7a68, flame: 0x4a4341, gale: 0xbdb7a6, tide: 0xa9b6bb }

/** A channel, a pool and what lies open round a city, with bare stone about them. */
const COURT: Record<FactionId, LiquidSurface[]> = {
  stone: [
    { liquid: 'canal', shape: 'channel', width: 2.6, length: 15, x: -4, y: -0.3, z: -2.5 },
    { liquid: 'canal', shape: 'fall', width: 2.6, drop: 0.5, x: -4, y: -0.3, z: 5 },
    { liquid: 'canal', shape: 'channel', width: 2.6, length: 7, x: -4, y: -0.8, z: 8.5 },
    { liquid: 'basin', shape: 'pool', radius: 3, x: 3.5, y: 0.4, z: 1 },
  ],
  flame: [
    { liquid: 'forge', shape: 'channel', width: 2.6, length: 15, x: -4, y: -0.3, z: -2.5 },
    { liquid: 'forge', shape: 'fall', width: 2.6, drop: 0.5, x: -4, y: -0.3, z: 5 },
    { liquid: 'forge', shape: 'channel', width: 2.6, length: 7, x: -4, y: -0.8, z: 8.5 },
    { liquid: 'crucible', shape: 'pool', radius: 3, x: 3.5, y: 0.4, z: 1 },
  ],
  tide: [
    { liquid: 'coast', shape: 'channel', width: 40, length: 40, y: -0.35, banks: 'all', shore: 2.5 },
    { liquid: 'ice', shape: 'pool', radius: 5, x: 3.5, y: -0.24, z: 1, ragged: 0.8, seed: 3 },
    { liquid: 'ice', shape: 'pool', radius: 2.4, x: -4.4, y: -0.24, z: 4.6, ragged: 1, seed: 8 },
    { liquid: 'ice', shape: 'pool', radius: 2.8, x: -3.4, y: -0.24, z: -5.2, ragged: 1, seed: 5 },
  ],
  gale: [
    { liquid: 'cloudsea', shape: 'sea', inner: 8, outer: 260, layers: 2, gap: 3, y: -4 },
    { liquid: 'spring', shape: 'channel', width: 1.6, length: 9, x: -4, y: 0.42, banks: 'all', shore: 0.5 },
    { liquid: 'spring', shape: 'pool', radius: 2.4, x: 3, y: 0.42, z: 1 },
  ],
}

let shown: { object: THREE.Object3D; update(dt: number): void; dispose(): void }[] = []

function stonework(f: FactionId): THREE.Group {
  const g = new THREE.Group()
  const m = new THREE.MeshStandardMaterial({ color: STONE[f], roughness: 0.92 })
  const box = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    b.position.set(x, y, z)
    b.castShadow = b.receiveShadow = true
    g.add(b)
  }
  const ring = (r: number, x: number, z: number): void => {
    const o = new THREE.Mesh(new THREE.LatheGeometry([[r, 0], [r, 0.62], [r + 0.4, 0.62], [r + 0.4, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 40), m)
    m.side = THREE.DoubleSide
    o.position.set(x, 0, z)
    o.castShadow = o.receiveShadow = true
    g.add(o)
  }
  if (f === 'tide') {
    box(44, 0.5, 44, 0, -1.7, 0)
    for (const s of [-1, 1]) {
      box(2, 2, 44, s * 21, -0.8, 0)
      box(44, 2, 2, 0, -0.8, s * 21)
    }
    box(0.8, 3, 0.8, -7.5, 0.6, -1)
  } else if (f === 'gale') {
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(9, 13, 24, 11, 3), m)
    rock.position.y = -12
    rock.castShadow = rock.receiveShadow = true
    g.add(rock)
    for (const s of [-1, 1]) {
      box(0.2, 0.56, 9.4, -4 + s * 0.9, 0.28, 0)
      box(2, 0.56, 0.2, -4, 0.28, s * 4.6)
    }
    for (const [x, z, h] of [[60, -90, 26], [-80, -60, 34], [20, -150, 44]]) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(16, h * 2, 7), m)
      peak.position.set(x, -14, z)
      g.add(peak)
    }
    ring(2.4, 3, 1)
  } else {
    box(8, 1.5, 24, -9.4, -0.75, 0)
    box(14, 1.5, 24, 4.4, -0.75, 0)
    box(3, 0.4, 24, -4, -1.3, 0)
    box(2.7, 0.5, 13, -4, -0.95, -5.6)
    ring(3, 3.5, 1)
    box(0.9, 2.6, 0.9, -7, 1.3, -4)
    box(0.9, 2.6, 0.9, -1, 1.3, -4)
  }
  return g
}

const lab = {
  factions: FACTION_IDS,
  hold: false,
  show(faction: FactionId, what: 'court' | 'city' | 'plain-city' = 'court', quality: LiquidQuality = 'medium') {
    this.clear()
    if (what !== 'court') {
      const ground = createCityGroundLayout(faction, 1, { quality })
      const wet = what === 'city' ? dressCityCanals(ground.group, faction, { quality }) : null
      scene.add(ground.group)
      shown = [
        { object: ground.group, update: (dt) => { ground.update(dt); wet?.update(dt) }, dispose: () => { wet?.dispose(); ground.dispose() } },
      ]
      return { dressed: wet?.count ?? 0 }
    }
    const stone = stonework(faction)
    const made = createCityLiquids(COURT[faction], { quality })
    scene.add(stone, made.group)
    shown = [
      { object: made.group, update: made.update, dispose: made.dispose },
      { object: stone, update() {}, dispose() {
        stone.removeFromParent()
        stone.traverse((o) => { if (o instanceof THREE.Mesh) { (o.geometry as THREE.BufferGeometry).dispose(); (o.material as THREE.Material).dispose() } })
      } },
    ]
    return made.stats
  },
  night(on: boolean) {
    sun.intensity = on ? 0.35 : 3.2
    hemi.intensity = on ? 0.15 : 0.9
    scene.environmentIntensity = on ? 0.05 : 0.6
    ;(scene.fog as THREE.FogExp2).color.set(on ? 0x0c1420 : 0xb9cbd6)
    dome.material.uniforms.uLow.value.set(on ? 0x0c1420 : 0xb9cbd6)
    dome.material.uniforms.uTop.value.set(on ? 0x03060c : 0x4f86b8)
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    controls.target.set(...to)
    controls.update()
  },
  step(seconds: number) {
    for (const s of shown) s.update(seconds)
  },
  draw() {
    renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
  },
  clear() {
    for (const s of shown) s.dispose()
    shown = []
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab

const q = new URLSearchParams(location.search)
lab.show(FACTION_IDS.find((f) => f === q.get('faction')) ?? 'tide', (q.get('what') as 'court' | 'city' | null) ?? 'court', (q.get('quality') as LiquidQuality | null) ?? 'medium')
lab.view([2, 6, 15], [-1, 0, 0])
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000
  last = now
  if (lab.hold) return
  lab.step(dt)
  controls.update()
  lab.draw()
})
