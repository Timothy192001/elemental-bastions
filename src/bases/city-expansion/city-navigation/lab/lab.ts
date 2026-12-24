// Dev page: npm run dev, then /src/bases/city-expansion/city-navigation/lab/?faction=stone&level=3&seed=1&quality=low
// The houses are plain blocks and the walker a plain figure: they stand in for the real city and hero.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { BaseWalker, WalkerControls, WalkerPrompt, type BaseCollider } from '../../../walker/index.ts'
import { cityMapFromLayout, createCityNavigation, type CityMap } from '../index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { NAV_THEMES } from '../theme.ts'
import { sampleCity } from './sample-city.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const seed = Number(q.get('seed') ?? 1)
const low = q.get('quality') === 'low'
const stage = document.getElementById('stage') as HTMLElement
const cityOf = (level: number): CityMap => (level === 0 ? cityMapFromLayout(starterBaseLayout(faction, seed)) : sampleCity(level, faction, seed))

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.domElement.className = 'view'
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = !low
stage.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.fog = new THREE.Fog(0xa9bccb, 90, 420)
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900)
scene.add(new THREE.HemisphereLight(0xcfe0f2, 0x6b6250, 1.5))
const sun = new THREE.DirectionalLight(0xffe2b8, 2.8)
sun.castShadow = !low
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = sun.shadow.camera.bottom = -26
sun.shadow.camera.right = sun.shadow.camera.top = 26
sun.shadow.bias = -0.0006
scene.add(sun, sun.target)

const town = new THREE.Group()
scene.add(town)
function build(map: CityMap): void {
  town.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose()
  })
  town.clear()
  const t = NAV_THEMES[map.faction]
  const slab = (area: readonly { x: number; z: number }[], y: number, h: number, color: number): void => {
    const shape = new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2)
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.92 }))
    m.position.y = y
    m.castShadow = m.receiveShadow = true
    town.add(m)
  }
  slab(map.outline, -0.5, 0.5, t.ground)
  for (const r of map.roads) if (r.area) slab(r.area, -0.4, 0.42, t.road)
  for (const c of map.courts) slab(c, -0.4, 0.43, t.court)
  for (const b of map.blocks) slab(b.area, 0, b.key ? 7 : 5, b.key ? t.keyBlock : t.block)
  for (const w of map.walls) {
    const len = Math.hypot(w.to.x - w.from.x, w.to.z - w.from.z)
    const nx = ((w.to.z - w.from.z) / len) * (w.thickness / 2)
    const nz = (-(w.to.x - w.from.x) / len) * (w.thickness / 2)
    slab([{ x: w.from.x + nx, z: w.from.z + nz }, { x: w.to.x + nx, z: w.to.z + nz }, { x: w.to.x - nx, z: w.to.z - nz }, { x: w.from.x - nx, z: w.from.z - nz }], 0, 7, t.wall)
  }
}

const log: string[] = []
let level = Number(q.get('level') ?? 3)
const nav = createCityNavigation({
  faction, seed, city: cityOf(level), parent: stage, quality: low ? 'low' : 'high', shadows: !low,
  onArrive: (w) => log.push(`arrive ${w.name}`),
  onWalk: (on, blocked) => log.push(on ? 'walk' : blocked ? 'blocked' : 'stop'),
  onTravel: (to) => {
    log.push(`travel ${to.placeId}`)
    walker.state.x = to.x
    walker.state.z = to.z
    walker.state.yaw = walker.orbit.yaw = to.yaw
  },
})
scene.add(nav.group)
const colliders = (): BaseCollider[] => [
  ...nav.navigator.map.solids.map((s): BaseCollider => ({ kind: 'poly', points: s.map((p) => [p.x, p.z] as const) })),
  ...nav.colliders(),
]
const spawn = nav.navigator.map.spawn
const prompt = new WalkerPrompt(stage, () => walker.tap())
const walker = new BaseWalker({ colliders: colliders(), points: nav.interactions(), spawn, onPrompt: prompt.show, onInteract: (id) => void nav.interact(id) })
const controls = new WalkerControls(renderer.domElement)
build(nav.navigator.map)

const figure = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.2, 6, 14).translate(0, 0.86, 0), new THREE.MeshStandardMaterial({ color: 0x59483a, roughness: 0.9 }))
figure.castShadow = true
scene.add(figure)

let press: { x: number; y: number } | null = null
renderer.domElement.addEventListener('pointerdown', (e) => (press = { x: e.clientX, y: e.clientY }))
renderer.domElement.addEventListener('pointerup', (e) => {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) {
    const p = nav.tap(e.clientX, e.clientY, camera, renderer.domElement.getBoundingClientRect())
    if (p) log.push(`tap ${p.name}`)
  }
  press = null
})

let pinned: { from: THREE.Vector3; to: THREE.Vector3 } | null = null
function step(dt: number): void {
  const input = controls.read(dt)
  nav.steer(input, walker.orbit.yaw, dt)
  if (!nav.isOpen) walker.update(dt, input)
  const s = walker.state
  nav.updatePlayerPose({ x: s.x, z: s.z, yaw: s.yaw, camYaw: walker.orbit.yaw })
  nav.update(dt)
}
function draw(): void {
  const w = stage.clientWidth
  const h = stage.clientHeight
  const size = renderer.getSize(new THREE.Vector2())
  if (size.x !== w || size.y !== h) {
    renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    renderer.setSize(w, h, false)
  }
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  const s = walker.state
  figure.position.set(s.x, 0, s.z)
  figure.rotation.y = s.yaw
  const at = walker.cameraSpot()
  if (pinned) {
    camera.position.copy(pinned.from)
    camera.lookAt(pinned.to)
  } else {
    camera.position.set(at.x, at.y, at.z)
    camera.lookAt(at.aimX, at.aimY, at.aimZ)
  }
  const focus = pinned ? pinned.to : figure.position
  sun.target.position.copy(focus)
  sun.position.copy(focus).add(new THREE.Vector3(-22, 34, -20))
  renderer.render(scene, camera)
}
let last = performance.now()
let live = q.get('still') === null
function frame(now: number): void {
  if (live) {
    step(Math.min(0.1, (now - last) / 1000))
    draw()
  }
  last = now
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

const lab = {
  nav, walker, log, renderer, camera, scene, step, draw,
  live: (on: boolean) => void (live = on),
  run(seconds: number, dt = 1 / 60) {
    for (let t = 0; t < seconds; t += dt) step(dt)
    draw()
  },
  level(n: number) {
    level = n
    nav.setCity(cityOf(n))
    build(nav.navigator.map)
    walker.setColliders(colliders())
    walker.interactions.setPoints(nav.interactions())
  },
  pin(from: [number, number, number] | null, to: [number, number, number] = [0, 0, 0]) {
    pinned = from && { from: new THREE.Vector3(...from), to: new THREE.Vector3(...to) }
    draw()
  },
  /** What the signposts alone cost to draw. */
  cost() {
    town.visible = figure.visible = false
    renderer.info.autoReset = false
    renderer.info.reset()
    renderer.shadowMap.autoUpdate = false
    draw()
    const { calls, triangles } = renderer.info.render
    renderer.info.autoReset = renderer.shadowMap.autoUpdate = true
    town.visible = figure.visible = true
    return { calls, triangles, memory: { ...renderer.info.memory } }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
