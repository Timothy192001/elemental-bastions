// Dev only (npm run dev, then /src/bases/city-expansion/army-orders/lab/). Not in the build: nothing imports it.
// ?faction=stone|flame|gale|tide  &seed=1  &quality=low|high  &hand (stepped by window.armyLab, for pictures)
// WASD / arrows walk the hero (a plain post), O opens the wheel, E speaks to the captain when close.
import * as THREE from 'three'
import type { FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { ArmyCommandController, createArmyOrdersUI, starterWalkways, type ArmyOrderType } from '../index.ts'

const ask = new URLSearchParams(location.search)
const faction = (ask.get('faction') as FactionId | null) ?? 'stone', seed = Number(ask.get('seed') ?? 1), quality = ask.get('quality') === 'low' ? 'low' : 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.5))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 140 })
scene.add(sun, sun.target)
const layout = starterBaseLayout(faction, seed)
const stone = new THREE.MeshStandardMaterial({ color: layout.theme.palette.wall, roughness: 0.95 })
const add = (mesh: THREE.Mesh): void => {
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
// The city as plain blocks: the walls PR draws the real ones.
for (const s of [...layout.solids, ...layout.walls.segments.map((w) => ({ area: w.area, height: 7 }))]) {
  const block = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(s.area.map((p) => new THREE.Vector2(p.x, -p.z))), { depth: s.height, bevelEnabled: false }), stone)
  block.rotation.x = -Math.PI / 2
  add(block)
}
for (const w of starterWalkways(layout)) {
  const mid = new THREE.Vector3(w.from.x + w.to.x, 0, w.from.z + w.to.z).multiplyScalar(0.5)
  if (w.kind === 'stair') for (let i = 0; i < 35; i++) {
    const k = (i + 0.5) / 35, y = (w.to.y * (i + 1)) / 35
    const step = new THREE.Mesh(new THREE.BoxGeometry(9.52 / 35, y, 1.5), stone)
    step.position.set(w.from.x + (w.to.x - w.from.x) * k, y / 2, w.from.z)
    add(step)
  } else if (w.from.y > 10) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.6, w.from.y, 24), stone)
    tower.position.set(mid.x, w.from.y / 2, mid.z)
    add(tower)
  }
}
const army = new ArmyCommandController({ faction, seed, layout, quality, squads: Number(ask.get('squads') ?? 3), squadSize: Number(ask.get('size') ?? 6) })
scene.add(army.group)
const ui = createArmyOrdersUI({ army })
const hero = { x: 0, z: 9, yaw: Math.PI }
const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.2, 6, 14), new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.8 }))
add(post)
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 300)
let follow = true
const keys = new Set<string>()
addEventListener('keydown', (e) => {
  keys.add(e.code)
  const c = army.interaction()
  if (e.code === 'KeyE' && Math.hypot(c.x - hero.x, c.z - hero.z) < 3) ui.talk()
})
addEventListener('keyup', (e) => keys.delete(e.code))
const step = (dt: number): void => {
  const on = (a: string, b: string): number => (keys.has(a) || keys.has(b) ? 1 : 0)
  if (!ui.isOpen) {
    hero.yaw += (on('KeyA', 'ArrowLeft') - on('KeyD', 'ArrowRight')) * 2.4 * dt
    const v = (on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') * 0.5) * 3.9
    hero.x += Math.sin(hero.yaw) * v * dt
    hero.z += Math.cos(hero.yaw) * v * dt
  }
  army.update(dt, hero)
}
const draw = (): void => {
  post.position.set(hero.x, 0.86, hero.z)
  if (follow) {
    camera.position.set(hero.x - Math.sin(hero.yaw) * 6, 3.4, hero.z - Math.cos(hero.yaw) * 6)
    camera.lookAt(hero.x + Math.sin(hero.yaw) * 3, 1.2, hero.z + Math.cos(hero.yaw) * 3)
    look.set(hero.x, 0, hero.z)
  }
  sun.target.position.copy(look)
  sun.position.set(look.x + 14, 26, look.z + 18)
  renderer.render(scene, camera)
}
const look = new THREE.Vector3()
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()
let last = performance.now()
if (!ask.has('hand')) renderer.setAnimationLoop((now) => {
  step(Math.min(0.1, (now - last) / 1000))
  last = now
  draw()
})
const lab = {
  army, ui, hero, step, draw,
  give: (o: ArmyOrderType, squads?: number[]) => army.issue(o, squads ? { squads } : {}).line,
  run(seconds: number, dt = 1 / 60) {
    for (let t = 0; t < seconds; t += dt) step(dt)
  },
  see(from: [number, number, number], to: [number, number, number], fov = 42) {
    follow = false
    camera.fov = fov
    camera.position.set(...from)
    look.set(...to)
    camera.lookAt(look)
    camera.updateProjectionMatrix()
    draw()
    return { ...army.info(), calls: renderer.info.render.calls }
  },
}
declare global { interface Window { armyLab: typeof lab } }
window.armyLab = lab
