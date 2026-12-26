// Dev page (npm run dev, then /src/features/faction-war-banners/lab/?faction=tide&honours=5): the three builds side by side.
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { Looks } from '../../base-tier-upgrades/looks.ts'
import type { Stand } from '../rules.ts'
import { coloursOf, flamesGeometry, standardsGeometry } from '../shapes.ts'

const ask = new URLSearchParams(location.search)
const faction = (ask.get('faction') ?? 'tide') as FactionId
const honours = ask.has('honours') ? Number(ask.get('honours')) : null
const night = ask.has('night')
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(night ? 0x101624 : 0x9fb0bf)
scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x6d6253, night ? 0.5 : 2))
const sun = new THREE.DirectionalLight(0xfff0d8, night ? 0.6 : 3)
sun.position.set(-4, 7, 8)
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8d8371 }))
scene.add(ground)
const palette = coloursOf(faction, 1)
const looks = new Looks(palette.glow, true)
looks.uniforms.uLamps.value = night ? 1 : 0
for (const tier of [1, 2, 3] as const) {
  const stands: Stand[] = [{ x: (tier - 2) * 4.2, z: 0, yaw: 0, scale: 1, from: 1 }]
  scene.add(new THREE.Mesh(standardsGeometry(faction, stands, { tier, honours: honours ?? [0, 2, 5][tier - 1] }, palette)!, looks.works))
  const fires = flamesGeometry(faction, stands, tier)
  if (fires) scene.add(new THREE.Mesh(fires, looks.cards))
}
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 200)
camera.position.set(2.5, 3.6, 16.5)
camera.lookAt(0, 3.7, 0)
renderer.setAnimationLoop((t) => {
  looks.uniforms.uTime.value = t / 1000
  renderer.render(scene, camera)
  document.body.dataset.drawn = '1'
})
