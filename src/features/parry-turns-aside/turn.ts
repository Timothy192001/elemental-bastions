// One body's parry: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import type { HitSide } from '../../game/motion-types.ts'
import { point } from '../awakening-burst/burst.ts'
import { standing } from '../awakening-burst/rules.ts'
import { TURN, TURNS, shown, since, snap, type Turn } from './rules.ts'

/** the joints of the pose as it came, and as it is while it is changed */
const was = makeJoints()
const now = makeJoints()
const ankle = new Float32Array(3)
const sole = new Float32Array(4)

/** `n`: numbers that change each tick, kept in one array so that none of them makes garbage */
const T = 0, STAND = 1, LEFT = 2, W = 3, SNAP = 4

/** Something else has the body: a strike of their own, a dash, a blow that got through, a flight. */
function taken(s: CaptainState): boolean {
  return !s.alive || s.downT >= 0 || s.stunned || s.staggered || s.charging || s.comboStep >= 0 || s.cast !== '' || s.dodging || s.dashT >= 0 ||
    s.flipped || s.pounding || s.sliding || s.flying !== ''
}

export class Aside {
  element: ElementId = 'earth'
  shape: Turn = TURNS.earth
  /** it is under way */
  on = false
  /** the arm that sweeps: 1 left, -1 right, 0: the one that is ahead in the guard, seen when it is first laid */
  private arm = 0
  private ending = false
  private readonly n = new Float64Array(5)

  /** 0..1: how much of it is on the body. */
  get weight(): number {
    return this.on ? this.n[W] : 0
  }

  clear(): void {
    this.on = this.ending = false
  }

  /** A blow is turned aside, in this tick. */
  begin(side: HitSide): void {
    const { n } = this
    // (a flurry: the arm that is out there goes on, instead of the other one starting from nothing)
    n[T] = this.on ? since(n[W]) : 0
    if (!this.on) {
      this.arm = side === 'left' ? 1 : side === 'right' ? -1 : 0
      n[STAND] = -1
      n[W] = n[SNAP] = 0
    }
    n[LEFT] = 1
    this.on = true
    this.ending = false
  }

  /** What the game says of this body. `speed`: over the ground (m/s). `busy`: a move of the motion library has it. */
  tell(dt: number, s: CaptainState, el: ElementId, speed: number, busy: boolean): void {
    this.element = el
    if (!this.on) return
    const { n } = this
    this.shape = TURNS[el]
    if (busy || taken(s)) this.ending = true
    if (this.ending) n[LEFT] -= dt / TURN.yield
    const stand = s.grounded ? standing(speed) : 0
    n[STAND] = n[STAND] < 0 ? stand : n[STAND] + (stand - n[STAND]) * (1 - Math.exp(-TURN.settle * dt))
    n[T] += dt
    if (n[T] >= TURN.end || n[LEFT] <= 0) {
      this.on = false
      return
    }
    n[W] = shown(n[T]) * n[LEFT]
    n[SNAP] = snap(n[T]) * n[LEFT] * TURN.over
  }

  /** Lay it over `p` in place. The boots stay where they stand. */
  lay(p: Pose, rest: RigRest): void {
    const { n, shape } = this
    const w = n[W]
    if (!this.on || w <= 0) return
    placeJoints(was, p, rest, FINGER_START)
    if (!this.arm) this.arm = was.pos[BONE.handL * 3 + 2] >= was.pos[BONE.handR * 3 + 2] ? 1 : -1
    const k = this.arm

    // the chest goes with the blow and back from it; neck and head take it out again: the eyes stay on the foe
    const { pos } = was
    const l = BONE.armL * 3
    const r = BONE.armR * 3
    const stood = Math.atan2(pos[r + 2] - pos[l + 2], pos[l] - pos[r])
    const yaw = k * Math.max(0, Math.min(shape.chest * (w + n[SNAP]), TURN.most - k * stood))
    const back = -shape.back * (w + n[SNAP])
    turnBone(p, BONE.spine1, 0, 1, 0, yaw * 0.25)
    turnBone(p, BONE.spine2, 0, 1, 0, yaw * 0.35)
    turnBone(p, BONE.spine3, 0, 1, 0, yaw * 0.4)
    turnBone(p, BONE.neck, 0, 1, 0, yaw * -0.45)
    turnBone(p, BONE.head, 0, 1, 0, yaw * -0.55)
    turnBone(p, BONE.spine2, 1, 0, 0, back * 0.5)
    turnBone(p, BONE.spine3, 1, 0, 0, back * 0.5)
    turnBone(p, BONE.neck, 1, 0, 0, back * -0.8)

    const left = k > 0
    const { upper, fore, upper2, fore2 } = shape
    point(p, rest, left ? BONE.armL : BONE.armR, left ? BONE.foreL : BONE.foreR, k * upper[0], upper[1], upper[2], w)
    point(p, rest, left ? BONE.foreL : BONE.foreR, left ? BONE.handL : BONE.handR, k * fore[0], fore[1], fore[2], w)
    point(p, rest, left ? BONE.armR : BONE.armL, left ? BONE.foreR : BONE.foreL, -k * upper2[0], upper2[1], upper2[2], w)
    point(p, rest, left ? BONE.foreR : BONE.foreL, left ? BONE.handR : BONE.handL, -k * fore2[0], fore2[1], fore2[2], w)

    // a stride keeps its legs
    const sink = shape.sink * (w + n[SNAP]) * n[STAND]
    if (sink < 1e-4) return
    p.hips[1] -= sink / 0.86
    placeJoints(now, p, rest, FINGER_START)
    this.leg(p, rest, 0, BONE.footL)
    this.leg(p, rest, 1, BONE.footR)
  }

  private leg(p: Pose, rest: RigRest, side: 0 | 1, foot: number): void {
    for (let i = 0; i < 3; i++) ankle[i] = was.pos[foot * 3 + i]
    for (let i = 0; i < 4; i++) sole[i] = was.turn[foot * 4 + i]
    solveLeg(p, now, rest, side, ankle, null, sole)
  }
}
