// The flourish on one body. `Telegraph` keeps its clock: which blow is under way, how long until it lands, and what is still
// left of the one before, so that nothing jumps when blows follow each other or one is broken off. `layFlourish` puts the
// result over a finished pose; the feet stay exactly where the pose has them. Pure: no three.js.
import { styleOf, type StyleId } from '../../character/terms.ts'
import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { DRIVE, needsLegs, type MotionDrive } from '../../game/motion-drive.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp, quatAxis, quatCopy, quatMul, quatNormalize, ramp, smooth } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex, type RigRest } from '../../game/motion-rig.ts'
import { isRole } from '../../game/motion-roles.ts'
import type { MotionClip, MotionLibrary } from '../../game/motion-types.ts'
import { CHANNELS, FLOURISH, flourishAt, phaseOf } from './flourish.ts'

export const TELEGRAPH = {
  /** a blow that lands sooner than the first (s) shows two thirds of it, one that takes the second or longer all of it */
  quick: [0.06, 0.28],
  /** the shortest wind-up (s): a move joined later than that begins in the middle of it */
  least: 0.1,
  /** s in which the last blow's pose flows into the next one's, and in which it is let go when the body is needed */
  flow: 0.16,
  cut: 0.12,
  /** both hands at once: this share of the coil is left (it goes with whichever hand is ahead) */
  both: 0.75,
  /** the head keeps this share of the trunk's turn off itself: the eyes stay on the foe */
  gaze: 0.8,
  /** what the forearm takes of a hand's roll: a wrist does not twist, the two bones over it do */
  forearm: 0.6,
} as const

/** The channels of one body, no longer by the striking hand but by left and right. */
const LANES = ['coil', 'hip', 'bladeL', 'bladeR', 'bow', 'sway', 'sink', 'shift', 'drive', 'flexL', 'turnL', 'flexR', 'turnR'] as const
export type Lane = (typeof LANES)[number]
export const LANE = Object.fromEntries(LANES.map((n, i) => [n, i])) as Record<Lane, number>
const C = Object.fromEntries(CHANNELS.map((n, i) => [n, i])) as Record<(typeof CHANNELS)[number], number>
const F = new Float64Array(CHANNELS.length)

/** When a clip's blow lands (s), and whose it is: 1 the left side's, -1 the right one's, less with both hands. */
export interface Blow {
  at: number
  side: number
}
const BLOWS = new WeakMap<MotionClip, Blow>()

/** Looked at once a clip. */
export function blowOf(clip: MotionClip, rest: RigRest): Blow {
  const known = BLOWS.get(clip)
  if (known) return known
  // (a kick's first effect is its pivot or take-off)
  const at = clip.fx.find((e) => /kick|wall/.test(e.name))?.t ?? clip.strike
  const j = placeJoints(makeJoints(), samplePose(makePose(), clip.clip, at), rest, FINGER_START)
  const up = j.pos[BONE.footL * 3 + 1] - j.pos[BONE.footR * 3 + 1]
  const ahead = j.pos[BONE.handL * 3 + 2] - j.pos[BONE.handR * 3 + 2]
  const by = needsLegs(clip.role ?? clip.clip.name) && Math.abs(up) > 0.15 ? up : ahead
  const blow = { at, side: (by < 0 ? -1 : 1) * clamp(Math.abs(by) / 0.22, TELEGRAPH.both, 1) }
  BLOWS.set(clip, blow)
  return blow
}

/** What moves the hips and so the legs under them: while those walk or run it is left out, and the stride stays the library's. */
const LEGWORK: ReadonlySet<number> = new Set([LANE.hip, LANE.sink, LANE.shift, LANE.drive])

/** How much of the legs walks on under what plays, as `MotionDrive` has it: 0 the move has them, 1 the stride has. */
export function strideShare(s: CaptainState, playing: string, speed: number): number {
  if (playing && s.bend) return s.bend.legs ?? 0
  return playing && needsLegs(playing) ? 0 : ramp(speed, DRIVE.legs[0], DRIVE.legs[1])
}

/** The body is needed for something else, or is not its own. (A flip turns it over by itself: see `turning`.) */
const taken = (s: CaptainState): boolean =>
  !s.alive || s.downT >= 0 || s.staggered || s.stunned || s.dodging || s.dashT >= 0 || s.sliding || s.pounding || s.blocking || s.flying !== ''

export class Telegraph {
  /** what shows now: radians, and metres for a leg of 0.86 m */
  readonly lanes = new Float64Array(LANES.length)
  /** false: nothing shows, the pose is left alone */
  live = false
  phase = 3
  style: StyleId = 'flame'
  side = 1
  /** blows so far, for checks */
  count = 0

