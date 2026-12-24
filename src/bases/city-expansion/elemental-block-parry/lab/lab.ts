// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/elemental-block-parry/lab/.
// The hooded fighter guards; a shot or a fist lands every 1.8 s. Hold the mouse, a finger or K to block, 1-4 for the element.
// `window.lab` plays a parry step by step (shots.cjs).
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { glanceScale } from '../../../../game/deflect.ts'
import { FxBus } from '../../../../game/fx.ts'
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { ElementalBlockParry, ParryCounterVfx, type Deflection, type VfxTier } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.info.autoReset = false
document.body.appendChild(renderer.domElement)
const say = document.getElementById('say')!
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
scene.add(ground)
const shot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff5a10, emissiveIntensity: 2 }))
shot.visible = false
scene.add(shot)
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)
const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

const pools = { fx: new FxBus(scene), smoke: new FxBus(scene, { blend: 'normal' }) }
const vfx = new ParryCounterVfx(scene, { fx: pools })
const from = new THREE.Vector3(2.7, 1.75, 3.2)
const DT = 1 / 60
let hero: BaseHero | null = null
let me: ElementalBlockParry | null = null
let held = false
let away: (Deflection & { t: number }) | null = null
let staggers = 0

function step(dt: number): void {
  me?.before()
  if (hero && me) {
    me.step(dt, { held, x: 0, y: 0, z: 0, yaw: 0 })
    hero.state.blocking = me.controller.guarding || me.controller.countering
    hero.update(dt)
    me.after()
  }
  if (away) {
    away.t += dt
    shot.position.x += away.vx * dt
    shot.position.y += away.vy * dt
    shot.position.z += away.vz * dt
    shot.scale.setScalar(glanceScale(away.t, away.life))
    if (away.t > away.life) {
      shot.visible = false
      away = null
    }
  }
  camera.position.copy(from)
  camera.lookAt(0, 1.05, 0)
  camera.updateMatrixWorld()
  vfx.update(dt, camera)
  pools.fx.update(dt)
  pools.smoke.update(dt)
  pools.fx.syncScale(renderer, camera)
  pools.smoke.syncScale(renderer, camera)
}
const draw = (): void => {
  renderer.info.reset()
  composer.render()
}
function fist(damage = 12): string {
  return me!.receive({ kind: 'melee', attacker: 'foe', fromX: 0, fromZ: 1.6, damage }).kind
}
function shoot(): string {
  const r = me!.receive({ kind: 'projectile', fromX: 0.05, fromZ: 0.7, vx: 0, vz: -16, damage: 12 })
  shot.position.set(0.05, 1.3, 0.75)
  shot.visible = !!r.deflect
  away = r.deflect && { ...r.deflect, t: 0 }
  return r.kind
}
function reset(element: FactionId, tier: VfxTier = 'high'): void {
  me!.clear()
  me!.setElement(element)
  vfx.clear()
  vfx.setTier(tier)
  held = false
  away = null
  shot.visible = false
  staggers = 0
  for (let i = 0; i < 70; i++) step(DT)
}
const run = (s: number): void => {
  for (let t = 0; t < s - 1e-6; t += DT) step(DT)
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
  view,
  frame: draw,
  /** `what`: rest, guard, block, parry (`t` s after it, by a fist or a shot) */
  play(element: FactionId, what: 'rest' | 'guard' | 'block' | 'parry', t: number, by: 'fist' | 'shot' = 'fist', tier: VfxTier = 'high'): string {
    reset(element, tier)
    if (what === 'rest') return 'rest'
    held = true
    if (what !== 'parry') run(0.6)
    else step(DT)
    const kind = what === 'guard' ? 'guard' : by === 'fist' ? fist() : shoot()
    run(t)
    return kind
  },
  staggers: () => staggers,
  flex: () => me!.body!.flex(),
  programs: () => renderer.info.programs?.length ?? 0,
  /** The most the elbows and knees bend, or straighten, and the most any joint moves in a tick (rad), through guard, block,
   *  parry, counter-stance and back to rest. */
  joints(element: FactionId): { elbow: [number, number]; knee: [number, number]; jump: number; at: string } {
    reset(element)
    const elbow: [number, number] = [9, -9], knee: [number, number] = [9, -9]
    const bones = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'spine_03', 'Head'].map((n) => hero!.captain.root.getObjectByName(n)!)
    let was: THREE.Quaternion[] | null = null
    let jump = 0, at = ''
    const watch = (s: number): void => {
      for (let t = 0; t < s; t += DT) {
        step(DT)
        const now = bones.map((b) => b.quaternion.clone())
        if (was) now.forEach((q, i) => { const d = q.angleTo(was![i]); if (d > jump) { jump = d; at = bones[i].name + ' ' + me!.stance.weight.toFixed(2) } })
        was = now
        const f = me!.body!.flex()
        for (const [r, list] of [[elbow, f.elbows], [knee, f.knees]] as const) for (const v of list) {
          r[0] = Math.min(r[0], v)
          r[1] = Math.max(r[1], v)
        }
      }
    }
    held = true
    watch(0.5)
    fist(40)
    watch(0.5)
    held = false
    watch(0.7)
    held = true
    watch(DT)
    fist()
    watch(0.3)
    held = false
    watch(1.6)
    return { elbow, knee, jump, at }
  },
  /** The most any bone is off after `before`, against what its clip had made of it: nothing may be left over. */
  leftOver(element: FactionId): number {
    lab.play(element, 'parry', 0)
    const bones: THREE.Object3D[] = []
    hero!.captain.root.traverse((o) => (o as THREE.Bone).isBone && bones.push(o))
    let most = 0
    for (let i = 0; i < 60; i++) {
      me!.before()
      me!.step(DT, { held, x: 0, y: 0, z: 0, yaw: 0 })
      hero!.update(DT)
      const was = bones.map((b) => [b.quaternion.clone(), b.position.clone()] as const)
      me!.after()
      me!.before()
      bones.forEach((b, n) => (most = Math.max(most, b.quaternion.angleTo(was[n][0]), b.position.distanceTo(was[n][1]))))
      me!.after()
    }
    return most
  },
  /** Draw calls and triangles of a burst at its busiest, without particles. */
  cost(element: FactionId, tier: VfxTier): { calls: number; triangles: number } {
    lab.play(element, 'parry', 0.14, 'fist', tier)
    sun.castShadow = false
    const count = (): [number, number] => {
      renderer.info.reset()
      renderer.render(scene, camera)
      return [renderer.info.render.calls, renderer.info.render.triangles]
    }
    const all = count()
    vfx.group.visible = false
    const bare = count()
    vfx.group.visible = true
    sun.castShadow = true
    return { calls: all[0] - bare[0], triangles: all[1] - bare[1] }
  },
}
Object.assign(window, { lab })

