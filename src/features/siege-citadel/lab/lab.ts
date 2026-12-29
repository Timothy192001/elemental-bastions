// Dev only (not in the build): the four keeps by themselves. `lab.show(faction, view, level, taken)`; `sheet.cjs` takes pictures.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { Citadel } from '../looks.ts'
import { KEEP } from '../plan.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb9c4d0)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.3))
const sun = new THREE.DirectionalLight(0xffe2b8, 3)
sun.position.set(-22, 30, 0)
sun.target.position.set(0, 6, KEEP.z)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 30, bottom: -12, far: 90 })
scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: 0x8a8272, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0).scale(0.8, 1.35, 0.8), new THREE.MeshStandardMaterial({ color: 0x8dff78, emissive: 0x8dff78, emissiveIntensity: 0.9 }))
core.position.set(0, KEEP.core.y, 27.2)
const rest = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 1.6), new THREE.MeshStandardMaterial({ color: 0x66706a }))
rest.position.set(0, 4.2, 27.3)
scene.add(ground, core, rest)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400)
const VIEWS: Record<string, [THREE.Vector3Tuple, THREE.Vector3Tuple]> = {
  front: [[0, 2.2, -2], [0, 9, 33]], three: [[-21, 5, 4], [0, 12.5, 33]], gate: [[-3.5, 1.9, 17], [0, 4.6, 28]], back: [[21, 9, 62], [0, 12, 33]], under: [[1.2, 1.7, 23.5], [0, 6, 28]],
}
let c: Citadel | null = null
const lab = {
  factions: FACTION_IDS,
  show(f: FactionId, view: string, level = 0, taken = 0, w = 640, h = 640): Record<string, unknown> {
    c?.dispose()
    const t = performance.now()
    c = new Citadel(f, f === 'flame' ? 'tide' : 'flame', 0)
    const ms = Math.round(performance.now() - t)
    c.models.forEach((m, i) => (m.visible = i === level))
    c.lights(0)
    for (let i = 0; i < 200; i++) c.step(taken, taken >= 1, 1 / 30, 1)
    scene.add(c.root)
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    camera.position.set(...VIEWS[view][0])
    camera.lookAt(...VIEWS[view][1])
    renderer.render(scene, camera)
    return { f, ms, triangles: c.triangles, calls: renderer.info.render.calls }
  },
  picture: (): string => renderer.domElement.toDataURL('image/jpeg', 0.88),
}
;(window as unknown as { lab: typeof lab }).lab = lab
