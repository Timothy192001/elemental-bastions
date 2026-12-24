// Dev-only: the 100-clip motion library on real bodies, moved by the game's own movement (move.ts) and stepped by hand,
// on a floor with a line every half metre. Not in the build. Driven from the console or tools/shots/motion-lab.cjs
// through window.lab:
//   await lab.body('earth')                    a Trial captain ('fire', 'water', 'air' too; 'old:earth' the plain ones)
//   await lab.body('v68')                      the drop-in character (public/models/V68.glb, or what the script serves)
//   await lab.body('robe_earth')               a fighter of the export ('robe_stone', 'robe_fire' ... too)
//   ... in another outfit: 'robe_stone_samurai', 'robe_air_battlegear'
//   lab.jolts('earth', 'flip.front')           how evenly each part turns in a driven run
//   lab.sheet([{ body: 'earth', script: 'stop' }])              a contact sheet (JPEG data URL) of a scripted run
//   lab.sheet([{ body: 'earth', clip: 'earth.wall', times: [0, 0.2, 0.4] }])   a role or a clip straight from the library
//   lab.gauge('earth', 'jog.f')                planted feet in a run: how far they slide and sink
//   lab.roles()                                which clip every role plays, and where it is from
// A script is a list of beats (`Beat` below) or the name of one of SCRIPTS. `drive: true` in a row sends the run through
// the captain's animator and motion-drive.ts, as a match does, instead of straight into the graph.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { loadCaptain, makeCaptainState, useTrialLook, type Captain } from '../../src/game/captain.ts'
import { runFacing } from '../../src/game/body-physics.ts'
import { loadBendPack } from '../../src/game/bending-body.ts'
import type { ElementId } from '../../src/game/elements.ts'
import { gameShelf, measureBody, missingBones, wearMotion, type LibraryShelf, type MotionBody } from '../../src/game/motion-body.ts'
import type { MotionDrive } from '../../src/game/motion-drive.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, forgeStatus, loadForge } from '../../src/game/motion-loader.ts'
import { samplePose } from '../../src/game/motion-clip.ts'
import { makePose } from '../../src/game/motion-pose.ts'
import { BONE } from '../../src/game/motion-rig.ts'
import { ROLES, isRole, type Bend, type RoleId } from '../../src/game/motion-roles.ts'
import type { MotionEvent, MotionInput, MotionLibrary, MotionPlace } from '../../src/game/motion-types.ts'
import { KIT } from '../../src/game/kit.ts'
import { poundSpeed } from '../../src/game/pound-pose.ts'
import { MOVE, makeMoveState, stepMove, type MoveIntent } from '../../src/game/move.ts'

const errors: string[] = []
addEventListener('error', (e) => errors.push(String(e.message)))
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.stack ?? e.reason)))

// ---- the stage ----

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bccb)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.55
const sun = new THREE.DirectionalLight(0xfff0dc, 2.2)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
const sc = sun.shadow.camera
sc.left = sc.bottom = -2.8
sc.right = sc.top = 2.8
sc.near = 0.5
sc.far = 16
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.6))
// a line every half metre, a strong one every metre: painted, so it shows from every side
const tile = document.createElement('canvas')
tile.width = tile.height = 256
{
  const g = tile.getContext('2d')!
  g.fillStyle = '#8b8570'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#6f6a57'
  g.fillRect(126, 0, 4, 256)
  g.fillRect(0, 126, 256, 4)
  g.fillStyle = '#3f3b2e'
  for (const at of [0, 252]) {
    g.fillRect(at, 0, 4, 256)
    g.fillRect(0, at, 256, 4)
  }
}
const lines = new THREE.CanvasTexture(tile)
lines.colorSpace = THREE.SRGBColorSpace
lines.wrapS = lines.wrapT = THREE.RepeatWrapping
lines.repeat.set(120, 120)
lines.anisotropy = 8
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: lines, roughness: 1 }))
floor.receiveShadow = true
scene.add(floor)
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 80)

// ---- bodies ----

