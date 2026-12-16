// Dev-only close-up viewer for captain hands (MASTER_PLAN step 1.1). Not part of the game build.
// Open http://127.0.0.1:47321/tools/hand-lab/ and drive it from the console / Playwright via window.lab.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { loadCaptain, makeCaptainState, useTrialLook, type Captain } from '../../src/game/captain.ts'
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
// The captain hangs from this group, like the game's figure: set holder.position.y for jumps.
const holder = new THREE.Group()
scene.add(holder)
const state = makeCaptainState()

// Ground for leg / foot checks: a plane tilted by `slope` (radians, rising toward +x), shown on demand.
let groundMesh: THREE.Mesh | null = null
let groundSlope = 0
const groundY = (x: number, _z: number) => Math.tan(groundSlope) * x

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
  /** Trial mode's people (Fogline faces in samurai armour); call before load. */
  trial(on: boolean) {
    useTrialLook(on)
  },
  async load(id: ElementId) {
    if (cap) holder.remove(cap.root)
    cap = await loadCaptain(id)
    if (!cap) throw new Error('no captain')
    holder.add(cap.root)
    lab.ready = true
  },
  state,
  holder,
  scene,
  renderer,
  camera,
  /** Animator time step used by `step`. */
  dt: 1 / 60,
  /** Drive the captain over the ground in `step` (on), turning at `turn` rad/s. */
  drive: { on: false, turn: 0 },
  /** The game's combo lunge: a push along the facing that fades like `f.kx` (3.2 a second); `lunge(m)` travels m. */
  glide: 0,
  lunge(m: number) {
    lab.glide = m * 3.2
  },
  /** Step the animator `seconds` in small steps with the given state changes. */
  step(seconds: number, patch: Partial<typeof state> = {}) {
    Object.assign(state, patch)
    const dt = lab.dt
    for (let t = 0; t < seconds; t += dt) {
      if (lab.drive.on) {
        // move like the game: the captain travels at its speed along its facing, turning at drive.turn rad/s
        const r = cap!.root
        r.rotation.y += lab.drive.turn * dt
        r.position.x += Math.sin(r.rotation.y) * state.speed * dt
        r.position.z += Math.cos(r.rotation.y) * state.speed * dt
      }
      if (lab.glide !== 0) {
        const r = cap!.root
        r.position.x += Math.sin(r.rotation.y) * lab.glide * dt
        r.position.z += Math.cos(r.rotation.y) * lab.glide * dt
        lab.glide *= Math.exp(-3.2 * dt)
        if (Math.abs(lab.glide) < 0.01) lab.glide = 0
      }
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
  /** Fixed camera: from a world point toward another. */
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
  },
  light,
  /** Force a level of detail (0 full, 1, 2) and report its triangles and draw calls. */
  lod(level: number) {
    cap!.lod.set(level)
    return { ...cap!.lod.stats(level), level }
  },
  /** Distances (m) where levels 1 and 2 start on a screen `heightPx` tall with a `fovDeg` camera. */
  lodDistances(heightPx = 390, fovDeg = 58) {
    const px = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360))
    const cells = (cap!.lod as unknown as { cells: number[] }).cells
    return cells.map((c) => +((c * px) / 1.5).toFixed(1))
  },
  /** Show a ground plane (slope in degrees, rising toward +x) and plant the feet on it. */
  ground(slopeDeg = 0, show = true) {
    groundSlope = (slopeDeg * Math.PI) / 180
    if (!groundMesh) {
      groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 6, 24, 24), new THREE.MeshStandardMaterial({ color: 0x7d7360, roughness: 0.95 }))
      groundMesh.receiveShadow = true
      const grid = new THREE.GridHelper(6, 30, 0x000000, 0x000000)
      ;(grid.material as THREE.Material).opacity = 0.18
      ;(grid.material as THREE.Material).transparent = true
      grid.rotation.x = Math.PI / 2
      grid.position.z = 0.002
      groundMesh.add(grid)
      scene.add(groundMesh)
    }
    groundMesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), groundSlope).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2))
    groundMesh.visible = show
    state.groundAt = show ? groundY : null
    state.baseY = 0
    cap?.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
  },
  /** Boot soles against the ground: per foot, lowest point (m above ground, - = sunk), how much of
   * the sole's underside sits within 1.5 cm of the ground (flatness), and the sole's tilt off the ground (deg). */
  soles() {
    const out: Record<string, { low: number; flat: number; tilt: number }> = {}
    const v = new THREE.Vector3()
    cap!.root.updateMatrixWorld(true)
    cap!.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh || !(m.material as THREE.Material).name.includes('leg_sole')) return
      const pts: Record<string, THREE.Vector3[]> = { l: [], r: [] }
      const fl = cap!.root.getObjectByName('foot_l')!.getWorldPosition(new THREE.Vector3())
      const fr = cap!.root.getObjectByName('foot_r')!.getWorldPosition(new THREE.Vector3())
      for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
        m.getVertexPosition(i, v)
        m.localToWorld(v)
        pts[v.distanceTo(fl) < v.distanceTo(fr) ? 'l' : 'r'].push(v.clone())
      }
      for (const side of ['l', 'r']) {
        const h = pts[side].map((p) => p.y - groundY(p.x, p.z))
        const low = Math.min(...h)
        // underside: the lowest third of the sole's points
        const sorted = [...h].sort((a, b) => a - b)
        const under = sorted.slice(0, Math.max(3, Math.floor(sorted.length / 3)))
        const flat = under.filter((x) => x - low < 0.015).length / under.length
        // tilt: plane fit of the underside heights vs. position (least squares on x, z)
        const U = pts[side].filter((_, i) => h[i] - low < 0.03)
        let sx = 0, sz = 0, sy = 0, sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0
        for (const p of U) { const y = p.y - groundY(p.x, p.z); sx += p.x; sz += p.z; sy += y; sxx += p.x * p.x; szz += p.z * p.z; sxz += p.x * p.z; sxy += p.x * y; szy += p.z * y }
        const n = U.length, mx = sx / n, mz = sz / n, my = sy / n
        const a11 = sxx / n - mx * mx, a22 = szz / n - mz * mz, a12 = sxz / n - mx * mz
        const b1 = sxy / n - mx * my, b2 = szy / n - mz * my
        const det = a11 * a22 - a12 * a12 || 1e-9
        const gx = (b1 * a22 - b2 * a12) / det, gz = (a11 * b2 - a12 * b1) / det
        out[side] = { low: +low.toFixed(3), flat: +flat.toFixed(2), tilt: +((Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI).toFixed(1) }
      }
    })
    return out
  },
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
  /** Show or hide the captain's meshes whose mesh or material name matches (detail checks). */
  hide(pattern: string, hidden = true) {
    const re = new RegExp(pattern)
    let n = 0
    cap!.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mat = m.material as THREE.Material
      if (re.test(m.name) || re.test(mat.name)) {
        m.visible = !hidden
        n++
      }
    })
    return n
  },
  /** Put the next frame at the bottom of a blink (eyelid checks). */
  blinkNow() {
    const f = (cap!.animator as unknown as { face: { blinkT: number; nextBlink: number } | null }).face
    if (f) f.blinkT = f.nextBlink + 0.06 - lab.dt
    return !!f
  },
  /** The captain's root (detail checks from the console). */
  root() {
    return cap!.root
  },
  /** A bone's face data and place (detail checks). */
  boneData(name: string) {
    const b = cap!.root.getObjectByName(name)
    if (!b) return null
    const f = { ...(b.userData.face ?? {}) } as Record<string, unknown>
    delete f.x; delete f.y; delete f.z
    return { ...f, pos: b.getWorldPosition(new THREE.Vector3()).toArray().map((n) => +n.toFixed(4)) }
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
