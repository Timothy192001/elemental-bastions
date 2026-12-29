// The weapons one by one (`npm run dev`, then /src/features/siege-forged-arms/lab/): the plain ones above, the forged ones below.
// ?of=0-3 the side (Stone, Tide, Flame, Gale), ?turn=<degrees>, ?one=<thing> that one alone and close.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_COLORS, FACTION_IDS } from '../../../bases/core/index.ts'
import { THINGS } from '../../siege-soldier-arms/rules.ts'
import { shapeOf } from '../../siege-soldier-arms/shapes.ts'
import { finish } from '../looks.ts'
import { forge } from '../shapes.ts'

const ask = new URLSearchParams(location.search)
const one = ask.get('one')
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8b8f86)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xffe2b8, 3)
sun.position.set(-3, 4, 5)
scene.add(sun)
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 50)
const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.18 })
plain.onBeforeCompile = (s) => {
  s.vertexShader = `attribute float aDye;\n${s.vertexShader}`.replace('#include <color_vertex>', 'vColor = color * mix(vec3(1.0), instanceColor, aDye);')
}
const { mat } = finish()
const dye = new THREE.Color(FACTION_COLORS[FACTION_IDS[Number(ask.get('of') ?? 2)]].main)
const turn = (Number(ask.get('turn') ?? 30) * Math.PI) / 180
const things = one ? THINGS.filter((t) => t === one) : THINGS
let wide = 0
things.forEach((t, i) => {
  for (const [row, g, m] of [[0, shapeOf(t), plain], [1, forge(t), mat]] as const) {
    const o = new THREE.InstancedMesh(g, m, 1)
    o.setMatrixAt(0, new THREE.Matrix4())
    o.setColorAt(0, dye)
    o.rotation.y = turn
    if (one) o.position.set(row - 0.5, 0, 0)
    else o.position.set((i - 2.5) * 0.95, row ? -1.45 : 1.35, 0)
    scene.add(o)
    console.log(t, row ? 'forged' : 'plain', g.getAttribute('position').count / 3)
  }
  wide++
})
camera.position.set(0, one === 'spear' ? 1.3 : one === 'maul' ? 0.6 : 0, one ? 2.4 : 11)
renderer.render(scene, camera)
document.title = `done ${wide}`