interface Doll {
  key: string
  cap: Captain
  /** the figure: its place and heading, as in the game */
  root: THREE.Group
  body: MotionBody
  lib: MotionLibrary
  drive: MotionDrive
}
const dolls = new Map<string, Doll>()
let shelf: LibraryShelf | null = null
const DT = 1 / 60

async function makeDoll(key: string): Promise<Doll> {
  const has = dolls.get(key)
  if (has) return has
  await loadBendPack()
  let cap: Captain | null
  // a character of its own: v68, or one of the exported fighters (`robe_earth`, `robe_stone` ...: models/forge/fighters)
  const own = key.startsWith('v68') ? 'v68' : key.startsWith('robe_') ? key.slice(5).replace('_', '-') : null
  if (own) {
    await loadForge()
    await forgeReady(own)
    cap = forgeBody(own)
    if (!cap) throw new Error(`no ${own}: ${JSON.stringify(forgeStatus())}`)
  } else {
    const old = key.startsWith('old:')
    useTrialLook(!old)
    cap = await loadCaptain((old ? key.slice(4) : key) as ElementId)
    if (!cap) throw new Error(`no captain ${key}`)
  }
  if (!measureBody(cap.root)) throw new Error(`${key} lacks ${missingBones(cap.root).join(', ')}`)
  // the game's own clips for everyone, and what character-forge brought for this one
  shelf ??= await gameShelf()
  await loadForge()
  const id = own
  await forgeReady(id)
  const drive = wearMotion(cap, shelf!, { id, sources: forgeSources(id), manifest: forgeManifest(id) })!
  const root = new THREE.Group()
  root.add(cap.root)
  root.visible = false
  scene.add(root)
  const d: Doll = { key, cap, root, body: drive.body, lib: drive.body.lib, drive }
  dolls.set(key, d)
  return d
}

// ---- a scripted run ----

/** One stretch of a run. What a beat does not say goes on as before (but `do`, `jump` and `move` count once). */
export interface Beat {
  /** seconds */
  s: number
  /** where to go: [left, forward] of the way it faces, each -1..1 */
  go?: [number, number]
  /** the same in the world: [x, z] */
  to?: [number, number]
  /** m/s at a full push */
  pace?: number
  /** degrees to face (0 = +z, 90 = +x, its left), 'way': wherever it goes, or 'run': as the game turns a runner */
  face?: number | 'way' | 'run'
  /** how fast it turns, degrees a second */
  rate?: number
  sprint?: boolean
  guard?: boolean
  ready?: number
  bend?: Bend
  /** degrees to look, against the way it faces: [left, up] */
  look?: [number, number]
  /** a role or a clip's own name, from `at` seconds into it, at `speed` times its own pace */
  move?: string | null
  at?: number
  speed?: number
  legs?: number
  lift?: number
  /** seconds after which the move lets go (its own length) */
  hold?: number
  jump?: boolean
  /** the Ground Pound begins with the beat (drive runs only) */
  pound?: boolean
  /** things that happen as the beat starts */
  do?: MotionEvent | MotionEvent[]
  /** anything for the captain's state (drive runs only), e.g. { cast: 'Kata_Punch', castLead: 0.2 } or
   *  { bend: { clip: 'Bend_E02_StoneWall', t: 0 } } (its clock runs by itself; `null` ends it) */
  state?: Partial<ReturnType<typeof makeCaptainState>>
}
interface Script {
  beats: Beat[]
  times: number[]
  view?: string
}

