// The heroes at home, their outfits new and worn, on a bare floor (npm run dev, then
// /src/features/hero-gear-weathering/lab/). `window.lab` is driven by shots.cjs. Not in the build.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { HeroDresser, normalizeOutfit } from '../../../bases/city-expansion/hero-outfit-wardrobe/index.ts'
import type { FactionId } from '../../../bases/core/index.ts'
import { createBaseHero, type BaseHero } from '../../../bases/hero/index.ts'
import type { FeatureContext } from '../../types.ts'
import boots from '../../hero-boot-grounding/register.ts'
import hood from '../../hero-hood-cloth-detail/register.ts'
import folds from '../../hero-cloth-folds-physics/register.ts'
import plugin from '../register.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const errors: string[] = []
renderer.debug.onShaderError = (gl, _p, vs, fs) => void errors.push(`${gl.getShaderInfoLog(vs)}\n${gl.getShaderInfoLog(fs)}`)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8f9aa6)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.45
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6)
sun.position.set(2.5, 4, 2)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77706a, roughness: 1 }))
scene.add(sun, floor)
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.02, 50)

// (the others that dress the same outfit, as in the game: by the order of their folders)
const ctx = { mode: 'city', scene } as unknown as FeatureContext
for (const p of [boots, folds]) p.mount?.(ctx)
let off: (() => void) | null = null
const mount = (): void => { off = plugin.mount?.(ctx) as () => void }
mount()
hood.mount?.(ctx)

let hero: BaseHero | null = null
let dresser: HeroDresser | null = null
const lab = {
  errors,
  async load(faction: FactionId): Promise<boolean> {
    dresser?.dispose()
    dresser = null
    hero?.dispose()
    hero = await createBaseHero(faction)
    if (hero) scene.add(hero.root)
    return !!hero
  },
  /** cape and shoulder plates, out of the wardrobe */
  mantle(id: string): Promise<boolean> {
    if (!hero) return Promise.resolve(false)
    dresser ??= new HeroDresser(hero)
    return dresser.apply({ ...normalizeOutfit(), mantle: id } as Parameters<HeroDresser['apply']>[0])
  },
  worn: (k: number) => plugin.wearers?.strength(k),
  /** the plugin taken away, and put back */
  plug(yes: boolean): void {
    off?.()
    off = null
    if (yes) mount()
  },
  /** `seconds` on the spot */
  run(seconds: number, speed = 0): void {
    if (!hero) return
    hero.state.speed = speed
    for (let t = 0; t < seconds; t += 1 / 60) hero.update(1 / 60)
  },
  /** from `turn` radians round a bone (or the hero's middle at height `bone`), `far` metres off, `up` metres over it */
  view(bone: string | number, turn: number, far: number, up = 0): void {
    const at = new THREE.Vector3(0, typeof bone === 'number' ? bone : 0, 0)
    if (typeof bone === 'string') hero?.root.getObjectByName(bone)?.getWorldPosition(at)
    camera.position.set(at.x + Math.sin(turn) * far, at.y + up, at.z + Math.cos(turn) * far)
    camera.lookAt(at)
    renderer.render(scene, camera)
  },
  info: () => ({ ...plugin.wearers?.info(), programs: renderer.info.programs?.length, calls: renderer.info.render.calls }),
  renderer,
  /** shapes that still have their edges after the feature went (layers may stay silent under somebody else's) */
  left(): string[] {
    const out: string[] = []
    hero?.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      if (m.geometry.getAttribute('aHgwEdge')) out.push(`${m.name}: edges`)
    })
    return out
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
