// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/wall-defense-projectiles/lab/.
// A plain wall with merlons on a rolling field; `window.lab` stages the pictures.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { type Arc, type CannonMount, type LookTier, WALL_SHOTS, WallFire, type WallShotKind, type World, layCannon, lookToGround, solveArc } from '../index.ts'

const TOP = 7
const world: World = {
  // flat at the wall's foot, rolling further out
  ground: (x, z) => Math.min(1, Math.max(0, (z - 4) / 12)) * (Math.sin(x * 0.17) * 0.7 + Math.sin(z * 0.21) * 0.6),
  // the parapet: a sill with merlons on it, 1.4 m wide every 2.6 m
  // ... and a siege tower out on the field
  solidAt: (x, y, z) => (Math.abs(x - 7) < 2 && Math.abs(z - 30) < 2 && y < 13) || z > 1.2 && z < 1.9 && y > 0 && y < TOP + (Math.abs((((x + 1.3) % 2.6) + 2.6) % 2.6 - 1.3) > 0.6 ? 1.9 : 0.8),
}
const mount: CannonMount = { x: 0, y: TOP + 1.55, z: 0, out: 0, swing: 0.87, barrel: 1.95 }
const hands = { x: 0, y: TOP + 2.2, z: 0.45 }

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.3))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.4)
sun.position.set(18, 32, 14)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 90 })
scene.add(sun)
const field = new THREE.PlaneGeometry(160, 160, 160, 160).rotateX(-Math.PI / 2).translate(0, 0, 60)
const fp = field.attributes.position
for (let i = 0; i < fp.count; i++) fp.setY(i, world.ground(fp.getX(i), fp.getZ(i)))
field.computeVertexNormals()
const soil = new THREE.Mesh(field, new THREE.MeshStandardMaterial({ color: 0x6d7048, roughness: 1 }))
soil.receiveShadow = true
scene.add(soil)
const stone = new THREE.MeshStandardMaterial({ color: 0x8a8880, roughness: 0.95 })
const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = stone, to: THREE.Object3D = scene): void => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  to.add(m)
}
box(60, TOP, 5, 0, TOP / 2, -0.6)
box(60, 0.8, 0.7, 0, TOP + 0.4, 1.55)
for (let i = -11; i <= 11; i++) box(1.4, 1.1, 0.7, i * 2.6 + 1.3, TOP + 1.35, 1.55)

box(4, 15, 4, 7, 5.5, 30, new THREE.MeshStandardMaterial({ color: 0x9a7a58, roughness: 0.9 }))

// ---- a stand-in cannon: the swivel turns, the cradle tips, the barrel in it kicks
const bronze = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.4, metalness: 0.75 })
const iron = new THREE.MeshStandardMaterial({ color: 0x33302e, roughness: 0.6, metalness: 0.6 })
const swivel = new THREE.Group()
swivel.position.set(mount.x, mount.y, mount.z)
const carriage = new THREE.Group()
const cradle = new THREE.Group()
const barrel = new THREE.Group()
swivel.add(carriage, cradle)
cradle.add(barrel)
for (const s of [-1, 1]) box(0.12, 1.5, 0.8, s * 0.46, -0.8, 0, iron, carriage)
box(1.1, 0.14, 1.5, 0, -1.48, 0, iron, carriage)
const tube = new THREE.LatheGeometry([[0, -0.6], [0.3, -0.55], [0.36, 0], [0.27, 0.9], [0.24, 1.6], [0.34, 1.85], [0.34, 1.95], [0.19, 1.95], [0.17, 1.2], [0, 1.2]].map(([r, y]) => new THREE.Vector2(r, y)), 22).rotateX(Math.PI / 2)
const gun = new THREE.Mesh(tube, bronze)
gun.castShadow = true
barrel.add(gun)
scene.add(swivel)

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400)
const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

const cards = new Plumes(scene)
let faction: FactionId = 'flame'
let kind: WallShotKind = 'ability'
let load = 1
const fire = new WallFire(scene, faction, world, { soft: () => cards })
fire.recoil.attach('lab', { barrel, carriage })

