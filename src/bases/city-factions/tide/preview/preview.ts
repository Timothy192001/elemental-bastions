// Dev only (npm run dev, then /src/bases/city-factions/tide/preview/): the city from any side. Not in the build.
// ?tier=1..5 &seed= &faction= &quality=phone &night=1; `window.tide.shot(from, to, seconds)` for pictures.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
// The game's own fog, which every material here has to compile with.
import '../../../../game/atmosphere.ts'
import type { FactionId } from '../../../core/index.ts'
import { buildTideCitySkin, type TideQuality, type TideTier } from '../index.ts'

const q = new URLSearchParams(location.search)
const night = q.get('night') === '1'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
const sky = new THREE.Color(night ? 0x0b1522 : 0xa9c2d6)
scene.background = sky
scene.fog = new THREE.Fog(sky, 60, 220)
// A plain sky dome for the reflections.
const dome = new THREE.Scene()
dome.add(
  new THREE.Mesh(
    new THREE.SphereGeometry(50, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { a: { value: new THREE.Color(night ? 0x0a1626 : 0x5f93c9) }, b: { value: new THREE.Color(night ? 0x24405c : 0xe6eef4) }, c: { value: new THREE.Color(night ? 0x0a0f15 : 0x8c99a3) } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec3 d; uniform vec3 a; uniform vec3 b; uniform vec3 c; void main(){ float y = normalize( d ).y; gl_FragColor = vec4( y > 0.0 ? mix( b, a, pow( y, 0.6 ) ) : mix( b, c, min( 1.0, -y * 6.0 ) ), 1.0 ); }',
    }),
  ),
)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(dome).texture
scene.environmentIntensity = 0.75
const sun = new THREE.DirectionalLight(night ? 0x9fc0ff : 0xfff0da, night ? 0.7 : 3)
sun.position.set(48, 46, 34)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 170 })
scene.add(sun)
const snowfield = new THREE.Mesh(new THREE.CircleGeometry(260, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdbe6ee, roughness: 1 }))
snowfield.position.y = -1.2
snowfield.receiveShadow = true
scene.add(snowfield)

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 500)
camera.position.set(0, 30, 74)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 4, 0)

const started = performance.now()
const city = buildTideCitySkin({
  seed: Number(q.get('seed') ?? 1),
  tier: Number(q.get('tier') ?? 5) as TideTier,
  faction: (q.get('faction') ?? 'tide') as FactionId,
  quality: (q.get('quality') ?? 'desktop') as TideQuality,
})
city.setDaylight(night ? 0 : 1)
scene.add(city.group)
const buildMs = Math.round(performance.now() - started)

const clock = new THREE.Clock()
let held = false
renderer.setAnimationLoop(() => {
  if (held) return
  city.update(clock.getDelta())
  controls.update()
  renderer.render(scene, camera)
})
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

type P = [number, number, number]
Object.assign(window, {
  tide: {
    city,
    info: () => ({ ...city.stats, buildMs, drawn: renderer.info.render.calls, programs: renderer.info.programs?.length, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }),
    shot(from: P, to: P, seconds = 2) {
      held = true
      for (let t = 0; t < seconds; t += 0.05) city.update(0.05)
      camera.position.set(...from)
      camera.lookAt(...to)
      renderer.render(scene, camera)
    },
    dispose() {
      city.dispose()
      renderer.render(scene, camera)
    },
  },
})
