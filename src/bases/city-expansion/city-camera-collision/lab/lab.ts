// The real walkable city with the shoulder camera and its collision, wired as the README says, without the game:
// npm run dev, then /src/bases/city-expansion/city-camera-collision/lab/?faction=flame   (stone | tide | flame | gale;
// &quality=low|medium|high &time=midday). WASD, Shift, drag, wheel. `window.lab` steps it by hand (check.cjs).
import * as THREE from 'three'
import { FACTION_IDS } from '../../../core/index.ts'
import type { TimeOfDay } from '../../../city-details/lighting-atmosphere/index.ts'
import { createBaseHero } from '../../../hero/index.ts'
import { CityWorld } from '../../../integration/city-details/city.ts'
import { CITY_SEED, type CityQuality } from '../../../integration/city-details/plan.ts'
import { WalkerControls, noInput, placeWalker, type BaseCollider, type WalkerInput } from '../../../walker/index.ts'
import { CityWalker, OcclusionFade, type CitySite, type FortressSite } from '../index.ts'
import { reachable } from './reach.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'stone'
const canvas = document.getElementById('view') as HTMLCanvasElement
const say = document.getElementById('say')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
const quality = (q.get('quality') ?? 'medium') as CityQuality
renderer.shadowMap.enabled = quality !== 'low'
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
const size = (): void => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

const city = new CityWorld({ faction, seed: CITY_SEED, quality, time: (q.get('time') ?? 'goldenHour') as TimeOfDay })
await city.build(async (_, what) => void (say.textContent = what))
// (what the two lines of the README's step 1 hand out)
const inner = city as unknown as { still: BaseCollider[]; walls: FortressSite; ground: { group: THREE.Object3D } }
const site: CitySite = { yard: inner.still, fortress: inner.walls, groundAt: city.groundAt }
const fade = new OcclusionFade(city.scene, [inner.ground.group])
const hero = q.get('hero') === '0' ? null : await createBaseHero(faction, null)
if (hero) city.scene.add(hero.root)
const { spawn } = city.plan.layout
const walker = new CityWalker({ site, points: city.plan.points, spawn, aspect: () => camera.aspect, onInteract: (id) => (say.textContent = id), onPrompt: (p) => (say.textContent = p?.label ?? '') })
const controls = new WalkerControls(document.getElementById('hands')!)
const nobody = new THREE.Object3D()
let faded = true

function step(dt: number, input: WalkerInput): void {
  walker.update(dt, input)
  const root = hero?.root ?? nobody
  placeWalker(walker, root, camera)
  root.visible = walker.follow.bodyShown
  if (hero) {
    walker.locomotion(hero.state)
    hero.state.baseY = 0
    hero.update(dt, 0)
  }
  camera.updateMatrixWorld()
  fade.update(dt, camera, root.position, faded)
  city.update(dt, walker.state, camera, renderer)
}
const draw = (): void => renderer.render(city.scene, camera)
if (q.get('auto') !== '0') {
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    step(dt, controls.read(dt))
    draw()
  })
}

/** Stone, plaster or timber drawn within `near` m of the lens (leaves, glows and instanced trifles do not count). */
const ray = new THREE.Raycaster()
const ways = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z))
let solid: THREE.Object3D[] | null = null
function crowded(near = 0.1): string | null {
  if (!solid) {
    const list: THREE.Object3D[] = (solid = [])
    city.scene.updateMatrixWorld()
    city.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material
      if (!mat.transparent && !mat.alphaTest) list.push(m)
    })
  }
  ray.far = near
  for (const way of ways) {
    ray.set(camera.position, way)
    const h = ray.intersectObjects(solid.filter((o) => o.visible), false)[0]
    if (h) return `${h.object.name || h.object.parent?.name} at ${camera.position.toArray().map((v) => v.toFixed(1)).join(' ')}`
  }
  return null
}

const lab = {
  walker, city, camera, crowded, draw,
  fade: (on: boolean) => void (faded = on),
  /** walks towards a place for at most `seconds`; the camera is turned to look at `lookX, lookZ` if given */
  go(x: number, z: number, seconds: number, turn = true, sprint = false): { x: number; z: number; y: number; worst: number; near: string[] } {
    const s = walker.state
    let worst = 0
    let n = 0
    const near: string[] = []
    let was = camera.position.clone()
    for (let t = 0; t < seconds && Math.hypot(x - s.x, z - s.z) > 0.25; t += 1 / 60) {
      const want = Math.atan2(x - s.x, z - s.z)
      const off = Math.atan2(Math.sin(want - walker.orbit.yaw), Math.cos(want - walker.orbit.yaw))
      if (turn) walker.orbit.yaw += Math.max(-0.04, Math.min(0.04, off * 0.06))
      step(1 / 60, { ...noInput(), moveX: -Math.sin(want - walker.orbit.yaw), moveY: Math.cos(want - walker.orbit.yaw), sprint })
      worst = Math.max(worst, camera.position.distanceTo(was))
      was = camera.position.clone()
      const hit = n++ % 20 === 0 && crowded()
      if (hit) near.push(hit)
    }
    return { x: s.x, z: s.z, y: walker.groundY, worst, near }
  },
  stand(x: number, z: number, yaw: number, pitch = 0.32, seconds = 0.6): void {
    Object.assign(walker.state, { x, z, yaw })
    walker.orbit.yaw = yaw
    walker.orbit.pitch = pitch
    walker.setColliders()
    for (let t = 0; t < seconds; t += 1 / 30) step(1 / 30, noInput())
  },
  /** every door and stair of this city, and whether it can be walked to from the plaza */
  reach(): { doors: Record<string, number>; stairs: Record<string, number>; spots: number } {
    const at = reachable(walker.world, spawn.x, spawn.z, { minX: -46, maxX: 46, minZ: -49, maxZ: 60 }, 0.4)
    const nearest = (x: number, z: number, floor: number): number => at.reduce((n, s) => (Math.abs(s.floor - floor) < 1 ? Math.min(n, Math.hypot(s.x - x, s.z - z)) : n), 99)
    return {
      doors: Object.fromEntries(city.plan.points.map((p, i) => [`${p.zoneId}-${i}`, nearest(p.x, p.z, 0)])),
      stairs: Object.fromEntries(walker.world.parts.decks.filter((d) => d.id.endsWith('landing')).map((d) => [d.id, nearest((d.minX + d.maxX) / 2, (d.minZ + d.maxZ) / 2, d.y)])),
      spots: at.length,
    }
  },
  /** ms a frame costs in here (walls and camera only), at a place */
  cost(n = 600): number {
    const t = performance.now()
    for (let i = 0; i < n; i++) walker.update(1 / 60, { ...noInput(), moveY: 1, lookX: 4 })
    return (performance.now() - t) / n
  },
  materials: fade.materials,
  hero: !!hero,
  ready: true,
}
Object.assign(window, { lab })
if (say.textContent) say.textContent = ''
