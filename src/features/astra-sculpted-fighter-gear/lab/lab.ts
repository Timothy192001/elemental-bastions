// Dev-only: the sculpted gear on every exported fighter, through the plugin itself (mounted here with a stand-in
// context), posed by the real animator. Driven by shots.cjs through window.lab:
//   await lab.load('fire', 'battlegear')     a body (robes / battlegear / samurai), dressed by the plugin
//   lab.sheet([{ body: 'fire', view: 'three', look: 'run', t: 0.2, gear: true }], cols)   a JPEG
//   lab.info()                               what the plugin says it put on
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { forgeBody, forgeWorn, loadForge } from '../../../game/motion-loader.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import { lodsReady, makeCaptainState, type Captain } from '../../../game/captain.ts'
import type { ElementId } from '../../../game/elements.ts'
import plugin from '../register.ts'

const W = 420, H = 620
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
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
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5e5a49, roughness: 1 }))
floor.receiveShadow = true
scene.add(floor)
const camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 60)
const stage = new MotionStage({} as never)
const caps = new Map<string, Captain>()
// (each body hangs from a holder that is carried forward while it runs, as the game moves a fighter's node)
const holders = new Map<Captain, THREE.Group>()
const ctx = {
  scene, camera, renderer, hud: document.body, phase: 'play', mode: 'duel', element: 'earth', paused: false,
  player: () => null, hook: () => { throw new Error('no hooks here') },
}
const off = plugin.mount?.(ctx as never)

const VIEWS: Record<string, [number, number, number, number]> = {
  front: [0, 0.98, 4.6, 1.3], back: [180, 0.98, 4.6, 1.4], side: [90, 0.98, 4.6, 1.2], three: [38, 0.98, 4.6, 1.4], rear: [142, 0.98, 4.6, 1.5],
  chest: [25, 1.3, 2.0, 1.45], arm: [70, 1.15, 1.9, 1.3], hind: [200, 1.1, 2.2, 1.35], legs: [30, 0.4, 1.8, 0.7], waist: [160, 1.0, 1.6, 1.1], left: [-90, 0.98, 4.6, 1.2],
}
interface Shot { body: string; view?: string; look?: string; t?: number; gear?: boolean }
const lab = {
  async load(id: string, outfit = 'robes'): Promise<string> {
    const file = outfit === 'robes' ? id : `${id}_${outfit}`
    await loadForge(false)
    const el = (id === 'stone' ? 'earth' : id) as ElementId
    let cap: Captain | null = null
    for (const name of outfit === 'robes' ? [id] : [`${id}_${outfit}`, `${id}-${outfit}`]) if (!cap && (await forgeWorn(name))) cap = forgeBody(name, el)
    if (!cap) return `${file}: not worn`
    const holder = new THREE.Group()
    holder.add(cap.root)
    scene.add(holder)
    holders.set(cap, holder)
    caps.set(file, cap)
    await lodsReady(cap.root)
    await stage.posed(cap)
    cap.animator.update(1 / 60, makeCaptainState())
    cap.lod.set(0)
    for (let i = 0; i < 4; i++) plugin.update?.(ctx as never, 1 / 60)
    await new Promise((r) => setTimeout(r, 300))
    holder.visible = false
    return 'ok'
  },
  put(s: Shot): Captain {
    const cap = caps.get(s.body)!
    for (const c of caps.values()) holders.get(c)!.visible = c === cap
    const holder = holders.get(cap)!
    const st = makeCaptainState()
    const v = s.look === 'run' ? 3.9 : s.look === 'sprint' ? 5.15 : 0
    if (v) Object.assign(st, { speed: v, sprinting: s.look === 'sprint' })
    if (s.look === 'guard') st.blocking = true
    if (s.look === 'tpose') cap.root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.pose())
    else {
      holder.position.set(0, 0, 0)
      // (a fresh start each time, so a strip's frames are the same run at different moments)
      cap.animator.motion?.reset()
      for (let t = 0; t < 1.6 + (s.t ?? 0); t += 1 / 60) {
        holder.position.z += v / 60
        if (v) cap.animator.motion?.wish(0, 1, s.look === 'sprint')
        cap.animator.update(1 / 60, st)
      }
      holder.position.set(0, 0, 0)
    }
    cap.root.updateMatrixWorld(true)
    cap.lod.set(0)
    plugin.armoury?.shown(s.gear !== false)
    return cap
  },
  sheet(shots: Shot[], cols = 4): string {
    const out = document.createElement('canvas')
    out.width = cols * W
    out.height = Math.ceil(shots.length / cols) * H
    const c = out.getContext('2d')!
    shots.forEach((s, i) => {
      lab.put(s)
      const [a, y, d, h] = VIEWS[s.view ?? 'three']
      camera.position.set(Math.sin((a * Math.PI) / 180) * d, h, Math.cos((a * Math.PI) / 180) * d)
      camera.lookAt(0, y, 0)
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H)
    })
    return out.toDataURL('image/jpeg', 0.9)
  },
  info: () => plugin.armoury?.info(),
  calls: () => renderer.info.render.calls,
  off,
}
;(window as unknown as { lab: typeof lab }).lab = lab
