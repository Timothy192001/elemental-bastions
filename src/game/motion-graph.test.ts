import assert from 'node:assert/strict'
import { runFacing } from './body-physics.ts'
import { rootStep, samplePose, sampleRoot, toPoseClip } from './motion-clip.ts'
import { readMotion } from './motion-glb.ts'
import { makeGraph, type FullGraph } from './motion-graph.ts'
import { LEG_BONES } from './motion-legs.ts'
import { buildLibrary } from './motion-library.ts'
import { mergeManifests, parseManifest } from './motion-manifest.ts'
import { quatApart, quatInvMul, quatMul, quatMulInv, quatTurn, wrap } from './motion-math.ts'
import { chestTurn, copyPose, makeJoints, makePose, parentTurn, placeJoints, type Pose } from './motion-pose.ts'
import { BONE, BONES, FINGER_START } from './motion-rig.ts'
import type { RoleId } from './motion-roles.ts'
import type { MotionEvent, MotionInput, MotionLibrary, MotionPlace } from './motion-types.ts'
import { makeMoveState, stepMove, type MoveState } from './move.ts'

const DEG = 180 / Math.PI
interface Fs { readFileSync(p: URL | string): Uint8Array; readdirSync(p: string): string[]; existsSync(p: string): boolean }
const node = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs; memoryUsage(): { heapUsed: number }; argv: string[]; exit(code: number): never } }).process
const fs = node.getBuiltinModule('node:fs')
const open = (p: URL | string) => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const read = (name: string) => open(new URL(`../../public/models/rigged/${name}.glb`, import.meta.url))
const files = [read('captain_anims'), read('bending_anims')]
// a folder plays the same scenes with an export's own packs (<folder>/packs/*.glb and its animation-manifest.json)
const forge = node.argv[2]
if (forge && !fs.existsSync(`${forge}/packs`)) {
  console.log(`motion-graph: no packs in ${forge}`)
  node.exit(0)
}
const packs = forge ? fs.readdirSync(`${forge}/packs`).filter((n) => n.endsWith('.glb')).map((n) => open(`${forge}/packs/${n}`)) : []
const told = forge ? mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(`${forge}/animation-manifest.json`))))]) : null
const own = files.map((f) => ({ from: 'game' as const, rest: f.rest!, scale: f.scale, clips: f.clips }))
const brought = packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips }))
const lib = buildLibrary(files[0].rest!, [...brought, ...own], told)
const { rest } = lib

/** How hard each joint is thrown about by the clips themselves (rad/s2, as sixty pictures a second see it). */
class Jolts {
  readonly most = new Float32Array(FINGER_START)
  private readonly was = makePose()
  private readonly spin = new Float32Array(FINGER_START * 3)
  private n = 0
  private readonly q = new Float32Array(4)
  /** the joint that broke `bound` first, and how */
  broke = ''
  tick(p: Pose, dt: number, bound?: Float32Array, what = ''): void {
    const { q, was, spin } = this
    if (this.n > 0)
      for (let b = 1; b < FINGER_START; b++) {
        quatMulInv(q, 0, p.rot, b * 4, was.rot, b * 4)
        const l = Math.hypot(q[0], q[1], q[2])
        const k = l > 1e-7 ? ((2 * Math.atan2(l, Math.abs(q[3]))) / l) * (q[3] < 0 ? -1 : 1) / dt : 0
        const x = q[0] * k
        const y = q[1] * k
        const z = q[2] * k
        const a = Math.hypot(x - spin[b * 3], y - spin[b * 3 + 1], z - spin[b * 3 + 2]) / dt
        if (this.n > 1) {
          this.most[b] = Math.max(this.most[b], a)
          if (bound && a > bound[b] && !this.broke) this.broke = `${BONES[b]} jolts by ${a.toFixed(0)} rad/s2 (${bound[b].toFixed(0)} is the most) ${what}`
        }
        spin[b * 3] = x
        spin[b * 3 + 1] = y
        spin[b * 3 + 2] = z
      }
    copyPose(was, p)
    this.n++
  }
}
/** no joint may be thrown harder than twice what the hardest of the game's own clips does to it */
const bound = new Float32Array(FINGER_START)
{
  const p = makePose()
  for (const f of [files[0], ...packs]) for (const src of f.clips) {
    const c = toPoseClip(src, { rest: f.rest!, scale: f.scale })
    const j = new Jolts()
    for (let t = 0; t < c.duration; t += 1 / 60) j.tick(samplePose(p, c, t), 1 / 60)
    for (let b = 0; b < FINGER_START; b++) bound[b] = Math.max(bound[b], j.most[b] * 2)
  }
}

