// Dev-only: the element blasts (impact-visuals.ts) on a plain field, stepped by hand. Not in the build.
// window.lab.shot(t, size, els?) sets off one blast per element in a row and steps them to t seconds.
import * as THREE from 'three'
import { ImpactVisuals } from '../../src/game/impact-visuals.ts'
import { surfaceAt } from '../../src/game/terrain.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(1100, 520)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.4))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.2)
sun.position.set(-20, 40, -30)
scene.add(sun)
const X0 = 0, Z0 = 40
const g = surfaceAt(X0, Z0)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x6f7a44, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.position.set(X0, g + 0.02, Z0)
scene.add(ground)
const camera = new THREE.PerspectiveCamera(55, 1100 / 520, 0.1, 800)
camera.position.set(X0, g + 6, Z0 - 26)
camera.lookAt(X0, g + 3, Z0)
let vis = new ImpactVisuals(scene)
const ELS = ['fire', 'water', 'earth', 'air'] as const

;(window as any).lab = {
  shot(t: number, size = 1.4, els: string[] = [...ELS]) {
    vis.clear()
    els.forEach((el, i) => vis.blast(el as any, X0 - (i - (els.length - 1) / 2) * 10, g + 1.2, Z0, size))
    for (let s = 0; s < t; s += 1 / 60) vis.update(Math.min(1 / 60, t - s))
    renderer.render(scene, camera)
    return vis.live()
  },
  ground(hex: number) { (ground.material as THREE.MeshStandardMaterial).color.setHex(hex) },
}
;(window as any).ready = true
