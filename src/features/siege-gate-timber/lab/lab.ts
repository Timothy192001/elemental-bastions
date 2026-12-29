// Dev only (not in the build): the gate by itself, as it was and as it is. `lab.show(faction, view, down, stage, before)`; `sheet.cjs` takes pictures.
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { PortcullisLooks } from '../../ov83-gatehouse-portcullis/looks.ts'
import { dressDoors, over, type Looks, type World } from '../dress.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb9c4d0)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.4))
const sun = new THREE.DirectionalLight(0xffe2b8, 3)
sun.position.set(-16, 22, FACE - 14)
sun.target.position.set(0, 4, FACE)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 16, bottom: -12, far: 70 })
scene.add(sun, sun.target)
const grey = new THREE.MeshStandardMaterial({ color: 0x8a8272, roughness: 1 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), grey)
const span = new THREE.Mesh(new THREE.BoxGeometry(10, 1.9, 3).translate(0, 6.25, FACE + 1.5), grey)
const walls = [-1, 1].map((a) => new THREE.Mesh(new THREE.BoxGeometry(6, 7, 3).translate(a * 8, 3.5, FACE + 1.5), grey))
for (const m of [ground, span, ...walls]) {
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400)
const VIEWS: Record<string, [THREE.Vector3Tuple, THREE.Vector3Tuple]> = {
  front: [[0, 2.4, FACE - 14], [0, 5.4, FACE]], door: [[-3.4, 1.8, FACE - 4.4], [0.4, 2.6, FACE]], winch: [[1.7, 1.75, FACE + 8.2], [3.75, 1, FACE + 6]],
  gantry: [[6.5, 11.5, FACE - 6], [1.5, 9.6, FACE + 1.5]], yard: [[0, 2.6, FACE + 15], [0, 4.6, FACE]], side: [[7.4, 1.6, FACE + 6.6], [3.75, 1, FACE + 6]],
}
const box = (w: number, h: number, d: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(0, y, z)
let clear = (): void => {}
const lab = {
  show(f: FactionId, view: string, down = 0, wear = 0, before = false, open = 0, w = 640, h = 640): Record<string, unknown> {
    clear()
    const iron = { phase: 'down', down, v: 0, hp: [1, 0.6, 0.3, 0][wear], max: 1, calm: 9 }
    const undo = before ? null : over(PortcullisLooks.prototype as unknown as Looks, () => [f, 0])
    const t = performance.now()
    const p = new PortcullisLooks({ iron: iron as never, fallen: false, pikes: [], pikesN: 0 }, f, () => 0)
    p.update(1 / 60)
    const z = FACE + 1.5
    const door = new THREE.Mesh(box(10, 5.5, 0.5, 2.55, z - 0.5), new THREE.MeshStandardMaterial({ color: 0x5a4632 }))
    const bands = new THREE.Mesh(box(10, 0.34, 0.68, 3, z - 0.52), door.material)
    const g = new THREE.Box3().setFromObject(door).union(new THREE.Box3().setFromObject(bands))
    door.geometry.boundingBox = g
    door.geometry.computeBoundingBox = () => {}
    door.castShadow = door.receiveShadow = true
    if (before) door.add(bands)
    const dressed = before ? null : dressDoors({ doorMesh: door, match: { o: { defender: f } } } as unknown as World, 0)
    const ms = Math.round(performance.now() - t)
    door.scale.y = 1 - open * 0.8
    door.position.y = open * 0.8 * 5.3
    scene.add(p.group, door)
    clear = () => {
      p.dispose()
      undo?.()
      dressed?.dispose()
      door.removeFromParent()
    }
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    camera.position.set(...VIEWS[view][0])
    camera.lookAt(...VIEWS[view][1])
    renderer.render(scene, camera)
    const { calls, triangles } = renderer.info.render
    return { f, view, ms, calls, triangles }
  },
  picture: (): string => renderer.domElement.toDataURL('image/jpeg', 0.9),
}
;(window as unknown as { lab: typeof lab }).lab = lab
