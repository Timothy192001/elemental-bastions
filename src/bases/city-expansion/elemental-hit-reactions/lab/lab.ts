// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/elemental-hit-reactions/lab/.
// One of the game's own fighters is struck; click for the next element. `window.lab` plays a blow step by step (shots.cjs).
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { ElementalHitReactions, impacts, type VfxTier } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x6d7f8c)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 0.6))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.2)
sun.position.set(4, 7, 5)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, far: 25 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x77735a, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground, new THREE.GridHelper(20, 20, 0x55523f, 0x66624c))
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)
const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

const hits = new ElementalHitReactions(scene, { camera, viewer: () => 'me' })
let hero: BaseHero | null = null
const from = new THREE.Vector3(3.4, 1.7, 2.2)
const DT = 1 / 60

function step(real: number): void {
  const dt = real * hits.timeScale()
  hits.before()
  hero?.update(dt)
  camera.position.copy(from)
  camera.lookAt(0, 1, -0.5)
  hits.update(dt, real)
}

/** A blow from `angle` (0 = ahead of them, a quarter turn = their left), `t` s ago. */
function play(element: FactionId, force: number, t: number, angle = 0, tier: VfxTier = 'high'): void {
  hits.clear()
  hits.setTier(tier)
  if (!hero) return
  hero.root.position.set(0, 0, 0)
  for (let i = 0; i < 20; i++) step(DT)
  strike(element, force, angle)
  for (let s = 0; s < t - 1e-6; s += DT) step(DT)
}
function strike(element: FactionId, force: number, angle = 0): void {
  const at = hero!.root.position
  impacts.strike({
    element, force, by: 'me', from: { x: at.x + Math.sin(angle) * 2, z: at.z + Math.cos(angle) * 2 },
    target: { id: 'foe', x: at.x, y: 0, z: at.z, yaw: 0, root: hero!.captain.root, move: (dx, dz) => void ((at.x += dx), (at.z += dz)) },
  })
}
function view(w: number, h: number, eye?: [number, number, number]): void {
  renderer.setSize(w, h)
  composer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  if (eye) from.set(...eye)
}
view(innerWidth, innerHeight)

const lab = {
  play,
  view,
  frame: () => composer.render(),
  night(on: boolean): void {
    sun.intensity = on ? 0.25 : 2.2
    scene.environmentIntensity = on ? 0.08 : 0.45
  },
  programs: () => renderer.info.programs?.length ?? 0,
  /** The most any bone is off (radians, m) after `before`, against what its clip had made of it: nothing may be left over. */
  leftOver(element: FactionId): number {
    play(element, 3, 0)
    const bones: THREE.Object3D[] = []
    hero!.captain.root.traverse((o) => (o as THREE.Bone).isBone && bones.push(o))
    let most = 0
    for (let i = 0; i < 90; i++) {
      hero!.update(DT)
      const was = bones.map((b) => [b.quaternion.clone(), b.position.clone()] as const)
      hits.update(DT)
      hits.before()
      bones.forEach((b, n) => (most = Math.max(most, b.quaternion.angleTo(was[n][0]), b.position.distanceTo(was[n][1]))))
    }
    return most
  },
  /** Draw calls of the effects at their busiest, and ms of `before` + `update` a frame, body and all. */
  cost(element: FactionId): { calls: number; ms: number } {
    play(element, 3, 0.1)
    const count = (): number => (renderer.render(scene, camera), renderer.info.render.calls)
    const all = count()
    hits.vfx.group.visible = false
    const calls = all - count()
    hits.vfx.group.visible = true
    play(element, 3, 0)
    let ms = 0
    for (let i = 0; i < 30; i++) {
      hero!.update(DT)
      const t = performance.now()
      hits.before()
      hits.update(DT)
      ms += performance.now() - t
    }
    return { calls, ms: +(ms / 30).toFixed(2) }
  },
}
Object.assign(window, { lab })

let last = 0
let turn = 0
const auto = !new URLSearchParams(location.search).has('still')
renderer.domElement.onclick = () => {
  if (hero!.root.position.length() > 3) hero!.root.position.set(0, 0, 0)
  strike(FACTION_IDS[turn % 4], [0.5, 1.3, 2.4][Math.floor(turn / 4) % 3], Math.random() * 6.28)
  turn++
}
function loop(now: number): void {
  step(Math.min(0.05, (now - last) / 1000))
  last = now
  composer.render()
  requestAnimationFrame(loop)
}
void createBaseHero('stone').then((h) => {
  hero = h
  if (h) {
    scene.add(h.root)
    h.root.traverse((o) => (o.castShadow = true))
  }
  Object.assign(window, { ready: h ? 'yes' : 'no body' })
  if (auto) requestAnimationFrame(loop)
})
