// Dev only (npm run dev, then /src/bases/city-expansion/soldier-squads/lab/). Not in the build: nothing imports it.
// ?faction=stone|tide|flame|gale  &view=city (the squads in the layout's streets) | army (blocks on a field) | squad
// &count=600 (army)  &quality=high|low. It runs by itself; window.squadsLab steps it by hand for pictures and numbers.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { planCityDetails } from '../../../integration/city-details/plan.ts'
import { DRILL, SquadUnitMesh, bakeSoldier, createSoldierSquads, massed, openGroundOf, type MarchSoldier, type SoldierSquadsSystem, type SquadQuality } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.fog = new THREE.Fog(0xa9bfce, 60, 220)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 0.8))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
scene.add(sun, sun.target)
const light = (x: number, z: number, span: number): void => {
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: 160 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.target.position.set(x, 0, z)
  sun.position.set(x + 24, 48, z + 34)
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400)
const see = (from: number[], to: number[]): void => {
  camera.position.set(from[0], from[1], from[2])
  camera.lookAt(to[0], to[1], to[2])
}
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

const quality: SquadQuality = ask.get('quality') === 'low' ? 'low' : 'high'
const player = new THREE.Vector3(0, 0, 1e3)
let run: (dt: number) => void = () => {}, city: SoldierSquadsSystem | null = null, field: { mesh: SquadUnitMesh; soldiers: MarchSoldier[] }[] = [], extra: THREE.Object3D[] = []
const clear = (): void => {
  city?.dispose()
  city = null
  for (const f of field) f.mesh.dispose()
  field = []
  for (const o of extra) o.removeFromParent()
  extra = []
}

/** Soldiers on open ground, `going` 0 or 1. Several factions stand side by side. */
async function army(factions: readonly FactionId[], count: number, o: { block?: number; files?: number; across?: number; going?: number; gap?: number } = {}): Promise<Record<string, unknown>[]> {
  clear()
  const out: Record<string, unknown>[] = []
  for (const [i, f] of factions.entries()) {
    const t = performance.now(), baked = await bakeSoldier(f, quality)
    if (!baked) throw new Error(`no soldier for ${f}`)
    out.push({ faction: f, ms: Math.round(performance.now() - t), vertices: baked.vertices, triangles: baked.triangles, stride: +baked.strideLength.toFixed(3), MB: +(baked.bytes / 1e6).toFixed(1) })
    const soldiers = massed(count, { ...o, seed: i + 1 }), mesh = new SquadUnitMesh(baked, count)
    for (const s of soldiers) {
      s.x += (i - (factions.length - 1) / 2) * (o.gap ?? 5)
      s.going = o.going ?? 1
    }
    scene.add(mesh.group)
    field.push({ mesh, soldiers })
  }
  light(0, -5, 24)
  run = (dt) => {
    for (const f of field) {
      for (const s of f.soldiers) s.stride += (dt * DRILL.pace * s.going) / f.mesh.soldier.strideLength
      f.mesh.draw(dt, f.soldiers, camera)
    }
  }
  return out
}

/** The squads in a whole city, whose houses are grey blocks here. */
async function streets(f: FactionId, o: { squads?: number; size?: number; files?: number } = {}): Promise<boolean> {
  clear()
  const plan = planCityDetails(f)
  for (const area of plan.taken) {
    const block = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z))), { depth: 1.2, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0x9a938a, roughness: 0.95 }))
    block.rotation.x = -Math.PI / 2
    block.castShadow = block.receiveShadow = true
    scene.add(block)
    extra.push(block)
  }
  city = createSoldierSquads({ faction: f, layout: plan.layout, open: openGroundOf(plan.layout, plan.taken), quality, ...o })
  scene.add(city.group)
  light(0, 0, 45)
  run = (dt) => city?.update(dt, player, camera)
  return city.ready
}

let auto = !ask.has('hand'), last = performance.now()
renderer.setAnimationLoop((now) => {
  if (auto) {
    run((now - last) / 1000)
    renderer.render(scene, camera)
  }
  last = now
})
const lab = {
  factions: FACTION_IDS, player, see, army, streets, light,
  get city() { return city },
  hand() { auto = false },
  run(seconds: number, step = 1 / 60) {
    for (let t = 0; t < seconds; t += step) run(step)
  },
  draw() {
    run(1e-4)
    renderer.info.reset()
    renderer.render(scene, camera)
    return { ...(city ? city.info() : field.map((f) => f.mesh.info())), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }
  },
  /** Milliseconds of our own work a frame (no drawing). */
  cost(frames = 200) {
    const t = performance.now()
    for (let i = 0; i < frames; i++) run(1 / 60)
    return (performance.now() - t) / frames
  },
}
declare global { interface Window { squadsLab: typeof lab } }
window.squadsLab = lab
const faction = (ask.get('faction') as FactionId | null) ?? 'stone'
if (!ask.has('hand')) {
  if (ask.get('view') === 'city') {
    see([30, 26, 40], [0, 0, 0])
    void streets(faction)
  } else if (ask.get('view') === 'army') {
    see([0, 7, 26], [0, 0, -8])
    void army([faction], Number(ask.get('count') ?? 600), { across: 6 })
  } else {
    see([0, 1.9, 7], [0, 1.1, 0])
    void army([faction], 12, { block: 12, files: 4 })
  }
}