/** A fighter moved the way the game moves one: a wish, a speed reached and lost at so many m/s2, a facing turned at a rate. */
class Fighter {
  readonly g: FullGraph
  readonly dt: number
  x = 0
  z = 0
  yaw = 0
  vx = 0
  vz = 0
  t = 0
  readonly input: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: 'earth', ready: 1, guard: false, lookYaw: 0, lookPitch: 0, move: null }
  readonly place: MotionPlace
  readonly joints = makeJoints()
  readonly jolts = new Jolts()
  /** the furthest a standing foot slid over the ground, the deepest one sank, what happened in turn */
  slide = 0
  sink = 0
  worst = ''
  readonly states: string[] = []
  /** balls of the feet in the world, and heights over the ground */
  readonly balls = [[0, 0, 0], [0, 0, 0]]
  private readonly spot: (number[] | null)[] = [null, null]
  private shownClip: unknown = null
  private shownT = 0
  private serial = -1
  private fresh = true
  turn = 14
  each: ((f: Fighter) => void) | null = null

  constructor(hz: number, ground: (x: number, z: number) => number = () => 0, seed = 1, from: MotionLibrary = lib) {
    this.g = makeGraph(from, { seed })
    this.dt = 1 / hz
    this.place = { x: 0, y: ground(0, 0), z: 0, yaw: 0, ground }
  }

  /** `s` seconds on the way (x, z) (world, unit) at `speed`, facing `yaw`. */
  go(s: number, x = 0, z = 0, speed = 0, yaw = this.yaw): this {
    for (let n = Math.round(s / this.dt); n > 0; n--) this.tick(x, z, speed, yaw)
    return this
  }
  /** Something begins: what is shown may start again. */
  renew(): this {
    this.fresh = true
    return this
  }
  do(e: MotionEvent): this {
    this.renew().g.event(e)
    return this
  }
  set(o: Partial<MotionInput>): this {
    Object.assign(this.input, o)
    return this
  }
  /** A move on the game's clock for `s` seconds; a planted one goes where its clip goes. */
  cast(clip: RoleId, s: number, legs: number, x = 0, z = 0, speed = 0): this {
    const m = { clip, t: 0, serial: ++this.serial, legs, lift: 0 }
    const c = lib.get(clip).clip
    const by = new Float32Array(4)
    this.input.move = m
    this.fresh = true
    for (let n = Math.round(s / this.dt); n > 0; n--) {
      this.tick(x, z, speed, this.yaw)
      if (legs === 0) {
        rootStep(by, c, m.t, Math.min(c.duration, m.t + this.dt))
        this.x += by[0] * Math.cos(this.yaw) + by[2] * Math.sin(this.yaw)
        this.z += -by[0] * Math.sin(this.yaw) + by[2] * Math.cos(this.yaw)
        this.yaw += by[3]
      }
      m.t += this.dt
    }
    this.input.move = null
    this.fresh = true
    return this
  }
  jump(up: number, x = 0, z = 0, speed = 0): this {
    return this.do({ kind: 'jump' }).fly(up, x, z, speed)
  }
  /** Through the air and down again; `twice`: with a second jump near the top. */
  fly(up: number, x = 0, z = 0, speed = 0, twice = 0): this {
    const i = this.input
    i.vy = up
    i.grounded = false
    for (;;) {
      if (twice && i.vy < 1) {
        i.vy = twice
        twice = 0
        this.do({ kind: 'jump', again: true })
      }
      i.vy -= 20 * this.dt
      i.y += i.vy * this.dt
      if (i.y <= 0) break
      this.tick(x, z, speed, this.yaw)
    }
    this.do({ kind: 'land', fall: -i.vy })
    i.y = i.vy = 0
    i.grounded = true
    return this
  }

  tick(wx: number, wz: number, speed: number, yaw: number): void {
    const { dt, input: i, place, g } = this
    const dx = wx * speed - this.vx
    const dz = wz * speed - this.vz
    const d = Math.hypot(dx, dz)
    const now = Math.hypot(this.vx, this.vz)
    const back = this.vx * wx + this.vz * wz < 0 || speed < now
    const k = d > 1e-6 ? Math.min(1, ((speed < 0.05 ? 28 : back ? 44 : 30) * dt) / d) : 1
    this.vx += dx * k
    this.vz += dz * k
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.yaw += Math.max(-this.turn * dt, Math.min(this.turn * dt, wrap(yaw - this.yaw)))
    const c = Math.cos(this.yaw)
    const s = Math.sin(this.yaw)
    i.vx = this.vx * c - this.vz * s
    i.vz = this.vx * s + this.vz * c
    i.wishX = speed > 0 ? wx * c - wz * s : 0
    i.wishZ = speed > 0 ? wx * s + wz * c : 0
    place.x = this.x
    place.z = this.z
    place.yaw = this.yaw
    place.y = place.ground(this.x, this.z) + i.y
    g.update(dt, i, place)
    this.t += dt
    this.look(c, s)
    this.each?.(this)
  }

  private look(c: number, s: number): void {
    const { g, joints, place, spot } = this
    const p = g.pose
    for (let k = 0; k < p.rot.length; k++) if (!Number.isFinite(p.rot[k])) assert.ok(false, `${BONES[k >> 2]} is not a number at ${this.t} s (${g.state})`)
    assert.ok(Number.isFinite(p.hips[0] + p.hips[1] + p.hips[2] + g.lift + g.step[0] + g.step[1] + g.step[2] + g.step[3]))
    const at = `at ${this.t.toFixed(2)} s in ${g.state}`
    this.jolts.tick(p, this.dt, bound, at)
    if (this.states[this.states.length - 1] !== g.state) this.states.push(g.state)
    placeJoints(joints, p, rest, FINGER_START)
    // a move played standing has its clip's own footwork: that is checked against the clip
    // (and so have a dodge and a body reeling back)
    const planted = g.state.startsWith('evade:') || g.state === 'knockback' || (g.state.startsWith('move:') && ((this.input.move?.legs ?? 1) < 1 || Math.hypot(this.vx, this.vz) < 1.3))
    for (let i = 0; i < 2; i++) {
      const b = LEG_BONES[i].ball * 3
      const X = joints.pos[b] * c + joints.pos[b + 2] * s + this.x
      const Z = -joints.pos[b] * s + joints.pos[b + 2] * c + this.z
      const y = joints.pos[b + 1] - rest.ball + place.y - place.ground(X, Z)
      this.balls[i] = [X, y, Z]
      if (-y > this.sink) this.sink = -y
      if (g.legs.stands(i as 0 | 1) && y < 0.03 && !planted) {
        const from = (spot[i] ??= [X, Z])
        const far = Math.hypot(X - from[0], Z - from[1])
        if (far > this.slide) {
          this.slide = far
          this.worst = `the ${i ? 'right' : 'left'} foot ${at}`
        }
      } else spot[i] = null
    }
    // what the effects follow never runs backward
    const { clip, t } = g.shown
    assert.ok(clip && t >= 0 && t <= clip.clip.duration + 1e-6, `shown ${t} of ${clip?.clip.duration} ${at}`)
    // (a guard that came as one raise-and-lower is held in the middle of its clip and comes up again after a blow)
    if (clip === this.shownClip && !this.fresh && t < this.shownT - 1e-4 && !(clip!.hold && g.state.startsWith('guard'))) assert.ok(clip!.clip.loop && this.shownT - t > clip!.clip.duration * 0.4, `shown jumps back from ${this.shownT} to ${t} ${at}`)
    this.shownClip = clip
    this.shownT = t
    this.fresh = false
  }
}

