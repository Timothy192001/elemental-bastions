// Dev page: a full base seen by one visitor, over a line with latency and jitter, with the real heroes and nameplates.
// `npm run dev`, then /src/bases/social/presence/lab/ (?n=8&latency=70&jitter=60). window.lab: `run(seconds)`,
// `pause(on)`, `info()`. Not in the build.
import * as THREE from 'three'
import { createBaseHero } from '../../../hero/index.ts'
import { Nameplates, PRESENCE, VisitorFigures } from '../index.ts'
import { SimNet, Wanderer } from './sim.ts'

const q = new URLSearchParams(location.search)
const n = Number(q.get('n') ?? PRESENCE.visitors)
const page = document.getElementById('page')!
const renderer = new THREE.WebGLRenderer({ antialias: true })
page.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9db0bd)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6a5c48, 1.6))
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
sun.position.set(6, 12, 8)
scene.add(sun)
const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9a8f7a, roughness: 1 }))
scene.add(ground, new THREE.GridHelper(60, 30, 0x6d6554, 0x857b67))
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
camera.position.set(0, 4.2, 13)
camera.lookAt(0, 1, 0)

const net = new SimNet(7, { latency: Number(q.get('latency') ?? 70), jitter: Number(q.get('jitter') ?? 60) }, { owns: () => true })
const people = Array.from({ length: n }, (_, i) => new Wanderer(net, i, i === 1 ? { key: 'owner' } : {}, 6))
const me = people[0]
const figures = new VisitorFigures({ parent: scene, make: (v) => createBaseHero(v.faction, v.look) })
const plates = new Nameplates(page)
let paused = false

function step(dt: number): void {
  net.clock.run(dt * 1000)
  for (const p of people) p.update(dt)
  figures.update(dt, me.client.visitors, camera.position.x, camera.position.z)
}
function draw(): void {
  const w = page.clientWidth
  const h = page.clientHeight
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  plates.update(me.client.visitors, camera, w, h)
  renderer.render(scene, camera)
}
let last = performance.now()
function frame(now: number): void {
  requestAnimationFrame(frame)
  if (!paused) {
    step(Math.min(0.05, (now - last) / 1000))
    draw()
  }
  last = now
}
requestAnimationFrame(frame)

const lab = {
  pause: (on: boolean) => void (paused = on),
  run(seconds: number, dt = 1 / 60): void {
    for (let t = 0; t < seconds; t += dt) step(dt)
    draw()
  },
  info: () => ({ state: me.client.state, visitors: me.client.visitors.map((v) => ({ ...v })), bodies: figures.bodies, plates: page.querySelectorAll('.ebvp-plate:not([hidden])').length }),
}
declare global {
  interface Window { lab: typeof lab }
}
window.lab = lab
