// Dev only (not in the build): `npm run dev`, then /src/bases/siege/breach-visuals/lab/.
// Plain grey walls stand in for the base's own; `window.lab` plays each element's siege of one part, step by step.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import type { FactionId } from '../../../core/index.ts'
import { BreachVisuals, type BreachTier } from '../index.ts'

const HEIGHT = 7
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.3))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.4)
sun.position.set(18, 32, 14)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 90 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: 0x77735a, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400)
const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

interface Part { id: string; kind: 'wall' | 'gate'; box: { minX: number; maxX: number; minZ: number; maxZ: number }; outX: number; outZ: number; maxHp: number; hp: number; state: string }

const walls = new THREE.Group()
scene.add(walls)
const stone = new THREE.MeshStandardMaterial({ color: 0x8a8880, roughness: 0.95 })
const timber = new THREE.MeshStandardMaterial({ color: 0x5d4027, roughness: 0.9 })
const slab = (x0: number, x1: number, gate = false): void => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, HEIGHT, 3), gate ? timber : stone)
  m.position.set((x0 + x1) / 2, HEIGHT / 2, 0)
  m.castShadow = m.receiveShadow = true
  walls.add(m)
}

const plumes = new Plumes(scene)
const vis = new BreachVisuals(scene, { height: HEIGHT })
let parts: Part[] = []

function setup(kind: 'wall' | 'gate'): void {
  const half = kind === 'gate' ? 5 : 5.33
  const part = (id: string, k: 'wall' | 'gate', a: number, b: number): Part => ({ id, kind: k, box: { minX: a, maxX: b, minZ: -1.5, maxZ: 1.5 }, outX: 0, outZ: 1, maxHp: 100, hp: 100, state: 'intact' })
  parts = [part('left', 'wall', -half - 10.6, -half), part('mid', kind, -half, half), part('right', 'wall', half, half + 10.6)]
  draw(0)
  plumes.clear()
  vis.begin(parts)
}

function draw(gap: number): void {
  walls.clear()
  for (const p of parts) {
    const c = (p.box.minX + p.box.maxX) / 2
    if (p.id !== 'mid' || gap === 0) slab(p.box.minX, p.box.maxX, p.kind === 'gate')
    else if (p.kind === 'wall') {
      slab(p.box.minX, c - gap / 2)
      slab(c + gap / 2, p.box.maxX)
    }
  }
}

function run(seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds - 1e-6; t += 1 / 60) {
    each?.()
    vis.update(1 / 60)
    plumes.update(1 / 60)
  }
}

const HELD: Record<FactionId, string> = { stone: 'cracked', flame: 'burning', tide: 'frozen', gale: 'cracked' }

/** `when`: 'scratched' (15% gone), 'held' (60% gone, the element at work), or seconds after the fall. */
function play(element: FactionId, when: 'scratched' | 'held' | number, kind: 'wall' | 'gate' = 'wall', tier: BreachTier = 'high'): void {
  vis.setTier(tier)
  plumes.setTier(tier)
  setup(kind)
  const p = parts[1]
  const to = (state: string): void => {
    const from = p.state
    p.state = state
    if (from !== state) vis.apply([{ type: 'state', id: p.id, from, to: state }])
  }
  const blow = (hp: number): void => {
    vis.hit(p.id, element)
    p.hp = hp
  }
  blow(85)
  run(0.6)
  if (when === 'scratched') return
  blow(55)
  to('cracked')
  run(0.3)
  blow(38)
  to(HELD[element])
  run(when === 'held' && element === 'flame' ? 2.2 : 1.6)
  if (element === 'gale') blow(36)
  run(0.3)
  if (when === 'held') return
  blow(0)
  const width = kind === 'gate' ? 10 : 6.4
  to('breached')
  vis.apply([{ type: 'breach', id: p.id, opening: { id: p.id, width } }, { type: 'stage2', id: p.id }])
  draw(width)
  run(when)
}

function view(w: number, h: number, from: [number, number, number], at: [number, number, number]): void {
  renderer.setSize(w, h)
  composer.setSize(w, h)
  camera.aspect = w / h
  camera.position.set(...from)
  camera.lookAt(...at)
  camera.updateProjectionMatrix()
}
view(844, 390, [6, 5.5, 21], [0, 3.4, 0])

const lab = {
  play,
  view,
  frame(): void {
    composer.render()
  },
  info: () => ({ ...vis.info(), calls: renderer.info.render.calls, programs: renderer.info.programs?.map((p) => p.cacheKey.slice(0, 40)) }),
  /** Average ms of `update` over the second after a fall, without drawing. */
  cost(element: FactionId): number {
    play(element, 0.02)
    const t = performance.now()
    run(1)
    return (performance.now() - t) / 60
  },
  /** Draw calls this module adds to a frame. */
  calls(): number {
    renderer.info.autoReset = false
    const count = (): number => {
      renderer.info.reset()
      renderer.render(scene, camera)
      return renderer.info.render.calls
    }
    const all = count()
    vis.group.visible = false
    const without = count()
    vis.group.visible = true
    renderer.info.autoReset = true
    return all - without
  },
}
;(window as unknown as { lab: typeof lab; ready: boolean }).lab = lab
;(window as unknown as { ready: boolean }).ready = true
