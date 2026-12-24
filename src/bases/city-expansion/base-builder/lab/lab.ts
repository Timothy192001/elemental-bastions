// Dev page only (npm run dev, then /src/bases/city-expansion/base-builder/lab/?faction=stone&seed=1): build mode on
// its own, under a plain sky. `window.lab` is for scripts. Not part of the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { BaseBuilderController, BaseBuilderView, createBaseBuilderUI, simplePurse, starterLayout } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb4c0)
scene.fog = new THREE.Fog(0x9fb4c0, 90, 260)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x776650, 0.9))
const sun = new THREE.DirectionalLight(0xffe6c0, 3.1)
sun.position.set(-34, 48, 30)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 140 })
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.05
scene.add(sun)
const outside = new THREE.Mesh(new THREE.CircleGeometry(300, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5f6b48, roughness: 1 }))
outside.position.y = -0.1
outside.receiveShadow = true
scene.add(outside)

const t0 = performance.now()
const controller = new BaseBuilderController({ layout: starterLayout(faction, Number(q.get('seed') ?? 1)), purse: simplePurse({ gold: 4200, essence: 520 }) })
const view = new BaseBuilderView(controller, { renderer })
const loadMs = performance.now() - t0
scene.add(view.group)
const ui = createBaseBuilderUI({ controller, view })
ui.open()

const size = (): void => renderer.setSize(innerWidth, innerHeight)
size()
addEventListener('resize', size)
let last = performance.now()
renderer.setAnimationLoop((now) => {
  view.update(Math.min(0.05, (now - last) / 1000))
  last = now
  renderer.render(scene, view.camera)
})
Object.assign(window, { lab: { controller, view, ui, renderer, scene, loadMs, THREE } })