  private left = -Infinity
  private wind = 0.3
  private strength = 1
  /** what is left of the last pose, and for how long */
  private readonly rest = new Float64Array(LANES.length)
  private span = 0
  private gone = 0
  private kind: '' | 'move' | 'combo' | 'cast' = ''
  private serial = NaN
  private clip = ''
  private step = -1
  private comboT = 0
  private moveT = 0
  private lead = 0
  private turning = false
  private floor = 1
  /** 1 = the hips and legs may take part, 0 = a walk or a run has them */
  private stand = 1

  /** Once a tick, after the body was posed. `playing`: the clip of the move it shows ('' = none), `speed`: over the ground (m/s). */
  update(dt: number, s: CaptainState, playing: string, el: ElementId, lib: MotionLibrary, speed = 0): void {
    if (!(dt > 0)) return
    const stand = 1 - strideShare(s, playing, speed)
    // (eased only while something shows: a blow begun on the run never touches the legs)
    this.stand = this.live ? this.stand + (stand - this.stand) * (1 - Math.exp(-DRIVE.legsEase * dt)) : stand
    if (this.stand < 1e-3) this.stand = 0
    if (s.flipped) this.turning = true
    else if (s.grounded) this.turning = false
    this.floor += ((s.grounded ? 1 : 0) - this.floor) * (1 - Math.exp(-14 * dt))
    this.gone += dt
    this.left -= dt
    const fresh = this.watch(s, playing)
    if (taken(s) || this.turning) {
      if (this.kind || this.phase < 3) this.drop()
    } else if (fresh) this.begin(fresh, s, playing, el, lib)
    this.show()
  }

  /** What has just begun, if anything; else the clock of the blow under way is set by the game's own. */
  private watch(s: CaptainState, playing: string): '' | 'move' | 'combo' | 'cast' {
    const { bend: move } = s
    const { step, comboT } = this
    this.step = s.comboStep
    this.comboT = s.comboT
    if (!playing) {
      // (broken off before it landed: there is nothing to follow through)
      if (this.kind && this.left > 0) this.drop()
      this.kind = ''
      return ''
    }
    if (move && move.clip === playing) {
      const back = move.t < this.moveT
      this.moveT = move.t
      if (move.serial !== this.serial || move.clip !== this.clip) {
        this.serial = move.serial
        this.clip = move.clip
        return 'move'
      }
      // (a loop that starts over does not strike again: from there on the blow runs out by itself)
      if (back) this.kind = ''
      if (this.kind === 'move') this.left = this.lead - move.t
      return ''
    }
    if (s.cast) return 'cast'
    if (s.comboStep >= 0 && (s.comboStep !== step || s.comboT < comboT)) return 'combo'
    if (this.kind === 'combo' && s.comboStep >= 0) this.left = this.lead - s.comboT
    return ''
  }

  private begin(kind: 'move' | 'combo' | 'cast', s: CaptainState, playing: string, el: ElementId, lib: MotionLibrary): void {
    const clip = isRole(playing) ? lib.get(playing) : lib.named(playing)
    if (!clip) return
    const blow = blowOf(clip, lib.rest)
    this.keep(TELEGRAPH.flow)
    this.kind = kind
    this.style = styleOf(el)
    this.side = blow.side
    if (kind === 'move') this.left = (this.lead = blow.at) - s.bend!.t
    else if (kind === 'cast') this.left = s.castLead
    else {
      const hit = COMBOS[el][s.comboStep % COMBOS[el].length]
      // (a soldier's only blow is the same for every element: motion-drive.ts)
      const plain = s.comboStep === 0 && Math.abs(s.comboDur - DRIVE.swing.dur) < 1e-3
      this.lead = plain ? DRIVE.swing.hitAt : (hit.hitAt / hit.dur) * s.comboDur
      this.left = this.lead - s.comboT
    }
    const [a, b] = TELEGRAPH.quick
    this.strength = 0.65 + 0.35 * ramp(this.left, a, b)
    this.wind = clamp(this.left, TELEGRAPH.least, FLOURISH[this.style].wind)
    this.count++
    // what shows this moment stays, less what the new one has of it by now
    this.aim()
    for (let i = 0; i < this.rest.length; i++) this.rest[i] -= WANT[i]
  }

  /** Lets go of the body. */
  private drop(): void {
    this.keep(TELEGRAPH.cut)
    this.kind = ''
    this.left = -Infinity
  }

