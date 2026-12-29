// Dev-only: the fighters' heads close up, without this feature and with it. Driven by `sheet.cjs` through window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildBody, freshBody, type DropBody } from '../../../game/bending-body.ts'
import { lodsReady, makeCaptainState } from '../../../game/captain.ts'
import type { ElementId } from '../../../game/elements.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import plugin from '../register.ts'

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
const made = new Map<string, DropBody>()
const VIEWS: Record<string, [angle: number, high: number, far: number]> = {
  front: [0, 1.74, 0.95], three: [35, 1.8, 0.95], side: [95, 1.76, 0.95], back: [180, 1.85, 1], top: [150, 2.3, 0.9], lips: [20, 1.6, 0.45], far: [30, 1.9, 3],
}
const lab = {
  /** One fighter's row of views, a JPEG; `on` with the feature. */
  async row(id: string, on: boolean, views: string[]): Promise<string> {
    if (!made.has(id)) {
      const [s, body] = await buildBody(await (await fetch(`/models/forge/fighters/${id}.glb`)).arrayBuffer(), 'site')
      if (!body) throw new Error(s.note)
      made.set(id, body)
    }
    const off = on ? plugin.mount?.({} as never) : undefined
    const cap = freshBody(made.get(id)!, (id.startsWith('stone') ? 'earth' : id.split('_')[0]) as ElementId)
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
    const out = document.createElement('canvas')
    out.width = W * views.length
    out.height = H
    const c = out.getContext('2d')!
    views.forEach((v, i) => {
      const [a, y, d] = VIEWS[v]
      camera.position.set(head.x + Math.sin((a * Math.PI) / 180) * d, y, head.z + Math.cos((a * Math.PI) / 180) * d)
      camera.lookAt(head.x, v === 'lips' ? head.y - 0.09 : head.y, head.z)
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, i * W, 0)
    })
    scene.remove(cap.root)
    if (off) off()
    return out.toDataURL('image/jpeg', 0.92)
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
