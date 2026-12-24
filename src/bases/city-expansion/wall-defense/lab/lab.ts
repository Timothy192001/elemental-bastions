// Dev only (npm run dev, then /src/bases/city-expansion/wall-defense/lab/). Not in the build: nothing imports it.
// ?faction=stone|flame|gale|tide  &quality=low|medium|high  &side=attack  &hand (stepped by window.wallLab, for pictures)
// WASD / stick walk, Shift sprints, Space jumps, drag looks; Q orders, E cannon, hold R or F to aim a throw.
// The enemies are plain figures that walk at the gate; the hero is the base's own (a post until its file has come).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { WalkerControls, noInput } from '../../../walker/index.ts'
import { RampartWalker, WallDefense, type SoldierOrder, type WallBlow, type WallFoe } from '../index.ts'

const ask = new URLSearchParams(location.search)
const faction = (ask.get('faction') as FactionId | null) ?? 'stone'
const quality = (ask.get('quality') as 'low' | 'medium' | 'high' | null) ?? 'high'
const hand = ask.has('hand')
const stage = document.getElementById('stage')!
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: hand })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
stage.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.fog = new THREE.Fog(0xa9bfce, 70, 260)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.35
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 0.9))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, far: 180 })
scene.add(sun, sun.target)

const layout = starterBaseLayout(faction, 1)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: layout.theme.palette.ground, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
for (const s of layout.solids) {
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(s.area.map((p) => new THREE.Vector2(p.x, -p.z))), { depth: s.height, bevelEnabled: false }).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: layout.theme.palette.wall, roughness: 0.95 }))
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}

// ---- enemies: a crowd and two rams ----
interface Foe extends WallFoe { hp: number; vx: number; vz: number; up: number; vy: number; slow: number; stun: number }
let foes: Foe[] = []
let next = 1
let struck = 0
let felled = 0
const wave = (n: number, z = 88): void => {
  for (let i = 0; i < n; i++) foes.push({ id: next++, x: ((i % 10) - 4.5) * 3 + Math.sin(i * 7), z: z + Math.floor(i / 10) * 3 + Math.cos(i * 5), hp: 60, vx: 0, vz: 0, up: 0, vy: 0, slow: 0, stun: 0 })
  for (const x of [-6, 6]) foes.push({ id: next++, x, z: z - 3, hp: 500, r: 1.4, breacher: true, vx: 0, vz: 0, up: 0, vy: 0, slow: 0, stun: 0 })
}
const hit = (b: WallBlow): void => {
  const f = foes.find((o) => o.id === b.foe)
  if (!f) return
  struck++
  f.hp -= b.damage
  f.slow = Math.max(f.slow, b.slow ?? 0)
  f.stun = Math.max(f.stun, b.freeze ?? 0, b.stagger ?? 0)
  f.vx += b.dirX * (b.knock ?? 0)
  f.vz += b.dirZ * (b.knock ?? 0)
  f.vy = Math.max(f.vy, b.launch ?? 0)
  if (f.hp <= 0) felled++
}
const FOES = 80
const man = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.3, 1.1, 4, 10).translate(0, 0.88, 0), new THREE.MeshStandardMaterial({ color: 0x3a3550, roughness: 0.8 }), FOES)
const ram = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.7, 4).translate(0, 0.95, 0), new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 }), 8)
for (const m of [man, ram]) {
  m.castShadow = true
  m.frustumCulled = false
  scene.add(m)
}
const stepFoes = (dt: number): void => {
  foes = foes.filter((f) => f.hp > 0)
  for (const f of foes) {
    f.slow = Math.max(0, f.slow - dt)
    f.stun = Math.max(0, f.stun - dt)
    const v = f.stun > 0 || f.z < 48 ? 0 : (f.breacher ? 1 : 1.6) * (f.slow > 0 ? 0.45 : 1)
    const k = 1 - Math.exp(-4 * dt)
    f.vx += (-Math.sign(f.x) * Math.min(1, Math.abs(f.x) / 30) * v - f.vx) * k
    f.vz += (-v - f.vz) * k
    f.x += f.vx * dt
    f.z = Math.max(46.6, f.z + f.vz * dt)
    f.vy -= 20 * dt
    f.up = Math.max(0, f.up + f.vy * dt)
    if (f.up === 0) f.vy = 0
    f.y = f.up
  }
  const at = new THREE.Matrix4()
  man.count = ram.count = 0
  for (const f of foes) {
    const m = f.breacher ? ram : man
    if (m.count < (f.breacher ? 8 : FOES)) m.setMatrixAt(m.count++, at.makeTranslation(f.x, f.up, f.z))
  }
  man.instanceMatrix.needsUpdate = ram.instanceMatrix.needsUpdate = true
}

