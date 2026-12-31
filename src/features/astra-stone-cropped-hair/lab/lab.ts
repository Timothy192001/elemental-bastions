// Dev-only: Stone's heads close up, without this layer and with it, among the other hair and skin layers the game puts on the
// same material (in the registry's order). Driven by `sheet.cjs` through window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { lodsReady, makeCaptainState } from '../../../game/captain.ts'
import type { ElementId } from '../../../game/elements.ts'
import { forgeWorn } from '../../../game/motion-loader.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import face from '../../astra-face-realism/register.ts'
import strands from '../../hero-hair-strands/register.ts'
import trueSkin from '../../hero-true-skin/register.ts'
import plugin, { level, look } from '../register.ts'

const W = 420
const H = 420
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa0ac)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.55
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4)
sun.position.set(2.5, 4, 3)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 })
scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.7))
const camera = new THREE.PerspectiveCamera(26, W / H, 0.05, 60)
const stage = new MotionStage({} as never)
// the order the registry mounts them in (folder names)
for (const p of [face, plugin, strands, trueSkin]) p.mount?.({} as never)
/** angle round the head (deg, 0 = face), height of the eye (m), distance (m) */
const VIEWS: Record<string, [angle: number, high: number, far: number]> = {
  front: [0, 1.78, 0.95], three: [35, 1.85, 0.95], side: [95, 1.8, 0.95], back: [180, 1.88, 1], top: [150, 2.3, 0.75],
  crown: [160, 2.05, 0.38], far: [30, 1.9, 3], match: [30, 2.6, 8],
}

async function body(id: string) {
  if (!(await forgeWorn(id))) throw new Error(`no body ${id}`)
  const cap = stage.body(id, (id.startsWith('stone') ? 'earth' : id.split(/[-_]/)[0]) as ElementId)
  if (!cap) throw new Error(`no body ${id}`)
  scene.add(cap.root)
  await lodsReady(cap.root)
  await stage.posed(cap)
  const state = makeCaptainState()
  for (let i = 0; i < 40; i++) cap.animator.update(1 / 60, state)
  cap.root.updateMatrixWorld(true)
  cap.lod.set(0)
  const head = new THREE.Vector3()
  cap.root.getObjectByName('Head')!.getWorldPosition(head)
  head.y += 0.09
  return { cap, head }
}

function aim(head: THREE.Vector3, v: string, turn = 0): void {
  const [a0, y, d] = VIEWS[v]
  const a = ((a0 + turn) * Math.PI) / 180
  camera.position.set(head.x + Math.sin(a) * d, y, head.z + Math.cos(a) * d)
  camera.lookAt(head.x, v === 'crown' ? head.y + 0.03 : head.y, head.z)
}

const lab = {
  /** One fighter's row of views, a JPEG; `on` with this layer. `turn` turns every view by that much (deg). */
  async row(id: string, on: boolean, views: string[], turn = 0, band = 1, tone = 1): Promise<string> {
    level.mounted = on
    look.value.set(band, tone)
    const { cap, head } = await body(id)
    const out = document.createElement('canvas')
    out.width = W * views.length
    out.height = H
    const c = out.getContext('2d')!
    views.forEach((v, i) => {
      aim(head, v, turn)
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, i * W, 0)
    })
    scene.remove(cap.root)
    level.mounted = true
    look.value.set(1, 1)
    return out.toDataURL('image/jpeg', 0.92)
  },
  /** How many pixels change when the layer is switched on, with `hide` meshes hidden (e.g. the crop itself, to see that brows
   *  and lashes stay as they were), and whether a shader failed. */
  async changed(id: string, views: string[], hide: string[] = []): Promise<{ pixels: number; total: number; errors: number }> {
    const { cap, head } = await body(id)
    for (const n of hide) cap.root.traverse((o) => { if (o.name === n) o.visible = false })
    const gl = renderer.getContext()
    const read = () => {
      const px = new Uint8Array(W * H * 4)
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px)
      return px
    }
    let pixels = 0
    for (const v of views) {
      aim(head, v)
      level.mounted = false
      renderer.render(scene, camera)
      const a = read()
      level.mounted = true
      renderer.render(scene, camera)
      const b = read()
      for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) pixels++
    }
    scene.remove(cap.root)
    const errors = renderer.info.programs?.filter((p) => (p as unknown as { diagnostics?: { runnable: boolean } }).diagnostics?.runnable === false).length ?? 0
    return { pixels, total: W * H * views.length, errors }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
