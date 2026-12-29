// The marks by themselves: a row for each element from the first mark to the blow, and a place as it is taken. `?ground=stone`, `?near=0..3`.
import * as THREE from 'three'
import { SHOTS, TREBUCHET, WARNING, type Shot } from '../../siege-ram-catapult/rules.ts'
import { TINT } from '../marks.ts'
import { KINDS } from '../rules.ts'
import { PlaceMarks, ShotMarks } from '../shots.ts'

const stone = new URLSearchParams(location.search).get('ground') === 'stone'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa6b5)
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x8a7a60, 1.6), new THREE.DirectionalLight(0xfff0d8, 2))
const map = await new THREE.TextureLoader().loadAsync(stone ? '/textures/monastery_stone_floor_col.jpg' : '/textures/sparse_grass_col.jpg').catch(() => null)
if (map) {
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(24, 24)
  map.colorSpace = THREE.SRGBColorSpace
}
const hill = (x: number, z: number): number => Math.sin(x * 0.25) * 0.15 + Math.cos(z * 0.3) * 0.12
const g = new THREE.PlaneGeometry(90, 90, 90, 90).rotateX(-Math.PI / 2)
const p = g.getAttribute('position')
for (let i = 0; i < p.count; i++) p.setY(i, hill(p.getX(i), p.getZ(i)))
g.computeVertexNormals()
scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : stone ? 0xb0a890 : 0x5c6a34, roughness: 1 })))

const COLS = 6
const dt = 1 / 60
KINDS.forEach((f, row) => {
  const marks = new ShotMarks(scene, f, hill)
  const list: Shot[] = Array.from({ length: COLS }, (_, i) => ({ state: 'told', x: (i - 2.5) * 9, y: 0, z: (row - 2) * 9, r: SHOTS[f].r, fromX: 0, fromY: 0, fromZ: 0, told: 0.01, t: 0, tick: 0 }))
  marks.update(dt, list, false)
  list.forEach((s, i) => {
    s.told = (WARNING * (i + 0.6)) / COLS
    s.t = Math.max(0, s.told - TREBUCHET.tell - TREBUCHET.swing)
    if (s.t > 0) s.state = 'air'
  })
  // (the last (the last of the fire's: burning on): burning on)
  if (f === 'flame') Object.assign(list[COLS - 1], { state: 'burning', t: 1 })
  for (let i = 0; i < 40; i++) marks.update(dt, list, false)
})
const places = new PlaceMarks(scene, 'stone', 'flame', hill)
for (let i = 0; i < 30; i++) {
  places.begin(dt, false)
  for (let k = 0; k < COLS; k++) places.show(k, { x: (k - 2.5) * 9, z: 18, progress: [0, 0.15, 0.4, 0.6, 0.6, 0.95][k], contested: k === 4 })
  places.end()
}
void TINT
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 400)
const near = new URLSearchParams(location.search).get('near') // a row's number: from as near as the hero's camera
if (near) camera.position.set(13.5, 5.2, (Number(near) - 2) * 9 + 8.6)
else camera.position.set(0, 44, 34)
camera.lookAt(near ? 13.5 : 0, 0, near ? (Number(near) - 2) * 9 : 1)
renderer.render(scene, camera)
;(window as unknown as { lab: unknown }).lab = { ready: true, programs: renderer.info.programs?.length }