const go = (l: number, f: number, name: string): [string, Script] => [name, { beats: [{ s: 1, ready: 1 }, { s: 1.5, go: [l, f] }], times: [1.1, 1.2, 1.35, 1.7, 1.8, 1.9, 2.0, 2.1] }]
const hit = (side: 'front' | 'back' | 'left' | 'right'): [string, Script] => [
  `hit.${side}`,
  { beats: [{ s: 1, ready: 1 }, { s: 1.4, do: { kind: 'hit', side, strength: 1 } }], times: [1.0, 1.05, 1.1, 1.18, 1.3, 1.5, 1.8] },
]
/** Runs by name (docs in the header). */
const SCRIPTS: Record<string, Script> = {
  stand: { beats: [{ s: 4, ready: 1 }], times: [0.5, 1.2, 1.9, 2.6, 3.3], view: 'three' },
  ease: { beats: [{ s: 4, ready: 0 }], times: [0.5, 1.2, 1.9, 2.6, 3.3], view: 'three' },
  ...Object.fromEntries([
    go(0, 1, 'run.f'), go(1, 1, 'run.fl'), go(1, 0, 'run.l'), go(1, -1, 'run.bl'), go(0, -1, 'run.b'), go(-1, -1, 'run.br'), go(-1, 0, 'run.r'), go(-1, 1, 'run.fr'),
    hit('front'), hit('back'), hit('left'), hit('right'),
  ]),
  walk: { beats: [{ s: 0.6 }, { s: 2.6, go: [0, 1], pace: 1.4 }], times: [0.8, 1.3, 1.5, 1.7, 1.9, 2.1, 2.3, 2.5] },
  sprint: { beats: [{ s: 0.6 }, { s: 2, go: [0, 1], pace: 6.9, sprint: true }], times: [0.7, 0.85, 1.0, 1.6, 1.7, 1.8, 1.9, 2.0] },
  stop: { beats: [{ s: 0.4 }, { s: 1.4, go: [0, 1] }, { s: 1.2, go: [0, 0] }], times: [1.7, 1.85, 1.95, 2.05, 2.15, 2.3, 2.5, 2.9] },
  pivot90: { beats: [{ s: 0.4 }, { s: 1.2, to: [0, 1], face: 'way' }, { s: 1.2, to: [1, 0], face: 'way' }], times: [1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.15, 2.4], view: 'three' },
  pivot180: { beats: [{ s: 0.4 }, { s: 1.2, to: [0, 1], face: 'way' }, { s: 1.4, to: [0, -1], face: 'way' }], times: [1.5, 1.6, 1.7, 1.8, 1.95, 2.1, 2.3, 2.6], view: 'left' },
  // the same as the game does it: a sprint into a right-angle bend, a sprint back the way it came, a drop onto the feet
  corner: { beats: [{ s: 0.4 }, { s: 1.3, to: [0, 1], face: 'run', pace: 6.9, sprint: true }, { s: 1.2, to: [1, 0], face: 'run' }], times: [1.65, 1.75, 1.8, 1.85, 1.9, 1.95, 2.05, 2.3], view: 'rear' },
  back: { beats: [{ s: 0.4 }, { s: 1.3, to: [0, 1], face: 'run', pace: 6.9, sprint: true }, { s: 1.4, to: [0.01, -1], face: 'run' }], times: [1.65, 1.75, 1.82, 1.9, 1.98, 2.06, 2.15, 2.35], view: 'left' },
  turn: { beats: [{ s: 0.8, ready: 1 }, { s: 1.4, face: 90, rate: 240 }], times: [0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 2.1], view: 'three' },
  'strafe.cast': { beats: [{ s: 0.6, ready: 1 }, { s: 0.6, go: [1, 0] }, { s: 1.2, move: 'fire.jab.r', legs: 1 }], times: [1.15, 1.25, 1.35, 1.45, 1.55, 1.7, 1.9, 2.1] },
  'back.cast': { beats: [{ s: 0.6, ready: 1 }, { s: 0.6, go: [0, -1] }, { s: 1.4, move: 'water.jet', legs: 1 }], times: [1.15, 1.3, 1.45, 1.6, 1.75, 1.9, 2.1, 2.4], view: 'left' },
  knockdown: { beats: [{ s: 0.8, ready: 1 }, { s: 3.2, do: { kind: 'knockdown', lie: 0.35 } }], times: [0.85, 1.0, 1.15, 1.35, 1.6, 1.9, 2.1, 2.3, 2.6, 3.2], view: 'left' },
  knockback: { beats: [{ s: 0.8, ready: 1 }, { s: 1.6, do: { kind: 'knockback' } }], times: [0.85, 0.95, 1.05, 1.2, 1.4, 1.7, 2.1], view: 'left' },
  jump: { beats: [{ s: 0.6 }, { s: 2, jump: true }], times: [0.62, 0.7, 0.8, 0.95, 1.1, 1.25, 1.35, 1.45, 1.6, 1.9], view: 'left' },
  'run.jump': { beats: [{ s: 0.6 }, { s: 0.9, go: [0, 1] }, { s: 1.6, jump: true }], times: [1.45, 1.55, 1.65, 1.8, 1.95, 2.1, 2.2, 2.3, 2.5], view: 'left' },
  // the third jump, each way (for `!drive`: the captain turns the body over); the flip begins at 1.4 s
  ...Object.fromEntries(([['front', 0, 1], ['back', 0, -1], ['left', 1, 0], ['right', -1, 0]] as const).map(([w, l, f]): [string, Script] => [
    `flip.${w}`,
    { beats: [{ s: 0.6 }, { s: 0.3, go: [l, f] }, { s: 0.3, jump: true }, { s: 0.2, jump: true }, { s: 1.6, jump: true }], times: [1.42, 1.47, 1.52, 1.57, 1.62, 1.68, 1.74, 1.8, 1.88, 1.96, 2.06, 2.12, 2.18, 2.24, 2.3, 2.4], view: f ? 'left' : 'front' },
  ])),
  // the Ground Pound out of the boost (for `!drive`); pressed at 1.45 s
  pound: { beats: [{ s: 0.6 }, { s: 0.3, jump: true }, { s: 0.55, jump: true }, { s: 2, pound: true }], times: [1.44, 1.5, 1.56, 1.62, 1.68, 1.72, 1.76, 1.8, 1.84, 1.88, 1.96, 2.1, 2.26, 2.4, 2.55, 2.75], view: 'left' },
  guard: { beats: [{ s: 0.6, ready: 1 }, { s: 0.7, guard: true }, { s: 0.7, do: { kind: 'blocked', side: 'front', strength: 1 } }, { s: 0.6, guard: false }], times: [0.6, 0.7, 0.85, 1.25, 1.35, 1.45, 1.7, 2.2] },
  dodge: { beats: [{ s: 0.6, ready: 1 }, { s: 1.4, do: { kind: 'evade', role: 'dodge.spin' } }], times: [0.62, 0.7, 0.8, 0.95, 1.1, 1.3, 1.6], view: 'three' },
  dash: { beats: [{ s: 0.6, ready: 1 }, { s: 1.2, do: { kind: 'evade', role: 'dash.f', seconds: 0.35 } }], times: [0.62, 0.7, 0.8, 0.95, 1.1, 1.3, 1.6], view: 'left' },
  die: { beats: [{ s: 0.6, ready: 1 }, { s: 2.4, do: { kind: 'die' } }], times: [0.65, 0.85, 1.05, 1.3, 1.6, 2.0, 2.8], view: 'left' },
}

