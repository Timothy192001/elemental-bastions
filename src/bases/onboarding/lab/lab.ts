// Dev page (in no build): the starter base as plain blocks, walked with the real walker, hub and picker, with the
// guide on top. This is also the whole of the wiring.
import * as THREE from 'three'
import { FACTION_COLORS } from '../../core/index.ts'
import { openFactionPicker, factionPickerOpen } from '../../factions/choice.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import { createBaseHub, newHubState } from '../../hub/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { BaseWalker, WalkerControls, WalkerPrompt, placeWalker, type BaseCollider } from '../../walker/index.ts'
import { createBaseGuide, guidePoints } from '../index.ts'

const el = document.getElementById('base')!
const layout = starterBaseLayout(loadBasesSave().faction ?? 'stone', 1)
const renderer = new THREE.WebGLRenderer({ antialias: true })
el.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9db4c4)
scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 2.4))
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 300)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x7d8a5a }))
scene.add(ground)

const colliders: BaseCollider[] = []
const block = (area: readonly { x: number; z: number }[], height: number, color: number): void => {
  colliders.push({ kind: 'poly', points: area.map((p) => [p.x, p.z] as const), height })
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z))), { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2)
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })))
}
for (const s of layout.solids) block(s.area, s.height, 0xa9825a)
for (const s of layout.walls.segments) block(s.area, layout.walls.height, 0x8d8676)

const hero = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1).translate(0, 0.9, 0), new THREE.MeshLambertMaterial({ color: FACTION_COLORS[layout.faction].main }))
scene.add(hero)

let state = newHubState(loadBasesSave().resources, Date.now())
const points = guidePoints(layout)
const controls = new WalkerControls(el)
const hub = createBaseHub({
  faction: () => loadBasesSave().faction,
  read: () => state,
  write: (s) => void (state = s),
  onAttack: () => void (guide.practiceFirst() || controls.enable(true)),
  // `?squad`: as if a squad were trained; without one the War Gate's Attack is off
  gateStatus: (own) => (location.search === '?squad' ? { ...own, attack: { ...own.attack, squadReady: own.attack.squadSize } } : own),
  onClose: () => controls.enable(true),
})
const prompt = new WalkerPrompt(el, () => walker.tap())
const walker = new BaseWalker({
  colliders,
  points,
  spawn: layout.spawn,
  onPrompt: prompt.show,
  onInteract(zone) {
    guide.used(zone)
    if (hub.open(zone)) controls.enable(false)
  },
})
const guide = createBaseGuide({
  points,
  faction: () => loadBasesSave().faction,
  openFactionPicker: () => openFactionPicker(),
  onPractice: (open) => controls.enable(!open),
})

const fit = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()

function step(dt: number): void {
  if (hub.isOpen || factionPickerOpen()) return
  walker.update(dt, controls.read(dt))
  placeWalker(walker, hero, camera)
  camera.updateMatrixWorld()
  guide.update(dt, { x: walker.state.x, z: walker.state.z, groundY: walker.groundY, camera })
}
let last = performance.now()
renderer.setAnimationLoop((now) => {
  step(Math.min(0.1, (now - last) / 1000))
  last = now
  renderer.render(scene, camera)
})
Object.assign(window, { guideLab: { guide, walker, hub, points, step } })
