// Dev view of the Gale city (not in the build): `npm run dev`, then /src/bases/city-factions/gale/lab/
// Drag to look round, wheel to come closer. `window.lab.show({ seed, tier, faction, variations })`.
import * as THREE from 'three'
import { buildGaleCitySkin, GALE_ATMOSPHERE as AIR, type GaleCityConfig, type GaleCitySkin } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.fog = new THREE.Fog(AIR.fogColor, AIR.fogNear, AIR.fogFar)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1500)
const target = new THREE.Vector3(0, 9, -24)

const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 d; void main(){ float h = normalize(d).y; vec3 c = mix(vec3(.62,.77,.88), vec3(.13,.33,.66), smoothstep(0.0, .55, h));
    c = mix(vec3(.5,.52,.46), c, smoothstep(-.12, .02, h)); gl_FragColor = vec4(c, 1.0); }`,
}))
scene.add(sky)
const env = new THREE.Scene()
env.add(sky.clone())
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(env).texture
scene.environmentIntensity = 0.8
scene.add(new THREE.HemisphereLight(AIR.hemiSky, AIR.hemiGround, AIR.hemiIntensity))
const sun = new THREE.DirectionalLight(AIR.sunColor, AIR.sunIntensity)
const el = THREE.MathUtils.degToRad(AIR.sunElevation)
const az = THREE.MathUtils.degToRad(AIR.sunAzimuth)
sun.target.position.set(0, 6, -36)
sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(150).add(sun.target.position)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 320 })
sun.shadow.normalBias = 0.06
scene.add(sun, sun.target)
// a person's height, to judge doors, rails and steps by
const person = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.27, 6, 12), new THREE.MeshStandardMaterial({ color: 0x9a3b30 }))
person.castShadow = true
person.visible = false
scene.add(person)

let city: GaleCitySkin | null = null
const lab = {
  hold: false,
  THREE, scene, renderer, camera, person,
  show(config: GaleCityConfig) {
    city?.dispose()
    const from = performance.now()
    city = buildGaleCitySkin(config)
    scene.add(city.group)
    return { ms: Math.round(performance.now() - from), ...city.cost }
  },
  city: () => city,
  step(dt: number) {
    for (let t = 0; t < dt; t += 1 / 30) city?.update(1 / 30)
  },
  stand(x: number, z: number) {
    const y = city?.floorAt(x, z)
    person.visible = y !== null && y !== undefined
    if (person.visible) person.position.set(x, (y ?? 0) + 0.88, z)
    return y
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    target.set(...to)
  },
  draw() {
    camera.lookAt(target)
    renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length }
  },
  clear() {
    city?.dispose()
    city = null
  },
}
export type Lab = typeof lab
Object.assign(window, { lab })

function resize(): void {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()
addEventListener('pointermove', (e) => {
  if (!e.buttons) return
  const o = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target))
  o.theta -= e.movementX * 0.005
  o.phi = Math.min(1.7, Math.max(0.1, o.phi - e.movementY * 0.005))
  camera.position.setFromSpherical(o).add(target)
})
addEventListener('wheel', (e) => camera.position.sub(target).multiplyScalar(Math.exp(e.deltaY * 0.001)).add(target))
lab.show({ seed: 7, tier: 3 })
lab.view([34, 20, 46], [0, 8, -20])
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (lab.hold) return
  city?.update(dt)
  lab.draw()
})
