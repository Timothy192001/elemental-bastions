// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/siege-engines-props/lab/index.html.
// A ram and a catapult against a stretch of wall. `window.lab` steps it by hand; `?live` plays it by itself.
import * as THREE from 'three'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { createCityThemeKit, disposeThemeKit, metricUVs } from '../../../city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { BATTERING_RAM, WallBreachDebris, createBatteringRam, createElementalCatapult, type BatteringRam, type ElementalCatapult, type SiegeTier } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9c4d8)
const pmrem = new THREE.PMREMGenerator(renderer)
const sky = new THREE.Scene()
sky.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0x9fb4c6, side: THREE.BackSide })))
scene.environment = pmrem.fromScene(sky).texture
scene.environmentIntensity = 0.7
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 0.7))
const sun = new THREE.DirectionalLight(0xfff1d8, 2.8)
sun.position.set(16, 26, 22)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.04
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 90 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77735a, roughness: 1 }))
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400)
const plumes = new Plumes(scene)

const H = 7, T = 3
let ram: BatteringRam, cat: ElementalCatapult, debris: WallBreachDebris
let kit: ReturnType<typeof createCityThemeKit> | null = null
let element: FactionId = 'stone'
const walls = new THREE.Group()
scene.add(walls)
let gapKind: 'wall' | 'gate' = 'wall'
let fell = false
const width = (): number => (gapKind === 'gate' ? 10 : 6.4)

function build(): void {
  walls.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
  walls.clear()
  const w = width()
  const put = (x0: number, x1: number, s: 'masonry' | 'timber', deep = T): void => {
    const m = new THREE.Mesh(metricUVs(new THREE.BoxGeometry(x1 - x0, H, deep), s), kit!.material(s))
    m.position.set((x0 + x1) / 2, H / 2, 0)
    m.castShadow = m.receiveShadow = true
    walls.add(m)
  }
  put(-w / 2 - 9, -w / 2, 'masonry')
  put(w / 2, w / 2 + 9, 'masonry')
  if (!fell) put(-w / 2, w / 2, gapKind === 'gate' ? 'timber' : 'masonry', gapKind === 'gate' ? 0.6 : T)
}

/** Attackers of one faction before the walls of another (its own by default). */
function setup(attacker: FactionId, kind: 'wall' | 'gate' = 'wall', tier: SiegeTier = 'high', defender = attacker): void {
  ram?.dispose()
  cat?.dispose()
  debris?.dispose()
  if (kit) disposeThemeKit(kit)
  kit = createCityThemeKit(defender)
  element = attacker
  gapKind = kind
  fell = false
  build()
  plumes.clear()
  plumes.setTier(tier)
  plumes.update(1 / 60)
  ram = createBatteringRam({ faction: attacker, tier })
  ram.group.position.set(0, 0, T / 2 + BATTERING_RAM.reach)
  ram.group.rotation.y = Math.PI
  cat = createElementalCatapult({ faction: attacker, tier })
  cat.group.position.set(6.4, 0, 9.5)
  cat.group.rotation.y = Math.PI + 0.3
  debris = new WallBreachDebris(scene, { faction: defender, tier })
  scene.add(ram.group, cat.group)
}

const tip = new THREE.Vector3()
const seen = { blows: 0, released: 0, landed: 0 }
function tick(dt: number): void {
  if (ram.update(dt)) {
    seen.blows++
    ram.tip(tip)
    if (!fell) debris.hit(tip.x, tip.y, tip.z, 0, 1)
  }
  const e = cat.update(dt)
  if (e.released) seen.released++
  if (e.landed) {
    seen.landed++
    if (!fell) debris.hit(e.at.x, e.at.y, e.at.z, 0, 1, element)
  }
  debris.update(dt)
  plumes.update(dt)
}

const lab = {
  setup,
  seen,
  run(seconds: number): void {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) tick(1 / 60)
  },
  strike: () => ram.strike(),
  fire: () => cat.fire(new THREE.Vector3(1.5, 4, T / 2)),
  breach(plain = false): void {
    fell = true
    build()
    debris.breach({ x: 0, z: 0, width: width(), outX: 0, outZ: 1, height: H, thickness: T, kind: gapKind, element: plain ? null : element })
  },
  engines(on: boolean): void {
    ram.group.visible = cat.group.visible = on
  },
  show(what: 'ram' | 'catapult'): void {
    walls.visible = false
    ram.group.visible = what === 'ram'
    cat.group.visible = what === 'catapult'
    const g = (what === 'ram' ? ram : cat).group
    g.position.set(0, 0, 0)
    g.rotation.y = 0
  },
  walls(on: boolean): void {
    walls.visible = on
  },
  view(w: number, h: number, from: [number, number, number], at: [number, number, number]): void {
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.position.set(...from)
    camera.lookAt(...at)
    camera.updateProjectionMatrix()
  },
  frame: () => renderer.render(scene, camera),
  info: () => ({ ram: ram.info(), catapult: cat.info(), debris: debris.info() }),
  /** Mean and worst ms of the debris' own update over the 2 s after a fall, nothing drawn. */
  cost(): { mean: number; worst: number } {
    lab.breach()
    let sum = 0, worst = 0
    for (let i = 0; i < 120; i++) {
      const t = performance.now()
      debris.update(1 / 60)
      const ms = performance.now() - t
      sum += ms
      worst = Math.max(worst, ms)
    }
    return { mean: +(sum / 120).toFixed(3), worst: +worst.toFixed(2) }
  },
}
export type Lab = typeof lab
;(window as unknown as { lab: Lab }).lab = lab
setup('stone')
lab.view(innerWidth, innerHeight, [13, 7, 17], [0, 2.6, 2])

if (location.search.includes('live')) {
  let last = performance.now(), t = 0, n = 0
  const loop = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    t += dt
    ram.strike()
    lab.fire()
    if (!fell && t > 9) lab.breach()
    if (t > 19) {
      t = 0
      setup(FACTION_IDS[++n % 4], n % 2 ? 'gate' : 'wall')
    }
    tick(dt)
    lab.frame()
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
