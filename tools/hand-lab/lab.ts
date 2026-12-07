// Dev-only close-up viewer for captain hands (MASTER_PLAN step 1.1). Not part of the game build.
// Open http://127.0.0.1:47321/tools/hand-lab/ and drive it from the console / Playwright via window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { loadCaptain, makeCaptainState, type Captain } from '../../src/game/captain.ts'
import type { ElementId } from '../../src/game/elements.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x30343a)
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
const sun = new THREE.DirectionalLight(0xffe2b8, 2.6)
sun.position.set(2, 3, 2)
sun.castShadow = true
scene.add(sun)
const hemi = new THREE.HemisphereLight(0xbcd2ff, 0x5a4630, 0.6)
scene.add(hemi)
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.01, 50)

let cap: Captain | null = null
const state = makeCaptainState()

function light(kind: 'day' | 'dusk'): void {
  if (kind === 'day') {
    sun.color.set(0xfff0dc); sun.intensity = 2.8; sun.position.set(2, 4, 2); hemi.intensity = 0.7
    scene.background = new THREE.Color(0x8fa9c4); scene.environmentIntensity = 1
  } else {
    sun.color.set(0xff9a50); sun.intensity = 2.0; sun.position.set(3, 0.6, 1); hemi.intensity = 0.25
    scene.background = new THREE.Color(0x3a2c38); scene.environmentIntensity = 0.45
  }
}

const lab = {
  ready: false,
  async load(id: ElementId) {
    if (cap) scene.remove(cap.root)
    cap = await loadCaptain(id)
    if (!cap) throw new Error('no captain')
    scene.add(cap.root)
    lab.ready = true
  },
  state,
  /** Step the animator `seconds` in small steps with the given state changes. */
  step(seconds: number, patch: Partial<typeof state> = {}) {
    Object.assign(state, patch)
    const dt = 1 / 60
    for (let t = 0; t < seconds; t += dt) {
      cap!.animator.update(dt, state)
      state.cast = ''
      state.dodged = false
      state.landed = false
    }
    cap!.root.updateMatrixWorld(true)
  },
  /** Aim the camera at a bone from a direction (front / side / back / palm). */
  look(bone: string, dir: [number, number, number], dist = 0.35) {
    const b = cap!.root.getObjectByName(bone)!
    const p = b.getWorldPosition(new THREE.Vector3())
    camera.position.copy(p).add(new THREE.Vector3(...dir).normalize().multiplyScalar(dist))
    camera.lookAt(p)
  },
  light,
  /** Camera on one hand in the hand's own frame: 'back', 'palm', 'thumb', 'pinky'. */
  handView(side: 'l' | 'r', view: 'back' | 'palm' | 'thumb' | 'pinky', dist = 0.3) {
    const h = cap!.animator.hands.find((x) => x.side === side)!
    const q = h.hand.getWorldQuaternion(new THREE.Quaternion())
    const P = h.palm.clone().applyQuaternion(q)
    const A = h.across.clone().applyQuaternion(q)
    const L = h.along.clone().applyQuaternion(q)
    const centre = h.hand.getWorldPosition(new THREE.Vector3()).addScaledVector(L, 0.07)
    const dir = view === 'back' ? P.clone().negate().addScaledVector(A, 0.35) : view === 'palm' ? P.clone().addScaledVector(A, 0.35)
      : view === 'thumb' ? A.clone().addScaledVector(P, 0.3) : A.clone().negate().addScaledVector(P, 0.3)
    dir.addScaledVector(L, 0.25).normalize()
    camera.position.copy(centre).addScaledVector(dir, dist)
    camera.up.copy(L)
    camera.lookAt(centre)
  },
  /** Freeze a hand shape (no animation): for pose checks. */
  shape(side: 'l' | 'r', shape: string) {
    const h = cap!.animator.hands.find((x) => x.side === side)!
    for (let i = 0; i < 80; i++) h.update(shape as never, 0.3)
    cap!.root.updateMatrixWorld(true)
  },
  render() {
    renderer.render(scene, camera)
  },
  bones() {
    const out: string[] = []
    cap!.root.traverse((o) => { if ((o as THREE.Bone).isBone) out.push(o.name) })
    return out
  },
  mats() {
    const out: unknown[] = []
    cap!.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      const mat = m.material as THREE.MeshPhysicalMaterial
      out.push({ mesh: m.name, mat: mat.name, type: mat.type, verts: m.geometry.getAttribute('position').count,
        map: !!mat.map, normal: !!mat.normalMap, sheen: mat.sheen, cc: mat.clearcoat, rough: mat.roughness })
    })
    return out
  },
  /** CPU time of 12 captains' animators (3 of each element) over `frames` frames, hands on vs off. */
  async bench(frames = 600) {
    const ids: ElementId[] = ['fire', 'water', 'earth', 'air']
    const caps: Captain[] = []
    for (let i = 0; i < 12; i++) caps.push((await loadCaptain(ids[i % 4]))!)
    const states = caps.map(() => makeCaptainState())
    const run = (withHands: boolean) => {
      const saved = caps.map((c) => c.animator.hands)
      if (!withHands) caps.forEach((c) => (c.animator.hands = []))
      const t0 = performance.now()
      for (let f = 0; f < frames; f++) {
        caps.forEach((c, i) => {
          const st = states[i]
          // a busy mix: running, a combo hit every so often, punches, blocking
          st.speed = (f + i * 13) % 120 < 60 ? 5 : 0
          st.comboStep = (f + i * 7) % 90 < 30 ? Math.floor(((f + i * 7) % 90) / 8) % 4 : -1
          st.blocking = (f + i * 5) % 200 > 170
          st.cast = (f + i * 11) % 150 === 0 ? 'Kata_Punch' : ''
          c.animator.update(1 / 60, st)
          c.root.updateMatrixWorld(true)
        })
      }
      const ms = (performance.now() - t0) / frames
      caps.forEach((c, i) => (c.animator.hands = saved[i]))
      return ms
    }
    run(true)
    run(false)
    const off = [run(false), run(false), run(false)].sort()[1]
    const on = [run(true), run(true), run(true)].sort()[1]
    return { msPerFrameHandsOff: +off.toFixed(3), msPerFrameHandsOn: +on.toFixed(3), loadMs: 0 }
  },
  scene, camera, THREE,
  get cap() { return cap },
}
;(window as unknown as { lab: typeof lab }).lab = lab
light('day')
