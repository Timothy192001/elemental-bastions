// Dev-only: the bodies of Trial 2, stepped by hand on a plain floor with metre lines. Every move goes through the
// game's own controller and the game's own carrying of the body (`bending-fight.ts`), then through `bendPose` and the
// captain's animator, so what stands here is what a match shows. Not in the build. Driven from the console or
// tools/shots/body-lab.cjs through window.lab:
//   await lab.captain('earth')              a Trial captain (also 'water', 'fire', 'air'); lab.captain('earth', false): the plain one
//   await lab.v68()                         the real character, from public/models/V68.glb or this device's copy
//   lab.sheet([{ body: 'earth', move: 'splitstone', frames: [6, 12, 20] }])   a contact sheet as a JPEG data URL
//   lab.gauge('earth', 'splitstone')        planted feet: how far they slide, sink and hover; where the hands are
//   lab.plans('earth')                      which clip each move plays on a body
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { press } from '../../src/game/bending.ts'
import { bendPose, bodyPart, dropV68, forgetV68, loadBendPack, loadV68, v68Body, v68Book, v68Status } from '../../src/game/bending-body.ts'
import { carryFighter, newBendFighter, newCarry, resetBendFighter, stepFighter, type BendFighter } from '../../src/game/bending-fight.ts'
import type { BendPart } from '../../src/game/bending-look.ts'
import { BEND_MOVES, type BendMoveId } from '../../src/game/bending-moves.ts'
import { newBendWorld } from '../../src/game/bending-world.ts'
import { loadCaptain, makeCaptainState, useTrialLook, type Captain } from '../../src/game/captain.ts'
import type { ElementId } from '../../src/game/elements.ts'
import { disposeFigure, makeFigure, wearCaptain } from '../../src/game/samurai.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9db4c8)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xfff0dc, 2.1)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
const sc = sun.shadow.camera
sc.left = sc.bottom = -2.6
sc.right = sc.top = 2.6
sc.near = 0.5
sc.far = 14
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.55))
{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5e5a49, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 40 }))
  floor.receiveShadow = true
  scene.add(floor)
  const grid = new THREE.GridHelper(20, 80, 0x2c2a20, 0x46432f) // a line every quarter of a metre
  grid.position.y = 0.001
  scene.add(grid)
}
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60)
const dots = (['handL', 'handR', 'footL', 'footR', 'head', 'chest'] as BendPart[]).map((part) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: /L$/.test(part) ? 0x18d0ff : /R$/.test(part) ? 0xff5a18 : 0xfff04a, depthTest: false }))
  m.renderOrder = 9
  m.visible = false
  scene.add(m)
  return { part, m }
})

interface Doll {
  cap: Captain
  root: THREE.Group
  f: BendFighter
  state: ReturnType<typeof makeCaptainState>
}
const dolls = new Map<string, Doll>()
const DT = 1 / 60
const world = newBendWorld(3)
const carry = newCarry()
const errors: string[] = []
addEventListener('error', (e) => errors.push(String(e.message)))
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))

function put(key: string, cap: Captain, book = undefined as Parameters<typeof newBendFighter>[2]): Doll {
  const was = dolls.get(key)
  if (was) scene.remove(was.root)
  const root = new THREE.Group()
  root.add(cap.root)
  scene.add(root)
  const d: Doll = { cap, root, f: newBendFighter(1, 0, book), state: makeCaptainState() }
  dolls.set(key, d)
  root.visible = false
  home(d)
  return d
}

/** Back to the start of the floor, on guard, nothing under way. */
function home(d: Doll): void {
  resetBendFighter(d.f)
  Object.assign(d.f.body, { x: 0, z: 0, y: 0, yaw: 0 })
  world.things.length = 0
  step(d, 0.8)
}

let wish: [number, number] = [0, 0]
function tick(d: Doll): void {
  const f = d.f
  const ctx = { grounded: true, stun: 0, live: true }
  stepFighter(world, f, DT, ctx, 0, [f.body])
  world.fx.length = world.hits.length = 0
  carryFighter(world, f, DT, 0, 0, null, carry)
  const vx = carry.free ? wish[0] : carry.vx
  const vz = carry.free ? wish[1] : carry.vz
  f.body.x += vx * DT
  f.body.z += vz * DT
  f.body.y = Math.max(0, carry.y)
  d.root.position.set(f.body.x, f.body.y, f.body.z)
  d.root.rotation.y = f.body.yaw + f.spin
  d.state.baseY = 0
  // (as in the game: the animator hears of the fighter's own steps only, not of the speed a move carries them with)
  d.state.speed = carry.free ? Math.hypot(vx, vz) : 0
  d.state.grounded = f.body.y < 0.02
  d.state.bend = bendPose(f.state, d.cap)
  // (held fast in ice, the body stays as it was)
  if (f.state.frozen <= 0 || f.state.id === 'break-free') d.cap.animator.update(DT, d.state)
  d.state.jumped = d.state.landed = false
}
function step(d: Doll, seconds: number): void {
  for (let t = 0; t < seconds - 1e-6; t += DT) tick(d)
}
/** Press a move from the guard. `left`: a dodge to the fighter's left. */
function play(d: Doll, move: BendMoveId, left = false): void {
  for (const id in d.f.state.cd) d.f.state.cd[id as BendMoveId] = 0
  d.f.state.stamina = 100
  if (move === 'break-free') d.f.state.frozen = 3
  if (move === 'break-free') step(d, 0.5)
  press(d.f.state, move, move === 'dodge' ? (left ? 1 : -1) : 0, 0)
}
/** Run until the move under way shows this frame (or has ended). */
function runTo(d: Doll, frame: number): void {
  for (let i = 0; i < 400; i++) {
    tick(d)
    if (!d.f.state.id || d.f.state.frame >= frame - 1e-6) return
  }
}

