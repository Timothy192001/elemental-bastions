// Dev-only viewer for src/character: the stances and the secondary motion on the exported fighters, stepped at a fixed
// 60 frames a second (npm run dev, then /tools/stance-lab/; pictures: tools/shots/stance-lab.cjs).
//   await lab.load('fire', 'fire')                          an element and a character of the export (public/models/forge/fighters)
//   lab.stance('fire', 'intro', [0, .4, .8, 1.4], 'three')  one row of pictures (a canvas)
//   lab.run('air', [.1, .4], 'left')                        a run, a stop, a jump: what hangs loose
//   lab.feel('earth')                                       numbers: feet, elbows, wrists, how far things swing, ms a frame
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { CharacterFlair } from '../../src/character/flair.ts'
import type { FightClock, StanceKind } from '../../src/character/stances/index.ts'
import { makeCaptainState, type Captain } from '../../src/game/captain.ts'
import type { ElementId } from '../../src/game/elements.ts'
import { FxBus } from '../../src/game/fx.ts'
import { gameShelf, wearMotion, type LibraryShelf } from '../../src/game/motion-body.ts'
import { loadBendPack } from '../../src/game/bending-body.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, loadForge } from '../../src/game/motion-loader.ts'

const errors: string[] = []
addEventListener('error', (e) => errors.push(String(e.message)))
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.stack ?? e.reason)))

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x5d6b74)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xfff0dc, 2)
sun.position.set(3, 5, 4)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.6))
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x77705c, roughness: 1 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
const grid = new THREE.GridHelper(60, 120, 0x4a463a, 0x5f5a4b)
grid.position.y = 0.002
scene.add(floor, grid)
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
const glow = new FxBus(scene)
const haze = new FxBus(scene, { size: 260, blend: 'normal' })
const flair = new CharacterFlair(scene, { glow, haze })
const NO_FIGHT: FightClock = { count: 0, duel: null, over: null }
const DT = 1 / 60
const VIEWS: Record<string, [number, number, number]> = { front: [0, 0.3, 1], three: [0.75, 0.3, 0.8], left: [1, 0.15, 0.05], right: [-1, 0.15, 0.05], back: [-0.35, 0.35, -1] }

interface Doll {
  cap: Captain
  at: THREE.Group
  el: ElementId
}
const dolls = new Map<string, Doll>()
let shelf: LibraryShelf | null = null

/** One frame of a body carried at (vx, vz), `y` over the ground. */
function step(d: Doll, vx: number, vz: number, y: number, vy: number, clock: FightClock, over: 'win' | null = null): void {
  const s = makeCaptainState()
  s.speed = Math.hypot(vx, vz)
  s.grounded = y <= 0
  s.vy = vy
  d.at.position.x += vx * DT
  d.at.position.z += vz * DT
  d.at.position.y = y
  if (s.speed > 0.5) d.at.rotation.y = Math.atan2(vx, vz)
  d.at.updateMatrixWorld(true)
  d.cap.animator.update(DT, s)
  flair.body(d.cap, d.el, DT, s, d.at.rotation.y)
  flair.frame(DT, over ? { ...clock, over } : clock, d.cap, null, camera)
  glow.update(DT)
  haze.update(DT)
}

const sheet = document.createElement('canvas')
function shoot(d: Doll, w: number, h: number, i: number, view: string, dist: number): void {
  const [x, y, z] = VIEWS[view]
  const mid = new THREE.Vector3(d.at.position.x, 0.98, d.at.position.z)
  camera.position.copy(mid).add(new THREE.Vector3(x, y, z).setLength(dist))
  camera.lookAt(mid)
  camera.updateMatrixWorld()
  sun.position.copy(mid).add(new THREE.Vector3(3, 5, 4))
  sun.target.position.copy(mid)
  glow.syncScale(renderer, camera)
  haze.syncScale(renderer, camera)
  renderer.render(scene, camera)
  sheet.getContext('2d')!.drawImage(renderer.domElement, i * w, 0)
}
function open(d: Doll, w: number, h: number, n: number): void {
  for (const o of dolls.values()) o.at.visible = o === d
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h)
  sheet.width = w * n
  sheet.height = h
  d.at.position.set(0, 0, 0)
  d.at.rotation.y = 0
  glow.clear?.()
  haze.clear?.()
  for (let i = 0; i < 40; i++) step(d, 0, 0, 0, 0, NO_FIGHT)
}
const url = (): string => sheet.toDataURL('image/jpeg', 0.88)
const joint = (d: Doll, n: string): THREE.Vector3 => d.cap.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())

