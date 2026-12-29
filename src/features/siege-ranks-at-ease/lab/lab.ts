// Every figure of one element on a sheet: a row each, its pictures from left to right.
//   npm run dev, then /src/features/siege-ranks-at-ease/lab/?el=fire&yaw=35
import * as THREE from 'three'
import type { ElementId } from '../../../game/elements.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import { loadForge } from '../../../game/motion-loader.ts'
import { sitterFor } from '../body.ts'
import { FIGURES, FIGURE_IDS, type FigureId } from '../rules.ts'

const ask = new URLSearchParams(location.search)
const el = (ask.get('el') ?? 'fire') as ElementId
const yaw = (Number(ask.get('yaw') ?? 35) * Math.PI) / 180
const COLS = 8
const [w, h] = [150, 230]
/** only this figure, from close by */
const one = ask.get('one') as FigureId | null
const ROWS = one ? [one] : FIGURE_IDS

// (the exported fighters, as the game's own crowd is baked from)
new MotionStage({} as never)

async function show(): Promise<void> {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  r.setSize(COLS * w, ROWS.length * h)
  document.body.append(r.domElement)
  r.setScissorTest(true)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x59636e)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777066, 2.4))
  const sun = new THREE.DirectionalLight(0xfff2dd, 3)
  sun.position.set(2, 4, 3)
  const floor = new THREE.GridHelper(4, 8, 0x222222, 0x444c55)
  scene.add(sun, floor)
  const cam = new THREE.PerspectiveCamera(one ? 17 : 26, w / h, 0.1, 20)
  cam.position.set(Math.sin(yaw) * 5.2, 1.35, Math.cos(yaw) * 5.2)
  cam.lookAt(0, one ? 1.5 : 1, 0)
  await loadForge(false)
  const who = await sitterFor(el)
  if (!who) throw new Error('nobody to stand')
  scene.add(who.root)
  ROWS.forEach((id, y) => {
    for (let x = 0; x < COLS; x++) {
      const n = FIGURES[id].pictures
      who.pose(id, Math.round((x / (COLS - 1)) * (n - 1)))
      const at = [x * w, (ROWS.length - 1 - y) * h] as const
      r.setViewport(...at, w, h)
      r.setScissor(...at, w, h)
      r.render(scene, cam)
    }
  })
}
show().then(() => (document.title = 'done'), (e) => { document.title = 'failed'; console.error(e) })
