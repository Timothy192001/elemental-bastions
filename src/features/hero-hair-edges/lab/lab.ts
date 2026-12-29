// Dev-only: the fighters' heads from close by, with every feature that finishes a head mounted (they patch the same
// material, so a picture of one alone proves little). Driven by shots.cjs through window.lab:
//   await lab.load('fire', 'robes')                                 a body (robes / battlegear / samurai)
//   lab.sheet([{ body: 'fire', view: 'front', light: 'dusk' }], 4)  a JPEG
//   lab.off() / lab.on()                                            without this feature, and with it again
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { forgeBody, forgeWorn, loadForge } from '../../../game/motion-loader.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import { lodsReady, makeCaptainState, type Captain } from '../../../game/captain.ts'
import type { ElementId } from '../../../game/elements.ts'
import type { FeaturePlugin } from '../../types.ts'

// (as registry.ts: by folder name; the heads' own features, and this one if it is there yet)
const found = import.meta.glob<{ default: FeaturePlugin }>(['../../astra-*/register.ts', '../../hero-*/register.ts'], { eager: true })
const W = 400, H = 400
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
const sun = new THREE.DirectionalLight(0xffffff, 2)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 2, bottom: -1.2 })
const sky = new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.7)
scene.add(sun, sky)
const camera = new THREE.PerspectiveCamera(24, W / H, 0.05, 60)
const stage = new MotionStage({} as never)
const caps = new Map<string, Captain>()
const ctx = {
  scene, camera, renderer, hud: document.body, phase: 'play', mode: 'duel', element: 'fire', paused: false,
  player: () => null, hook: () => null,
}
const offs = new Map<string, () => void>()
const plugins = Object.values(found).map((m) => m.default)
const mount = (p: FeaturePlugin): void => {
  try {
    const off = p.mount?.(ctx as never)
    if (off) offs.set(p.id, off)
  } catch (e) {
    console.warn(p.id, String(e))
  }
}
plugins.forEach(mount)
const tick = (): void => plugins.forEach((p) => { try { p.update?.(ctx as never, 1 / 60) } catch { /* it wants a real match */ } })
const ME = 'hero-hair-edges'

const VIEWS: Record<string, [number, number, number]> = { front: [0, 1.7, 1], three: [38, 1.72, 1], side: [90, 1.7, 1], rear: [150, 1.78, 1], back: [180, 1.74, 1], top: [25, 2.3, 0.75], game: [172, 2.3, 4.2] }
const LIGHTS: Record<string, { sun: number; power: number; at: [number, number, number]; env: number; sky: number; back: number }> = {
  day: { sun: 0xfff0dc, power: 2.4, at: [2.5, 4, 3], env: 0.55, sky: 0.7, back: 0x8fa0ac },
  dusk: { sun: 0xffc080, power: 2.6, at: [-3, 1.8, -2.5], env: 0.35, sky: 0.6, back: 0x7a5a48 },
}
interface Shot { body: string; view?: string; light?: string }
const lab = {
  async load(id: string, outfit = 'robes'): Promise<string> {
    await loadForge(false)
    const file = outfit === 'robes' ? id : `${id}-${outfit}`
    if (!(await forgeWorn(file))) return `${file}: not worn`
    const cap = forgeBody(file, (id === 'stone' ? 'earth' : id) as ElementId)
    if (!cap) return `${file}: no body`
    scene.add(cap.root)
    caps.set(file, cap)
    await lodsReady(cap.root)
    await stage.posed(cap)
    for (let i = 0; i < 40; i++) cap.animator.update(1 / 60, makeCaptainState())
    cap.lod.parts()
    cap.lod.set(0)
    for (let i = 0; i < 4; i++) tick()
    cap.root.visible = false
    return 'ok'
  },
  sheet(shots: Shot[], cols = 4): string {
    const out = document.createElement('canvas')
    out.width = cols * W
    out.height = Math.ceil(shots.length / cols) * H
    const c = out.getContext('2d')!
    const head = new THREE.Vector3()
    shots.forEach((s, i) => {
      const cap = caps.get(s.body)!
      for (const o of caps.values()) o.root.visible = o === cap
      const l = LIGHTS[s.light ?? 'day']
      sun.color.set(l.sun)
      sun.intensity = l.power
      sun.position.set(...l.at)
      sky.intensity = l.sky
      scene.environmentIntensity = l.env
      scene.background = new THREE.Color(l.back)
      cap.root.updateMatrixWorld(true)
      ;(cap.root.getObjectByName('Head') ?? cap.root.getObjectByName('head'))!.getWorldPosition(head)
      head.y += s.view === 'game' ? -0.25 : 0.08
      const [a, y, d] = VIEWS[s.view ?? 'three']
      camera.position.set(head.x + Math.sin((a * Math.PI) / 180) * d, y - 1.68 + head.y, head.z + Math.cos((a * Math.PI) / 180) * d)
      camera.lookAt(head)
      camera.updateMatrixWorld()
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H)
    })
    return out.toDataURL('image/jpeg', 0.92)
  },
  off(): void { offs.get(ME)?.(); offs.delete(ME) },
  on(): void {
    const me = plugins.find((p) => p.id === ME)
    if (me && !offs.has(ME)) mount(me)
    for (const c of caps.values()) { c.lod.parts(); c.lod.set(0) }
  },
  /** what a body's hair is made of */
  hair(body: string): unknown {
    const m = caps.get(body)!.lod.parts().find((p) => (p.mesh.material as THREE.Material).name === 'hair')!
    const mat = m.mesh.material as THREE.MeshStandardMaterial
    return { mesh: m.mesh.name, type: mat.type, tris: (m.geo.index?.count ?? 0) / 3, test: mat.alphaTest, side: mat.side, color: mat.color.toArray(), rough: mat.roughness, aniso: mat.map?.anisotropy, size: (mat.map?.image as { width: number }).width, key: mat.customProgramCacheKey().slice(-200), attrs: Object.keys(m.geo.attributes) }
  },
  caps, renderer, scene, camera,
}
;(window as unknown as { lab: typeof lab }).lab = lab