// the Ground Pound's clock, as game.ts keeps it (-1: none)
let poundT = -1

interface Run {
  x: number
  z: number
  yaw: number
  mv: ReturnType<typeof makeMoveState>
  t: number
  beat: Beat
  move: { clip: string; t: number; pace: number; legs: number; lift: number; serial: number; end: number } | null
  serial: number
  want: [number, number]
}
const it: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
const input: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: 'earth', ready: 1, guard: false, lookYaw: 0, lookPitch: 0, move: null }
const place: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: () => 0 }
const state = makeCaptainState()

const bendOf = (d: Doll): Bend => d.cap.id as Bend

function newRun(d: Doll, first: Beat): Run {
  d.body.event({ kind: 'reset' })
  poundT = -1
  return { x: 0, z: 0, yaw: 0, mv: makeMoveState(), t: 0, serial: 0, want: [0, 0], move: null, beat: { ...first, s: 0, do: undefined, move: undefined, jump: false } }
}

/** One tick of a run: the game's movement, then the body. `first`: the beat has just begun. */
function tick(d: Doll, r: Run, b: Beat, first: boolean, driven: boolean): void {
  if (first) Object.assign(r.beat, b)
  const k = r.beat
  const pace = k.pace ?? 5.2
  const sin = Math.sin(r.yaw)
  const cos = Math.cos(r.yaw)
  let wx = 0
  let wz = 0
  if (k.to) [wx, wz] = k.to
  else if (k.go) {
    wx = k.go[0] * cos + k.go[1] * sin
    wz = -k.go[0] * sin + k.go[1] * cos
  }
  const l = Math.hypot(wx, wz)
  if (l > 1) {
    wx /= l
    wz /= l
  }
  it.wantX = wx * pace
  it.wantZ = wz * pace
  it.jump = first && !!b.jump
  it.faceX = sin
  it.faceZ = cos
  if (first && b.pound) poundT = 0
  if (poundT >= 0) {
    it.wantX = it.wantZ = r.mv.vx = r.mv.vz = 0
    poundT += DT
    r.mv.vy = poundSpeed(poundT, KIT.pound.dive)
  }
  stepMove(r.mv, it, DT)
  if (poundT >= 0 && r.mv.grounded) {
    poundT = -1
    r.mv.landKind = 'heavy'
  }
  r.x += r.mv.vx * DT
  r.z += r.mv.vz * DT
  const aim = k.face === 'run' ? (runFacing(r.mv.vx, r.mv.vz, it.wantX, it.wantZ) ?? r.yaw) : k.face === 'way' ? (l > 0.1 ? Math.atan2(wx, wz) : r.yaw) : k.face === undefined ? r.yaw : (k.face * Math.PI) / 180
  const turn = Math.atan2(Math.sin(aim - r.yaw), Math.cos(aim - r.yaw))
  const eased = k.face === 'run' ? turn * (1 - Math.exp(-11 * DT)) : turn
  const most = (((k.rate ?? 720) * Math.PI) / 180) * DT
  r.yaw += Math.max(-most, Math.min(most, eased))
  // the move on its own clock
  if (first && b.move !== undefined) {
    const c = b.move ? (isRole(b.move) ? d.lib.get(b.move as RoleId) : d.lib.named(b.move)) : null
    if (b.move && !c) errors.push(`no clip ${b.move}`)
    r.move = c ? { clip: b.move!, t: b.at ?? 0, pace: b.speed ?? 1, legs: b.legs ?? 0, lift: b.lift ?? 0, serial: ++r.serial, end: b.hold ?? c.clip.duration } : null
  } else if (r.move) {
    r.move.t += DT * r.move.pace
    if (r.move.t >= r.move.end) r.move = null
  }
  const vx = r.mv.vx * cos - r.mv.vz * sin
  const vz = r.mv.vx * sin + r.mv.vz * cos
  place.x = r.x
  place.y = r.mv.y
  place.z = r.z
  place.yaw = r.yaw
  d.root.position.set(r.x, r.mv.y, r.z)
  d.root.rotation.y = r.yaw
  const events: MotionEvent[] = first && b.do ? (Array.isArray(b.do) ? b.do : [b.do]) : []
  if (driven) {
    // as game.ts fills it (animateCaptain)
    state.speed = Math.hypot(r.mv.vx, r.mv.vz)
    state.grounded = r.mv.grounded
    state.vy = r.mv.vy
    state.jumped = r.mv.jumped
    state.doubleJumped = r.mv.doubleJumped
    state.flipped = r.mv.flipped
    state.flipDir = r.mv.flipDir
    state.landed = r.mv.landed
    state.pounding = poundT >= 0
    state.landImpact = r.mv.landImpact
    state.landKind = r.mv.landKind
    state.landFall = r.mv.landFall
    state.crouching = r.mv.crouchT >= 0
    state.blocking = !!k.guard
    state.foeDist = (k.ready ?? 1) > 0.5 ? 6 : Infinity
    state.lookYaw = ((k.look?.[0] ?? 0) * Math.PI) / 180
    state.groundAt = place.ground
    if (state.bend) state.bend.t += DT
    if (first && b.state) {
      Object.assign(state, b.state)
      if (b.state.bend) state.bend = { serial: r.t, legs: 0, lift: 0, ...b.state.bend }
    }
    if (state.comboStep >= 0) state.comboT += DT
    if (state.comboT > state.comboDur) state.comboStep = -1
    if (state.downT >= 0) state.downT += DT
    d.drive.wish(wx, wz, !!k.sprint)
    d.cap.animator.update(DT, state)
    state.cast = ''
    return
  }
  if (r.mv.jumped) events.push({ kind: 'jump' })
  if (r.mv.doubleJumped || r.mv.flipped) events.push({ kind: 'jump', again: true, flip: r.mv.flipped })
  if (r.mv.landed) events.push({ kind: 'land', fall: r.mv.landImpact * MOVE.hardLandSpeed, roll: r.mv.landKind === 'roll' })
  for (const e of events) d.body.event(e)
  input.vx = vx
  input.vz = vz
  input.wishX = wx * cos - wz * sin
  input.wishZ = wx * sin + wz * cos
  input.sprint = !!k.sprint
  input.grounded = r.mv.grounded
  input.y = r.mv.y
  input.vy = r.mv.vy
  input.bend = k.bend ?? bendOf(d)
  input.ready = k.ready ?? 1
  input.guard = !!k.guard
  input.lookYaw = ((k.look?.[0] ?? 0) * Math.PI) / 180
  input.lookPitch = ((k.look?.[1] ?? 0) * Math.PI) / 180
  input.move = r.move
  d.body.update(DT, input, place)
  d.body.writeFingers(1)
}