// ---- whatever the game asks for: every joint a number, none thrown harder than twice what the clips do, standing feet
// ---- stay where they are and nobody wades through the floor
const RUN = 5.2
const SPRINT = 6.9
const scenes: Record<string, (f: Fighter) => void> = {
  'run, strafe, back, stop': (f) => f.go(0.6).go(1.2, 0, 1, RUN).go(1.2, 1, 0, RUN).go(1, 0, -1, RUN).go(1, -1, 0, RUN).go(1.2),
  'round the compass': (f) => {
    for (let a = 0; a < 8; a++) f.go(0.7, Math.sin((a * Math.PI) / 4), Math.cos((a * Math.PI) / 4), RUN)
    f.go(0.6)
  },
  'a slow walk': (f) => f.go(0.4).go(1.2, 0, 1, 1.4).go(1.2, 1, 0, 1.4).go(1, 0, -1, 1.4).go(0.8),
  'every speed': (f) => {
    f.go(0.3)
    for (let v = 0.5; v < SPRINT; v += 0.1) f.set({ sprint: v > 6 }).go(0.05, 0, 1, v)
    f.go(0.6)
  },
  'a sprint and back again': (f) => {
    f.turn = 12
    f.set({ sprint: true }).go(0.3).go(1.2, 0, 1, SPRINT).go(1.2, 0, -1, SPRINT, Math.PI).go(0.7)
  },
  'corners at a sprint': (f) => {
    f.turn = 12
    f.set({ sprint: true }).go(0.3).go(1, 0, 1, SPRINT).go(1, 1, 0, SPRINT, Math.PI / 2).go(1, 0, 1, SPRINT, 0)
  },
  'round a foe': (f) => {
    f.go(0.3)
    for (let n = Math.round(3 / f.dt); n > 0; n--) f.tick(Math.cos(f.yaw), -Math.sin(f.yaw), RUN, Math.atan2(-f.x, 5 - f.z))
    f.go(0.5)
  },
  'a turn on the spot': (f) => {
    f.turn = 6
    f.go(0.8).go(1.2, 0, 0, 0, Math.PI / 2).go(1.2, 0, 0, 0, -Math.PI / 2)
    f.turn = 1.2
    f.go(1.2, 0, 0, 0, 0.4)
  },
  'a planted cast': (f) => f.go(0.5).cast('earth.wall', 0.9, 0).go(0.7),
  'a planted cast out of a run': (f) => f.go(0.3).go(0.8, 0, 1, RUN).cast('fire.ball', 0.8, 0).go(0.8, 0, 1, RUN),
  'a cast on the run': (f) => f.go(0.3).go(0.6, 1, 0, RUN).cast('fire.arc.r', 0.7, 1, 1, 0, RUN).go(0.6, 1, 0, RUN),
  'a cast walked out of': (f) => {
    f.go(0.4)
    const m = { clip: 'fire.arc.r', t: 0, serial: 77, legs: 1, lift: 0 }
    f.renew().set({ move: m })
    for (let k = Math.round(0.8 / f.dt); k > 0; k--) {
      const off = m.t > 0.3
      f.tick(off ? 1 : 0, 0, off ? RUN : 0, 0)
      m.t += f.dt
    }
    f.renew().set({ move: null }).go(0.6)
  },
  'cast into cast into cast': (f) => f.go(0.4).cast('earth.wall', 0.5, 0).cast('earth.gauntlets', 0.4, 0).cast('stone.spikes', 0.7, 0).go(0.7),
  'a blow in the run': (f) => f.go(0.8, 0, 1, RUN).do({ kind: 'hit', side: 'left', strength: 0.3 }).go(0.6, 0, 1, RUN).do({ kind: 'hit', side: 'front', strength: 0.9 }).go(0.8, 0, 1, RUN),
  'blows standing': (f) => f.go(0.5).do({ kind: 'hit', side: 'right', strength: 0.3 }).go(0.6).do({ kind: 'hit', side: 'front', strength: 0.9 }).go(0.25).do({ kind: 'hit', side: 'left', strength: 0.9 }).go(0.8),
  'a guard': (f) => {
    f.go(0.4).set({ guard: true }).go(0.4).do({ kind: 'blocked', side: 'front', strength: 0.8 }).go(0.5).go(0.6, -1, 0, 2.6)
    f.do({ kind: 'blocked', side: 'left', strength: 0.5 }).go(0.5, -1, 0, 2.6).set({ guard: false }).go(0.6)
  },
  'knocked down': (f) => f.go(0.4, 0, 1, RUN).do({ kind: 'knockdown', lie: 0.5 }).go(4),
  'thrown into the air': (f) => f.go(0.4).do({ kind: 'knockback', seconds: 0.5 }).do({ kind: 'flung' }).fly(6.4).go(1.6),
  'a running jump': (f) => f.go(0.5, 0, 1, RUN).jump(7.2, 0, 1, RUN).go(0.7, 0, 1, RUN),
  'a standing jump': (f) => f.go(0.4).jump(7.2).go(0.8),
  'a jump on top of a jump, earth and water': (f) => f.go(0.4).do({ kind: 'jump' }).fly(7.2, 0, 0, 0, 7).go(0.8).set({ bend: 'water' }).go(0.8).do({ kind: 'jump' }).fly(7.2, 0, 0, 0, 7).go(0.8),
  'evades': (f) => f.go(0.4).do({ kind: 'evade', role: 'dash.l' }).go(0.4, 1, 0, 7).go(0.4).do({ kind: 'evade', role: 'dodge.spin' }).go(0.6).do({ kind: 'evade', role: 'backflip' }).go(2),
}
const verbose = !!(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.VERBOSE
let slid = 0
let sank = 0
let hard = 0
const runs: Record<string, Fighter> = {}
for (const name in scenes)
  for (const hz of [60, 30]) {
    const f = new Fighter(hz)
    scenes[name](f)
    const label = `${name} (${hz} Hz)`
    let k = 0
    let who = 0
    for (let b = 1; b < FINGER_START; b++) if (bound[b] > 0 && f.jolts.most[b] / bound[b] > k) k = f.jolts.most[(who = b)] / bound[b]
    if (verbose) console.log(label.padEnd(38), `slide ${(f.slide * 100).toFixed(1)} cm, sink ${(f.sink * 100).toFixed(1)} cm, ${BONES[who]} at ${(k * 100).toFixed(0)}% of the bound`, f.states.join(' > '))
    assert.equal(f.jolts.broke, '', `${label}: ${f.jolts.broke}`)
    assert.ok(f.slide < (forge ? 0.035 : 0.02), `${label}: ${f.worst} slides ${f.slide} m`)
    assert.ok(f.sink < 0.01, `${label}: a foot ${f.sink} m under the ground`)
    slid = Math.max(slid, f.slide)
    sank = Math.max(sank, f.sink)
    hard = Math.max(hard, k)
    runs[`${name} ${hz}`] = f
  }

// ---- the right things play, in the right order
{
  const seen = (name: string, ...want: string[]) => {
    for (const hz of [60, 30]) {
      const { states } = runs[`${name} ${hz}`]
      let i = 0
      for (const s of states) if (s === want[i]) i++
      assert.equal(i, want.length, `${name}: ${states.join(' > ')} misses ${want[i]}`)
    }
  }
  seen('run, strafe, back, stop', 'idle', 'start', 'loco', 'idle')
  seen('a sprint and back again', 'idle', 'start', 'loco', 'pivot', 'loco', 'stop', 'idle')
  seen('a planted cast out of a run', 'loco', 'move:fire.ball', 'loco')
  seen('cast into cast into cast', 'idle', 'move:earth.wall', 'move:earth.gauntlets', 'move:stone.spikes', 'idle')
  seen('knocked down', 'fall', 'lie', 'kipup', 'idle')
  seen('thrown into the air', 'idle', 'flung', 'knockback', 'idle')
  seen('a running jump', 'start', 'air', 'loco')
  seen('a standing jump', 'idle', 'air', 'land', 'idle')
  seen('a guard', 'guard', 'guard:loco', 'idle')
  seen('evades', 'evade:dash.l', 'evade:dodge.spin', 'evade:backflip', 'idle')
  // an earthquake of a cut would show as a trip through the stance
  assert.equal(runs['cast into cast into cast 60'].states.length, 5)
}

// Base walk, jog, Shift and Trial 2 sprint. Measure the final skeleton, including
// the start clip, over several strides with each source of clips.
for (const speed of [1.4, 3.9, 3.9 * 1.32, SPRINT]) {
  const f = new Fighter(60)
  f.go(0.4).set({ sprint: speed === SPRINT, ready: 0 })
  let opposite = 0
  let samples = 0
  for (let n = 0; n < 150; n++) {
    f.tick(0, 1, speed, 0)
    const p = f.joints.pos
    const delta = (a: number, b: number, axis: number) => p[a * 3 + axis] - p[b * 3 + axis]
    const pitch = Math.atan2(delta(BONE.neck, BONE.pelvis, 2), delta(BONE.neck, BONE.pelvis, 1)) * DEG
    const target = speed < 3 ? 3 : speed < 5 ? 7.5 : 21.5
    assert.ok(n < 30 ? Math.abs(pitch) < 23 : Math.abs(pitch - target) < 2.5, `${speed} m/s: pitch ${pitch} at frame ${n}`)
    if (n === 20) assert.equal(f.g.state, 'loco', 'out of the starting drive')
    if (n < 40 || speed < 3) continue
    for (const [arm, elbow, wrist] of [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]]) {
      const a = [0, 1, 2].map((i) => delta(elbow, arm, i))
      const b = [0, 1, 2].map((i) => delta(wrist, elbow, i))
      const bend = Math.acos(a.reduce((v, x, i) => v + x * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b))) * DEG
      assert.ok(bend > 80 && bend < 100 && Math.abs(a[0]) < 0.08, `compact elbow at ${speed}: ${bend} degrees`)
    }
    const knees = delta(BONE.calfL, BONE.calfR, 2)
    if (Math.abs(knees) < 0.2) continue
    samples++
    if (knees * delta(BONE.handL, BONE.handR, 2) < 0) opposite++
  }
  if (speed >= 3) assert.ok(samples > 40 && opposite > samples * 0.9, `opposite swing at ${speed}: ${opposite}/${samples}`)
}

