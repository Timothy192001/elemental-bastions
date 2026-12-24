// Dev only (`npm run dev`, then /src/bases/city-expansion/faction-emblem-banners-3d/lab/?faction=tide): the crowns on the
// real War Gate. Nothing imports this, so it is not in the build. `window.lab` is for scripts (check.cjs).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createFrontWarGate, disposeFortressMaterials, type WarGateModule } from '../../../city-details/walls-gates-towers/index.ts'
import { dressWarGate, type GateCrown } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8bccd)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300)
const fill = new THREE.HemisphereLight()
const sun = new THREE.DirectionalLight()
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 18, bottom: -8, near: 1, far: 90 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x746b57, roughness: 0.95 }))
ground.receiveShadow = true
scene.add(sun, fill, ground)

let gate: WarGateModule | null = null
let crown: GateCrown | null = null

const lab = {
  hold: false,
  show(faction: FactionId, detail: 'full' | 'lite' = 'full', size: { gateWidth?: number; height?: number; thickness?: number } = {}, bare = false) {
    lab.clear()
    gate = createFrontWarGate({ faction, seed: 3, detail, ...size })
    scene.add(gate.group)
    const t0 = performance.now()
    if (!bare) scene.add((crown = dressWarGate(gate.colliders, { faction, seed: 3, detail })).group)
    return { ms: Math.round(performance.now() - t0), ...crown?.stats }
  },
  night(on: boolean) {
    scene.background = new THREE.Color(on ? 0x0b1220 : 0xa8bccd)
    scene.environmentIntensity = on ? 0.06 : 0.45
    sun.color.set(on ? 0x8fa8d8 : 0xffe6c4)
    sun.intensity = on ? 0.5 : 3.1
    fill.color.set(on ? 0x25324a : 0xcfe0f4)
    fill.groundColor.set(on ? 0x120f0c : 0x6a5f4c)
    fill.intensity = on ? 0.5 : 0.8
  },
  sun: (x: number, y: number, z: number) => void sun.position.set(x, y, z),
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
  },
  open: (k: number) => gate?.setOpen(k),
  draw(time = 1.3) {
    gate?.update(time)
    crown?.update(time)
    renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length }
  },
  clear() {
    crown?.dispose()
    gate?.dispose()
    disposeFortressMaterials()
    crown = gate = null
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab

const asked = new URLSearchParams(location.search).get('faction')
lab.night(false)
lab.sun(20, 27, 30)
lab.show(FACTION_IDS.find((f) => f === asked) ?? 'tide')
lab.view([4, 1.8, 19], [0, 6.8, 2])
renderer.setAnimationLoop((now) => {
  if (!lab.hold) lab.draw(now / 1000)
})
