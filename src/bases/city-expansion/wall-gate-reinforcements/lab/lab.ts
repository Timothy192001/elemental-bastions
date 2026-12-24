// Dev only: a War Gate with its portcullis, barricade and rampart drop (`npm run dev`, then
// /src/bases/city-expansion/wall-gate-reinforcements/lab/?faction=flame). Not in the build. Keys: P portcullis,
// B barricade, H a heavy blow on the gate, D drop. `?still` waits for `window.lab`:
//   show(faction)   run(s) step and draw   view(from, to)   men(on)   blow(share)   r() the reinforcements   info()
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { createFrontWarGate, createFortressWallSegment, type FortressModule, type WarGateModule } from '../../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { GateReinforcements } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.info.autoReset = false
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8bccd)
const sky = new THREE.Scene()
sky.background = new THREE.Color(0xa9c2d4)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky).texture
scene.environmentIntensity = 0.45
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 0.9))
const sun = new THREE.DirectionalLight(0xffe9cc, 2.8)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, far: 90 })
scene.add(sun, sun.target)
const land = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7a6f59, roughness: 1 }))
land.receiveShadow = true
scene.add(land)

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())
const cards = new Plumes(scene)

interface Man { id: number; x: number; z: number; radius: number; hp: number; vx: number; vz: number; vy: number; lift: number }
const men: Man[] = Array.from({ length: 10 }, (_, id) => ({ id, x: -3.6 + (id % 5) * 1.8, z: 3.4 + Math.floor(id / 5) * 1.6, radius: 0.35, hp: 100, vx: 0, vz: 0, vy: 0, lift: 0 }))
const start = men.map((m) => ({ ...m }))
const bodies = men.map(() => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 6, 12).translate(0, 0.83, 0), new THREE.MeshStandardMaterial({ color: 0x5d5148, roughness: 0.8 }))
  m.castShadow = true
  scene.add(m)
  return m
})

let gate: WarGateModule | null = null
let walls: FortressModule[] = []
let r: GateReinforcements<number> | null = null
let shown = true
let ms = 0
const seen: Record<string, number> = {}

function step(dt: number): void {
  for (const m of men) {
    m.x += m.vx * dt
    m.z += m.vz * dt
    m.vx *= Math.exp(-4 * dt)
    m.vz *= Math.exp(-4 * dt)
    m.vy -= 20 * dt
    m.lift = Math.max(0, m.lift + m.vy * dt)
    if (m.lift === 0) m.vy = 0
  }
  const t = performance.now()
  r?.update(dt, shown ? men : [])
  ms = performance.now() - t
  men.forEach((m, i) => {
    bodies[i].visible = shown
    bodies[i].position.set(m.x, m.lift + (m.hp > 0 ? 0 : 0.3), m.z)
    bodies[i].rotation.x = m.hp > 0 ? 0 : Math.PI / 2
  })
  cards.update(dt)
}
function draw(): void {
  renderer.info.reset()
  composer.render()
}

const lab = {
  show(faction: FactionId) {
    r?.dispose()
    gate?.dispose()
    for (const w of walls) w.dispose()
    cards.clear()
    gate = createFrontWarGate({ faction })
    walls = [-1, 1].map((s) => {
      const w = createFortressWallSegment({ faction, wallLength: 12 })
      w.group.position.x = s * (gate!.snaps[1].x + 5.6)
      return w
    })
    scene.add(gate.group, ...walls.map((w) => w.group))
    r = new GateReinforcements<number>(gate, {
      onDamage: (h) => {
        const m = men[h.body]
        const d = Math.hypot(m.x - h.fromX, m.z - h.fromZ) || 1
        m.hp -= h.damage
        m.vx += ((m.x - h.fromX) / d) * h.knock * 0.6
        m.vz += ((m.z - h.fromZ) / d) * h.knock * 0.6
        m.vy += h.launch
      },
      onEvent: (e) => { seen[e.type] = (seen[e.type] ?? 0) + 1 },
    })
    lab.men(shown)
  },
  run(s: number) {
    for (let t = 0; t < s - 1e-6; t += 1 / 60) step(1 / 60)
    draw()
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
    // the sun stands on the side that is looked at
    sun.position.set(-18, 34, from[2] > 0 ? 30 : -30)
  },
  men(on: boolean) {
    shown = on
    men.forEach((m, i) => Object.assign(m, start[i]))
  },
  blow(share: number) { r?.braces.struck(share) },
  open(k: number) { gate?.setOpen(k) },
  r: () => r!,
  info: () => ({
    men: men.map((m) => Math.round(m.hp)), seen: { ...seen }, tickMs: ms, ward: r?.ward,
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, memory: { ...renderer.info.memory },
  }),
  /** Draw calls and triangles with the reinforcements and without them. */
  cost() {
    const of = (on: boolean): number[] => {
      r!.visuals.root.visible = on
      draw()
      return [renderer.info.render.calls, renderer.info.render.triangles]
    }
    const [without, all] = [of(false), of(true)]
    return { calls: all[0] - without[0], triangles: all[1] - without[1] }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
const asked = new URLSearchParams(location.search)
lab.view([9, 7, 22], [0, 5, 0])
lab.show(FACTION_IDS.find((f) => f === asked.get('faction')) ?? 'flame')
addEventListener('keydown', (e) => {
  if (!r) return
  if (e.code === 'KeyP') void (r.portcullis.lower() || r.portcullis.raise())
  if (e.code === 'KeyB') r.brace(r.doorsFree)
  if (e.code === 'KeyH') lab.blow(0.1)
  if (e.code === 'KeyD' && r.drop.trigger()) lab.men(true)
})
if (asked.has('still')) lab.run(1 / 60)
else {
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    step(Math.min(0.05, (now - last) / 1000))
    last = now
    draw()
  })
}