/** Play a script and call `each` after every tick. */
function play(d: Doll, beats: Beat[], each: (r: Run) => void, driven = false): void {
  d.drive.reset()
  const r = newRun(d, beats[0])
  Object.assign(state, makeCaptainState())
  for (const b of beats) {
    let first = true
    const until = r.t + b.s
    while (r.t < until - 1e-6) {
      tick(d, r, b, first, driven)
      first = false
      r.t += DT
      each(r)
    }
  }
}

/** Let the captain's own animator be driven, as in a match. */

// ---- pictures ----

const VIEW: Record<string, [number, number]> = { front: [0, 0.1], back: [Math.PI, 0.1], left: [Math.PI / 2, 0.08], right: [-Math.PI / 2, 0.08], three: [0.7, 0.16], rear: [2.6, 0.2], top: [0.01, 1.35] }
const DEFAULT: Record<string, string> = { 'run.f': 'left', 'run.b': 'left', 'hit.front': 'left', 'hit.back': 'left' }

/** Aim at a body standing at (x, z): the view is fixed in the world, so turns and travel show against the floor's lines. */
function aim(view: string, x: number, y: number, z: number, dist: number): void {
  const [a, up] = VIEW[view] ?? VIEW.front
  const h = 0.92 + y * 0.6
  camera.position.set(x + Math.sin(a) * Math.cos(up) * dist, h + Math.sin(up) * dist, z + Math.cos(a) * Math.cos(up) * dist)
  camera.lookAt(x, h, z)
  sun.position.set(x + 2.6, 6, z + 2.2)
  sun.target.position.set(x, 0, z)
}

