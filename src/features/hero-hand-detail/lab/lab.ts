// Dev-only: the hero's hands from close by, on the real fighters, in contact sheets. Not in the build; driven by sheet.cjs:
//   await lab.load('flame')
//   lab.sheet([{ faction: 'flame', state: 'cast', view: 'back', on: true }], cols)   a JPEG
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { toElement, type FactionId } from '../../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../../bases/hero/starter.ts'
import { buildBody, freshBody } from '../../../game/bending-body.ts'
import { lodsReady, makeCaptainState, type Captain, type CaptainState } from '../../../game/captain.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import type { FeatureContext } from '../../types.ts'
import { createHeroHands } from '../register.ts'

const S = 520
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(S, S, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa0ac)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4)
sun.position.set(2.5, 4, 3)
sun.castShadow = true
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 })
scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.7))
const camera = new THREE.PerspectiveCamera(22, 1, 0.05, 20)
const stage = new MotionStage({} as never)
const caps = new Map<FactionId, Captain>()
const plugin = createHeroHands()
const ctx = { mode: 'city', phase: 'menu', player: () => null } as unknown as FeatureContext

const LOOKS: Record<string, Partial<CaptainState>> = {
  rest: { calm: true }, walk: { speed: 1.6, calm: true }, run: { speed: 6 }, ready: { foeDist: 3 }, fist: { blocking: true }, cast: { charging: true },
}

interface Shot {
  faction: FactionId
  state: string
  /** the hand as its owner stands: its back, its palm, or the thumb's side; 'body' for all of them */
  view: 'back' | 'palm' | 'thumb' | 'body'
  side?: 'l' | 'r'
  on?: boolean
}
const lab = {
  plugin,
  async load(faction: FactionId): Promise<string> {
    const { fighter, element } = STARTER_OUTFITS[faction]
    const [s, made] = await buildBody(await (await fetch(`/models/forge/fighters/${fighter}.glb`)).arrayBuffer(), 'site')
    if (!made) return s.note
    const cap = freshBody(made, element ?? toElement(faction))
    const figure = new THREE.Group()
    figure.name = `base-hero-${faction}`
    figure.add(cap.root)
    scene.add(figure)
    caps.set(faction, cap)
    await lodsReady(cap.root)
    await stage.posed(cap)
    return 'ok'
  },
  draw(s: Shot): void {
    const cap = caps.get(s.faction)!
    for (const c of caps.values()) c.root.parent!.visible = c === cap
    const off = s.on === false ? null : plugin.mount!(ctx)
    const st = { ...makeCaptainState(), ...LOOKS[s.state] }
    for (let i = 0; i < 90; i++) cap.animator.update(1 / 60, st)
    cap.root.updateMatrixWorld(true)
    cap.lod.set(0)
    const at = new THREE.Vector3(0, 1.0, 0)
    const from = new THREE.Vector3(0.9, 1.3, 4)
    camera.up.set(0, 1, 0)
    if (s.view !== 'body') {
      const rig = cap.animator.hands.find((h) => h.side === (s.side ?? 'l'))!
      const q = rig.hand.getWorldQuaternion(new THREE.Quaternion())
      const [palm, across, along] = [rig.palm, rig.across, rig.along].map((v) => v.clone().applyQuaternion(q))
      rig.hand.getWorldPosition(at).addScaledVector(along, 0.07)
      from.copy(at).addScaledVector(s.view === 'thumb' ? across : palm, s.view === 'back' ? -0.62 : 0.62).addScaledVector(along, -0.08)
      if (s.view !== 'thumb') from.addScaledVector(across, 0.16)
      camera.up.copy(along).negate()
    }
    camera.position.copy(from)
    camera.lookAt(at)
    renderer.render(scene, camera)
    off?.()
  },
  sheet(shots: Shot[], cols = 4): string {
    const out = document.createElement('canvas')
    out.width = cols * S
    out.height = Math.ceil(shots.length / cols) * S
    const c = out.getContext('2d')!
    c.font = '16px sans-serif'
    c.fillStyle = '#fff'
    shots.forEach((s, i) => {
      lab.draw(s)
      const x = (i % cols) * S, y = Math.floor(i / cols) * S
      c.drawImage(renderer.domElement, x, y)
      c.fillText(`${s.faction} ${s.state} ${s.view}${s.on === false ? ' (before)' : ''}`, x + 8, y + 20)
    })
    return out.toDataURL('image/jpeg', 0.92)
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
