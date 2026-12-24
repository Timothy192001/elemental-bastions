// The minimap, the compass and the waypoints over plain blocks, without the game: npm run dev, then
//   /src/bases/city-expansion/city-minimap-waypoints/lab/?faction=flame&city=giant&siege=1&breach=1&compass=siege
// (stone | tide | flame | gale; city: starter | giant). WASD walks, a drag turns. `window.lab` steps it by hand.
import * as THREE from 'three'
import { FACTION_COLORS, FACTION_IDS } from '../../../core/index.ts'
import type { Polygon } from '../../../layout/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { createCityWayfinding, groupWaves, planFromBlueprint, planFromLayout, withStairs, type CityPlan, type CompassMode, type SiegeSight } from '../index.ts'
import { sampleGiantCity } from './sample.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'stone'
const app = document.getElementById('app') as HTMLElement
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
app.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb4c4)
scene.fog = new THREE.Fog(0x9fb4c4, 60, 260)
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 600)
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
sun.position.set(40, 70, 30)
scene.add(sun, new THREE.HemisphereLight(0xcfe0ee, 0x6a6458, 1.4))

const plans: Record<string, CityPlan> = {
  starter: withStairs(planFromLayout(starterBaseLayout(faction, 1)), [{ id: 'stair-a', foot: { x: -11, z: 34 } }, { id: 'stair-b', foot: { x: 11, z: 34 } }]),
  giant: withStairs(planFromBlueprint(sampleGiantCity(faction)), [{ id: 'stair', foot: { x: 14, z: 140 } }]),
}
let plan = plans[q.get('city') ?? 'starter'] ?? plans.starter

let city = new THREE.Group()
function build(): void {
  scene.remove(city)
  city = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0xb3a88f, roughness: 0.95 })
  const wall = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x9c9484).lerp(new THREE.Color(FACTION_COLORS[faction].dark), 0.25), roughness: 0.95 })
  const flat = (a: Polygon, y0: number, h: number, m: THREE.Material): void => {
    const s = new THREE.Shape(a.map((p) => new THREE.Vector2(p.x, -p.z)))
    const g = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }), m)
    g.rotation.x = -Math.PI / 2
    g.position.y = y0
    city.add(g)
  }
  for (const b of plan.blocks) flat(b, 0, 5, stone)
  const road = new THREE.MeshStandardMaterial({ color: 0x8b8578, roughness: 1 })
  plan.roads.forEach((r, i) => flat(r, 0, 0.02 + i * 0.002, road))
  for (const w of plan.walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w.thickness, 7, Math.hypot(w.to.x - w.from.x, w.to.z - w.from.z)), wall)
    m.position.set((w.from.x + w.to.x) / 2, 3.5, (w.from.z + w.to.z) / 2)
    m.rotation.y = Math.atan2(w.to.x - w.from.x, w.to.z - w.from.z)
    city.add(m)
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7d8660, roughness: 1 }))
  ground.position.y = -0.02
  city.add(ground)
  scene.add(city)
}
build()
const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1), new THREE.MeshStandardMaterial({ color: FACTION_COLORS[faction].main }))
scene.add(body)

const toggles: boolean[] = []
const nav = createCityWayfinding({ plan, parent: app, compass: (q.get('compass') as CompassMode | null) ?? 'always', onToggle: (o) => toggles.push(o) })
scene.add(nav.group)

const me = { x: 0, y: 0, z: 2, yaw: 0, camYaw: 0 }
let siege: SiegeSight | null = null
function setSiege(on: boolean, breach = false): void {
  const { x, z } = plan.warGate
  const foes = [[-34, 22], [-31, 24], [-33, 26], [2, 38], [4, 40], [1, 41], [5, 37], [36, 17], [38, 19]].map(([a, b]) => ({ x: x + a, z: z + b }))
  siege = on ? { waves: groupWaves(foes), breaches: breach ? [{ x: x + 20, z }] : [] } : null
}
setSiege(q.get('siege') === '1', q.get('breach') === '1')

const keys = new Set<string>()
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()))
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
let drags = 0
app.addEventListener('pointerdown', (e) => {
  drags++
  app.setPointerCapture(e.pointerId)
})
app.addEventListener('pointermove', (e) => {
  if (e.buttons) me.camYaw -= e.movementX * 0.005
})

function size(): void {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

function step(dt: number): void {
  const f = Number(keys.has('w')) - Number(keys.has('s'))
  const r = Number(keys.has('d')) - Number(keys.has('a'))
  if (f || r) {
    me.yaw = me.camYaw - Math.atan2(r, f)
    me.x += Math.sin(me.yaw) * 7 * dt
    me.z += Math.cos(me.yaw) * 7 * dt
  }
  body.position.set(me.x, me.y + 0.9, me.z)
  camera.position.set(me.x - Math.sin(me.camYaw) * 5.6, me.y + 3.1, me.z - Math.cos(me.camYaw) * 5.6)
  camera.lookAt(me.x + Math.sin(me.camYaw) * 4, me.y + 2, me.z + Math.cos(me.camYaw) * 4)
  nav.update(dt, { ...me, siege })
}
let auto = q.get('auto') !== '0'
let last = performance.now()
requestAnimationFrame(function frame(now: number): void {
  if (auto) {
    step(Math.min(0.1, (now - last) / 1000))
    renderer.render(scene, camera)
  }
  last = now
  requestAnimationFrame(frame)
})

Object.assign(window, {
  lab: {
    nav, me, toggles, setSiege, renderer,
    drags: () => drags,
    auto: (on: boolean) => (auto = on),
    city(name: string) {
      plan = plans[name]
      nav.setPlan(plan)
      build()
    },
    run(seconds: number) {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60)
      renderer.render(scene, camera)
      return { calls: renderer.info.render.calls, programs: renderer.info.programs?.length, shows: nav.waypoints.info() }
    },
  },
})
