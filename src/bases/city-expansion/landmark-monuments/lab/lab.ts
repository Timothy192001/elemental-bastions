// Dev page, not in the build: `npm run dev`, then /src/bases/city-expansion/landmark-monuments/lab/
// ?faction=tide&level=5&seed=3&quality=low&view=far|front|foot|crown|air&night=1&atmo=1  or  at=x,y,z,tx,ty,tz
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { buildFactionLandmark, type FactionLandmark, type LandmarkOptions } from '../index.ts'

const q = new URLSearchParams(location.search)
// The game's own fog, which rewrites three.js's: it must be there before anything compiles.
if (q.get('atmo') === '1') await import('../../../../game/atmosphere.ts')
const night = q.get('night') === '1'
const quality = q.get('quality') === 'low' ? 'low' : 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
const low = night ? 0x1a2233 : 0xb9c8d4, high = night ? 0x070b16 : 0x4d7fb5
const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color(low) }, b: { value: new THREE.Color(high) } },
  vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 p;uniform vec3 a;uniform vec3 b;void main(){float h=normalize(p).y;vec3 c=mix(a,b,smoothstep(-.02,.6,h));c=mix(c,a*.35,smoothstep(0.,-.1,h));gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
}))
scene.add(sky)
scene.fog = new THREE.Fog(low, 120, 900)
const pm = new THREE.PMREMGenerator(renderer)
const skyOnly = new THREE.Scene()
skyOnly.add(sky.clone())
scene.environment = pm.fromScene(skyOnly, 0, 1, 2000).texture
scene.environmentIntensity = night ? 0.6 : 0.75
scene.add(new THREE.HemisphereLight(night ? 0x44587c : 0xcfe0f2, night ? 0x1a1a1c : 0x5a5142, 0.55))
const sun = new THREE.DirectionalLight(night ? 0x9db8e8 : 0xffe0b4, night ? 0.7 : 3.6)
sun.position.set(90, 95, 105)
sun.castShadow = quality === 'high'
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.12
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 80, bottom: -60, far: 380 })
sun.target.position.y = 30
scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: night ? 0x3a3b36 : 0x6d6a55, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
// A person and a capital wall, for size.
const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 4, 10), new THREE.MeshStandardMaterial({ color: 0x9a3b2a }))
man.position.set(3.5, 0.9, 24)
scene.add(man)

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.3, 3000)
const controls = new OrbitControls(camera, renderer.domElement)
let landmark: FactionLandmark | null = null
let buildMs = 0
function show(o: Partial<LandmarkOptions> = {}): void {
  landmark?.dispose()
  const t = performance.now()
  landmark = buildFactionLandmark({
    faction: FACTION_IDS.find((f) => f === q.get('faction')) ?? ('stone' as FactionId), seed: Number(q.get('seed') ?? 1),
    level: q.get('level') === '4' ? 4 : 5, quality, textures: '/textures/', ...o,
  })
  landmark.setDaylight(night ? 0 : 1)
  buildMs = performance.now() - t
  scene.add(landmark.group)
}
function look(view: string, spot?: number[]): void {
  const h = landmark!.height
  const views: Record<string, number[]> = {
    far: [95, 14, 210, 0, h * 0.46, 0], front: [30, 9, 92, 0, h * 0.46, 0], foot: [15, 3, 33, 0, 9, 0],
    crown: [24, h * 0.92, 38, 0, h * 0.78, 0], air: [52, h * 0.95, 66, 0, h * 0.35, 0], mid: [22, 26, 34, 0, 26, 0],
  }
  const v = spot ?? views[view] ?? views.front
  camera.position.set(v[0], v[1], v[2])
  controls.target.set(v[3], v[4], v[5])
  controls.update()
}
/** Move on `seconds` and draw once. */
function frame(seconds = 0): void {
  for (let s = seconds; s > 0; s -= 0.05) landmark?.update(Math.min(0.05, s), camera)
  landmark?.update(0, camera)
  renderer.render(scene, camera)
}
show()
look(q.get('view') ?? 'front', q.get('at')?.split(',').map(Number))
if (q.get('still') !== '1') {
  let last = performance.now()
  const tick = (now: number): void => {
    landmark?.update((now - last) / 1000, camera)
    last = now
    renderer.render(scene, camera)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
Object.assign(window, { lab: { show, look, frame, renderer, scene, get landmark() { return landmark }, info: () => ({ ...landmark?.info(), buildMs, calls: renderer.info.render.calls, drawn: renderer.info.render.triangles, memory: { ...renderer.info.memory } }) } })