// ---- a planted move is its clip: the same pose to a degree, its feet where the clip puts them
{
  const p = makePose()
  const j = makeJoints()
  // (the third whip begins where the second one ends: from the stance its feet first have to turn a long way round)
  const planted: [RoleId, number, number][] = [['earth.wall', 0, 0.36], ['fire.ball', RUN, 0.36], ['water.whip.3', 0, 0.54], ['stone.spikes', RUN, 0.36], ['air.cyclone', 0, 0.36]]
  for (const [clip, before, since] of planted) {
    const f = new Fighter(60)
    f.go(0.5, 0, 1, before)
    const m = lib.get(clip)
    let body = 0
    let legs = 0
    let foot = 0
    const last = LEG_BONES.map(() => 0)
    let who = ''
    f.each = () => {
      const t = f.input.move!.t
      if (t < since || t > m.clip.duration) return
      samplePose(p, m.clip, t)
      for (let b = 1; b < BONES.length; b++) {
        const a = quatApart(p.rot, b * 4, f.g.pose.rot, b * 4) * DEG
        if (LEG_BONES.some((l) => b === l.thigh || b === l.calf || b === l.foot || b === l.ball)) legs = Math.max(legs, a)
        else if (a > body) {
          body = a
          who = `${BONES[b]} at ${t.toFixed(2)} s`
        }
      }
      placeJoints(j, p, rest, FINGER_START)
      // (for longer than the one tick in which a foot is let go: at a jump's speed that is worth 5 cm)
      LEG_BONES.forEach((b, i) => {
        const off = Math.hypot(j.pos[b.ball * 3] - f.joints.pos[b.ball * 3], j.pos[b.ball * 3 + 2] - f.joints.pos[b.ball * 3 + 2])
        foot = Math.max(foot, Math.min(off, last[i]))
        last[i] = off
      })
    }
    f.cast(clip, Math.min(1.2, m.clip.duration), 0)
    if (verbose) console.log(`${clip}: body within ${body.toFixed(2)}, legs ${legs.toFixed(2)} degrees, feet ${(foot * 100).toFixed(1)} cm of the clip`)
    assert.ok(body < 1, `${clip}: ${who} is ${body} degrees off its clip`)
    // (a knee may give a little to put a sole that hangs over the floor, or in it, onto it; a clip that takes small steps
    // has each foot let go and set down a frame or two later)
    assert.ok(legs < 25, `${clip}: a leg is ${legs} degrees off its clip`)
    assert.ok(foot < 0.045, `${clip}: a foot is ${foot} m off its clip`)
  }
}

