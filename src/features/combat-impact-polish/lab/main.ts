// Every look by itself, all four factions side by side and moment by moment downward: `npm run dev`, then
// /src/features/combat-impact-polish/lab/?look=star (front, starfront, clash, splash, spill, floor; night=1, size=1.4, from=side).
// Not part of the build.
import * as THREE from 'three'
import { FACTION_IDS } from '../../../bases/core/index.ts'
import { HitMesh } from '../mesh.ts'
import { HitPool } from '../pool.ts'
import { LOOKS, type LookId } from '../rules.ts'

const q = new URLSearchParams(location.search)
const id = (q.get('look') ?? 'star') as LookId
const look = LOOKS[id]
const flat = 'flat' in look
const night = q.has('night')
const size = Number(q.get('size') ?? 1)
const AGES = [0.02, 0.05, 0.1, 0.17, 0.26]

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(night ? 0x0b1020 : 0x9db4c4)
const sun = new THREE.DirectionalLight(0xfff0dd, night ? 0.5 : 3)
sun.position.set(4, 8, 5)
scene.add(sun, new THREE.HemisphereLight(0xcfe4ff, 0x6a5a44, night ? 0.3 : 1.2))

const cell = { x: 2.7, y: flat ? 2.2 : 2.3 }
const wide = cell.x * 4
const high = cell.y * AGES.length
const camera = new THREE.OrthographicCamera(-wide / 2, wide / 2, high / 2, -high / 2, 0.1, 60)
camera.position.set(0, 0, 20)
renderer.setScissorTest(true)

const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 1.15, 6, 16), new THREE.MeshStandardMaterial({ color: 0x59636e, roughness: 0.8 }))
const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: 0x6d7a45, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
scene.add(body, ground)

const pool = new HitPool()
const mesh = new HitMesh(scene, pool)
mesh.look()
const eye = new THREE.PerspectiveCamera(34, 1, 0.1, 60)
const w = innerWidth / 4
const h = innerHeight / AGES.length
AGES.forEach((age, row) => FACTION_IDS.forEach((f, col) => {
  pool.clear()
  // (the way of the blow: away from the eye, as the player's are)
  if (flat) pool.add(id, f, 0, 0.12, 0, 0, 1, 0, 0, size)
  else pool.add(id, f, 0, 1.2, 0.3, 0, 0, -1, 0, size)
  pool.step(age)
  mesh.sync()
  body.position.set(0, 0.86, flat ? -0.9 : 0)
  eye.aspect = w / h
  const [x, y, z] = q.get('from') === 'side' ? [3.6, 1.7, 1.6] : [1.1, 1.9, 4.2]
  eye.position.set(x, y, z)
  eye.lookAt(0, flat ? 0.6 : 1.05, 0)
  eye.updateProjectionMatrix()
  renderer.setViewport(col * w, innerHeight - (row + 1) * h, w, h)
  renderer.setScissor(col * w, innerHeight - (row + 1) * h, w, h)
  renderer.render(scene, eye)
}))
;(window as unknown as { done: boolean }).done = true
