// Dev only (not in the build): `npm run dev`, then /src/features/siege-wall-smoke/lab/. A plain wall, the walls' damage as the
// game draws it, and this feature laid over it or not: `lab.play(faction, moment, on)`.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import type { FactionId } from '../../../bases/core/index.ts'
import type { WallPart } from '../../../bases/siege/walls/index.ts'
import { Plumes } from '../../../game/plume-visuals.ts'
import { SiegeWallDamageVisuals } from '../../siege-wall-damage/visuals.ts'
import { STONE, type Tier } from '../rules.ts'
import { WallSmoke } from '../smoke.ts'

export type Moment = 'blow' | 'worn' | 'near'
const HEIGHT = 7, STEP = 1 / 30
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb4c4)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.2))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.4)
sun.position.set(-18, 26, 22)
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: 0x77705a, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
scene.add(ground)
const wall = new THREE.MeshStandardMaterial({ roughness: 0.95 })
for (const [x, w] of [[-11, 11], [0, 11], [11, 11]]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, HEIGHT, 3), wall)
  m.position.set(x, HEIGHT / 2, 0)
  scene.add(m)
}
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400)
const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())
const plumes = new Plumes(scene)
let visuals: SiegeWallDamageVisuals | null = null
let smoke: WallSmoke | null = null

function play(faction: FactionId, moment: Moment, on = true, tier: Tier = 'high'): void {
  smoke?.dispose()
  visuals?.dispose()
  plumes.clear()
  plumes.setTier(tier)
  wall.color.setHex(STONE[faction].block)
  const part = (id: string, x: number): WallPart => ({ id, kind: 'wall', box: { minX: x - 5.5, maxX: x + 5.5, minZ: -1.5, maxZ: 1.5 }, outX: 0, outZ: 1, maxHp: 100, hp: 100, burnLeft: 0, frozenLeft: 0, state: 'intact' })
  const parts = [part('a', -11), part('b', 0), part('c', 11)]
  visuals = new SiegeWallDamageVisuals({ parent: scene, parts, wallHeight: HEIGHT, seed: 7, groundAt: () => 0, isRepairLull: () => false })
  smoke = on ? new WallSmoke(visuals, { faction, tier, parts, ground: () => 0 }) : null
  const run = (s: number): void => {
    for (let t = 0; t < s; t += STEP) {
      smoke?.step(STEP)
      visuals!.update(STEP)
      plumes.update(STEP)
    }
  }
  run(0.1)
  parts[1].hp = 46
  run(1)
  if (moment === 'blow') {
    parts[1].hp = 32
    run(0.5)
  } else {
    parts[1].hp = 18
    run(4.5)
    if (moment === 'near') {
      parts[1].hp = 6
      run(0.5)
    }
  }
  if (moment === 'near') camera.position.set(1.5, 2.6, 9)
  else camera.position.set(4, 3.4, 19)
  camera.lookAt(0, 3.6, 0)
}

function frame(w: number, h: number): void {
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) {
    renderer.setSize(w, h)
    composer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  composer.render()
}

const all: [string, unknown][] = [['lab', { play, frame, plumes, cards: () => ({ live: plumes.live(), made: smoke?.made ?? 0 }) }], ['ready', true]]
for (const [k, v] of all) (window as unknown as Record<string, unknown>)[k] = v
