// Dev-only page (not in the build): npm run dev, then /src/bases/city-expansion/street-microdetails/lab/
//   ?faction=tide&view=props|street|plaza|top&seed=1&quality=high&night=1&prop=<id>&level=far
import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { BASE_THEMES, starterBaseLayout, zoneOf } from '../../../layout/index.ts'
import { FACTION_PROPS, scatterMicroDetails, siteFromLayout, StreetMicroDetails, type MicroPlacement, type MicroQuality } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'tide'
const view = q.get('view') ?? 'props'
const seed = Number(q.get('seed') ?? 1)
const night = q.has('night')

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(devicePixelRatio)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.62
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400)
const sunAt = new THREE.Vector3(0.55, 0.62, 0.7).normalize()
const sky = new Sky()
sky.scale.setScalar(300)
sky.material.uniforms.sunPosition.value.copy(sunAt)
sky.material.uniforms.turbidity.value = 3
sky.material.uniforms.rayleigh.value = 1.2
const pmrem = new THREE.PMREMGenerator(renderer)
const skyScene = new THREE.Scene()
skyScene.add(sky)
scene.environment = pmrem.fromScene(skyScene, 0, 0.1, 1000).texture
scene.environmentIntensity = night ? 0.12 : 0.55
scene.background = new THREE.Color(night ? 0x0b1020 : 0xa9bccb)
scene.fog = new THREE.Fog(scene.background as THREE.Color, 30, 130)
const sun = new THREE.DirectionalLight(night ? 0x8fa8d8 : 0xfff0d8, night ? 1.6 : 4)
sun.position.copy(sunAt).multiplyScalar(60)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
const half = view === 'props' ? 8 : 26
Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 140 })
scene.add(sun, sun.target)

const theme = BASE_THEMES[faction]
const flat = (c: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), flat(theme.palette.ground))
ground.receiveShadow = true
scene.add(ground)

let placements: MicroPlacement[] = []
if (view === 'props') {
  const only = q.get('prop')
  const list = FACTION_PROPS[faction].filter((p) => !only || p.id === only)
  let x = 0
  const widths = list.map((p) => p.reach.hw * 2 + 0.7)
  list.forEach((p, i) => {
    const at = x + widths[i] / 2
    x += widths[i]
    placements.push({ prop: p.id, variant: Number(q.get('variant') ?? 0), x: at, y: 0, z: 0, yaw: -0.3, stretch: 1, scale: 1, tone: 1 })
  })
  for (const p of placements) p.x -= x / 2
  const h = Math.max(...list.map((p) => p.height))
  const fit = Math.max(h * 1.25, (x / camera.aspect) * 1.02) / 2 / Math.tan((camera.fov * Math.PI) / 360)
  camera.position.set(0, h * 0.5 + fit * 0.25, fit + 0.8)
  camera.lookAt(0, h * 0.44, 0)
} else {
  const layout = starterBaseLayout(faction, seed)
  placements = scatterMicroDetails(siteFromLayout(layout), { faction, seed, density: q.has('density') ? Number(q.get('density')) : undefined })
  const shapeOf = (pts: readonly { x: number; z: number }[]): THREE.Shape => new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)))
  for (const z of layout.zones) {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(z.area)).rotateX(-Math.PI / 2), flat(new THREE.Color(theme.palette.ground).multiplyScalar(1.35).getHex()))
    m.position.y = 0.002
    m.receiveShadow = true
    scene.add(m)
  }
  for (const p of layout.paths) {
    const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.width, len).rotateX(-Math.PI / 2), flat(new THREE.Color(theme.palette.ground).multiplyScalar(1.7).getHex()))
    m.position.set((p.start.x + p.end.x) / 2, 0.003, (p.start.z + p.end.z) / 2)
    m.rotation.y = Math.atan2(p.end.x - p.start.x, p.end.z - p.start.z)
    m.receiveShadow = true
    scene.add(m)
  }
  for (const s of [...layout.solids, ...layout.walls.segments.map((w) => ({ area: w.area, height: layout.walls.height }))]) {
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeOf(s.area), { depth: s.height, bevelEnabled: false }).rotateX(-Math.PI / 2), flat(theme.palette.wall))
    m.castShadow = m.receiveShadow = true
    scene.add(m)
  }
  const market = zoneOf(layout, 'marketplace')
  if (view === 'top') {
    camera.position.set(0, 74, 34)
    camera.lookAt(0, 0, 0)
  } else if (view === 'market') {
    camera.position.set(market.centre.x * 0.45, 3.4, market.centre.z + 6)
    camera.lookAt(market.centre.x * 1.1, 0.8, market.centre.z - 1)
  } else if (view === 'plaza') {
    camera.position.set(-6.5, 3.6, 12)
    camera.lookAt(2, 0.9, -2)
  } else {
    camera.position.set(1.4, 2.5, 29)
    camera.lookAt(-0.6, 1.3, 14)
  }
}

const t0 = performance.now()
const quality = (q.get('quality') ?? 'high') as MicroQuality
const details = new StreetMicroDetails({ faction, placements, quality })
const built = performance.now() - t0
details.setGlow(night ? 1.6 : 1)
scene.add(details.root)

const state = { ready: false, built, stats: details.stats(), draw: 0 }
Object.assign(window, { lab: state })
let frames = 0
renderer.setAnimationLoop((now) => {
  if (q.get('level') === 'far' || view === 'top') details.update(now / 1000)
  else details.update(now / 1000, camera)
  renderer.render(scene, camera)
  state.stats = details.stats()
  state.draw = renderer.info.programs?.length ?? 0
  if (++frames > 3) state.ready = true
})
