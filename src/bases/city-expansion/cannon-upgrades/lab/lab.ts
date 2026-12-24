// Dev only: every faction's cannons at every tier on a wall over a field (`npm run dev`, then
// /src/bases/city-expansion/cannon-upgrades/lab/). Not in the build. `?ammo=quake-mortar&tier=3` for one of them.
// `window.lab`: show(ammo, tier) · fire() · run(seconds) · view(from, to) · aim(on) · quality(tier) · bench(n) · info()
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { syncWaterLight } from '../../../../game/water-visuals.ts'
import {
  AMMO, AMMO_IDS, CannonBattery, CannonVisuals, layOn,
  type AmmoId, type CannonBlow, type CannonFoe, type CannonTier, type VfxTier,
} from '../index.ts'

const query = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.info.autoReset = false
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb9cc)
const sky = new THREE.Scene()
sky.background = new THREE.Color(0xa9c2d4)
sky.add(new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: 0x5a5340 })))
sky.add(new THREE.Mesh(new THREE.SphereGeometry(2, 16, 12).translate(-6, 9, 7), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 6) })))
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky).texture
scene.environmentIntensity = 0.8
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.7)
sun.position.set(26, 34, 22)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 30, bottom: -30, far: 120 })
scene.add(sun)
syncWaterLight(sun.position, new THREE.Color(1, 0.94, 0.84), new THREE.Color(0.75, 0.84, 0.92), new THREE.Color(0.42, 0.38, 0.28))

const ground = (x: number, z: number): number => 0.5 * Math.sin(x * 0.12) * Math.sin(z * 0.1) * Math.min(1, Math.max(0, (z - 5) / 6))
const field = new THREE.PlaneGeometry(160, 160, 80, 80).rotateX(-Math.PI / 2)
const fp = field.attributes.position
for (let i = 0; i < fp.count; i++) fp.setY(i, ground(fp.getX(i), fp.getZ(i)))
field.computeVertexNormals()
const load = new THREE.TextureLoader()
const tex = (file: string, u: number, v = u): THREE.Texture => {
  const t = load.load(`/textures/${file}`)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(u, v)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
const grass = new THREE.Mesh(field, new THREE.MeshStandardMaterial({ map: tex('sparse_grass_col.jpg', 40), roughness: 1 }))
grass.receiveShadow = true
scene.add(grass)
const HIGH = 7
const stone = new THREE.MeshStandardMaterial({ map: tex('japanese_stone_wall_col.jpg', 12, 3), roughness: 0.95 })
const wall = new THREE.Mesh(new THREE.BoxGeometry(60, HIGH, 5), stone)
wall.position.set(0, HIGH / 2, -1.6)
wall.castShadow = wall.receiveShadow = true
scene.add(wall)
for (let i = -7; i <= 7; i++) {
  if (i % 3 === 0) continue
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 0.5), stone)
  m.position.set(i * 1.9, HIGH + 0.55, 0.65)
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  composer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
})
const cards = new Plumes(scene)

// a loose crowd that is pushed about, and a ram
type Dummy = CannonFoe & { y: number; vy: number; px: number; pz: number; hold: number; mesh: THREE.Mesh }
const body = new THREE.CapsuleGeometry(0.3, 1.1, 6, 12).translate(0, 0.85, 0)
const ramShape = new THREE.BoxGeometry(1.7, 1.5, 3.4).translate(0, 0.9, 0)
const cloth = new THREE.MeshStandardMaterial({ color: 0x4a4f5a, roughness: 0.9 })
const timber = new THREE.MeshStandardMaterial({ color: 0x5d432c, roughness: 0.9 })
let foes: Dummy[] = []
function crowd(z: number, n = 12): void {
  for (const f of foes) scene.remove(f.mesh)
  foes = Array.from({ length: n + 1 }, (_, i) => {
    const ram = i === n
    const mesh = new THREE.Mesh(ram ? ramShape : body, ram ? timber : cloth)
    mesh.castShadow = true
    scene.add(mesh)
    const a = i * 2.4, r = 1.6 + Math.sqrt(i) * 1.1
    const x = ram ? 0 : Math.cos(a) * r, zz = z + (ram ? 0 : Math.sin(a) * r)
    return { id: i, x, z: zz, y: ground(x, zz), vy: 0, px: 0, pz: 0, hold: 0, breacher: ram, r: ram ? 1.1 : 0.45, mesh }
  })
}
const tally: Record<string, number> = {}
function struck(b: CannonBlow): void {
  tally[b.by] = (tally[b.by] ?? 0) + b.damage
  const f = foes.find((x) => x.id === b.foe)
  if (!f) return
  const k = f.breacher ? 0.25 : 1
  f.px += b.dirX * (b.knock ?? 0) * k
  f.pz += b.dirZ * (b.knock ?? 0) * k
  f.vy = Math.max(f.vy, (b.launch ?? 0) * k)
  f.hold = Math.max(f.hold, b.stagger ?? 0, b.freeze ?? 0)
}