  private keep(seconds: number): void {
    // (kept as they were meant: `show` takes the stride's share off again)
    for (let i = 0; i < this.lanes.length; i++) this.rest[i] = LEGWORK.has(i) && this.stand > 0 ? this.lanes[i] / this.stand : this.lanes[i]
    this.span = seconds
    this.gone = 0
  }

  /** WANT = the blow's own share at this moment. */
  private aim(): void {
    this.phase = this.left === -Infinity ? 3 : phaseOf(this.style, this.left, this.wind)
    if (this.phase >= 3) return void WANT.fill(0)
    flourishAt(this.style, this.phase, F)
    const k = this.strength
    const turn = k * this.side
    const hand = k * Math.min(1, Math.abs(this.side) + 0.2)
    const [flexS, turnS, bladeS] = this.side > 0 ? [LANE.flexL, LANE.turnL, LANE.bladeL] : [LANE.flexR, LANE.turnR, LANE.bladeR]
    const [flexO, turnO, bladeO] = this.side > 0 ? [LANE.flexR, LANE.turnR, LANE.bladeR] : [LANE.flexL, LANE.turnL, LANE.bladeL]
    WANT[LANE.coil] = F[C.coil] * turn
    WANT[LANE.hip] = F[C.hip] * turn
    WANT[bladeS] = F[C.blade] * k
    // (the other shoulder answers a little)
    WANT[bladeO] = F[C.blade] * -0.35 * k
    WANT[LANE.bow] = F[C.bow] * k
    WANT[LANE.sway] = F[C.sway] * turn
    WANT[LANE.sink] = F[C.sink] * k * this.floor
    WANT[LANE.shift] = F[C.shift] * turn * this.floor
    WANT[LANE.drive] = F[C.drive] * k * this.floor
    WANT[flexS] = F[C.flex] * hand
    WANT[turnS] = F[C.turn] * hand
    WANT[flexO] = F[C.flex2] * hand
    WANT[turnO] = F[C.turn2] * hand
  }

  private show(): void {
    this.aim()
    const k = this.gone < this.span ? 1 - smooth(this.gone / this.span) : 0
    let most = 0
    for (let i = 0; i < WANT.length; i++) {
      const v = WANT[i] + this.rest[i] * k
      this.lanes[i] = LEGWORK.has(i) ? v * this.stand : v
      most = Math.max(most, Math.abs(v))
    }
    this.live = most > 1e-4
  }
}
const WANT = new Float64Array(LANES.length)

// ---------------------------------------------------------------------------------------------- over the pose

/** the leg the tables were written for (m) */
const LEG = 0.86
const J = makeJoints()
const Q = new Float32Array(8)
const FEET = [new Float32Array(3), new Float32Array(3)]
const SOLES = [new Float32Array(4), new Float32Array(4)]
const HANDS = [[BONE.foreL, BONE.handL, 1], [BONE.foreR, BONE.handR, -1]] as const
const SPINE = [BONE.spine1, BONE.spine2, BONE.spine3] as const

interface Wrist {
  /** along the forearm, in its own space */
  along: Float32Array
  /** what the hand turns about to fold toward its palm, in its own space */
  fold: Float32Array
}
const WRISTS = new WeakMap<RigRest, Wrist[]>()

const unit = (x: number, y: number, z: number): Float32Array => {
  const l = Math.hypot(x, y, z) || 1
  return new Float32Array([x / l, y / l, z / l])
}
function wristsOf(rest: RigRest): Wrist[] {
  const known = WRISTS.get(rest)
  if (known) return known
  const { offset: o } = rest
  const made = HANDS.map(([, hand, side], s) => {
    const [f, i, p] = ['middle', 'index', 'pinky'].map((n) => boneIndex(`${n}_01_${s ? 'r' : 'l'}`) * 3)
    // from the little finger's knuckle to the first one's, square to the fingers: the hinge of the palm
    const point = unit(o[f], o[f + 1], o[f + 2])
    const [x, y, z] = [0, 1, 2].map((k) => o[i + k] - o[p + k])
    const by = x * point[0] + y * point[1] + z * point[2]
    return {
      along: unit(o[hand * 3], o[hand * 3 + 1], o[hand * 3 + 2]),
      fold: unit(-side * (x - by * point[0]), -side * (y - by * point[1]), -side * (z - by * point[2])),
    }
  })
  WRISTS.set(rest, made)
  return made
}

