// The burst on one body: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { BURST, SHAPES, shown, snap, standing, type Shape } from './rules.ts'

/** the joints of the pose as it came, and as it is while it is changed */
const was = makeJoints()
const now = makeJoints()
const ankle = new Float32Array(3)
const sole = new Float32Array(4)

/** `n`: numbers that change each tick, kept in one array so that none of them makes garbage */
const T = 0, STAND = 1, LEFT = 2, W = 3, SNAP = 4

/** Turns a limb's bone so that its child lies in the direction (x, y, z), by `w` of the way. */
export function point(p: Pose, rest: RigRest, bone: number, child: number, x: number, y: number, z: number, w: number): void {
  const { pos } = placeJoints(now, p, rest, FINGER_START)
  const ax = pos[child * 3] - pos[bone * 3]
  const ay = pos[child * 3 + 1] - pos[bone * 3 + 1]
  const az = pos[child * 3 + 2] - pos[bone * 3 + 2]
  const cx = ay * z - az * y
  const cy = az * x - ax * z
  const cz = ax * y - ay * x
  const n = Math.sqrt(cx * cx + cy * cy + cz * cz)
  if (n < 1e-6) return
  turnBone(p, bone, cx / n, cy / n, cz / n, Math.atan2(n, ax * x + ay * y + az * z) * w)
}

/** Something else has the body: a blow of their own or of somebody else, a guard, a charge, a dash, a flight. */
function taken(s: CaptainState): boolean {
  return !s.alive || s.downT >= 0 || s.stunned || s.staggered || s.blocking || s.charging || s.comboStep >= 0 || s.cast !== '' || s.dodging || s.dashT >= 0 ||
    s.flipped || s.pounding || s.sliding || s.flying !== ''
}

export class Burst {
  shape: Shape = SHAPES.earth
  /** it is under way */
  on = false
  /** awakened when last seen; null: not seen yet */
  private awake: boolean | null = null
  private ending = false
  private readonly n = new Float64Array(5)

  /** 0..1: how much of it is on the body. */
  get weight(): number {
    return this.on ? this.n[W] : 0
  }

  /** Put somewhere else, or given to another fighter. */
  clear(): void {
    this.awake = null
    this.on = this.ending = false
  }

  /** What the game says of this body. `speed`: over the ground (m/s). `busy`: a move of the motion library has it. */
  tell(dt: number, s: CaptainState, el: ElementId, speed: number, busy: boolean): void {
    const { n } = this
    const awake = s.awakened === true
    // (one who is awakened when first seen has been for a while)
    if (awake && this.awake === false && !taken(s) && !busy) {
      this.shape = SHAPES[el]
      this.on = true
      this.ending = false
      n[T] = 0
      n[LEFT] = 1
      n[STAND] = s.grounded ? standing(speed) : 0
    }
    this.awake = awake
    if (!this.on) return
    // (the end of an Awakening is a move as well: Release)
    if (!awake || busy || taken(s)) this.ending = true
    if (this.ending) n[LEFT] -= dt / BURST.yield
    n[STAND] += ((s.grounded ? standing(speed) : 0) - n[STAND]) * (1 - Math.exp(-BURST.settle * dt))
    n[T] += dt * (1 + BURST.hurry * (1 - n[STAND]))
    if (n[T] >= BURST.end || n[LEFT] <= 0) {
      this.on = false
      return
    }
    n[W] = shown(n[T]) * n[LEFT]
    n[SNAP] = snap(n[T]) * n[LEFT] * BURST.over
  }

  /** Lay it over `p` in place. The boots stay where they stand. */
  lay(p: Pose, rest: RigRest): void {
    const { n, shape } = this
    const w = n[W]
    if (!this.on || w <= 0) return
    placeJoints(was, p, rest, FINGER_START)

    // the chest goes back over the hips; the neck takes most of it out again: the eyes stay on the foe
    const back = -shape.open * (w + n[SNAP])
    turnBone(p, BONE.spine1, 1, 0, 0, back * 0.25)
    turnBone(p, BONE.spine2, 1, 0, 0, back * 0.35)
    turnBone(p, BONE.spine3, 1, 0, 0, back * 0.4)
    turnBone(p, BONE.neck, 1, 0, 0, back * -0.4)
    turnBone(p, BONE.head, 1, 0, 0, back * -0.35)

    const { upper, fore } = shape
    point(p, rest, BONE.armL, BONE.foreL, upper[0], upper[1], upper[2], w)
    point(p, rest, BONE.foreL, BONE.handL, fore[0], fore[1], fore[2], w)
    point(p, rest, BONE.armR, BONE.foreR, -upper[0], upper[1], upper[2], w)
    point(p, rest, BONE.foreR, BONE.handR, -fore[0], fore[1], fore[2], w)

    // a stride keeps its legs
    const sink = shape.sink * (w + n[SNAP]) * n[STAND]
    if (sink < 1e-4 && sink > -1e-4) return
    p.hips[1] -= sink / 0.86
    placeJoints(now, p, rest, FINGER_START)
    this.leg(p, rest, 0, BONE.footL)
    this.leg(p, rest, 1, BONE.footR)
  }

  private leg(p: Pose, rest: RigRest, side: 0 | 1, foot: number): void {
    for (let k = 0; k < 3; k++) ankle[k] = was.pos[foot * 3 + k]
    for (let k = 0; k < 4; k++) sole[k] = was.turn[foot * 4 + k]
    solveLeg(p, now, rest, side, ankle, null, sole)
  }
}
