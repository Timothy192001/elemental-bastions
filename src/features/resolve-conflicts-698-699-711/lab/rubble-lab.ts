// One blow of Stone's as it was (left) and is (right): the same pieces at the same moment, in flight and lying. Dev only.
//   npx vite --port 47400, then /src/features/resolve-conflicts-698-699-711/lab/rubble.html?by=stone&t=0.25&far=2.2
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { DebrisMesh } from '../../combat-hit-sparks-debris/mesh.ts'
import { DebrisPool } from '../../combat-hit-sparks-debris/pool.ts'
import { breakUp } from '../rubble.ts'

const q = new URLSearchParams(location.search)
const [w, h] = [innerWidth / 2, innerHeight]
const far = Number(q.get('far') ?? 2.2)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(w * 2, h)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setScissorTest(true)
document.body.append(renderer.domElement)
for (const now of [0, 1]) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x9fb4c4)
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.4)
  sun.position.set(3, 5, 4)
  scene.add(sun, new THREE.HemisphereLight(0xbfd4e8, 0x8a7a60, 1.4))
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb8a888, roughness: 1 }))
  scene.add(floor)
  const pool = new DebrisPool(192, () => 0, 7)
  const look = new DebrisMesh(pool, scene)
  if (now && !breakUp(look.mesh)) throw new Error('the shader has changed')
  for (let i = 0; i < 2; i++) pool.burst((q.get('by') ?? 'stone') as FactionId, 0, 1.2, 0, 1, 0, 1, 1)
  for (let t = Number(q.get('t') ?? 0.25); t > 0; t -= 1 / 60) pool.update(1 / 60)
  look.draw()
  const camera = new THREE.PerspectiveCamera(50, w / h, 0.05, 50)
  const y = Number(q.get('y') ?? 1.1)
  camera.position.set(0.5, y + far * 0.3, far)
  camera.lookAt(0.5, y, 0)
  renderer.setViewport(w * now, 0, w, h)
  renderer.setScissor(w * now, 0, w, h)
  renderer.render(scene, camera)
}
document.title = 'ready'
