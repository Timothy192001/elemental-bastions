// Dev only (`npm run dev`, then /src/bases/city-details/banners-emblems-water/lab/): looks at the landmarks one by one
// or as a whole base. Nothing imports this, so it is not in the build. `window.lab` is for scripts (check.cjs).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { createCityLandmarksSystem, createFactionBanner, createGuardianStatue, createPlazaCenterpiece, type Detail, type Landmark } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb4c4)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.35
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 300)
scene.add(new THREE.HemisphereLight(0xcfe2f2, 0x6d6553, 1.1))
const sun = new THREE.DirectionalLight(0xffe6c4, 3.6)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.03
scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a8577, roughness: 0.95 }))
ground.receiveShadow = true
scene.add(ground)

type Show = 'centerpiece' | 'guardian' | 'war' | 'pennant' | 'bunting' | 'base'
let shown: Landmark[] = []

const lab = {
  factions: FACTION_IDS,
  show(what: Show, faction: FactionId, seed = 1, detail: Detail = 'medium') {
    for (const s of shown) s.dispose()
    const theme = { faction, seed, detail }
    const t0 = performance.now()
    const made: Landmark =
      what === 'base' ? createCityLandmarksSystem(theme)
      : what === 'centerpiece' ? createPlazaCenterpiece(theme)
      : what === 'guardian' ? createGuardianStatue(theme)
      : createFactionBanner(theme, { kind: what })
    shown = [made]
    scene.add(made.object)
    if (what === 'base') {
      const l = starterBaseLayout(faction, seed)
      const plan = new THREE.Group()
      const mat = new THREE.MeshStandardMaterial({ color: 0xa39c8a, roughness: 0.95 })
      const wall = new THREE.MeshStandardMaterial({ color: l.theme.palette.wall, roughness: 0.9 })
      const slab = (pts: readonly { x: number; z: number }[], h: number, m: THREE.Material): void => {
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2)
        const o = new THREE.Mesh(g, m)
        o.castShadow = o.receiveShadow = true
        plan.add(o)
      }
      for (const z of l.zones) slab(z.area, 0.02, mat)
      for (const s of l.solids) slab(s.area, s.height, wall)
      for (const s of l.walls.segments) slab(s.area, l.walls.height, wall)
      scene.add(plan)
      shown.push({ object: plan, update() {}, dispose() { plan.removeFromParent(); plan.traverse((o) => { if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose() }) } })
    }
    return { ms: Math.round(performance.now() - t0) }
  },
  view(from: [number, number, number], to: [number, number, number], sunAt: [number, number, number] = [9, 14, 11]) {
    camera.position.set(...from)
    camera.lookAt(...to)
    const wide = Math.max(8, camera.position.distanceTo(new THREE.Vector3(...to)) * 0.9)
    sun.position.set(to[0] + sunAt[0] * 4, sunAt[1] * 4, to[2] + sunAt[2] * 4)
    sun.target.position.set(...to)
    Object.assign(sun.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 160 })
    sun.shadow.camera.updateProjectionMatrix()
  },
  step(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) for (const s of shown) s.update(1 / 30)
  },
  draw() {
    renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
  },
  clear() {
    for (const s of shown) s.dispose()
    shown = []
  },
  hold: false,
}
declare global { interface Window { lab: typeof lab } }
window.lab = lab

lab.show('base', 'tide')
lab.view([10, 6, -14], [0, 2.5, 8])
let last = performance.now()
const frame = (now: number): void => {
  requestAnimationFrame(frame)
  if (lab.hold) return
  for (const s of shown) s.update((now - last) / 1000)
  last = now
  lab.draw()
}
requestAnimationFrame(frame)