type View = 'front' | 'left' | 'right' | 'back' | 'top'
const VIEWS: Record<View, [number, number]> = { front: [0.62, 0.28], left: [Math.PI / 2, 0.12], right: [-Math.PI / 2, 0.12], back: [Math.PI - 0.5, 0.3], top: [0.3, 1.3] }
function shoot(d: Doll, view: View, w: number, h: number, showDots: boolean, dist = 4.7): void {
  for (const o of dolls.values()) o.root.visible = o === d
  const [a, up] = VIEWS[view]
  const at = d.root.position
  const mid = 0.95 + d.f.body.y
  camera.aspect = w / h
  camera.position.set(at.x + Math.sin(a) * Math.cos(up) * dist, mid + Math.sin(up) * dist, at.z + Math.cos(a) * Math.cos(up) * dist)
  camera.lookAt(at.x, mid, at.z)
  camera.updateProjectionMatrix()
  sun.position.set(at.x + 2.6, 6, at.z + 3.4)
  sun.target.position.set(at.x, 0.8, at.z)
  scene.updateMatrixWorld()
  for (const { part, m } of dots) m.visible = showDots && bodyPart(d.cap, part, m.position)
  renderer.render(scene, camera)
}

export interface Row {
  body: string
  move: BendMoveId | null
  /** frames of the move (its marks if left out); past the last one, `+0.2` seconds after its end */
  frames?: (number | string)[]
  view?: View
  left?: boolean
  title?: string
}

const part = new THREE.Vector3()
const JOINTS = ['pelvis', 'spine_03', 'Head', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'calf_l', 'foot_l', 'calf_r', 'foot_r']

