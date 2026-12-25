// The heroes at home with and without the feature, on a bare floor (npm run dev, then
// /src/features/hero-hood-cloth-detail/lab/). `window.lab` is driven by shots.cjs. Not in the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { FactionId } from '../../../bases/core/index.ts'
import { createBaseHero, type BaseHero } from '../../../bases/hero/index.ts'
import type { FeatureContext } from '../../types.ts'
import plugin from '../register.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
const errors: string[] = []
renderer.debug.onShaderError = (gl, _p, vs, fs) => void errors.push(`${gl.getShaderInfoLog(vs)}\n${gl.getShaderInfoLog(fs)}`)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8f9aa6)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.45
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6)
sun.position.set(2.5, 4, 2)
sun.castShadow = true
sun.shadow.mapSize.setScalar(2048)
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2.5, bottom: -1 })
sun.shadow.normalBias = 0.02
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77706a, roughness: 1 }))
floor.receiveShadow = true
scene.add(sun, floor)
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50)

let hero: BaseHero | null = null
let off: (() => void) | null = null
const lab = {
  errors,
  async load(faction: FactionId): Promise<boolean> {
    hero?.dispose()
    hero = await createBaseHero(faction)
    if (hero) scene.add(hero.root)
    return !!hero
  },
  /** the feature on or off */
  detail(on: boolean): void {
    off?.()
    off = on ? (plugin.mount?.({} as FeatureContext) as () => void) : null
  },
  /** `seconds` at `speed` m/s on the spot */
  run(seconds: number, speed = 0): void {
    if (!hero) return
    hero.state.speed = speed
    for (let t = 0; t < seconds; t += 1 / 60) hero.update(1 / 60)
  },
  /** from `turn` radians round the hero, `far` metres off, at height `eye`, looking at height `at` */
  view(turn: number, far: number, eye: number, at: number): void {
    camera.position.set(Math.sin(turn) * far, eye, Math.cos(turn) * far)
    camera.lookAt(0, at, 0)
    renderer.render(scene, camera)
  },
  hero: () => hero,
  info: () => ({ programs: renderer.info.programs?.length, calls: renderer.info.render.calls }),
}
;(window as unknown as { lab: typeof lab }).lab = lab
