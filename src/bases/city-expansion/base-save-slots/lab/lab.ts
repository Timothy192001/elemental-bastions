// Dev only (`npm run dev`, then /src/bases/city-expansion/base-save-slots/lab/): the screen, and the base in use built
// behind it with the composer. This is the wiring, working.
import * as THREE from 'three'
import { composeCityScene, type CityScene } from '../../../city-details/district-composer/index.ts'
import { activeBase, createBaseSlotsModal, loadBaseSlots, type BaseSlot } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true })
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xaec4d4)
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.6))
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
sun.position.set(40, 70, 50)
scene.add(sun)
const camera = new THREE.PerspectiveCamera(42, 1, 1, 500)
camera.position.set(-58, 74, 108)
camera.lookAt(0, 0, 4)

let shown: CityScene | null = null
function build(base: BaseSlot): void {
  shown?.dispose()
  if (shown) scene.remove(shown.group)
  shown = composeCityScene(base.city)
  scene.add(shown.group)
  document.title = base.city.name
  draw()
}

function draw(): void {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
}

const modal = createBaseSlotsModal({ onUse: build, onClose: () => build(activeBase(loadBaseSlots())) })
document.querySelector('#open')!.addEventListener('click', () => modal.open())
addEventListener('resize', draw)
build(activeBase(loadBaseSlots()))
