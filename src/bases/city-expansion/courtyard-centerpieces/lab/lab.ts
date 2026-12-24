// Dev page, not in the build: `npm run dev`, then /src/bases/city-expansion/courtyard-centerpieces/lab/
// ?faction=tide&quality=low&grade=3&night=1&city=1 (in the game's own city) &view=front|near|top|far&still=1
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import '../../../../game/atmosphere.ts'
import { SKIES, sunDirection } from '../../../../game/sky.ts'
import { LAYOUTS } from '../../../../game/elements.ts'
import { heightAt } from '../../../../game/terrain.ts'
import { FACTION_IDS, toElement, type FactionId } from '../../../core/index.ts'
import { cleanGrade, createCourtyardCenterpiece, type CenterpieceOptions, type CourtyardCenterpiece } from '../index.ts'

const q = new URLSearchParams(location.search)
const first: FactionId = FACTION_IDS.find((f) => f === q.get('faction')) ?? 'tide'
const city = q.get('city') === '1'
const night = q.get('night') === '1'
const quality = q.get('quality') === 'low' ? 'low' : q.get('quality') === 'medium' ? 'medium' : 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = quality !== 'low'
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)

const sky = night ? SKIES.night : SKIES.gold
const scene = new THREE.Scene()
scene.fog = new THREE.Fog(sky.fogColor, sky.fogNear, sky.fogFar)
renderer.toneMappingExposure = sky.exposure
const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { a: { value: new THREE.Color(night ? 0x26344c : 0xc3d3de) }, b: { value: new THREE.Color(night ? 0x070b18 : 0x3f76b4) }, g: { value: new THREE.Color(night ? 0x0b0d10 : 0x6d665a) } },
  vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 p;uniform vec3 a;uniform vec3 b;uniform vec3 g;void main(){float h=normalize(p).y;vec3 c=mix(a,b,smoothstep(-.02,.55,h));c=mix(c,g,smoothstep(0.,-.06,h));gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
}))
scene.add(dome)
const around = new THREE.Scene()
around.add(dome.clone())
const to = sunDirection(sky)
const sunSpot = new THREE.Mesh(new THREE.SphereGeometry(16, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(sky.sunColor).multiplyScalar(night ? 3 : 30) }))
sunSpot.position.set(to[0], to[1], to[2]).multiplyScalar(300)
around.add(sunSpot)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(around, 0.01).texture
scene.environmentIntensity = sky.envIntensity
const sun = new THREE.DirectionalLight(sky.sunColor, sky.sunIntensity)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 24, bottom: -20, near: 1, far: 220 })
scene.add(sun, sun.target, new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemiIntensity))

let world: { update(t: number, c: THREE.Vector3): void; placeCores(show: () => boolean): void } | null = null
if (city) {
  world = (await import('../../../../game/world.ts')).buildWorld(scene)
  world.placeCores(() => false)
} else {
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7d766a, roughness: 1 }))
  ground.receiveShadow = true
  scene.add(ground)
}
// somebody 1.8 m tall, for size
const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.28, 4, 12), new THREE.MeshStandardMaterial({ color: 0x8d3328, roughness: 0.8 }))
man.castShadow = true
scene.add(man)

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1500)
const controls = new OrbitControls(camera, renderer.domElement)
let piece: CourtyardCenterpiece | null = null
let time = 0
const mid = new THREE.Vector3()

function show(o: Partial<CenterpieceOptions> = {}): Promise<void> {
  piece?.dispose()
  const faction = o.faction ?? first
  const lay = LAYOUTS[toElement(faction)]
  if (city) mid.set(lay.x, heightAt(lay.x, lay.z), lay.z)
  piece = createCourtyardCenterpiece({ faction, quality, grade: cleanGrade(q.get('grade') ?? 3), x: mid.x, y: mid.y, z: mid.z, yaw: city ? lay.yaw : 0, textures: '/textures/', ...o })
  piece.setDaylight(night ? 0 : 1)
  scene.add(piece.group)
  sun.target.position.copy(mid)
  sun.position.set(mid.x + to[0] * 90, mid.y + to[1] * 90, mid.z + to[2] * 90)
  man.position.set(-5.4, 0.9, 5.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), city ? lay.yaw : 0).add(mid)
  return piece.ready
}
const VIEWS: Record<string, number[]> = {
  front: [8, 3.4, 22, 0, 6.6, 0], near: [3.2, 1.9, 8.6, 0, 3.2, 0], top: [8, 13, 11, 0, 3, 0], far: [12, 5, 31, 0, 6, 0], foot: [4.5, 1.7, 6.5, 1.2, 1, 2.5], up: [2.6, 1.7, 9.2, 0, 8, 0],
}
function look(view: string | number[]): void {
  const v = typeof view === 'string' ? VIEWS[view] ?? VIEWS.front : view
  const yaw = piece?.group.rotation.y ?? 0
  const up = new THREE.Vector3(0, 1, 0)
  camera.position.set(v[0], v[1], v[2]).applyAxisAngle(up, yaw).add(mid)
  controls.target.set(v[3], v[4], v[5]).applyAxisAngle(up, yaw).add(mid)
  controls.update()
}
function size(w = innerWidth, h = innerHeight): void {
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
function step(dt: number): void {
  time += dt
  piece?.update(dt)
  world?.update(time, camera.position)
}
/** `seconds` on, then one picture. */
function frame(seconds = 0): void {
  for (let s = seconds; s > 1e-6; s -= 0.05) step(Math.min(0.05, s))
  dome.position.copy(camera.position)
  renderer.render(scene, camera)
}
addEventListener('resize', () => size())
size()
await show()
look(q.get('view') ?? 'front')
if (q.get('still') !== '1') {
  let last = performance.now()
  renderer.setAnimationLoop((now: number) => {
    step(Math.min(0.1, (now - last) / 1000))
    last = now
    controls.update()
    frame()
  })
}
Object.assign(window, { lab: { show, look, frame, size, renderer, scene, camera, get piece() { return piece }, calls: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, ...renderer.info.memory }) }, ready: true })
