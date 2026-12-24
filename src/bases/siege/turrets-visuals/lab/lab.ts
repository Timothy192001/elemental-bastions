// Dev only: the siege turrets on a wall over a plain field, stepped by hand (`npm run dev`, then
// /src/bases/siege/turrets-visuals/lab/). Not in the build. `window.lab`:
//   run(s)               let the turrets fire for s seconds          play()   run on its own
//   view(from, to)       place the camera                            storm(n) n shots in the air at once
//   strike(kind, wall)   one impact on the ground or on the wall      kill(i)  destroy a turret
//   tier(t)  clear()  info()  bench(frames)
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { syncWaterLight } from '../../../../game/water-visuals.ts'
import type { FactionId } from '../../../core/index.ts'
import { SiegeTurretVisuals, type LookTier } from '../index.ts'
import { StandIn } from './stand-in.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.info.autoReset = false
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb9cc)
const pmrem = new THREE.PMREMGenerator(renderer)
const skyScene = new THREE.Scene()
skyScene.background = new THREE.Color(0xa9c2d4)
scene.environment = pmrem.fromScene(skyScene).texture
scene.environmentIntensity = 0.5
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.1))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.6)
sun.position.set(-22, 34, 26)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 120 })
scene.add(sun)
syncWaterLight(sun.position, new THREE.Color(1, 0.94, 0.84), new THREE.Color(0.75, 0.84, 0.92), new THREE.Color(0.42, 0.38, 0.28))

const ground = (x: number, z: number): number => 0.5 * Math.sin(x * 0.12) * Math.sin(z * 0.1) * Math.min(1, Math.max(0, (z - 3) / 6))
const field = new THREE.PlaneGeometry(160, 160, 80, 80).rotateX(-Math.PI / 2)
for (let i = 0; i < field.attributes.position.count; i++)
  field.attributes.position.setY(i, ground(field.attributes.position.getX(i), field.attributes.position.getZ(i)))
field.computeVertexNormals()
const load = new THREE.TextureLoader()
const tex = (file: string, n: number): THREE.Texture => {
  const t = load.load(`/textures/${file}`)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(n, n)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
const grass = new THREE.Mesh(field, new THREE.MeshStandardMaterial({ map: tex('sparse_grass_col.jpg', 40), roughness: 1 }))
grass.receiveShadow = true
scene.add(grass)
// four towers and a stretch of wall whose face is at z = 0
const WALL = { high: 5, face: 0 }
const stone = new THREE.MeshStandardMaterial({ map: tex('japanese_stone_wall_col.jpg', 3), roughness: 0.95 })
const wall = new THREE.Mesh(new THREE.BoxGeometry(44, WALL.high - 0.8, 3), stone)
wall.position.set(0, (WALL.high - 0.8) / 2, -1.5)
wall.castShadow = wall.receiveShadow = true
scene.add(wall)
const KINDS: FactionId[] = ['flame', 'stone', 'tide', 'gale']
for (let i = 0; i < 4; i++) {
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.3, WALL.high, 24), stone)
  tower.position.set((1.5 - i) * 10, WALL.high / 2, -2.4)
  tower.castShadow = tower.receiveShadow = true
  scene.add(tower)
}

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())
const cards = new Plumes(scene)
const vis = new SiegeTurretVisuals(scene, {
  ground,
  surface: (_x, y, z, out) => {
    if (Math.abs(z - WALL.face) > 0.3 || y < 0.4 || y > WALL.high) return false
    out.set(0, 0, 1)
    return true
  },
})
let sim = new StandIn()

function field4(): void {
  sim = new StandIn()
  KINDS.forEach((k, i) => sim.add(k, (1.5 - i) * 10, WALL.high + 1, -2.4, (1.5 - i) * 7 + 1, ground((1.5 - i) * 7 + 1, 17), 17, [1.5, 2.67, 1.9, 0.5][i]))
}
field4()

let spent = 0
function step(dt: number): void {
  sim.step(dt)
  const at = performance.now()
  vis.update(sim.turrets, sim.shots, sim.events, dt)
  spent = performance.now() - at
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
    draw()
  },
  /** Every turret throws at once, until `n` shots are up. */
  storm(n: number, kinds: FactionId[] = KINDS) {
    const throwers = sim.turrets.filter((t) => kinds.includes(t.kind))
    for (let i = 0; i < n; i++) {
      const t = throwers[i % throwers.length], x = ((i * 7.3) % 40) - 20, z = 9 + ((i * 5.1) % 26)
      sim.shoot(t, x, ground(x, z), z)
      const s = sim.shots[sim.shots.length - 1]
      const back = ((i % 5) / 5) * s.left * 0.6
      s.x += s.vx * back
      s.z += s.vz * back
      s.y += s.vy * back - (t.kind === 'gale' ? 0 : 10 * back * back)
      s.vy -= t.kind === 'gale' ? 0 : 20 * back
      s.left -= back
    }
  },
  strike(kind: FactionId, x: number, onWall: boolean, radius = 2.4) {
    if (onWall) vis.impact(kind, x, 2.2, 0, radius)
    else vis.impact(kind, x, ground(x, 9), 9, radius)
  },
  kill(i: number) { sim.turrets[i].phase = 'destroyed' },
  quiet() { sim = new StandIn(); vis.clear(); cards.clear() },
  clear() { vis.clear(); cards.clear(); field4() },
  tier(t: LookTier) { vis.setTier(t); cards.setTier(t) },
  info: () => ({ ...vis.info(), cards: cards.live(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length }),
  /** Milliseconds of script a tick, with `n` shots kept in the air; the drawing alone, too. */
  bench(frames: number, n: number) {
    let sum = 0, worst = 0, most = 0, render = 0
    for (let i = 0; i < frames; i++) {
      if (sim.shots.length < n) lab.storm(n - sim.shots.length, ['flame', 'stone', 'tide'])
      step(1 / 60)
      sum += spent
      worst = Math.max(worst, spent)
      most = Math.max(most, vis.info().flying)
      const at = performance.now()
      draw()
      render += performance.now() - at
    }
    return { shots: most, tickMs: sum / frames, worstMs: worst, drawMs: render / frames, ...lab.info() }
  },
  play() {
    let last = performance.now()
    renderer.setAnimationLoop((now) => {
      step(Math.min(0.05, (now - last) / 1000))
      last = now
      draw()
    })
  },
}
lab.view([0, 11, 26], [0, 4, 2])
;(window as unknown as { lab: typeof lab }).lab = lab
if (!location.search.includes('still')) lab.play()
