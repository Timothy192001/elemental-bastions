// Dev-only: a Shield March on its own ground, stepped at a fixed 60 frames a second (npm run dev, then
// /src/bases/siege/shield-march/lab/). Nothing imports it, so it is in no build.
//   await lab.load('flame', 2)                      an element's fighters (two real bodies, the rest are posts)
//   lab.show('flame', 8, 3, 'front')                eight soldiers, 3 s in, a turret's shot landing now and then: a picture
//   lab.cost('flame', 12)                           ms a frame of rules + looks, objects drawn
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { loadBendPack } from '../../../../game/bending-body.ts'
import { makeCaptainState, type Captain } from '../../../../game/captain.ts'
import { FxBus } from '../../../../game/fx.ts'
import { gameShelf, wearMotion, type LibraryShelf } from '../../../../game/motion-body.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, loadForge } from '../../../../game/motion-loader.ts'
import { toElement, type FactionId } from '../../../core/index.ts'
import { ChannelPlayer, ShieldMarch, ShieldMarchVisuals, type Spot } from '../index.ts'

const errors: string[] = []
addEventListener('error', (e) => errors.push(String(e.message)))
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.stack ?? e.reason)))

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa6b4)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xfff0dc, 2.2)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 })
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.7))
/** gentle ground: a shield has to stand on what it is given */
const ground = (x: number, z: number): number => Math.sin(x * 0.22) * 0.35 + Math.sin(z * 0.13 + 1) * 0.4
const land = new THREE.PlaneGeometry(80, 80, 80, 80).rotateX(-Math.PI / 2)
const lp = land.getAttribute('position')
for (let i = 0; i < lp.count; i++) lp.setY(i, ground(lp.getX(i), lp.getZ(i)))
land.computeVertexNormals()
const floor = new THREE.Mesh(land, new THREE.MeshStandardMaterial({ color: 0x6d7150, roughness: 1 }))
floor.receiveShadow = true
scene.add(floor)
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200)
const glow = new FxBus(scene, { size: 1200 })
const haze = new FxBus(scene, { size: 600, blend: 'normal' })
const visuals = new ShieldMarchVisuals(scene, { glow, haze }, ground)
const DT = 1 / 60
const VIEWS: Record<string, readonly [number, number, number]> = { behind: [1.5, 3.2, -6.5], front: [-3, 2.4, 6.5], side: [9, 2.2, 1], close: [-4.2, 1.5, -0.6], rear: [2.4, 1.9, -3.6] }

interface Doll {
  cap: Captain
  at: THREE.Group
  channel: ChannelPlayer
}
const dolls: Partial<Record<FactionId, Doll[]>> = {}
const posts = Array.from({ length: 12 }, () => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.1), new THREE.MeshStandardMaterial({ color: 0x4d5560 }))
  m.castShadow = true
  m.visible = false
  scene.add(m)
  return m
})
let shelf: LibraryShelf | null = null
const spot: Spot = { x: 0, z: 0 }

function step(m: ShieldMarch, n: number, goal: Spot | null): void {
  m.step(DT, n, 6, goal)
  const mine = dolls[m.faction] ?? []
  for (let i = 0; i < posts.length; i++) {
    const in1 = m.slot(i, spot)
    const d = mine[i]
    posts[i].visible = in1 && !d
    posts[i].position.set(spot.x, ground(spot.x, spot.z) + 0.8, spot.z)
    if (!d) continue
    d.at.visible = in1
    if (!in1) continue
    d.at.position.set(spot.x, ground(spot.x, spot.z), spot.z)
    d.at.rotation.y = m.yaw
    d.at.updateMatrixWorld(true)
    d.cap.animator.update(DT, makeCaptainState())
    d.channel.update(DT, d.cap.animator.motion!.body, m.up && m.phase !== 'lower', m.dist, i >= 4)
  }
  visuals.begin(DT, camera)
  visuals.add(m)
  visuals.end()
  glow.update(DT)
  haze.update(DT)
}

const lab = {
  errors,
  ready: false,
  scene,
  visuals,
  async load(f: FactionId, count = 2, outfit = '') {
    const el = toElement(f)
    const id = el + outfit
    await loadForge(false)
    if (!(await forgeReady(id))) throw new Error(`no ${id}`)
    if (!shelf) {
      await loadBendPack()
      shelf = (await gameShelf())!
    }
    for (const d of dolls[f] ?? []) scene.remove(d.at)
    dolls[f] = Array.from({ length: count }, (_, i) => {
      const cap = forgeBody(id, el)!
      wearMotion(cap, shelf!, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
      const at = new THREE.Group()
      at.add(cap.root)
      at.visible = false
      scene.add(at)
      return { cap, at, channel: new ChannelPlayer(el, i) }
    })
  },
  show(f: FactionId, n: number, seconds: number, view = 'behind', w = 844, h = 390, hitAgo = 0.12) {
    for (const list of Object.values(dolls)) for (const d of list) d.at.visible = false
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const m = new ShieldMarch(f)
    m.raise(0, 0, 0.3, n)
    const look = (): void => {
      const [x, y, z] = VIEWS[view]
      const c = Math.cos(m.yaw), s = Math.sin(m.yaw)
      const g = ground(m.x, m.z)
      camera.position.set(m.x + x * c + z * s, g + y, m.z - x * s + z * c)
      camera.lookAt(m.x + s * 0.6, g + 1.25, m.z + c * 0.6)
      camera.updateMatrixWorld()
      sun.position.set(m.x - 6, 11, m.z - 5)
      sun.target.position.set(m.x, 0, m.z)
      glow.syncScale(renderer, camera)
      haze.syncScale(renderer, camera)
    }
    const goal = { x: Math.sin(0.3) * 40, z: Math.cos(0.3) * 40 }
    const frames = Math.round(seconds / DT)
    for (let i = 0; i < frames; i++) {
      look()
      if (i === frames - Math.round(hitAgo / DT)) m.take(22, m.x + goal.x * 0.4 - 3, m.z + goal.z * 0.4, m.x, m.z)
      step(m, n, goal)
    }
    look()
    renderer.render(scene, camera)
    return { url: renderer.domElement.toDataURL('image/jpeg', 0.9), dist: +m.dist.toFixed(2), took: +m.absorbed.toFixed(1), drawn: visuals.info, glow: glow.live, haze: haze.live, calls: renderer.info.render.calls }
  },
  cost(f: FactionId, n: number, frames = 2000) {
    const all = Array.from({ length: 6 }, (_, i) => {
      const m = new ShieldMarch(f)
      m.raise(i * 8 - 20, 0, 0, n)
      return m
    })
    const goal = { x: 0, z: 1e4 }
    camera.position.set(0, 5, -10)
    camera.updateMatrixWorld()
    const t0 = performance.now()
    for (let i = 0; i < frames; i++) {
      visuals.begin(DT, camera)
      for (const m of all) {
        m.step(DT, n, 0.001, goal)
        visuals.add(m)
      }
      visuals.end()
    }
    return { sixMarchesMs: +((performance.now() - t0) / frames).toFixed(4), ...visuals.info }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
lab.ready = true