// ---- the defense and the hero ----
let dragX = 0
let dragY = 0
const heard: string[] = []
const defense = new WallDefense({
  faction, layout, quality, hud: stage, side: ask.get('side') === 'attack' ? 'attack' : 'defend',
  garrison: Number(ask.get('men') ?? 20),
  host: {
    foes: () => foes, hit,
    onOrder: (_p, call) => heard.push(call.text),
    onLook: (dx, dy) => {
      dragX += dx
      dragY += dy
    },
  },
})
scene.add(defense.group)
const walker = new RampartWalker(defense.space, { x: 0, z: 26 })
const figure = new THREE.Group()
const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 6, 14).translate(0, 0.88, 0), new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.8 }))
post.castShadow = true
figure.add(post)
scene.add(figure)
let hero: BaseHero | null = null
const heroCame = createBaseHero(faction).then((h) => {
  if (!h) return false
  hero = h
  post.removeFromParent()
  figure.add(h.root)
  return true
})
const controls = new WalkerControls(renderer.domElement)
const keys = { jump: false }
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) keys.jump = true
})

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400)
const eye = new THREE.Vector3(0, 4, 20)
const look = new THREE.Vector3(0, 1, 26)
let pinned = false
let manned = 0
const aimAt = new THREE.Vector3()
const want = new THREE.Vector3()
/** what a script's hands do, beside the real ones */
const script = { ...noInput(), jump: false }

const step = (dt: number): void => {
  const real = controls.read(dt)
  const input = { ...real, moveX: real.moveX + script.moveX, moveY: real.moveY + script.moveY, sprint: real.sprint || script.sprint, lookX: real.lookX + script.lookX + dragX, lookY: real.lookY + script.lookY + dragY, jump: keys.jump || script.jump }
  script.lookX = script.lookY = dragX = dragY = 0
  keys.jump = script.jump = false
  const spot = defense.gunnerSpot
  if (spot) walker.stand(spot, dt)
  else {
    walker.face = defense.facing
    walker.update(dt, input)
  }
  manned = Math.max(0, Math.min(1, manned + (spot ? dt : -dt) * 3.5))
  const s = walker.state
  if (!pinned) {
    const c = walker.cameraSpot()
    eye.set(c.x, c.y, c.z)
    look.set(c.aimX, c.aimY, c.aimZ)
    const g = defense.cannonCamera()
    if (g) {
      const k = manned * manned * (3 - 2 * manned)
      eye.lerp(want.set(g.x, g.y, g.z), k)
      look.lerp(want.set(g.aimX, g.aimY, g.aimZ), k)
    }
    camera.position.copy(eye)
    camera.lookAt(look)
  }
  // the throw goes where the middle of the player's picture looks, a little over the hero's head
  const c = walker.cameraSpot()
  aimAt.set(c.aimX - c.x, c.aimY - c.y + 0.9, c.aimZ - c.z)
  stepFoes(dt)
  defense.update(dt, { player: s, camera: { from: c, dir: aimAt }, lookX: input.lookX, lookY: input.lookY, stickX: input.moveX, stickY: input.moveY })
  figure.position.set(s.x, s.y, s.z)
  figure.rotation.y = s.yaw
  if (hero) {
    walker.locomotion(hero.state)
    hero.update(dt)
  }
}
const draw = (): void => {
  sun.target.position.set(pinned ? look.x : walker.state.x, 0, pinned ? look.z : walker.state.z)
  sun.position.copy(sun.target.position).add(want.set(38, 62, 48))
  renderer.info.autoReset = false
  renderer.info.reset()
  renderer.render(scene, camera)
}
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()
wave(24)
let last = performance.now()
if (!hand)
  renderer.setAnimationLoop((now) => {
    if (foes.length < 6) wave(24)
    step(Math.min(0.1, (now - last) / 1000))
    last = now
    draw()
  })

const lab = {
  defense, walker, script, heard, heroCame, wave, step, draw,
  counts: () => ({ foes: foes.length, struck, felled, up: walker.state.y, order: defense.order, gate: defense.space.gateOpen, manned: defense.cannons.list.filter((c) => c.gunner !== null).length, arrived: defense.garrison.living.filter((s) => s.arrived).length }),
  clearFoes: () => void (foes = []),
  warp: (x: number, y: number, z: number, yaw = 0) => {
    Object.assign(walker.state, { x, y, z, yaw })
    walker.orbit.yaw = yaw
  },
  give: (o: SoldierOrder) => defense.give(o),
  run(seconds: number, dt = 1 / 60) {
    for (let t = 0; t < seconds; t += dt) step(dt)
    draw()
  },
  see(from: [number, number, number], to: [number, number, number], fov = 45) {
    pinned = true
    camera.fov = fov
    camera.position.set(...from)
    look.set(...to)
    camera.lookAt(look)
    camera.updateProjectionMatrix()
    draw()
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  },
  follow() {
    pinned = false
    camera.fov = 55
    camera.updateProjectionMatrix()
  },
}
declare global { interface Window { wallLab: typeof lab } }
window.wallLab = lab