function solve(to: { x: number; z: number }): Arc | null {
  const s = WALL_SHOTS[faction][kind]
  const arc = kind === 'cannon' ? layCannon(s, mount, to, world) : solveArc(s, hands, to, world)
  if (arc && kind === 'cannon') {
    swivel.rotation.y = arc.yaw
    cradle.rotation.x = -arc.pitch
  }
  return arc
}
function pick(f: FactionId, k: WallShotKind = kind): void {
  faction = f
  kind = k
  swivel.visible = k === 'cannon'
  fire.reticle.setFaction(f)
}
function aim(x: number, z: number, charge = 1, locked = false): Arc | null {
  const arc = solve({ x, z })
  if (arc) fire.reticle.show({ arc, radius: WALL_SHOTS[faction][kind].radius, charge, locked })
  else fire.reticle.hide()
  return arc
}
function shoot(x: number, z: number): Arc | null {
  const arc = solve({ x, z })
  if (arc) fire.launch(WALL_SHOTS[faction][kind], arc, kind === 'cannon' ? { id: 'lab', floor: TOP } : undefined)
  return arc
}
function step(dt: number): readonly { arc: Arc }[] {
  const down = fire.update(dt)
  cards.update(dt)
  return down
}
function run(seconds: number): number {
  let n = 0
  for (let t = 0; t < seconds - 1e-6; t += 1 / 60) n += step(1 / 60).length
  return n
}
function view(w: number, h: number, from: [number, number, number], at: [number, number, number]): void {
  renderer.setSize(w, h)
  composer.setSize(w, h)
  camera.aspect = w / h
  camera.position.set(...from)
  camera.lookAt(...at)
  camera.updateProjectionMatrix()
}

let live = true
const lab = {
  pick, aim, shoot, run, view,
  hide: () => fire.reticle.hide(),
  clear(): void {
    fire.clear()
    cards.clear()
  },
  tier(t: LookTier): void {
    fire.setTier(t)
    cards.setTier(t)
  },
  /** Stops the page's own loop, so that a script steps it. */
  hold(): void {
    live = false
  },
  frame: () => composer.render(),
  /** Average ms of script a tick with a shot let go every 6 ticks. */
  cost(): number {
    let n = 0
    const t = performance.now()
    for (let i = 0; i < 600; i++) {
      if (i % 6 === 0) shoot(((i * 7) % 30) - 15, 18 + ((i * 5) % 20))
      aim(((i * 3) % 20) - 10, 20)
      n += step(1 / 60).length
    }
    return (performance.now() - t) / 600 + 0 * n
  },
  calls(): number {
    renderer.info.reset()
    renderer.render(scene, camera)
    return renderer.info.render.calls
  },
}
;(window as unknown as { lab: typeof lab; ready: boolean }).lab = lab

// ---- by hand
const mouse = { x: 0, z: 20 }
addEventListener('pointermove', (e) => {
  if (!live) return
  const d = new THREE.Vector3((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, 0.5).unproject(camera).sub(camera.position)
  const at = lookToGround(camera.position, d, world.ground)
  if (at) Object.assign(mouse, { x: at.x, z: at.z })
})
addEventListener('pointerdown', () => {
  if (!live || load < 1) return
  shoot(mouse.x, mouse.z)
  load = 0
})
addEventListener('keydown', (e) => {
  if (e.key >= '1' && e.key <= '4') pick(FACTION_IDS[Number(e.key) - 1])
  if (e.key === 'c') pick(faction, kind === 'cannon' ? 'ability' : 'cannon')
})
const fit = (): void => view(innerWidth, innerHeight, [2.2, TOP + 4.4, -5.5], [0, 2, 16])
addEventListener('resize', () => live && fit())
fit()
pick('flame')
let last = performance.now()
const loop = (now: number): void => {
  if (!live) return
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  load = Math.min(1, load + dt / 0.9)
  aim(mouse.x, mouse.z, load)
  step(dt)
  composer.render()
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
;(window as unknown as { ready: boolean }).ready = true
