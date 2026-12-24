// Dev-only: a hero in an empty yard with the wardrobe beside them (npm run dev, then
// /src/bases/city-expansion/hero-outfit-wardrobe/lab/?faction=tide). Drag to turn the hero. Pictures and checks: check.cjs.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { createHeroWardrobe, isFaction, type HeroWardrobe, type Outfit } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x77858c)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
const sun = new THREE.DirectionalLight(0xfff0dc, 1.7)
sun.position.set(2.5, 4, 4)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
floor.receiveShadow = true
scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.35), floor)
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)

let hero: BaseHero | null = null
let wardrobe: HeroWardrobe | null = null
let close = 1
const applied: Outfit[] = []

/** Where a host would have the camera as the panel opens. */
function stand(): void {
  camera.position.set(0, 1.4 + (close < 1 ? 0.3 : 0), 5.4 * close)
  camera.lookAt(0, 0.95 + (close < 1 ? 0.3 : 0), 0)
}

function draw(): void {
  const w = innerWidth, h = innerHeight
  renderer.setPixelRatio(devicePixelRatio)
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  if (!wardrobe?.isOpen) stand()
  renderer.render(scene, camera)
}

const lab = {
  hold: false,
  applied,
  async load(faction: FactionId) {
    wardrobe?.dispose()
    hero?.dispose()
    hero = await createBaseHero(faction)
    if (!hero) throw new Error(`no hero for ${faction}`)
    scene.add(hero.root)
    applied.length = 0
    wardrobe = createHeroWardrobe(hero, { stage: { camera, figure: hero.root, surface: renderer.domElement }, onApply: (o) => applied.push(o) })
    const ok = await wardrobe.dressed
    lab.step(0.6)
    return ok
  },
  step(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 60) hero?.update(1 / 60, 0)
  },
  run(seconds: number, speed = 4) {
    if (!hero) return
    hero.state.speed = speed
    lab.step(seconds)
    hero.state.speed = 0
  },
  hero: () => hero,
  level: (n: number) => hero?.captain.lod.set(n),
  turn(yaw: number, near = 1) {
    if (hero) hero.root.rotation.y = yaw
    close = near
  },
  open() {
    stand()
    wardrobe?.open()
    wardrobe?.update(9)
  },
  settle: () => wardrobe?.update(9),
  close: () => wardrobe?.close(),
  wear: (o: Outfit) => wardrobe!.dresser.apply(o),
  info: () => ({ ...wardrobe!.dresser.info(), geometries: renderer.info.memory.geometries, programs: renderer.info.programs?.length, calls: renderer.info.render.calls }),
  /** Where the hero's head and soles are on the page, in pixels. */
  place() {
    camera.updateMatrixWorld()
    return [1.85, 0].map((y) => {
      const v = new THREE.Vector3(0, y, 0).project(camera)
      return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }
    })
  },
  strip() {
    wardrobe?.dispose()
    wardrobe = null
  },
  draw,
}
Object.assign(window, { wardrobeLab: lab })

const bar = document.getElementById('lab-bar')!
for (const f of FACTION_IDS) {
  const b = document.createElement('button')
  b.textContent = FACTION_NAMES[f]
  b.onclick = () => void lab.load(f).then(lab.open)
  bar.append(b)
}
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons && hero && !wardrobe?.isOpen) hero.root.rotation.y += e.movementX * 0.01
})
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (lab.hold) return
  hero?.update(dt, 0)
  wardrobe?.update(dt)
  draw()
})
const asked = new URLSearchParams(location.search).get('faction')
if (isFaction(asked)) void lab.load(asked).then(lab.open)