interface Row {
  body: string
  script?: string | Beat[]
  clip?: string
  times?: number[]
  view?: string
  title?: string
  drive?: boolean
}
const sheetCanvas = document.createElement('canvas')

function cell(d: Doll, w: number, h: number, col: number, row: number, view: string, label: string, dist: number, at: { x: number; y: number; z: number }): void {
  for (const o of dolls.values()) o.root.visible = o === d
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  aim(view, at.x, at.y, at.z, dist)
  renderer.render(scene, camera)
  const g = sheetCanvas.getContext('2d')!
  g.drawImage(renderer.domElement, col * w, row * h, w, h)
  g.fillStyle = 'rgba(0,0,0,.6)'
  g.fillRect(col * w, row * h, w, 17)
  g.fillStyle = '#fff'
  g.font = '12px sans-serif'
  g.fillText(label, col * w + 4, row * h + 13)
}

/** How far a knee is bent, degrees. */
function kneeBend(d: Doll, side: 'l' | 'r'): number {
  const [a, b, c] = ['thigh', 'calf', 'foot'].map((n) => d.cap.root.getObjectByName(`${n}_${side}`)!.getWorldPosition(new THREE.Vector3()))
  return Math.round(THREE.MathUtils.radToDeg(c.sub(b).angleTo(b.sub(a))))
}

