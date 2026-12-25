// Dev only (npm run dev, then /src/features/hero-grade-npcs/lab/). Not in the build: nothing imports it.
// A row of each trade. ?faction=stone|flame|gale|tide &quality=low|high &seed= &plain=1 (as they were before)
// window.lab steps it by hand for pictures.
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { createLivingCitizensSystem, type CitizenWaypoint } from '../../../bases/city-details/living-citizens/index.ts'
import { Dresser } from '../dresser.ts'
import { GRAIN } from '../wardrobe.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.debug.onShaderError = (gl, program, vs, fs) => console.error('SHADER', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.5))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, far: 40 })
sun.position.set(3.5, 7, 6)
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)

const row: CitizenWaypoint[] = [
  { id: 'a', x: 3.4, z: 0, yaw: 0, role: 'merchant', activity: 'work', prop: false },
  { id: 'b', x: 1.6, z: 0, yaw: 0, role: 'smith', activity: 'work' },
  { id: 'c', x: 0.1, z: 0, yaw: 0, role: 'guard', activity: 'idle' },
  { id: 'd', x: -1.3, z: 0, yaw: 0, role: 'recruit', activity: 'work' },
  { id: 'e', x: -2.7, z: 0, yaw: 0.3, activity: 'converse' },
  { id: 'f', x: -3.7, z: 0.4, yaw: 0, activity: 'converse' },
  { id: 'g', x: -4.9, z: -0.4, yaw: 0.2, activity: 'converse' },
]
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100), player = new THREE.Vector3(0, 0, 8)
const dresser = new Dresser()
const make = (f: FactionId, seed: number) => {
  const s = createLivingCitizensSystem({ faction: f, waypoints: row, seed, maxCount: 7, quality: ask.get('quality') === 'low' ? 'low' : 'high' })
  scene.add(s.group)
  s.update(1 / 60, player)
  if (!ask.has('plain')) dresser.meet(s)
  return s
}
let people = make((ask.get('faction') as FactionId | null) ?? 'stone', Number(ask.get('seed') ?? 3))
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()
const lab = {
  renderer, dresser, player,
  get people() { return people },
  see(from: number[], to: number[], fov = 30) {
    camera.position.set(from[0], from[1], from[2])
    camera.fov = fov
    camera.lookAt(to[0], to[1], to[2])
    camera.updateProjectionMatrix()
  },
  wear(f: FactionId, seed = 3) {
    people.dispose()
    people = make(f, seed)
  },
  /** leaves pieces off, to find out what is what (before the first `work`) */
  without(name: string) {
    const town = dresser['town'].bind(dresser), done = new Set<object>()
    dresser['town'] = (f: FactionId) => {
      const t = town(f)
      if (t && !done.has(t)) {
        done.add(t)
        const hero = t.outfitter['hero'] as { pieces: readonly { part: string }[] }
        hero.pieces = hero.pieces.filter((p) => !new RegExp(name).test(p.part))
      }
      return t
    }
  },
  /** every piece as the file has it */
  full() {
    for (const f of Object.values(GRAIN)) for (const k of Object.keys(f)) (f as Record<string, number>)[k] = 0
  },
  /** triangles by piece */
  parts() {
    const out: Record<string, Record<string, number>> = {}
    for (const t of dresser['towns'].values()) for (const [p, x] of t.outfitter['simple']) for (const [f, i] of Object.entries(x)) (out[`${p.part}|${p.stuff}`] ??= {})[f] = ((out[`${p.part}|${p.stuff}`] ?? {})[f] ?? 0) + i.index.length / 3
    return out
  },
  sun: (x: number, y: number, z: number) => void sun.position.set(x, y, z),
  /** true when everybody is dressed */
  work() {
    dresser.work(Infinity)
    return ask.has('plain') || dresser.info().waiting === 0
  },
  run(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 60) people.update(1 / 60, player)
  },
  draw() {
    renderer.render(scene, camera)
    return { ...people.info(), calls: renderer.info.render.calls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
  },
}
lab.see([0, 1.7, 8.5], [-0.7, 0.95, 0])
;(window as unknown as { lab: typeof lab }).lab = lab
if (!ask.has('hand')) renderer.setAnimationLoop(() => {
  lab.work()
  people.update(1 / 60, player)
  renderer.render(scene, camera)
})