// ---- cast on the run, a strike keeps its line: the chest points as it does standing, whichever way the legs go
{
  const chests = (clip: RoleId, x: number, z: number): Float32Array[] => {
    const f = new Fighter(60)
    f.go(0.6, x, z, x || z ? RUN : 0)
    const out: Float32Array[] = []
    f.each = () => {
      const q = new Float32Array(4)
      chestTurn(q, 0, f.g.pose)
      out.push(q)
    }
    f.cast(clip, Math.min(1, lib.get(clip).clip.duration), 1, x, z, x || z ? RUN : 0)
    return out
  }
  const upper: RoleId[] = ['fire.jab.r', 'fire.arc.r', 'water.jet', 'earth.gauntlets', 'water.whip.1', 'air.blade']
  for (const clip of upper) {
    const still = chests(clip, 0, 0)
    // up to the blow: a cut that swings the whole body round goes further than running hips let it, and the whip's does
    const until = Math.round(lib.get(clip).strike * 60) + 1
    const near = clip === 'water.whip.1' ? 55 : 12
    for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0], [0.71, 0.71]]) {
      const go = chests(clip, x, z)
      let most = 0
      for (let n = Math.min(14, until - 4); n < Math.min(until, go.length); n++) most = Math.max(most, quatApart(still[n], 0, go[n], 0) * DEG)
      if (verbose) console.log(`${clip} toward ${x}, ${z}: chest within ${most.toFixed(1)} degrees`)
      assert.ok(most < near, `${clip} toward ${x}, ${z}: the chest is ${most} degrees off its line`)
    }
  }
}

