// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/upgrade-transitions/lab/ (?faction=tide).
// Plain buildings stand in for a city's own. `window.lab`: play(kind), run(seconds), view(from, to), faction(id), seq.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { FACTION_COLORS, FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { BASE_THEMES } from '../../../layout/index.ts'
import { CityUpgradeSequence, siteOf, type EffectTier, type UpgradeKind, type UpgradeNews, type UpgradePace, type UpgradeSite } from '../index.ts'

const query = new URLSearchParams(location.search)
let faction = (query.get('faction') ?? 'stone') as FactionId
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.info.autoReset = false
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
scene.fog = new THREE.Fog(0xa9c4d8, 60, 260)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.4))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.6)
sun.position.set(22, 34, 26)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, far: 110 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 500)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

const town = new THREE.Group()
scene.add(town)
let wallMat = new THREE.MeshStandardMaterial()
let roofMat = new THREE.MeshStandardMaterial()

function dress(): void {
  wallMat = new THREE.MeshStandardMaterial({ color: BASE_THEMES[faction].palette.wall, roughness: 0.92 })
  roofMat = new THREE.MeshStandardMaterial({ color: FACTION_COLORS[faction].dark, roughness: 0.7 })
  ;(ground.material as THREE.MeshStandardMaterial).color.set(BASE_THEMES[faction].palette.ground)
}

/** A house of `floors`, or a stretch of wall. */
function house(x: number, z: number, w: number, d: number, floors: number): THREE.Group {
  const g = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number): void => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.y = y
    mesh.castShadow = mesh.receiveShadow = true
    g.add(mesh)
  }
  for (let f = 0; f < floors; f++) {
    const s = 1 - f * 0.14
    add(new THREE.BoxGeometry(w * s, 2.6, d * s), wallMat, f * 3 + 1.3)
    add(new THREE.CylinderGeometry((w * s) / 2, (w * s) / 2 + 1, 0.9, 4, 1).rotateY(Math.PI / 4).scale(1.12, 1, (1.12 * d) / w), roofMat, f * 3 + 2.9)
  }
  g.position.set(x, 0, z)
  town.add(g)
  return g
}
function wall(x: number, high: number): THREE.Group {
  const g = new THREE.Group()
  const add = (w: number, h: number, d: number, px: number, py: number): void => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat)
    m.position.set(px, py, 0)
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  add(18, high, 2.4, 0, high / 2)
  for (let i = 0; i < 9; i++) add(1.1, 0.9, 2.4, i * 2 - 8, high + 0.45)
  g.position.set(x, 0, 0)
  town.add(g)
  return g
}

let cards = new Plumes(scene)
let seq = make()
let pace: UpgradePace | undefined

function make(tier: EffectTier = (query.get('tier') ?? 'high') as EffectTier): CityUpgradeSequence {
  cards.setTier(tier)
  return new CityUpgradeSequence({ scene, faction, tier })
}

const NEWS: Record<UpgradeKind, UpgradeNews> = {
  building: { kind: 'building', id: 'blacksmith', from: 1, to: 2 },
  walls: { kind: 'walls', tier: 2, unlocked: ['Stone Gatehouse'] },
  city: { kind: 'city', level: 2, unlocked: ['Outer Market District'], soldiers: 15 },
}

function play(kind: UpgradeKind): void {
  seq.skip()
  town.clear()
  dress()
  const pair = (a: THREE.Group, b: THREE.Group): UpgradeSite => siteOf(b, { before: a, after: b })
  let sites: UpgradeSite[]
  if (kind === 'building') sites = [pair(house(0, 0, 7, 6, 1), house(0, 0, 8.5, 7, 3))]
  else if (kind === 'walls') sites = [pair(wall(0, 3), wall(0, 7.5))]
  else sites = [pair(house(0, -4, 7, 6, 1), house(0, -4, 8.5, 7, 3)), ...[[-13, 2], [13, 2], [-13, -14], [13, -14]].map(([x, z]) => {
    const h = house(x, z, 6.5, 5.5, 2)
    return siteOf(h, { after: h })
  })]
  seq.play({ news: NEWS[kind], sites }, pace)
}

let cost = 0
function step(dt: number): void {
  const at = performance.now()
  seq.update(dt)
  cost = Math.max(cost, performance.now() - at)
  cards.update(dt)
}
function draw(): void {
  renderer.info.reset()
  composer.render()
}
function fit(): void {
  renderer.setSize(innerWidth, innerHeight)
  composer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
fit()
addEventListener('resize', fit)

const lab = {
  get seq() { return seq },
  play,
  run(s: number) {
    for (let t = 0; t < s - 1e-6; t += 1 / 60) step(1 / 60)
    draw()
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
  },
  faction(f: FactionId) {
    faction = f
    seq.setFaction(f)
  },
  pace(p?: UpgradePace) { pace = p },
  tier(t: EffectTier) {
    seq.dispose()
    cards.clear()
    seq = make(t)
  },
  numbers() {
    const n = { stepMs: +cost.toFixed(2), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, cards: cards.live() }
    cost = 0
    return n
  },
  live: !query.has('still'),
}
Object.assign(window, { lab })
lab.view([15, 10, 24], [0, 4, 0])

const bar = document.getElementById('bar')!
const button = (text: string, act: () => void): void => {
  const b = document.createElement('button')
  b.textContent = text
  b.addEventListener('click', act)
  bar.append(b)
}
if (lab.live) {
  for (const k of ['building', 'walls', 'city'] as const) button(k, () => play(k))
  for (const f of FACTION_IDS) button(f, () => lab.faction(f))
}
play('building')
let before = performance.now()
renderer.setAnimationLoop(() => {
  const now = performance.now()
  if (lab.live) {
    step(Math.min(0.1, (now - before) / 1000))
    draw()
  }
  before = now
})