const lab = {
  errors,
  ready: false,
  scripts: SCRIPTS,
  dolls,
  THREE,
  /** Which of the real parts are in use, and what the body measures. */
  async body(key: string) {
    const d = await makeDoll(key)
    const { rest } = d.body
    return { leg: +rest.leg.toFixed(4), hip: +rest.hip.toFixed(4), ankle: +rest.ankle.toFixed(4), ball: +rest.ball.toFixed(4) }
  },
  roles(key = 'earth') {
    const { lib } = dolls.get(key)!
    return ROLES.map((r) => {
      const c = lib.get(r.id)
      return `${r.id.padEnd(26)} ${c.clip.name.padEnd(42)} ${c.from.padEnd(9)} ${c.clip.duration.toFixed(2)} s  strike ${c.strike.toFixed(2)}${lib.real(r.id) ? '  real' : ''}`
    })
  },
  /** Rows of frames as one JPEG. */
  sheet(rows: Row[], o: { w?: number; h?: number; dist?: number } = {}) {
    const w = o.w ?? 200
    const h = o.h ?? 260
    const dist = o.dist ?? 5.2
    const plan = rows.map((row) => {
      const named = typeof row.script === 'string' ? SCRIPTS[row.script] : null
      if (typeof row.script === 'string' && !named) throw new Error(`no script ${row.script}`)
      return { row, beats: named?.beats ?? (row.script as Beat[] | undefined), times: row.times ?? named?.times ?? [0, 0.1, 0.2, 0.3, 0.4, 0.5], view: row.view ?? named?.view ?? DEFAULT[String(row.script)] ?? 'front' }
    })
    const cols = Math.max(...plan.map((p) => p.times.length))
    renderer.setSize(w, h)
    sheetCanvas.width = cols * w
    sheetCanvas.height = plan.length * h
    const g = sheetCanvas.getContext('2d')!
    g.fillStyle = '#222'
    g.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height)
    const said: string[] = []
    plan.forEach(({ row, beats, times, view }, n) => {
      const d = dolls.get(row.body)
      if (!d) throw new Error(`load ${row.body} first`)
      const title = row.title ?? (typeof row.script === 'string' ? row.script : (row.clip ?? 'run'))
      if (row.clip) {
        const c = isRole(row.clip) ? d.lib.get(row.clip as RoleId) : d.lib.named(row.clip)
        if (!c) throw new Error(`no clip ${row.clip}`)
        const p = makePose()
        times.forEach((t, i) => {
          samplePose(p, c.clip, t)
          d.root.position.set(0, 0, 0)
          d.root.rotation.y = 0
          d.body.root.position.set(0, 0, 0)
          d.body.write(p)
          cell(d, w, h, i, n, view, `${title} ${t.toFixed(2)}/${c.clip.duration.toFixed(2)}`, dist, d.root.position)
        })
        return
      }
      let i = 0
      const states: string[] = []
      play(
        d,
        beats!,
        (r) => {
          const s = d.body.graph.state
          if (states[states.length - 1] !== s) states.push(s)
          while (i < times.length && r.t >= times[i] - 1e-6) {
            if (/^(flip|pound)/.test(title)) {
              // (in the air the camera goes along; the bend of each knee in degrees)
              const { x, y, z } = d.root.position
              cell(d, w, h, i, n, view, `${i === 0 ? `${title} ` : ''}${times[i].toFixed(2)}  knees ${kneeBend(d, 'l')} ${kneeBend(d, 'r')}`, dist, { x, y: y / 0.6, z })
            } else cell(d, w, h, i, n, view, `${i === 0 ? `${title} ` : ''}${times[i].toFixed(2)} ${s}`, dist, d.root.position)
            i++
          }
        },
        row.drive,
      )
      said.push(`${row.body} ${title}: ${states.join(' > ')}`)
    })
    return { url: sheetCanvas.toDataURL('image/jpeg', 0.86), said }
  },
  /** How evenly each part turns in a driven run: its quickest turn in one tick and the biggest change of that from one tick
   *  to the next (degrees), and when. A pop shows as a change as big as the turn itself. */
  jolts(key: string, script: string, from = 0, to = 99) {
    const d = dolls.get(key)!
    const names = ['pelvis', 'spine_03', 'Head', 'upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
    const bones = names.map((n) => d.cap.root.getObjectByName(n)!)
    const was = bones.map(() => new THREE.Quaternion())
    const turned = bones.map(() => new THREE.Vector3())
    const out: Record<string, { turn: number; change: number; at: number }> = {}
    let n = 0
    play(d, SCRIPTS[script].beats, (r) => {
      d.root.updateWorldMatrix(true, true)
      bones.forEach((b, i) => {
        const q = b.getWorldQuaternion(new THREE.Quaternion())
        const t = q.clone().multiply(was[i].invert())
        if (t.w < 0) t.set(-t.x, -t.y, -t.z, -t.w)
        const v = new THREE.Vector3(t.x, t.y, t.z).setLength((2 * Math.acos(Math.min(1, t.w)) * 180) / Math.PI)
        const o = (out[names[i]] ??= { turn: 0, change: 0, at: 0 })
        const change = v.distanceTo(turned[i])
        if (n > 1 && r.t >= from && r.t <= to) {
          o.turn = Math.max(o.turn, Math.round(v.length()))
          if (change > o.change) Object.assign(o, { change: Math.round(change), at: +r.t.toFixed(2) })
        }
        was[i].copy(q)
        turned[i].copy(v)
      })
      n++
    }, true)
    return out
  },
  /** The planted feet of a run: a foot counts as down while its ball is within 2.5 cm of where it rests; then it should not slide. */
  gauge(key: string, script: string | Beat[], driven = false) {
    const d = dolls.get(key)!
    const beats = typeof script === 'string' ? SCRIPTS[script].beats : script
    const { rest } = d.body
    const name = ['ball_l', 'ball_r']
    const bones = name.map((n) => d.cap.root.getObjectByName(n)!)
    const was = [new THREE.Vector3(), new THREE.Vector3()]
    const wasDown = [false, false]
    const v = new THREE.Vector3()
    let slid = 0
    let down = 0
    let worst = 0
    let worstAt = 0
    let sunk = 0
    let hover = 0
    let ticks = 0
    play(
      d,
      beats,
      (r) => {
        d.root.updateMatrixWorld(true)
        let low = Infinity
        bones.forEach((b, i) => {
          v.setFromMatrixPosition(b.matrixWorld)
          const h = v.y - r.mv.y - rest.ball
          low = Math.min(low, h)
          sunk = Math.min(sunk, h)
          const on = h < 0.025 && r.mv.grounded
          if (on && wasDown[i]) {
            const s = Math.hypot(v.x - was[i].x, v.z - was[i].z)
            slid += s
            down += DT
            if (s / DT > worst) {
              worst = s / DT
              worstAt = r.t
            }
          }
          wasDown[i] = on
          was[i].copy(v)
        })
        if (r.mv.grounded) {
          ticks++
          hover = Math.max(hover, low)
        }
      },
      driven,
    )
    return { slide: +(slid / Math.max(0.01, down)).toFixed(3), worst: +worst.toFixed(2), worstAt: +worstAt.toFixed(2), sunk: +sunk.toFixed(3), hover: +hover.toFixed(3), seconds: +(ticks * DT).toFixed(1) }
  },
  /** Milliseconds a body costs per tick (graph and bones), over a busy script. */
  cost(key: string, n = 40) {
    const d = dolls.get(key)!
    let ticks = 0
    const t0 = performance.now()
    for (let i = 0; i < n; i++) play(d, SCRIPTS['strafe.cast'].beats, () => ticks++)
    return { ms: +((performance.now() - t0) / ticks).toFixed(4), ticks }
  },
  hip: BONE.pelvis,
}
;(window as unknown as { lab: typeof lab }).lab = lab
lab.ready = true