// ---- running sideways the hips turn into the run and the chest stays on the foe
{
  const q = new Float32Array(8)
  const v = new Float32Array(3)
  const still = makePose()
  samplePose(still, lib.get('idle.earth').clip, 0)
  /** the yaw of a bone against the same bone at rest */
  const yawOf = (p: Pose, b: number): number => {
    parentTurn(q, 0, p, b)
    quatMul(q, 0, q, 0, p.rot, b * 4)
    const r = makePose()
    r.rot.set(rest.turn)
    parentTurn(q, 4, r, b)
    quatMul(q, 4, q, 4, r.rot, b * 4)
    quatInvMul(new Float32Array(4), 0, q, 0, q, 4)
    const d = new Float32Array(4)
    quatMulInv(d, 0, q, 0, q, 4)
    quatTurn(v, 0, d, 0, 0, 0, 1)
    return Math.atan2(v[0], v[2]) * DEG
  }
  for (const side of [1, -1]) {
    const f = new Fighter(60)
    f.go(0.3).go(0.8, side, 0, RUN)
    let hips = 0
    let chest = 0
    let n = 0
    f.each = () => {
      hips += yawOf(f.g.pose, BONE.pelvis) * side
      chest += yawOf(f.g.pose, BONE.spine3) * side
      n++
    }
    f.go(1.2, side, 0, RUN)
    if (verbose) console.log(`strafing ${side > 0 ? 'left' : 'right'}: hips ${(hips / n).toFixed(0)}, chest ${(chest / n).toFixed(0)} degrees toward the run`)
    assert.ok(hips / n > 20 && hips / n < 60, `hips turn ${hips / n} degrees into the run`)
    assert.ok(Math.abs(chest / n) < 22, `the chest looks ${chest / n} degrees away`)
  }
}

// ---- knocked down for as long as the game says
{
  const f = new Fighter(60)
  f.go(0.4).do({ kind: 'knockdown', lie: 0.35, seconds: 1.5 })
  let up = 0
  f.each = () => {
    if (!up && !/fall|lie|kipup/.test(f.g.state)) up = f.t - 0.4
  }
  f.go(2.2)
  assert.ok(up > 1.2 && up < (forge ? 1.85 : 1.65), `on its feet again after ${up} s`)
  // and the dead stay down
  f.do({ kind: 'die' }).go(4)
  assert.equal(f.g.state, 'die')
  f.do({ kind: 'reset' }).go(0.1)
  assert.equal(f.g.state, 'idle')
}

// ---- a clip's own travel comes out of `step`, metre for metre
{
  const root = new Float32Array(4)
  const evades: RoleId[] = ['dash.f', 'dash.l', 'backflip']
  for (const role of evades) {
    const c = lib.get(role).clip
    sampleRoot(root, c, c.duration)
    const f = new Fighter(60)
    f.go(0.3).do({ kind: 'evade', role })
    let x = 0
    let z = 0
    let yaw = 0
    f.each = () => {
      const [dx, , dz, a] = f.g.step
      x += dx * Math.cos(yaw) + dz * Math.sin(yaw)
      z += -dx * Math.sin(yaw) + dz * Math.cos(yaw)
      yaw += a
    }
    f.go(c.duration + 0.3)
    // (its last tenth may be given up for the stance)
    const all = Math.hypot(root[0], root[2])
    assert.ok(Math.hypot(x - root[0], z - root[2]) < 0.1 + all * 0.08, `${role}: went ${x}, ${z}, meant ${root[0]}, ${root[2]}`)
  }
  // a move's own height is passed on
  const f = new Fighter(60)
  f.go(0.2).set({ move: { clip: 'air.cyclone', t: 0, serial: 1, legs: 0, lift: 0.8 } }).go(0.05)
  assert.ok(Math.abs(f.g.lift - 0.8) < 1e-6)
}

// ---- over hills the feet stand on the ground
{
  const hill = (x: number, z: number) => 0.5 * Math.sin(x * 0.7) + 0.6 * Math.sin(z * 0.5 + 1)
  for (const hz of [60, 30]) {
    const f = new Fighter(hz, hill)
    let high = 0
    // (a foot on its way down is a hand's breadth lower a tick later: from its second tick on it stands)
    const stood = [false, false]
    f.each = () => {
      for (let i = 0; i < 2; i++) {
        const now = f.g.legs.stands(i as 0 | 1)
        if (now && stood[i]) high = Math.max(high, f.balls[i][1])
        stood[i] = now
      }
    }
    f.go(0.4).go(1.5, 0, 1, RUN).go(1.5, 1, 0, RUN).go(1.2)
    assert.ok(f.slide < 0.025, `${f.worst} slides ${f.slide} m on a slope`)
    assert.ok(f.sink < 0.03 && high < 0.06, `feet ${f.sink} m in and ${high} m over a hill`)
    // at rest both stand
    assert.ok(Math.abs(f.balls[0][1]) < 0.02 && Math.abs(f.balls[1][1]) < 0.02, `standing at ${f.balls[0][1]} and ${f.balls[1][1]} m on a slope`)
  }
}