const lab = {
  errors,
  dolls,
  scene,
  renderer,
  /** The clip pack the captains share (the plans it gives). */
  pack: () => loadBendPack(),
  async captain(el: ElementId, trial = true, key: string = el) {
    useTrialLook(trial)
    const book = await loadBendPack()
    const cap = await loadCaptain(el)
    if (!cap) throw new Error('no captain')
    put(key, cap, book)
    return cap.clips.length
  },
  /** Look for the character as the game does and put a body of it here; its status either way. */
  async v68(key = 'v68') {
    const s = await loadV68()
    const cap = v68Body()
    if (cap) put(key, cap, v68Book() ?? undefined)
    return s
  },
  status: v68Status,
  drop: dropV68,
  forget: forgetV68,
  body: v68Body,
  /** Which clip each move plays on a body, and whether it is really there. */
  plans(key: string) {
    const d = dolls.get(key)!
    const has = new Set(d.cap.clips.map((c) => c.name))
    return Object.entries(d.f.state.book).map(([id, p]) => `${id}: ${p.clip}${has.has(p.clip) ? '' : ' (NOT THERE)'}${p.mirror ? ` / ${p.mirror}${has.has(p.mirror) ? '' : ' (NOT THERE)'}` : ''}`)
  },
  /** A sheet: one line of pictures for each row, labelled, as a JPEG data URL. */
  sheet(rows: Row[], o: { w?: number; h?: number; dots?: boolean; quality?: number; dist?: number } = {}) {
    const w = o.w ?? 300, h = o.h ?? 360, bar = 20
    const lists = rows.map((r) => r.frames ?? (r.move ? [...new Set(dolls.get(r.body)!.f.state.book[r.move].marks.map((m) => m[1]))] : [1]))
    const cols = Math.max(...lists.map((l) => l.length))
    const cv = document.createElement('canvas')
    cv.width = w * cols
    cv.height = (h + bar) * rows.length
    const g = cv.getContext('2d')!
    g.fillStyle = '#1b1915'
    g.fillRect(0, 0, cv.width, cv.height)
    g.font = 'bold 14px sans-serif'
    renderer.setSize(w, h, false)
    rows.forEach((r, y) => {
      const d = dolls.get(r.body)!
      home(d)
      const plan = r.move ? d.f.state.book[r.move] : null
      if (r.move) play(d, r.move, r.left)
      lists[y].forEach((at, x) => {
        let label = ''
        if (typeof at === 'number') {
          if (r.move) runTo(d, at)
          else step(d, at)
          const mark = plan?.marks.filter((m) => m[1] === at).map((m) => m[0]).join(' ') ?? ''
          label = r.move ? `f${at} ${mark}` : `${at}s`
        } else {
          if (d.f.state.id) runTo(d, 1e6)
          step(d, Number(at))
          label = `end +${at}`
        }
        shoot(d, r.view ?? 'front', w, h, o.dots ?? false, o.dist)
        g.drawImage(renderer.domElement, x * w, y * (h + bar) + bar)
        g.fillStyle = '#f0dcae'
        g.fillText(x === 0 ? `${r.title ?? `${r.body} ${r.move ?? 'guard'}${r.left ? ' left' : ''}`}: ${label}` : label, x * w + 6, y * (h + bar) + 15)
      })
    })
    return cv.toDataURL('image/jpeg', o.quality ?? 0.86)
  },
  /**
   * A move from guard to guard at 60 steps a second. For each foot: how far it slides while it is down (cm, the worst
   * stretch), how deep it sinks, how high the sole hovers while it is down. `hands`: where they are on each mark
   * (left, up, forward from the fighter's place on the ground, m). `jump`: the furthest any joint goes in one step
   * within the body (cm); `kick`: the biggest change of that pace from one step to the next (a pop shows here).
   */
  gauge(key: string, move: BendMoveId, left = false) {
    const d = dolls.get(key)!
    home(d)
    const feet = (['l', 'r'] as const).map((s) => ({
      foot: d.cap.root.getObjectByName(`foot_${s}`)!, ball: d.cap.root.getObjectByName(`ball_${s}`)!, rest: 0, from: new THREE.Vector3(), down: false, slide: 0, slideAt: 0, low: 9, high: 0,
    }))
    const y = new THREE.Vector3()
    for (const f of feet) f.rest = f.ball.getWorldPosition(y).y
    d.root.updateMatrixWorld(true)
    const last = JOINTS.map((n) => d.root.worldToLocal(d.cap.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())))
    const speed = last.map(() => new THREE.Vector3())
    const go = new THREE.Vector3()
    let jump = 0, jumpAt = '', kick = 0, kickAt = ''
    const hands: Record<string, number[]> = {}
    const plan = d.f.state.book[move]
    let next = 0
    let after = 0
    play(d, move, left)
    for (let i = 0; i < 400; i++) {
      tick(d)
      const s = d.f.state
      const frame = s.id ? s.frame : 99
      d.root.updateMatrixWorld(true)
      for (const f of feet) {
        const b = f.ball.getWorldPosition(y)
        const lift = b.y - f.rest
        f.low = Math.min(f.low, lift)
        const down = lift < 0.012
        if (down && !f.down) f.from.copy(b)
        if (down) {
          const far = Math.hypot(b.x - f.from.x, b.z - f.from.z)
          if (far > f.slide) { f.slide = far; f.slideAt = frame }
        }
        f.down = down
      }
      JOINTS.forEach((n, j) => {
        d.root.worldToLocal(d.cap.root.getObjectByName(n)!.getWorldPosition(y))
        const v = go.copy(y).sub(last[j]).length()
        if (v > jump) { jump = v; jumpAt = `${n}@${frame.toFixed(0)}` }
        const a = speed[j].distanceTo(go)
        if (a > kick && i > 0) { kick = a; kickAt = `${n}@${frame.toFixed(0)}` }
        speed[j].copy(go)
        last[j].copy(y)
      })
      while (next < plan.marks.length && s.id && plan.marks[next][1] <= s.frame) {
        const out: number[] = []
        for (const p of ['handL', 'handR'] as const) {
          bodyPart(d.cap, p, part)
          part.x -= d.f.body.x
          part.z -= d.f.body.z
          part.applyAxisAngle(new THREE.Vector3(0, 1, 0), -d.f.body.yaw)
          out.push(+part.x.toFixed(2), +part.y.toFixed(2), +part.z.toFixed(2))
        }
        hands[`${plan.marks[next][0]}@${plan.marks[next][1]}`] = out
        next++
      }
      // (on past its end, into the guard)
      if (!s.id && i > 30 && ++after > 24) break
    }
    return {
      slide: feet.map((f) => `${(f.slide * 100).toFixed(1)}@${f.slideAt.toFixed(0)}`), low: feet.map((f) => +(f.low * 100).toFixed(1)),
      jump: `${(jump * 100).toFixed(1)} ${jumpAt}`, kick: `${(kick * 100).toFixed(1)} ${kickAt}`, hands,
    }
  },
  /** One figure of the game wears a fresh body and is thrown away, as at the end of a match. */
  wearAndThrow() {
    const cap = v68Body()
    if (!cap) return false
    const fig = makeFigure('earth', true)
    scene.add(fig.root)
    wearCaptain(fig, cap)
    renderer.setSize(64, 64, false)
    renderer.render(scene, camera)
    disposeFigure(fig)
    return true
  },
  wish(x: number, z: number) {
    wish = [x, z]
  },
  step: (key: string, s: number) => step(dolls.get(key)!, s),
  play: (key: string, move: BendMoveId, left = false) => play(dolls.get(key)!, move, left),
  names: () => Object.fromEntries(Object.values(BEND_MOVES).map((m) => [m.id, m.name])),
}
declare global {
  interface Window {
    lab: typeof lab
    ready: boolean
  }
}
window.lab = lab
window.ready = true