/** `o` = `base` with the lanes on top. The boots stay where they are and as they stand: hips and knees give. */
export function layFlourish(o: Pose, base: Pose, rest: RigRest, lanes: Float64Array): Pose {
  copyPose(o, base)
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) {
    const b = LEG_BONES[s].foot
    for (let i = 0; i < 3; i++) FEET[s][i] = J.pos[b * 3 + i]
    quatCopy(SOLES[s], 0, J.turn, b * 4)
  }
  const coil = lanes[LANE.coil]
  const hip = lanes[LANE.hip]
  const bow = lanes[LANE.bow]
  const sway = lanes[LANE.sway]
  o.hips[0] += lanes[LANE.shift] / LEG
  o.hips[1] -= lanes[LANE.sink] / LEG
  o.hips[2] += lanes[LANE.drive] / LEG
  turnBone(o, BONE.pelvis, 0, 1, 0, hip)
  for (const b of SPINE) {
    turnBone(o, b, 0, 1, 0, coil / 3)
    turnBone(o, b, 1, 0, 0, bow / 3)
    turnBone(o, b, 0, 0, 1, sway / 3)
  }
  const g = TELEGRAPH.gaze / 2
  for (const b of [BONE.neck, BONE.head]) {
    turnBone(o, b, 0, 1, 0, -(coil + hip) * g)
    turnBone(o, b, 1, 0, 0, -bow * g)
    turnBone(o, b, 0, 0, 1, -sway * g)
  }
  turnBone(o, BONE.clavL, 0, 1, 0, lanes[LANE.bladeL])
  turnBone(o, BONE.clavR, 0, 1, 0, -lanes[LANE.bladeR])

  const wrists = wristsOf(rest)
  for (let s = 0; s < 2; s++) {
    const [fore, hand, side] = HANDS[s]
    const { along: a, fold: f } = wrists[s]
    const roll = lanes[s ? LANE.turnR : LANE.turnL] * side
    quatAxis(Q, 0, a[0], a[1], a[2], roll * TELEGRAPH.forearm)
    quatMul(o.rot, fore * 4, o.rot, fore * 4, Q, 0)
    quatAxis(Q, 0, a[0], a[1], a[2], roll * (1 - TELEGRAPH.forearm))
    quatMul(o.rot, hand * 4, Q, 0, o.rot, hand * 4)
    quatAxis(Q, 0, f[0], f[1], f[2], lanes[s ? LANE.flexR : LANE.flexL])
    quatMul(o.rot, hand * 4, o.rot, hand * 4, Q, 0)
    quatNormalize(o.rot, fore * 4)
    quatNormalize(o.rot, hand * 4)
  }

  if (!hip && !lanes[LANE.sink] && !lanes[LANE.shift] && !lanes[LANE.drive]) return o // (the legs are as they were)
  // a leg that was at full stretch already (a kick) cannot give: then the hips go along toward its boot
  for (let pass = 0; pass < 3; pass++) {
    placeJoints(J, o, rest, FINGER_START)
    let short = 0
    for (const s of [0, 1] as const) {
      const off = solveLeg(o, J, rest, s, FEET[s], null, SOLES[s])
      short = Math.max(short, off)
      const h = LEG_BONES[s].thigh * 3
      const [x, y, z] = [FEET[s][0] - J.pos[h], FEET[s][1] - J.pos[h + 1], FEET[s][2] - J.pos[h + 2]]
      const k = pass < 2 && off > 0.002 ? off / (Math.hypot(x, y, z) || 1) / rest.leg : 0
      o.hips[0] += x * k
      o.hips[1] += y * k
      o.hips[2] += z * k
    }
    if (short <= 0.002) break
  }
  return o
}

const SHOWN = makePose()

/** The layer of each body that has struck, for as long as the body is there. */
export class Telegraphs {
  private on = new WeakMap<MotionDrive, Telegraph>()

  /** `drive` has just posed its body for this tick. */
  after(drive: MotionDrive, dt: number, s: CaptainState): void {
    let t = this.on.get(drive)
    const playing = drive.casting ? drive.playing : ''
    if (!t) {
      if (!playing) return
      this.on.set(drive, (t = new Telegraph()))
    }
    const { body } = drive
    t.update(dt, s, playing, drive.element, body.lib, Math.hypot(drive.place.vx, drive.place.vz))
    if (!t.live) return
    // (into the graph's own pose, which it writes afresh each tick: the layers after this one lie on top and do not undo it)
    const { pose, loose } = body.graph
    body.write(copyPose(pose, layFlourish(SHOWN, pose, body.rest, t.lanes)), loose)
  }

  of(drive: MotionDrive): Telegraph | undefined {
    return this.on.get(drive)
  }

  clear(): void {
    this.on = new WeakMap()
  }
}