// ---- the same inputs give the same body; another fighter breathes in its own time; a new library changes nothing it should not
{
  const run = (seed: number, refresh = false): Pose => {
    const f = new Fighter(60, () => 0, seed)
    f.go(0.5).go(0.7, 1, 0, RUN).cast('fire.arc.r', 0.3, 1, 1, 0, RUN)
    if (refresh) f.g.refresh()
    f.do({ kind: 'hit', side: 'left', strength: 0.4 }).go(0.5, 0, 1, RUN).go(0.6)
    return copyPose(makePose(), f.g.pose)
  }
  const a = run(3)
  const b = run(3)
  const c = run(4)
  const d = run(3, true)
  assert.deepEqual([...a.rot], [...b.rot])
  assert.deepEqual([...a.hips], [...b.hips])
  assert.ok([...a.rot].some((x, i) => Math.abs(x - c.rot[i]) > 1e-4))
  for (let i = 0; i < a.rot.length; i++) assert.ok(Math.abs(a.rot[i] - d.rot[i]) < 0.02)
}

// ---- clips that come in while the body is on its way (a pack still loading when the match began) flow in like any others
{
  for (const [what, x, z, speed] of [['standing', 0, 0, 0], ['running', 0, 1, RUN], ['going sideways', 1, 0, RUN]] as const) {
    // (from made stand-ins to the game's clips; with an export: from the game's clips to the export's)
    const late = buildLibrary(files[0].rest!, forge ? own : [])
    const f = new Fighter(60, () => 0, 1, late)
    f.go(0.4).go(0.83, x, z, speed)
    for (const s of forge ? brought : own) late.add(s, forge ? told : null)
    f.renew().g.refresh()
    f.go(0.9, x, z, speed)
    if (verbose) console.log(`clips come in ${what}: slide ${(f.slide * 100).toFixed(1)} cm, sink ${(f.sink * 100).toFixed(1)} cm ${f.jolts.broke}`)
    assert.equal(f.jolts.broke, '', `clips come in ${what}: ${f.jolts.broke}`)
    assert.ok(f.slide < 0.04 && f.sink < 0.01, `clips come in ${what}: ${f.worst} slides ${f.slide} m, sinks ${f.sink} m`)
  }
}

// ---- a body out of view is moved six times a second: it gets as far, in the same stride, as one moved at every frame
{
  const end = (hz: number, go: (f: Fighter) => void): Fighter => {
    const f = new Fighter(hz)
    f.jolts.tick = () => undefined // (nobody sees it)
    f.go(1 / hz) // (the very first picture has nothing before it: it counts for 0.1 s at most)
    go(f)
    return f
  }
  const far = (a: Pose, b: Pose): number => {
    let m = 0
    // (toes flick faster than any picture tells)
    for (let k = 1; k < FINGER_START; k++) if (k !== LEG_BONES[0].ball && k !== LEG_BONES[1].ball) m = Math.max(m, quatApart(a.rot, k * 4, b.rot, k * 4))
    return m * DEG
  }
  for (const [what, go] of [
    ['a run', (f: Fighter) => { f.vz = RUN; f.go(3, 0, 1, RUN) }],
    ['a cast on the run', (f: Fighter) => { f.vx = RUN; f.go(1, 1, 0, RUN).cast('fire.arc.r', 0.5, 1, 1, 0, RUN).go(1, 1, 0, RUN) }],
    ['a backflip', (f: Fighter) => { f.go(0.5).do({ kind: 'evade', role: 'backflip' }).go(2.5) }],
  ] as const) {
    const rough = end(6, go)
    const fine = new Fighter(60)
    const seen: Pose[] = []
    fine.jolts.tick = () => undefined
    fine.go(0.1)
    fine.each = () => void seen.push(copyPose(makePose(), fine.g.pose))
    go(fine)
    assert.equal(rough.g.state, fine.g.state, what)
    // (a shin on its way forward turns 15 degrees in a sixtieth of a second: the nearest picture within 0.05 s)
    for (let k = 0; k < 3; k++) fine.tick(fine.vx / RUN, fine.vz / RUN, Math.hypot(fine.vx, fine.vz), fine.yaw)
    const d = Math.min(...seen.slice(-7).map((p) => far(p, rough.g.pose)))
    if (verbose) console.log(`${what} at 6 Hz: ${d.toFixed(1)} degrees off, in ${rough.g.state}`)
    // (one such picture, and a little for the legs being half of one ahead of the arms)
    assert.ok(d < 18, `${what} at 6 Hz ends ${d} degrees from the same at 60 Hz`)
  }
}

