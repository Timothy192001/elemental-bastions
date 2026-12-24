// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/wall-damage-repair/lab/index.html?live
// A starter base under attack, wave by wave. `window.lab` steps it by hand; `?live` plays it, with buttons.
// ?faction=stone|flame|gale|tide  &quality=low|medium|high
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { createCityThemeKit, disposeThemeKit, metricUVs, type CityThemeKit } from '../../../city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { CityDamage, CityDamageVisuals, type CityDamageEvent, type Tier } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
const pmrem = new THREE.PMREMGenerator(renderer), sky = new THREE.Scene()
sky.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0x9fb4c6, side: THREE.BackSide })))
scene.environment = pmrem.fromScene(sky).texture
scene.environmentIntensity = 0.7
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 0.7))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.8)
sun.position.set(40, 60, 70)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.normalBias = 0.06
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, far: 200 })
scene.add(sun)
const plain = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77735a, roughness: 1 }))
plain.receiveShadow = true
scene.add(plain)
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500)
const pool = new Plumes(scene)
const houses = new THREE.Group()
scene.add(houses)

let city: CityDamage, look: CityDamageVisuals
let kit: CityThemeKit | null = null
const log: string[] = []

function setup(faction: FactionId = 'stone', tier: Tier = 'high', seed = 1): void {
  look?.dispose()
  if (kit) disposeThemeKit(kit)
  houses.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
  houses.clear()
  pool.clear()
  pool.setTier(tier)
  pool.update(1 / 60)
  log.length = 0
  kit = createCityThemeKit(faction)
  const layout = starterBaseLayout(faction, seed)
  // (plain boxes: the lab is about what happens to them)
  for (const s of layout.solids) {
    const xs = s.area.map((p) => p.x), zs = s.area.map((p) => p.z)
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs), wood = /stall|smithy|dummy|rail/.test(s.id)
    const m = new THREE.Mesh(metricUVs(new THREE.BoxGeometry(w, s.height, d), wood ? 'timber' : 'masonry'), kit.material(wood ? 'timber' : 'masonry'))
    m.position.set((Math.max(...xs) + Math.min(...xs)) / 2, s.height / 2, (Math.max(...zs) + Math.min(...zs)) / 2)
    m.castShadow = m.receiveShadow = true
    houses.add(m)
  }
  city = new CityDamage({ faction, layout, wallHp: 1000, wind: { x: 0.8, z: 0.6 } })
  look = new CityDamageVisuals(city, { tier, kit, plumes: pool })
  scene.add(look.group)
}

const tell = (e: CityDamageEvent): string => (e.type === 'stage' ? `${e.id}: ${e.to}` : e.type === 'fire' ? `${e.id} ${e.what}` : e.type === 'crew' ? `crew ${e.crew} ${e.what}${e.what === 'home' ? '' : ' ' + e.job.id}` : e.type === 'ready' ? 'ready' : '')
function tick(dt: number): void {
  const events = city.update(dt)
  for (const e of events) if (tell(e)) log.push(tell(e))
  look.update(dt, events)
  pool.update(dt)
}
function frame(w = innerWidth, h = innerHeight): void {
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
}

const lab = {
  setup, log, frame,
  city: () => city,
  run(seconds: number): void {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) tick(1 / 30)
  },
  view(from: number[], to: number[], fov = 45): void {
    camera.fov = fov
    camera.position.fromArray(from)
    camera.lookAt(to[0], to[1], to[2])
  },
  /** Brings a part to a share of its health. */
  hurt(id: string, share: number): void {
    const p = city.walls.parts.find((q) => q.id === id)!
    city.hitWall(id, Math.max(0, p.hp - share * p.maxHp) / (1 - city.walls.breachResistance))
  },
  info(): object {
    const t0 = performance.now()
    for (let i = 0; i < 300; i++) tick(1 / 60)
    return { ms: (performance.now() - t0) / 300, ...look.info(), calls: renderer.info.render.calls, report: city.report() }
  },
}
Object.assign(window, { lab })
const asked = ask.get('faction') as FactionId, quality = (ask.get('quality') ?? 'high') as Tier
setup(FACTION_IDS.includes(asked) ? asked : 'stone', quality)

if (ask.has('live')) {
  const orbit = new OrbitControls(camera, renderer.domElement)
  camera.position.set(-28, 26, 66)
  orbit.target.set(-6, 3, 30)
  const bar = document.getElementById('bar')!, say = document.getElementById('say')!
  const button = (name: string, act: () => void): void => {
    const b = document.createElement('button')
    b.textContent = name
    b.onclick = act
    bar.append(b)
  }
  const front = (): string => ['war-gate', 'front-left-1', 'front-left-2', 'front-left-3', 'front-right-1', 'front-right-2', 'front-right-3'][Math.floor(Math.random() * 7)]
  button('Begin wave', () => city.beginWave())
  button('End wave', () => city.endWave())
  button('Hit the front', () => city.hitWall(front(), 260))
  button('Fire on the front', () => city.hitWall(front(), 120, 'flame'))
  button('Set a stall alight', () => city.fire.ignite('stall-1'))
  button('Make it whole', () => city.restore())
  let last = performance.now()
  const loop = (now: number): void => {
    tick(Math.min(0.05, (now - last) / 1000))
    last = now
    orbit.update()
    frame()
    const r = city.report()
    say.textContent = `wave ${r.wave} ${r.between ? 'over' : 'on'}  walls ${(r.walls * 100).toFixed(0)}%  gaps ${r.openings.length}  fires ${r.fires}  mended ${(r.mended * 100).toFixed(0)}%${r.ready ? '  READY' : ''}\n${log.slice(-6).join('\n')}`
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
