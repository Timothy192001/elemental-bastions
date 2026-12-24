// Dev page, not in the build: `npm run dev`, then /src/bases/city-expansion/city-wildlife/lab/
// ?faction=tide&seed=3&quality=low&night=1&still=1
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { FACTION_IDS } from '../../../core/index.ts'
import { createCityWildlife, type WildlifeQuality } from '../index.ts'

const q = new URLSearchParams(location.search)
if (q.get('atmo') === '1') await import('../../../../game/atmosphere.ts')
const night = q.get('night') === '1'
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'stone'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = q.get('quality') !== 'low'
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(night ? 0x0d1422 : 0xa9c0d2)
scene.fog = new THREE.Fog(night ? 0x0d1422 : 0xa9c0d2, 40, 220)
const pm = new THREE.PMREMGenerator(renderer)
const room = new THREE.Scene()
room.add(new THREE.Mesh(new THREE.SphereGeometry(50), new THREE.MeshBasicMaterial({ color: night ? 0x1a2740 : 0xb7cbdc, side: THREE.BackSide })))
scene.environment = pm.fromScene(room).texture
scene.environmentIntensity = 0.7
scene.add(new THREE.HemisphereLight(night ? 0x44587c : 0xdceaf6, night ? 0x1a1a1c : 0x6a6250, 0.6))
const sun = new THREE.DirectionalLight(night ? 0x9db8e8 : 0xffe6c4, night ? 0.5 : 3.2)
sun.position.set(14, 24, 16)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 80 })
scene.add(sun)

const load = new THREE.TextureLoader()
const stone = load.load('/textures/monastery_stone_floor_col.jpg')
stone.colorSpace = THREE.SRGBColorSpace
stone.wrapS = stone.wrapT = THREE.RepeatWrapping
const paving = new THREE.MeshStandardMaterial({ map: q.get('plain') ? null : stone, color: q.get('plain') ? 0x8a857a : 0xffffff, roughness: 0.9 })
const canal = { minX: -1.6, maxX: 1.6, minZ: -12, maxZ: 12 }
const ground = new THREE.Shape([[-90, -90], [90, -90], [90, 90], [-90, 90]].map(([x, y]) => new THREE.Vector2(x, y)))
if (faction === 'tide') ground.holes.push(new THREE.Path([[canal.minX, canal.minZ], [canal.maxX, canal.minZ], [canal.maxX, canal.maxZ], [canal.minX, canal.maxZ]].map(([x, y]) => new THREE.Vector2(x, y))))
const floor = new THREE.Mesh(new THREE.ShapeGeometry(ground).rotateX(-Math.PI / 2), paving)
stone.repeat.set(0.3, 0.3)
floor.receiveShadow = true
scene.add(floor)
if (faction === 'tide') {
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1e4a5c, roughness: 0.08, transparent: true, opacity: 0.8 }))
  water.position.y = -0.3
  const bed = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.8, 24), new THREE.MeshStandardMaterial({ color: 0x3e4a4c, side: THREE.BackSide }))
  bed.position.y = -0.4
  scene.add(water, bed)
}
const lamps = [{ x: -1.6, y: 1.9, z: 0 }, { x: 1.8, y: 1.9, z: -2 }]
if (faction === 'flame')
  for (const l of lamps) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.8, 10), new THREE.MeshStandardMaterial({ color: 0x2a2523, roughness: 0.5, metalness: 0.7 }))
    post.position.set(l.x, 0.9, l.z)
    const coal = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshStandardMaterial({ color: 0x220a04, emissive: 0xff7a2a, emissiveIntensity: 3 }))
    coal.position.set(l.x, l.y - 0.05, l.z)
    const light = new THREE.PointLight(0xff8a40, night ? 9 : 3, 12)
    light.position.set(l.x, l.y + 0.1, l.z)
    scene.add(post, coal, light)
  }

const make = (seed: number) => createCityWildlife({
  faction, seed, quality: (q.get('quality') ?? 'high') as WildlifeQuality, shadows: q.get('quality') !== 'low',
  habitat: {
    lamps, courts: [{ x: 0, z: 0, radius: 2.6 }, { x: 14, z: -8, radius: 3 }], water: faction === 'tide' ? [{ rect: canal, level: -0.3 }] : [],
    flowers: Array.from({ length: 10 }, (_, i) => ({ x: ((i * 37) % 10) * 0.5 - 2.4, y: 0.02, z: ((i * 53) % 9) * 0.5 - 2 })),
  },
})
let life = make(Number(q.get('seed') ?? 1))
life.setDaylight(night ? 0 : 1, true)
scene.add(life.group)

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 600)
const controls = new OrbitControls(camera, renderer.domElement)
let clock = 0
const look = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 45): void => {
  camera.position.set(x, y, z)
  camera.fov = fov
  camera.updateProjectionMatrix()
  controls.target.set(tx, ty, tz)
  controls.update()
}
const step = (seconds: number, viewer?: { x: number; z: number }): void => {
  for (let s = seconds; s > 1e-6; s -= 1 / 60) life.update(Math.min(1 / 60, s), viewer)
  clock += seconds
}
/** Close on the nth of a mesh, from `d` metres off at `a` round it. */
const close = (name: string, n: number, d: number, a: number, up = 0.35): void => {
  const mesh = life.group.getObjectByName(`wildlife-${name}`) as THREE.InstancedMesh
  const m = new THREE.Matrix4()
  mesh.getMatrixAt(n, m)
  const p = new THREE.Vector3().setFromMatrixPosition(m)
  look(p.x + Math.sin(a) * d, p.y + up * d, p.z + Math.cos(a) * d, p.x, p.y, p.z, 40)
}
const draw = (): void => renderer.render(scene, camera)
look(3, 1.7, 6, 0, 0.8, 0)
if (q.get('still') !== '1') {
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    life.update((now - last) / 1000, camera.position)
    last = now
    draw()
  })
}
Object.assign(window, {
  lab: {
    look, step, close, draw, renderer, get life() { return life },
    remake(seed: number) { life.dispose(); life = make(seed); scene.add(life.group) },
    info: () => ({ ...life.info(), clock, calls: renderer.info.render.calls, memory: { ...renderer.info.memory }, programs: renderer.info.programs?.length }),
  },
})
