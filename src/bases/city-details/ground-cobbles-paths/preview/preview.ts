// Dev page (not in the build): `npm run dev`, then /src/bases/city-details/ground-cobbles-paths/preview/?faction=tide&piece=city
// piece: city | plaza | road | canal; seed, quality. Drag to turn, wheel to zoom.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS } from '../../../core/index.ts'
import { createCityGroundLayout, createCobbleRoadSegment, createElementalCanal, createPlazaMedallion, type GroundPiece, type GroundQuality } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb2bf)
scene.fog = new THREE.Fog(0x9fb2bf, 60, 170)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
const sun = new THREE.DirectionalLight(0xffe2bd, 3.2)
sun.position.set(-26, 34, 18)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, far: 110 })
sun.shadow.normalBias = 0.04
scene.add(sun)
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400)
const controls = new OrbitControls(camera, renderer.domElement)

let piece: GroundPiece | null = null
function show(faction: string, kind: string, seed: number, quality: GroundQuality): unknown {
  piece?.dispose()
  const f = FACTION_IDS.find((id) => id === faction) ?? 'stone'
  const t = performance.now()
  const o = { quality }
  piece =
    kind === 'plaza' ? createPlazaMedallion(f, seed, o)
    : kind === 'road' ? createCobbleRoadSegment(f, seed, o)
    : kind === 'canal' ? createElementalCanal(f, seed, { ...o, bridges: [{ z: 0 }] })
    : createCityGroundLayout(f, seed, o)
  scene.add(piece.group)
  return { ...piece.stats, ms: Math.round(performance.now() - t) }
}
function view(from: [number, number, number], to: [number, number, number]): void {
  camera.position.set(...from)
  controls.target.set(...to)
  controls.update()
}
/** Moves everything on by some seconds and draws once. */
function frame(seconds = 0): unknown {
  for (let i = 0; i < seconds * 30; i++) piece?.update(1 / 30)
  renderer.render(scene, camera)
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length }
}
Object.assign(window, { ground: { show, view, frame, piece: () => piece } })

const q = new URLSearchParams(location.search)
show(q.get('faction') ?? 'stone', q.get('piece') ?? 'city', Number(q.get('seed') ?? 1), (q.get('quality') as GroundQuality | null) ?? 'medium')
view([16, 12, 26], [0, 0, 2])
let last = performance.now()
renderer.setAnimationLoop((now) => {
  if (q.has('still')) return
  piece?.update((now - last) / 1000)
  last = now
  controls.update()
  renderer.render(scene, camera)
})