const press = (on: boolean) => (e: Event): void => {
  if (e instanceof KeyboardEvent) {
    const n = '1234'.indexOf(e.key)
    if (on && n >= 0) return me?.setElement(FACTION_IDS[n])
    if (e.key.toLowerCase() !== 'k') return
  }
  held = on
}
for (const n of ['pointerdown', 'keydown']) addEventListener(n, press(true))
for (const n of ['pointerup', 'pointercancel', 'keyup']) addEventListener(n, press(false))

let last = performance.now()
let next = 2
let clock = 0
let shotNext = false
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  clock += dt
  // the shot is seen coming; a fist is announced by the words
  if (shotNext && !away) {
    const left = next - clock
    shot.visible = left < 0.8
    shot.scale.setScalar(1)
    shot.position.set(0.05, 1.3, 0.75 + Math.max(0, left) * 16)
  }
  step(dt)
  if (clock > next) {
    const kind = shotNext ? shoot() : fist()
    say.textContent = `${FACTION_NAMES[me!.controller.element]}: ${shotNext ? 'shot' : 'fist'} ${kind}`
    if (kind === 'hit') shot.visible = false
    shotNext = !shotNext
    next = clock + 1.8
  } else if (next - clock < 0.5 && !shotNext) say.textContent = 'Fist coming'
  draw()
  requestAnimationFrame(loop)
}

void createBaseHero('stone').then((h) => {
  hero = h
  if (h) {
    scene.add(h.root)
    h.root.traverse((o) => (o.castShadow = true))
    h.state.foeDist = 2
    me = new ElementalBlockParry('stone', h.captain.root, { vfx, onStagger: () => void staggers++ })
  }
  h && Object.assign(window, { hero: h })
  const auto = !new URLSearchParams(location.search).has('still')
  if (!auto) say.remove()
  Object.assign(window, { ready: !h ? 'no fighter' : !me?.body ? 'no body' : 'yes' })
  if (auto && h) requestAnimationFrame(loop)
})
