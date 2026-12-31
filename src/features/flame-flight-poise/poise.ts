// A flight on jets on one body: laid over the finished pose, on its way to the bones.
import type { CaptainState } from '../../game/captain.ts'
import { HOLD } from '../../game/motion-drive.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { ease, HOVER, POISE, swing, wanted } from './rules.ts'

const RAD = Math.PI / 180
const joints = makeJoints()
/** `n`: numbers that change each tick, kept in one array so that none of them makes garbage */
const BODY = 0, LEGS = 2, SHARE = 4, AHEAD = 5, GAIN = 6, TIME = 7

/** How the line from joint a down to joint b hangs, about the figure's left-right line: + ahead (radians). */
const hang = (pos: Float32Array, a: number, b: number): number => Math.atan2(pos[b * 3 + 2] - pos[a * 3 + 2], pos[a * 3 + 1] - pos[b * 3 + 1])

export class Poise {
  private readonly n = new Float64Array(8)

  /** 0..1: how much of it is on the body. */
  get weight(): number {
    return ease(this.n[SHARE])
  }

  /** Where the body is between hanging still (0) and stretched out (1). */
  get lean(): number {
    return this.n[BODY]
  }

  /** Put somewhere else, or given to another fighter. */
  clear(): void {
    this.n.fill(0)
  }

  /** What the game says of this body. `playing`: the clip that has it; `ahead`: m/s the way it faces. */
  tell(dt: number, s: CaptainState, playing: string, ahead: number): void {
    const n = this.n
    // (flying on jets, and nothing else has the body)
    const on = s.flying === 'jet' && s.alive && s.downT < 0 && !s.stunned && !s.staggered && !s.dodging && s.dashT < 0 && (playing === HOLD.jet[0] || playing === HOLD.jet[1])
    if (on && n[SHARE] <= 0) {
      // (the jets light in a run as well as from a stand: begin where that pace belongs, not at rest)
      n[AHEAD] = ahead
      n[GAIN] = 0
      n[BODY] = n[LEGS] = wanted(ahead, 0)
      n[BODY + 1] = n[LEGS + 1] = 0
    }
    n[SHARE] = on ? Math.min(1, n[SHARE] + dt / POISE.into) : Math.max(0, n[SHARE] - dt / POISE.out)
    if (n[SHARE] <= 0) return
    n[TIME] += dt
    n[GAIN] += ((ahead - n[AHEAD]) / dt - n[GAIN]) * (1 - Math.exp(-POISE.feel * dt))
    n[AHEAD] = ahead
    // (once the jets are out the body only lets go: the fall and the landing are the game's)
    const to = on ? wanted(ahead, n[GAIN]) : n[BODY]
    swing(n, BODY, to, POISE.body.hz, POISE.body.damp, dt)
    swing(n, LEGS, on ? to : n[LEGS], POISE.legs.hz, POISE.legs.damp, dt)
  }

  /** Lay it over `p` in place. The hips stay where they are: the body turns about them. */
  lay(p: Pose, rest: RigRest): void {
    const n = this.n
    const w = this.weight
    if (w <= 0) return
    const { pos } = placeJoints(joints, p, rest, FINGER_START)
    const still = 1 - Math.min(1, Math.max(0, n[BODY]))

    // the whole body, as one: from the clip's lean toward the one wanted, or on past it
    const sway = POISE.sway * Math.sin(n[TIME] * POISE.swayHz * Math.PI * 2)
    // (the line from the hips to the neck points up: ahead is what a hanging one calls behind)
    const trunk = -hang(pos, BONE.neck, BONE.pelvis)
    const back = ((HOVER.trunk + sway * still) * RAD - trunk) * (1 - n[BODY]) * w
    turnBone(p, BONE.pelvis, 1, 0, 0, back)
    turnBone(p, BONE.neck, 1, 0, 0, -back * POISE.neck)
    turnBone(p, BONE.head, 1, 0, 0, -back * (1 - POISE.neck))

    const open = HOVER.arms * RAD * (1 - n[BODY]) * w
    turnBone(p, BONE.armL, 0, 0, 1, open)
    turnBone(p, BONE.armR, 0, 0, 1, -open)

    // the legs hang from it and come later
    const drift = POISE.drift * Math.sin(n[TIME] * POISE.driftHz * Math.PI * 2) * still
    const k = 1 - n[LEGS]
    for (let side = 0; side < 2; side++) {
      const leg = LEG_BONES[side]
      const thigh = hang(pos, leg.thigh, leg.calf)
      const shin = hang(pos, leg.calf, leg.foot)
      const swung = side === 0 ? drift : -drift
      // how much further ahead than in the clip they are to hang; what the hips have turned is on them already (+ takes them back)
      const up = ((HOVER.thighs[side] + swung) * RAD - thigh) * k * w
      // (out past the clip a leg swings as one: its knee has next to nothing left to straighten)
      const low = k < 0 ? up : ((HOVER.shins[side] + swung * 1.5) * RAD - shin) * k * w
      turnBone(p, leg.thigh, 1, 0, 0, -up - back)
      turnBone(p, leg.calf, 1, 0, 0, up - low)
    }
  }
}
