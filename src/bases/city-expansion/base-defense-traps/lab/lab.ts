// Dev only: the four traps before a War Gate, with soldiers walking over them (`npm run dev`, then
// /src/bases/city-expansion/base-defense-traps/lab/). Not in the build. `?still` waits for `window.lab`:
//   run(s)  step s seconds and draw     view(from, to)  place the camera     men(on)  soldiers walking or none
//   ghost(kind, x, z, yaw)  the copy while building (null: none)            info()  counts and what happened
//   fire(kind)  set a trap off (none: all)     rest()  all ready, soldiers back at the start
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { syncWaterLight } from '../../../../game/water-visuals.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { DEFENSE_TRAPS, TrapSystem, TrapVisuals, TrapYard, trapSite, type DefenseTrapKind, type TrapBody } from '../index.ts'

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
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky).texture
scene.environmentIntensity = 0.5
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.6)
sun.position.set(-16, 26, 74)
sun.target.position.set(0, 0, 53)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 80 })
scene.add(sun, sun.target)
syncWaterLight(sun.position.clone().sub(sun.target.position), new THREE.Color(1, 0.94, 0.84), new THREE.Color(0.75, 0.84, 0.92), new THREE.Color(0.42, 0.38, 0.28))

const load = new THREE.TextureLoader()
const tex = (file: string, x: number, y = x): THREE.Texture => {
  const t = load.load(`/textures/${file}`)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(x, y)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
// a gentle rise, to see the traps lie on it
const ground = (x: number, z: number): number => 0.35 * Math.sin(x * 0.16) * Math.min(1, Math.max(0, (z - 44) / 6))
const land = new THREE.PlaneGeometry(120, 120, 120, 120).rotateX(-Math.PI / 2).translate(0, 0, 50)
const at = land.attributes.position
for (let i = 0; i < at.count; i++) at.setY(i, ground(at.getX(i), at.getZ(i)))
land.computeVertexNormals()
const field = new THREE.Mesh(land, new THREE.MeshStandardMaterial({ map: tex('mud_cracked_dry_03_col.jpg', 26), roughness: 1 }))
field.receiveShadow = true
scene.add(field)
const stone = new THREE.MeshStandardMaterial({ map: tex('japanese_stone_wall_col.jpg', 6, 1.5), roughness: 0.95 })
for (const side of [-1, 1]) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(35, 7, 3), stone)
  wall.position.set(side * 22.5, 3.5, 41.5)
  wall.castShadow = wall.receiveShadow = true
  scene.add(wall)
}

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())
const cards = new Plumes(scene)

const yard = new TrapYard(trapSite(starterBaseLayout('stone', 1)), 10)
const SPOTS: readonly [DefenseTrapKind, number, number, number][] = [
  ['spike-barricade', -9, 52, 0], ['frost-slick', -3, 52, 0], ['ember-pit', 3, 52, 0], ['gust-vent', 8.5, 52, 0],
]
for (const [kind, x, z, yaw] of SPOTS) {
  const r = yard.place(kind, x, z, yaw)
  if (!r.ok) throw new Error(`${kind}: ${r.problem}`)
}
interface Man extends TrapBody { lane: number; vx: number; vy: number; vz: number; lift: number }
const men: Man[] = SPOTS.flatMap(([, x], i) => [0, 1, 2].map((k) => ({
  id: i * 3 + k, x: x + (k - 1) * 0.9, z: 60 + (k % 2), radius: 0.35, hp: 100, lane: x + (k - 1) * 0.9, vx: 0, vy: 0, vz: 0, lift: 0,
})))
const bodies = men.map(() => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 6, 12).translate(0, 0.83, 0), new THREE.MeshStandardMaterial({ color: 0x5d5148, roughness: 0.8 }))
  m.castShadow = true
  scene.add(m)
  return m
})
const traps = new TrapSystem<number, Man>(yard.traps, () => true)
const looks = new TrapVisuals(scene, { ground, rings: true })
const seen: Record<string, number> = {}
let walking = true
let spent = 0
traps.beginWave()

const restart = (m: Man): Man => Object.assign(m, { hp: 100, x: m.lane, z: 60 + (m.id % 2), vx: 0, vy: 0, vz: 0, lift: 0 })

function step(dt: number): void {
  for (const m of men) {
    const pace = 3 * traps.speedOf(m.id)
    m.z += (m.vz - (m.lift > 0 ? 0 : pace)) * dt
    m.x += m.vx * dt
    m.vx *= Math.exp(-3 * dt)
    m.vz *= Math.exp(-3 * dt)
    m.vy -= 20 * dt
    m.lift = Math.max(0, m.lift + m.vy * dt)
    if (m.lift === 0) m.vy = 0
    // (the fallen and those who got through start again)
    if (m.hp <= 0 || m.z < 46) restart(m)
  }
  const start = performance.now()
  const events = traps.update(dt, walking ? men : [])
  for (const e of events) {
    seen[e.type] = (seen[e.type] ?? 0) + 1
    if (e.type !== 'hit') continue
    const m = men[e.body]
    const d = Math.hypot(m.x - e.fromX, m.z - e.fromZ) || 1
    m.hp -= e.damage
    m.vx += ((m.x - e.fromX) / d) * e.knock * 0.4
    m.vz += ((m.z - e.fromZ) / d) * e.knock * 0.4
    m.vy = e.launch
  }
  looks.update(traps.traps, events, dt)
  spent = performance.now() - start
  men.forEach((m, i) => {
    bodies[i].visible = walking
    bodies[i].position.set(m.x, ground(m.x, m.z) + m.lift, m.z)
  })
  cards.update(dt)
}
function draw(): void {
  renderer.info.reset()
  composer.render()
}

const lab = {
  run(s: number) {
    for (let t = 0; t < s - 1e-6; t += 1 / 60) step(1 / 60)
    draw()
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
  },
  men(on: boolean) { walking = on },
  /** Sets every trap off at once, or one kind. */
  fire(kind?: DefenseTrapKind) {
    for (const t of traps.traps) if (!kind || t.kind === kind) Object.assign(t, { phase: 'fuse', t: 0, beats: 0 })
  },
  rest() { men.forEach(restart); traps.beginWave(); looks.clear(); cards.clear() },
  ghost(kind: DefenseTrapKind | null, x = 0, z = 0, yaw = 0) {
    looks.ghost = kind && { kind, x, z, yaw, ok: yard.problem(kind, x, z, yaw) === null }
  },
  info: () => ({
    men: men.map((m) => [m.x, m.lift, m.z].map((v) => +v.toFixed(1))),
    seen: { ...seen }, traps: traps.traps.map((t) => `${DEFENSE_TRAPS[t.kind].name} ${t.phase}`), tickMs: spent,
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, memory: { ...renderer.info.memory },
  }),
  dispose() { looks.dispose() },
}
lab.view([0, 8, 67], [0, 0.6, 51.5])
;(window as unknown as { lab: typeof lab }).lab = lab
if (location.search.includes('still')) lab.run(1 / 60)
else {
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    step(Math.min(0.05, (now - last) / 1000))
    last = now
    draw()
  })
}
