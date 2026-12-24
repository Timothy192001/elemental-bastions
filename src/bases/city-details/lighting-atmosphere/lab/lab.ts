// Dev page (npm run dev, then /src/bases/city-details/lighting-atmosphere/lab/): the atmosphere over a plain
// stand-in base (ground, walls, blocks where the layout has solids), to look at and measure. Not in the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { TIMES_OF_DAY, createCityAtmosphere, type AtmosphereQuality, type TimeOfDay } from '../index.ts'
import { surfaceMaps } from '../textures.ts'

const params = new URLSearchParams(location.search)
const quality = (params.get('q') ?? 'high') as AtmosphereQuality
const seed = Number(params.get('seed') ?? 1)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.info.autoReset = true
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400)
const background = new THREE.Color()
scene.background = background

scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture

let faction: FactionId = (params.get('faction') ?? 'stone') as FactionId
const city = createCityAtmosphere(scene, { faction, seed, quality, shadows: true, time: 'goldenHour' })

let stage = new THREE.Group()
function setStage(): void {
  stage.removeFromParent()
  stage = new THREE.Group()
  const layout = starterBaseLayout(faction, seed)
  const mat = (hex: number): THREE.MeshStandardMaterial => {
    const m = surfaceMaps('courses', hex, seed)
    return new THREE.MeshStandardMaterial(m)
  }
  const block = (area: readonly { x: number; z: number }[], h: number, m: THREE.Material): void => {
    const xs = area.map((p) => p.x)
    const zs = area.map((p) => p.z)
    const w = Math.max(...xs) - Math.min(...xs)
    const d = Math.max(...zs) - Math.min(...zs)
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.getAttribute('uv')
    const n = g.getAttribute('normal')
    for (let i = 0; i < uv.count; i++) {
      const side = Math.abs(n.getX(i)) > 0.5 ? d : w
      uv.setXY(i, (uv.getX(i) * side) / 2.6, (uv.getY(i) * (Math.abs(n.getY(i)) > 0.5 ? d : h)) / 2.6)
    }
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set((Math.max(...xs) + Math.min(...xs)) / 2, h / 2, (Math.max(...zs) + Math.min(...zs)) / 2)
    mesh.castShadow = mesh.receiveShadow = true
    stage.add(mesh)
  }
  const wall = mat(layout.theme.palette.wall)
  const ground = mat(layout.theme.palette.ground)
  for (const t of [ground.map, ground.normalMap, ground.roughnessMap]) t!.repeat.set(40, 40)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(130, 130).rotateX(-Math.PI / 2), ground)
  floor.receiveShadow = true
  stage.add(floor)
  for (const s of layout.walls.segments) block(s.area, layout.walls.height, wall)
  for (const s of layout.solids) if (!s.id.startsWith('rail')) block(s.area, s.height, wall)
  scene.add(stage)
}
setStage()

const views: Record<string, [from: [number, number, number], to: [number, number, number]]> = {
  plaza: [[-9, 3.4, 23], [2, 2.6, -8]],
  street: [[2.5, 1.9, 21], [-6, 2, 3]],
  high: [[24, 17, 34], [-4, 0, -4]],
}
function aim(view: string): void {
  const hearth = city.places.fires.find((f) => f.kind === 'hearth')!
  if (view === 'forge') {
    const s = Math.sign(hearth.x)
    camera.position.set(hearth.x - s * 6.5, 2.2, hearth.z + 3.4)
    camera.lookAt(hearth.x, 2.9, hearth.z)
  } else if (view === 'brazier') {
    const b = city.places.fires.find((f) => f.id === 'keep-1')!
    camera.position.set(b.x + 1.1, b.y + 0.35, b.z + 2.4)
    camera.lookAt(b.x, b.y + 0.12, b.z + 0.4)
  } else if (view === 'lantern') {
    const l = city.places.fires.find((f) => f.kind === 'lantern')!
    camera.position.set(l.x + 1.6, 1.9, l.z + 2.6)
    camera.lookAt(l.x, 1.35, l.z)
  } else {
    camera.position.set(...views[view][0])
    camera.lookAt(...views[view][1])
  }
}
aim('plaza')

function draw(dt: number): void {
  city.update(dt, camera.position)
  background.setRGB(...city.look.fogColor)
  scene.environmentIntensity = city.look.envIntensity * 0.4
  renderer.toneMappingExposure = city.look.exposure
  renderer.render(scene, camera)
}

const lab = {
  city,
  renderer,
  aim,
  size(w: number, h: number) {
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  },
  faction(f: FactionId) {
    faction = f
    city.setFaction(f, undefined, 0)
    setStage()
  },
  time: (t: TimeOfDay, seconds = 0) => city.setTimeOfDay(t, seconds),
  run(seconds: number) {
    for (let t = 0; t < seconds; t += 0.05) city.update(0.05, camera.position)
    draw(0.016)
  },
  info: () => ({ ...city.info(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length }),
}
;(window as unknown as { lab: typeof lab }).lab = lab

const bar = document.getElementById('bar')!
const button = (label: string, go: () => void): void => {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = go
  bar.append(b)
}
if (!params.has('still')) {
  for (const f of FACTION_IDS) button(f, () => lab.faction(f))
  for (const t of TIMES_OF_DAY) button(t, () => lab.time(t, 4))
  for (const v of [...Object.keys(views), 'forge', 'brazier', 'lantern']) button(v, () => aim(v))
  const fit = (): void => lab.size(innerWidth, innerHeight)
  addEventListener('resize', fit)
  fit()
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    draw((now - last) / 1000)
    last = now
  })
}