let battery: CannonBattery
let looks: CannonVisuals | null = null
let quality: VfxTier = 'high'
let aiming = false
/** Three cannons, a tier each (or all of one tier), with this ammunition. */
function show(ammo: AmmoId, tier: CannonTier | 0 = 0): void {
  looks?.dispose()
  cards.clear()
  const ids = ['1', '2', '3']
  battery = new CannonBattery(
    { faction: AMMO[ammo].faction, cannons: ids.map((id, i) => ({ id, ammo, tier: tier || ((i + 1) as CannonTier) })) },
    ids.map((id, i) => ({ id, x: (1 - i) * 5.7, y: HIGH, z: -0.9, yaw: 0 })),
    { foes: () => foes, hit: struck, ground }, { x: 0, z: 0 },
  )
  looks = new CannonVisuals(scene, battery, ground)
  looks.setTier(quality)
  for (const c of battery.cannons) c.crew = null
  crowd(24)
}
function step(dt: number): number {
  for (const f of foes) {
    f.x += f.px * dt
    f.z += f.pz * dt
    f.px *= Math.exp(-3 * dt)
    f.pz *= Math.exp(-3 * dt)
    f.hold -= dt
    f.vy -= 14 * dt
    f.y = Math.max(ground(f.x, f.z), f.y + f.vy * dt)
    if (f.y <= ground(f.x, f.z)) f.vy = 0
    f.mesh.position.set(f.x, f.y, f.z)
    f.mesh.rotation.z = f.hold > 0 ? 0.25 : 0
  }
  const at = performance.now()
  battery.step(dt)
  looks!.update(dt)
  looks!.aim(aiming ? battery.cannons[1] : null)
  const spent = performance.now() - at
  cards.update(dt)
  return spent
}
function draw(): void {
  renderer.info.reset()
  composer.render()
}
const lab = {
  show,
  /** The cannons (all, or one) shoot at the crowd now. */
  fire(which = -1, z = 24) {
    battery.cannons.forEach((c, i) => {
      if (which >= 0 && which !== i) return
      Object.assign(c, layOn(c, 0, ground(0, z) + (c.spec.pierces ? 1 : 0.3), z) ?? {}, { load: 0, crew: 'player' })
      battery.fire(c)
    })
  },
  run(s: number) {
    for (let t = 0; t < s - 1e-6; t += 1 / 60) step(1 / 60)
    draw()
  },
  /** On to `s` seconds after the next shell lands. */
  land(s: number) {
    for (let t = 0; t < 8; t += 1 / 60) {
      step(1 / 60)
      if (battery.events.some((e) => e.type === 'impact')) break
    }
    lab.run(s)
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
    draw()
  },
  aim(on: boolean) { aiming = on },
  crews() { for (const c of battery.cannons) c.crew = 'gunner' },
  quality(t: VfxTier) {
    quality = t
    looks?.setTier(t)
    cards.setTier(t)
  },
  /** Milliseconds of script a tick for the battery and its looks, crews firing. */
  bench(ticks: number) {
    lab.crews()
    let sum = 0, worst = 0
    for (let i = 0; i < ticks; i++) {
      const s = step(1 / 60)
      sum += s
      worst = Math.max(worst, s)
    }
    draw()
    return { ms: sum / ticks, worst, ...lab.info() }
  },
  info: () => ({ ...looks!.vfx.info(), tally, shells: battery.shells.length, waves: battery.waves.length, pools: battery.pools.length, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length }),
  ammo: AMMO_IDS,
}
show((query.get('ammo') as AmmoId) ?? 'magma-mortar', Number(query.get('tier') ?? 0) as CannonTier | 0)
lab.view([13, 13, -9], [0, 3, 16])
;(window as unknown as { lab: typeof lab }).lab = lab
if (!query.has('still')) {
  lab.crews()
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    step(Math.min(0.05, (now - last) / 1000))
    last = now
    if (!foes.some((f) => f.z < 45)) crowd(24)
    draw()
  })
}