// ---- the body's weight, moved by the game's own rules (move.ts) and faced the way game.ts faces it
{
  const run = (f: Fighter, m: MoveState, s: number, x: number, z: number, see: (f: Fighter) => void): void => {
    const { input: i, place } = f
    for (let n = Math.round(s * 60); n > 0; n--) {
      stepMove(m, { wantX: x, wantZ: z, jump: false, dodge: false, faceX: 0, faceZ: 1 }, 1 / 60)
      place.x += m.vx / 60
      place.z += m.vz / 60
      const to = runFacing(m.vx, m.vz, x, z)
      if (to !== null) place.yaw += Math.max(-11 / 60, Math.min(11 / 60, wrap(to - place.yaw) * (1 - Math.exp(-11 / 60))))
      const c = Math.cos(place.yaw)
      const n1 = Math.sin(place.yaw)
      const v = Math.hypot(x, z) || 1
      i.vx = m.vx * c - m.vz * n1
      i.vz = m.vx * n1 + m.vz * c
      i.wishX = (x * c - z * n1) / v
      i.wishZ = (x * n1 + z * c) / v
      i.sprint = v > 6
      f.g.update(1 / 60, i, place)
      see(f)
    }
  }
  const j = makeJoints()
  /** how far the neck is to the left of the hips, and in front of them (m) */
  const over = (f: Fighter): [number, number] => {
    placeJoints(j, f.g.pose, rest, FINGER_START)
    const a = BONE.pelvis * 3
    const b = BONE.neck * 3
    return [j.pos[b] - j.pos[a], j.pos[b + 2] - j.pos[a + 2]]
  }
  const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length

  // turning back at a sprint: a foot is planted and the body goes round on it
  const seen = new Set<string>()
  const back = new Fighter(60)
  const m = makeMoveState()
  run(back, m, 1.2, 0, 6.9, () => 0)
  run(back, m, 0.6, 0.01, -6.9, (f) => void seen.add(f.g.state))
  if (lib.real('pivot.180')) assert.ok(seen.has('pivot'), `turned back in ${[...seen].join(' ')}`)
  assert.ok(Math.abs(wrap(back.place.yaw - Math.PI)) < 0.3 && m.vz < -6.8)

  // into a bend to the left (+x) and to the right the body lies to that side while it turns
  for (const side of [1, -1]) {
    const f = new Fighter(60)
    const s = makeMoveState()
    const before: number[] = []
    const during: number[] = []
    run(f, s, 1.2, 0, 6.9, () => 0)
    run(f, s, 0.4, 0, 6.9, (q) => void before.push(over(q)[0]))
    run(f, s, 0.3, side * 6.9, 0, (q) => void during.push(over(q)[0]))
    assert.ok((mean(during) - mean(before)) * side > 0.04, `leans into the bend (${mean(before).toFixed(3)} -> ${mean(during).toFixed(3)})`)
  }

  // the higher the fall, the deeper the knees and the longer until it stands
  let last = Infinity
  for (const fall of [4, 9, 16]) {
    const f = new Fighter(60)
    f.go(0.5).do({ kind: 'jump' })
    f.input.grounded = false
    f.input.y = 0.5
    f.input.vy = -fall
    f.go(0.3)
    f.input.grounded = true
    f.input.y = f.input.vy = 0
    f.do({ kind: 'land', fall })
    let low = Infinity
    f.each = (q) => void (low = Math.min(low, q.g.pose.hips[1]))
    f.go(0.7)
    assert.ok(low < last - 0.02, `a fall at ${fall} m/s sinks to ${low.toFixed(3)}, the one before to ${last.toFixed(3)}`)
    last = low
  }
}


// ---- cheap: a crowd of them every frame, and little left for the garbage man (half a megabyte a second for two fighters)
{
  const f = new Fighter(60)
  const g = f.g
  const turn = (n: number) => {
    const { input: i, place } = f
    for (let k = 0; k < n; k++) {
      const s = k % 240
      i.vx = s < 80 ? RUN : 0
      i.vz = s < 80 ? 0 : s < 160 ? RUN : 0
      i.wishX = i.vx / RUN
      i.wishZ = i.vz / RUN
      i.guard = s > 120 && s < 150
      place.x += i.vx / 60
      place.z += i.vz / 60
      g.update(1 / 60, i, place)
    }
  }
  turn(2400)
  const t0 = performance.now()
  turn(4800)
  const ms = (performance.now() - t0) / 4800
  // (the garbage man may come round in any one stretch: the middle one of several counts)
  const left: number[] = []
  for (let k = 0; k < 9; k++) {
    const heap = node.memoryUsage().heapUsed
    turn(480)
    left.push((node.memoryUsage().heapUsed - heap) / 480)
  }
  const kept = left.sort((a, b) => a - b)[4]
  if (verbose) console.log(`${ms.toFixed(3)} ms and ${kept.toFixed(0)} bytes a tick`)
  assert.ok(ms < 0.6, `${ms} ms a tick`)
  assert.ok(kept < 6000, `${kept} bytes a tick`)
  console.log(`motion-graph ok: slide ${(slid * 100).toFixed(1)} cm, sink ${(sank * 100).toFixed(1)} cm, ${(hard * 100).toFixed(0)}% of the hardest jolt allowed, ${ms.toFixed(3)} ms a tick`)
}
