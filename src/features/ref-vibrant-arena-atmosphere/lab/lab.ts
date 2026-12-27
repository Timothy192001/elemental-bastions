// Development only: the four impacts side by side at an exact moment, on turf and stone, before the hills and clouds.
// `npm run dev`, then /src/features/ref-vibrant-arena-atmosphere/lab/ . In the console: lab.at(0.2)
import * as THREE from 'three'
import { setSky, skyMaterial, skyUniforms } from '../../../game/sky-dome.ts'
import { Backdrop } from '../backdrop.ts'
import { ImpactField } from '../impacts.ts'
import { DAY, ORDER } from '../rules.ts'
import { Turf, findPatches } from '../turf.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.fog = new THREE.Fog(DAY.fogColor, DAY.fogNear, DAY.fogFar)
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 2000)
camera.position.set(0, 6.5, 13)
camera.lookAt(0, 0.8, 0)
const sky = skyUniforms()
setSky(sky, 'stone', DAY)
const sun = new THREE.DirectionalLight(DAY.sunColor, DAY.sunIntensity)
sun.position.set(20, 30, 12)
sky.uSun.value.copy(sun.position).normalize()
scene.add(sun, new THREE.HemisphereLight(DAY.hemiSky, DAY.hemiGround, DAY.hemiIntensity))
const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMaterial(sky))
dome.renderOrder = -10
scene.add(dome)
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb4a688, roughness: 1 })))
scene.add(new Backdrop(sky, (scene.fog as THREE.Fog).color, 'high', 5).group)
new Turf(scene).lay(findPatches({ n: 9, tries: 90, size: [1.6, 3.2], seed: 2, spot: (r) => ({ x: r() * 26 - 13, z: r() * 16 - 9 }), room: () => true }), () => 0, 2)
const field = new ImpactField(scene)

const lab = {
  at(t: number, size = 1.6, calm = false): void {
    field.begin('high')
    ORDER.forEach((f, i) => field.add(f, -9 + i * 6, 0, size, { heightAt: () => 0, clearAt: () => Infinity }, 1, calm))
    field.step(t)
    renderer.render(scene, camera)
  },
  look(from: readonly [number, number, number], to: readonly [number, number, number]): void {
    camera.position.set(...from)
    camera.lookAt(...to)
    renderer.render(scene, camera)
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
lab.at(0.2)
