// The blow by itself (`npm run dev`, then /src/features/blow-contact/lab/): one row a look, five moments of it, on a plain body as
// far from the eye as in a match. ?old=1: the game's own bars; ?light=night; ?struck=1: the body is struck from its far side.
import * as THREE from 'three'
import { ELEMENTS, type ElementId } from '../../../game/elements.ts'
import { FxBus } from '../../../game/fx.ts'
import { ContactMesh } from '../mesh.ts'
import { ContactPool } from '../pool.ts'
import { CONTACT, LOOK } from '../rules.ts'

const q = new URLSearchParams(location.search)
const TIMES = [0.017, 0.05, 0.1, 0.18, 0.3]
const [w, h] = [300, 240]
const looks: ElementId[] = ['fire', 'water', 'earth', 'air']
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(w * TIMES.length, h * looks.length)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.autoClear = false
document.body.append(renderer.domElement)
renderer.setScissorTest(true)

const night = q.get('light') === 'night'
looks.forEach((el, row) => {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(night ? 0x141a26 : 0x9db0bd)
  const sun = new THREE.DirectionalLight(night ? 0x9fb6e0 : 0xffe2b8, night ? 0.7 : 3)
  sun.position.set(-4, 6, -5)
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0f0, 0x6a5a44, night ? 0.4 : 1))
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77694f }))
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.25, 6, 16), new THREE.MeshStandardMaterial({ color: row % 2 ? 0xd8ccb4 : 0x3a3f4a }))
  body.position.y = 0.87
  scene.add(ground, body)
  // (a match's lens on a phone held sideways, cut to the middle of its page)
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan((58 * Math.PI) / 360) * (h / 390)) * 180) / Math.PI, w / h, 0.1, 100)
  camera.position.set(0.8, 2.3, -5.6)
  camera.lookAt(0, 1.15, 0)
  camera.updateMatrixWorld()
  const pool = new ContactPool()
  const mesh = new ContactMesh(scene, pool)
  const bus = new FxBus(scene)
  const z = q.has('struck') ? -1 : 1
  if (q.has('old')) bus.hit(0, 1.2, 0, ELEMENTS[el].accent)
  else {
    pool.burst('full', LOOK[el], 0, 1.2, -z * CONTACT.skin, 0, z, false, 1, false)
    mesh.draw(true)
  }
  let t = 0
  TIMES.forEach((at, col) => {
    for (; t < at - 1e-6; t += 1 / 120) {
      pool.step(1 / 120)
      bus.update(1 / 120)
    }
    mesh.draw(false)
    const y = h * (looks.length - 1 - row)
    renderer.setViewport(col * w, y, w, h)
    renderer.setScissor(col * w, y, w, h)
    bus.syncScale(renderer, camera)
    renderer.clear()
    renderer.render(scene, camera)
  })
})
document.title = 'ready'