const lab = {
  errors,
  ready: false,
  scene,
  flair,
  dolls,
  async load(el: ElementId, id: string) {
    await loadForge(false)
    if (!(await forgeReady(id))) throw new Error(`no ${id}`)
    const cap = forgeBody(id, el)!
    if (!shelf) {
      await loadBendPack()
      shelf = (await gameShelf())!
    }
    wearMotion(cap, shelf, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
    const at = new THREE.Group()
    at.add(cap.root)
    scene.add(at)
    const d = { cap, at, el }
    dolls.set(id, d)
    step(d, 0, 0, 0, 0, NO_FIGHT)
    return (flair.info(cap) as { swings: { name: string }[] }).swings.map((s) => s.name)
  },
  stance(id: string, kind: StanceKind, times: number[], view = 'three', w = 300, h = 380, dist = 4.6) {
    const d = dolls.get(id)!
    open(d, w, h, times.length)
    let i = 0
    const said: string[] = []
    for (let f = 0; i < times.length && f < 600; f++) {
      const t = f * DT
      // (the count before the fight, or a match just won: the director finds the moment itself)
      const clock: FightClock = kind === 'intro' ? { count: Math.max(0, 1.5 + DT - t), duel: null, over: null } : { count: 0, duel: null, over: 'win' }
      step(d, 0, 0, 0, 0, clock)
      const m = flair.info(d.cap) as { t: number; phase: string; weight: number; drawn: object }
      if ((m.phase !== 'wait' && m.phase !== 'rest' && m.t >= times[i] - 1e-6) || (kind === 'intro' && t >= times[i] + 0.2)) {
        shoot(d, w, h, i++, view, dist)
        said.push(`${times[i - 1]} ${m.phase} ${m.weight.toFixed(2)} ${JSON.stringify(m.drawn)}`)
      }
    }
    step(d, 0, 0, 0, 0, NO_FIGHT)
    for (let k = 0; k < 40; k++) step(d, 0, 0, 0, 0, NO_FIGHT)
    return { url: url(), said }
  },
  /** Off at 0.2 s, stopping at 1.4, a jump at 2.2 (0.75 s of it). */
  run(id: string, times: number[], view = 'left', w = 300, h = 380, dist = 4.6) {
    const d = dolls.get(id)!
    open(d, w, h, times.length)
    let v = 0
    let i = 0
    const most: Record<string, [number, number, number]> = {}
    for (let f = 0; f < 260; f++) {
      const t = f * DT
      v += ((t > 0.2 && t < 1.4 ? 7 : 0) - v) * (1 - Math.exp(-10 * DT))
      const u = t - 2.2
      const y = u > 0 && u < 0.75 ? 5.6 * u - 7.47 * u * u : 0
      step(d, 0, v < 0.05 ? 0 : v, y, y > 0 ? 5.6 - 14.9 * u : 0, NO_FIGHT)
      for (const s of (flair.info(d.cap) as { swings: { name: string; out: number; side: number }[] }).swings) {
        const m = (most[s.name] ??= [0, 0, 0])
        m[0] = Math.min(m[0], s.out)
        m[1] = Math.max(m[1], s.out)
        m[2] = Math.max(m[2], Math.abs(s.side))
      }
      if (i < times.length && t >= times[i] - 1e-6) shoot(d, w, h, i++, view, dist)
    }
    return { url: url(), said: Object.entries(most).map(([n, m]) => `${n} ${m.map((x) => x.toFixed(3)).join(' ')}`) }
  },
  /** The held pose in numbers: soles over the ground (m), how far each elbow is bent (degrees, 0 = straight), the wrists. */
  feel(id: string, kind: StanceKind) {
    const d = dolls.get(id)!
    open(d, 64, 64, 1)
    let slid = 0
    let last: THREE.Vector3[] | null = null
    for (let f = 0; f < 86; f++) {
      step(d, 0, 0, 0, 0, kind === 'intro' ? { count: Math.max(0.001, 1.5 + DT - f * DT), duel: null, over: null } : { count: 0, duel: null, over: 'win' })
      const m = flair.info(d.cap) as { t: number; weight: number }
      if (m.weight < 1) continue
      d.at.updateMatrixWorld(true)
      const feet = [joint(d, 'ball_l'), joint(d, 'ball_r')]
      if (last) slid = Math.max(slid, ...feet.map((p, i) => p.distanceTo(last![i])))
      last = feet
    }
    const bend = (s: string): number => {
      const [a, b, c] = ['upperarm', 'lowerarm', 'hand'].map((n) => joint(d, `${n}_${s}`))
      return Math.round((b.clone().sub(a).angleTo(c.clone().sub(b)) * 180) / Math.PI)
    }
    const knee = (s: string): number => {
      const [a, b, c] = ['thigh', 'calf', 'foot'].map((n) => joint(d, `${n}_${s}`))
      return Math.round((b.clone().sub(a).angleTo(c.clone().sub(b)) * 180) / Math.PI)
    }
    const r = (v: THREE.Vector3): number[] => v.toArray().map((x) => +x.toFixed(3))
    const out = {
      balls: ['l', 'r'].map((s) => +joint(d, `ball_${s}`).y.toFixed(3)), rest: +d.cap.animator.motion!.body.rest.ball.toFixed(3), slid: +slid.toFixed(4),
      elbows: ['l', 'r'].map(bend), knees: ['l', 'r'].map(knee), hands: ['l', 'r'].map((s) => r(joint(d, `hand_${s}`))), elbowAt: ['l', 'r'].map((s) => r(joint(d, `lowerarm_${s}`))),
    }
    for (let k = 0; k < 40; k++) step(d, 0, 0, 0, 0, NO_FIGHT)
    return out
  },
  /** Milliseconds the secondary motion and the stances take for one body a frame (and one with a stance struck). */
  cost(id: string, n = 2000) {
    const d = dolls.get(id)!
    const s = makeCaptainState()
    const run = (clock: FightClock): number => {
      const t0 = performance.now()
      for (let i = 0; i < n; i++) {
        flair.body(d.cap, d.el, DT, s, 0)
        flair.frame(DT, clock, d.cap, null, camera)
      }
      return +((performance.now() - t0) / n).toFixed(4)
    }
    run(NO_FIGHT)
    const idle = run(NO_FIGHT)
    const struck = run({ count: 0, duel: null, over: 'win' })
    for (let k = 0; k < 40; k++) step(d, 0, 0, 0, 0, NO_FIGHT)
    return { idle, struck }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
lab.ready = true
