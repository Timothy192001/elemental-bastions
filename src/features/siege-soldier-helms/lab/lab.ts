// Dev-only: the helms on the crowd's own soldiers, close by and in any of their pictures. Driven by shots.cjs through window.lab:
//   await lab.load()                                  the four elements' soldiers, with the hero's stride
//   lab.sheet([{ el, role, clip, t, turn }], cols)    a JPEG; `turn` degrees round the soldier, `near` m, `helm` false for without
//   lab.fit(el)                                       how far skull and helm are apart in every picture, and what was measured
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { TroopRole } from '../../../bases/army/roster/index.ts'
import { toFaction } from '../../../bases/core/index.ts'
import type { CrowdClip } from '../../../game/army.ts'
import { Crowd } from '../../../game/crowd.ts'
import type { ElementId } from '../../../game/elements.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import stride from '../../ai-soldier-realism-armies/register.ts'
import { bakedOf } from '../../ai-soldier-realism-armies/refit.ts'
import { Helms } from '../helms.ts'
import { dressOf } from '../rules.ts'

const W = 300, H = 300
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa0ac)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xfff0dc, 2.6)
scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.8))
const camera = new THREE.PerspectiveCamera(30, W / H, 0.05, 90)
new MotionStage({} as never)
const crowd = new Crowd(scene)
stride.mount!({ scene } as never)
const helms = new Helms()
scene.add(helms.group)

export interface Shot { el: ElementId; role?: TroopRole; clip?: CrowdClip; t?: number; turn?: number; near?: number; up?: number; look?: number; helm?: boolean; far?: boolean }
const lab = {
  load: async (els: ElementId[] = ['earth', 'water', 'fire', 'air']): Promise<boolean> => (await Promise.all(els.map((e) => crowd.prepare(e)))).every(Boolean),
  sheet(shots: Shot[], cols: number): string {
    const page = document.createElement('canvas')
    page.width = cols * W
    page.height = Math.ceil(shots.length / cols) * H
    const ink = page.getContext('2d')!
    shots.forEach(({ el, role = 'vanguard', clip = 'idle', t = 0, turn = 30, near = 1.7, up = 1.75, look = 1.62, helm = true, far = false }, i) => {
      const b = bakedOf(crowd, el)!
      const f = toFaction(el)
      helms.colours(dressOf('attacker', f, f), dressOf('defender', f, f))
      // (they look along +z: the camera goes round them)
      const a = (turn * Math.PI) / 180
      const at = [b.grips[(b.spans[clip].start * 3 + 2) * 16 + 12], b.grips[(b.spans[clip].start * 3 + 2) * 16 + 14]]
      camera.position.set(at[0] + Math.sin(a) * near, up, at[1] + Math.cos(a) * near)
      camera.lookAt(at[0], look, at[1])
      camera.updateMatrixWorld()
      sun.position.set(Math.sin(a + 0.7) * 5, 6, Math.cos(a + 0.7) * 5)
      crowd.farFrom = far ? 0 : 60
      crowd.begin(camera)
      helms.begin()
      crowd.add(el, 0, 0, 0, 0, 1, clip, t, 0, 0, 0, 0, 0.5, 0)
      const band = b.bands[far ? 1 : 0]
      if (helm) helms.note(b, band, 0, role, false)
      crowd.end()
      helms.end()
      renderer.render(scene, camera)
      ink.drawImage(renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H)
      ink.fillText(`${el} ${role} ${clip} ${t} ${turn}`, (i % cols) * W + 6, Math.floor(i / cols) * H + 12)
    })
    return page.toDataURL('image/jpeg', 0.9)
  },
  fit(el: ElementId) {
    const from = performance.now()
    const h = helms.headsOf(bakedOf(crowd, el)!)!
    const ms = performance.now() - from
    return { ms: +ms.toFixed(1), size: h.size.map((v) => +v.toFixed(3)), first: Array.from(h.at.slice(0, 12)).map((v) => +v.toFixed(3)) }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
