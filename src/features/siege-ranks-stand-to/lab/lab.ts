// Every figure of one element on a sheet: a row each, its pictures from left to right.
//   npm run dev, then /src/features/siege-ranks-stand-to/lab/?el=fire&yaw=35&hand=0
import * as THREE from 'three'
import type { ElementId } from '../../../game/elements.ts'
import { loadForge } from '../../../game/motion-loader.ts'
import { copyPose, makePose, type Pose } from '../../../game/motion-pose.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import { fingersOf } from '../../hero-emotes/emotes.ts'
import { modelFor } from '../../siege-ranks-at-ease/body.ts'
import { figurePose } from '../poses.ts'
import { FIGURES, FIGURE_IDS } from '../rules.ts'

const ask = new URLSearchParams(location.search)
const el = (ask.get('el') ?? 'fire') as ElementId
const yaw = (Number(ask.get('yaw') ?? 35) * Math.PI) / 180
const hand = Number(ask.get('hand') ?? 0) as 0 | 1
const COLS = 8
const [w, h] = [150, 230]

// (the exported fighters, as the game's own crowd is baked from)
new MotionStage({} as never)

async function show(): Promise<void> {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  r.setSize(COLS * w, FIGURE_IDS.length * h)
  document.body.append(r.domElement)
  r.setScissorTest(true)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x59636e)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777066, 2.4))
  const sun = new THREE.DirectionalLight(0xfff2dd, 3)
  sun.position.set(2, 4, 3)
  scene.add(sun, new THREE.GridHelper(4, 8, 0x222222, 0x444c55))
  const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 20)
  cam.position.set(Math.sin(yaw) * 5.2, 1.35, Math.cos(yaw) * 5.2)
  cam.lookAt(0, 1, 0)
  await loadForge(false)
  const who = await modelFor(el)
  if (!who) throw new Error('nobody to stand')
  const { holder, body, state, step } = who
  const stand = (calm: boolean): Pose => {
    Object.assign(state, { alive: true, grounded: true, speed: 0, calm, foeDist: calm ? Infinity : 2 })
    for (let t = 0; t < 1.6; t += 1 / 60) step(1 / 60)
    return copyPose(makePose(), body.graph.pose)
  }
  const st = { guard: stand(false), calm: stand(true), rest: body.rest, fist: fingersOf(body.rest).fist.slice() }
  scene.add(holder)
  const p = makePose()
  FIGURE_IDS.forEach((id, y) => {
    for (let x = 0; x < COLS; x++) {
      figurePose(p, id, Math.round((x / (COLS - 1)) * (FIGURES[id].pictures - 1)), st, hand)
      step(1 / 60)
      copyPose(body.graph.pose, p)
      body.write(p, 0)
      body.root.position.set(0, 0, 0)
      body.writeFingers(1)
      const at = [x * w, (FIGURE_IDS.length - 1 - y) * h] as const
      r.setViewport(...at, w, h)
      r.setScissor(...at, w, h)
      r.render(scene, cam)
    }
  })
}
show().then(() => (document.title = 'done'), (e) => { document.title = 'failed'; console.error(e) })
