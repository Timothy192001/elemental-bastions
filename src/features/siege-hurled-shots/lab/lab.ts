// The four shots by themselves (dev server: `/src/features/siege-hurled-shots/lab/`): whole from two sides, and their pieces as
// they fly and lie. `?light=low`: against a low sun.
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { TREBUCHET, type Shot } from '../../siege-ram-catapult/rules.ts'
import { HurledShots } from '../looks.ts'

const low = new URLSearchParams(location.search).get('light') === 'low'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(low ? 0xc09a78 : 0x9fb6c5)
const sun = new THREE.DirectionalLight(low ? 0xffc890 : 0xfff0d8, 3)
sun.position.set(-8, low ? 5 : 14, low ? -9 : 9)
sun.castShadow = true
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 })
sun.shadow.mapSize.setScalar(2048)
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x8a7a60, 1.3), sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b6a45, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
const flat = (): number => 0
const sets = (['stone', 'flame', 'tide', 'gale'] as FactionId[]).map((f, i) => {
  const h = new HurledShots(scene, f, flat)
  const x = (i - 1.5) * 4.4
  // (thrown from right behind where it is: it hangs there, and turns)
  const list = [0.1, 1.2].map((t, k): Shot => ({ state: 'air', x: x + (k ? 1 : -1), y: 0, z: 0.001, r: 3, fromX: x + (k ? 1 : -1), fromY: 0, fromZ: 0, told: 2, t, tick: 0 }))
  list.push({ ...list[0], x, z: 3.2, fromZ: 0, t: TREBUCHET.flight - 0.01 })
  h.update(1 / 60, [], list)
  h.group.children[0].position.y = -4.6
  list[2].state = 'idle'
  h.update(1 / 60, [], list)
  return { h, list }
})
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 200)
camera.position.set(0, 5.2, 15.5)
camera.lookAt(0, 1.4, 1)
const run = (seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) for (const { h } of sets) h.pieces.step(1 / 60)
  for (const { h, list } of sets) h.update(1e-4, [], list)
  renderer.render(scene, camera)
}
run(0)
setTimeout(() => {
  run(0.2)
  ;(window as unknown as { lab: unknown }).lab = { run, programs: renderer.info.programs?.length, camera, renderer, scene, render: () => renderer.render(scene, camera) }
}, 1500)
