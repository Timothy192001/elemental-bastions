// Dev only (npm run dev, then /src/bases/siege/shield-march-visuals/lab/): the four shields side by side over marching
// stand-in squads. Not in the build: nothing imports it. It runs by itself; window.lab steps it by hand for pictures.
// Address: ?tier=low|medium|high &troops=24 &strength=1 &only=stone
//          &post=low|medium|high draws through the game's own picture pipeline (bloom, tone curve, grade)
import * as THREE from 'three'
import { FxBus } from '../../../../game/fx.ts'
import { GRADES } from '../../../../game/grade.ts'
import { PostFX } from '../../../../game/post.ts'
import { FACTION_COLORS, FACTION_IDS } from '../../../core/index.ts'
import type { FactionId } from '../../../core/index.ts'
import { ShieldMarchVisuals, shieldReach } from '../index.ts'
import type { ShieldTier, ShieldView } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.4))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.6)
sun.position.set(26, 40, 34)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 40, bottom: -40, far: 140 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x6f7a44, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400)

const postTier = ask.get('post') as ShieldTier | null
const post = postTier ? new PostFX(renderer, scene, camera) : null
if (post) {
  post.setGrade(GRADES.noon)
  post.setTier(postTier!)
}

const fx = new FxBus(scene)
const smoke = new FxBus(scene, { size: 260, blend: 'normal' })
const shields = new ShieldMarchVisuals(scene, { tier: (ask.get('tier') as ShieldTier | null) ?? 'high', fx: { fx, smoke } })
const only = ask.get('only') as FactionId | null
const factions = only ? [only] : FACTION_IDS
const troops = Number(ask.get('troops') ?? 24)
const gap = shieldReach(troops) * 2 + 2
const squads: ShieldView[] = factions.map((faction, i) => ({
  id: i + 1, faction, x: ((factions.length - 1) / 2 - i) * gap, y: 0, z: 0, yaw: 0, troops, strength: Number(ask.get('strength') ?? 1), up: true,
}))
const men = squads.map((s) => {
  const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.3, 1.15, 3, 8), new THREE.MeshStandardMaterial({ color: FACTION_COLORS[s.faction].dark, roughness: 0.7 }), 80)
  m.castShadow = true
  scene.add(m)
  return m
})
const m4 = new THREE.Matrix4()
let clock = 0, march = 1.6

function step(dt: number): void {
  clock += dt
  squads.forEach((s, k) => {
    s.z += march * dt
    men[k].count = s.troops
    for (let i = 0; i < s.troops; i++) {
      const r = (shieldReach(s.troops) - 1.4) * Math.sqrt((i + 0.5) / s.troops), a = i * 2.39996
      men[k].setMatrixAt(i, m4.makeTranslation(s.x + Math.sin(a) * r, 0.9 + Math.abs(Math.sin(clock * 6 + i)) * 0.06 * march, s.z + Math.cos(a) * r))
    }
    men[k].instanceMatrix.needsUpdate = true
  })
  shields.update(dt, squads, camera)
  fx.update(dt)
  smoke.update(dt)
}

const off = new THREE.Vector3(0, 6, 40), look = new THREE.Vector3(0, 2, 0)
function draw(): void {
  if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) {
    renderer.setSize(innerWidth, innerHeight)
    post?.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  const z = squads[0].z
  camera.position.set(off.x, off.y, off.z + z)
  camera.lookAt(look.x, look.y, look.z + z)
  sun.position.set(26, 40, 34 + z)
  sun.target.position.set(0, 0, z)
  sun.target.updateMatrixWorld()
  fx.syncScale(renderer, camera)
  smoke.syncScale(renderer, camera)
  if (post) post.render()
  else renderer.render(scene, camera)
}

let auto = true
let last = 0
function frame(now: number): void {
  if (auto) {
    step(Math.min(0.05, (now - last) / 1000))
    draw()
  }
  last = now
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

const lab = {
  /** by hand: steps `seconds` at 60 a second and draws once */
  run(seconds: number) {
    auto = false
    for (let s = 0; s < seconds - 1e-6; s += 1 / 60) step(1 / 60)
    draw()
    return { ...shields.info(), calls_all: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, errors: renderer.getContext().getError() }
  },
  view(from: [number, number, number], to: [number, number, number]) {
    off.set(...from)
    look.set(...to)
  },
  set(p: Partial<ShieldView>) { for (const s of squads) Object.assign(s, p) },
  hit(a = 0, y = 1.8, power = 0.8) {
    for (const s of squads) shields.hit(s.id, s.x + Math.sin(a) * 9, y, s.z + Math.cos(a) * 9, power)
  },
  tier(t: ShieldTier) { shields.setTier(t) },
  async warm() {
    await shields.warm(renderer, scene, camera)
    return renderer.info.programs?.length
  },
  march(speed: number) { march = speed },
  /** the soldiers and the ground light only, without shields (to compare costs) */
  bare() { shields.clear(); for (const s of squads) s.up = false },
}
;(window as unknown as { lab: typeof lab }).lab = lab
