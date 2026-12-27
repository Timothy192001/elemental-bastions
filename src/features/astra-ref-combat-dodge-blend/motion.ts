import type { CaptainState } from '../../game/captain.ts'
import type { DrivePlace } from '../../game/motion-drive.ts'
import { clamp, ramp, springTo } from '../../game/motion-math.ts'
import { copyPose, layerPose, makePose, parentTurn, type Pose } from '../../game/motion-pose.ts'
import { BONE, MASK } from '../../game/motion-rig.ts'
import { clipTime, samplePose } from '../../game/motion-clip.ts'
import type { MotionClip, MotionGraph, MoveShow } from '../../game/motion-types.ts'

// A transition fades the entire upper body. During a sustained charge
// keep a little shoulder swing and distribute the twist up the spine.
const upper = MASK.upper.map(weight => weight > 0 ? 1 : 0)
const gather = MASK.upper.map(weight => weight * .9)

// Shortest-path normalized quaternion mix. Keep the weights in this
// loop: passing each one to a helper boxes it on Node 22.
function mixUpper(pose: Pose, target: Pose, mask: Float32Array, weight: number): void {
  const a = pose.rot, b = target.rot
  for (let bone = BONE.spine1; bone < mask.length; bone++) {
    const t = mask[bone] * weight
    if (!t) continue
    const i = bone * 4
    const dot = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3]
    const u = dot < 0 ? -t : t
    const x = (1 - t) * a[i] + u * b[i]
    const y = (1 - t) * a[i + 1] + u * b[i + 1]
    const z = (1 - t) * a[i + 2] + u * b[i + 2]
    const w = (1 - t) * a[i + 3] + u * b[i + 3]
    const k = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
    a[i] = x * k
    a[i + 1] = y * k
    a[i + 2] = z * k
    a[i + 3] = w * k
  }
}

/** One player's pose history. Travel is in world space, independent of aim. */
export class CombatMotion {
  private readonly sample = makePose()
  private readonly previous = makePose()
  private readonly from = makePose()
  serial = -1
  private elapsed = 0
  private span = 0
  private readonly parent = new Float32Array(4)
  private readonly leanX = { x: 0, v: 0 }
  private readonly leanZ = { x: 0, v: 0 }
  private vx = 0
  private vz = 0
  private catchTime = 1
  private primed = false

  reset(): void {
    this.primed = false
    this.serial = -1
    this.vx = this.vz = this.span = 0
    this.leanX.x = this.leanX.v = this.leanZ.x = this.leanZ.v = 0
    this.catchTime = 1
  }

  // Run the normal graph all the way through contact and swing. Only then
  // give the cast the chest, arms and fingers, on the game's strike clock.
  cast(graph: MotionGraph, dt: number, clip: MotionClip | null, move: MoveShow | null, s: CaptainState): void {
    const serial = move?.serial ?? -1
    const pose = graph.pose
    if (serial !== this.serial) {
      this.serial = serial
      this.elapsed = 0
      this.span = !this.primed ? 0 : clip ? .12 : .19
      copyPose(this.from, this.previous)
    }
    if (clip && move) {
      const time = move.t
      graph.shown.clip = clip
      graph.shown.t = clipTime(clip.clip, time)
      samplePose(this.sample, clip.clip, time)
      // Leave some shoulder swing in a sustained charge. On release,
      // align the chest to the strike independently of the hips.
      if (s.charging && clip.clip.loop) mixUpper(pose, this.sample, gather, 1)
      else layerPose(pose, pose, this.sample, 1)
      // Short lead-ins still reach full extension on the strike frame.
      if (!clip.clip.loop && clip.strike > 0)
        this.span = Math.min(this.span, this.elapsed + Math.max(0, clip.strike - time))
    }
    // A dodge needs the arms tucked before the body rolls.
    if (s.dodging || s.dashT >= 0) this.span = Math.min(this.span, this.elapsed + .06)
    if (this.elapsed < this.span) {
      this.elapsed += dt
      mixUpper(pose, this.from, upper, 1 - ramp(this.elapsed, 0, this.span))
    }
    copyPose(this.previous, pose)
    this.primed = true
  }

  step(dt: number, s: CaptainState, p: DrivePlace, graph: MotionGraph, casting: boolean, low: boolean): void {
    const evade = s.dodging || s.dashT >= 0
    const { vx, vz, yaw } = p
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const speed = Math.sqrt(vx * vx + vz * vz)
    let x = 0, z = 0
    if (evade) {
      // A step can turn into a roll. Let the tumble clip take over the tuck.
      const tilt = s.dodging && s.dodgeRoll && !s.dodgeAir ? .045 : .18
      const sign = s.dashBack ? -1 : 1
      x = tilt * (s.dodging ? s.dodgeX : speed > 1 ? vx / speed : sign * sin)
      z = tilt * (s.dodging ? s.dodgeZ : speed > 1 ? vz / speed : sign * cos)
      this.catchTime = 0
    } else if (s.grounded) {
      // Catch the weight once on contact, even if an air dash ended earlier.
      this.catchTime += dt
      const dip = .09 * ramp(this.catchTime, 0, .055) * (1 - ramp(this.catchTime, .055, .22))
      x = dip * sin
      z = dip * cos
      const old = Math.sqrt(this.vx * this.vx + this.vz * this.vz)
      const running = ramp(Math.min(speed, old), 2.8, 5)
      if (running > 0) {
        // Signed change of travel heading. Keep this small beside the existing
        // running lean. During casts the chest follows the clip.
        const turn = (vx * this.vz - vz * this.vx) / (speed * old)
        const bank = running * clamp(turn / (dt * 5), -1, 1) * (casting ? .115 : .055)
        x += bank * vz / speed
        z -= bank * vx / speed
      }
    }
    this.vx = evade || !s.grounded ? 0 : vx
    this.vz = evade || !s.grounded ? 0 : vz

    // Keep a little of the runner's forward drive through the wind-up.
    const run = casting && !evade ? ramp(speed, 2.4, 5) : 0
    if (run > 0 && !low) {
      x += .075 * run * vx / speed
      z += .075 * run * vz / speed
    }
    const ease = evade ? .09 : .14
    const dx = springTo(this.leanX, x, ease, dt)
    const dz = springTo(this.leanZ, z, ease, dt)
    const pose = graph.pose
    if (dx * dx + dz * dz > 1e-8) {
      const ahead = dz * cos + dx * sin
      const roll = dz * sin - dx * cos
      this.tilt(pose, BONE.spine1, ahead, roll, .55)
      this.tilt(pose, BONE.spine2, ahead, roll, .45)
      this.tilt(pose, BONE.neck, ahead, roll, -.78)
    }
  }

  // Small figure-space rotation expressed in the joint parent's axes.
  private tilt(pose: Pose, bone: number, pitch: number, roll: number, share: number): void {
    const q = this.parent
    parentTurn(q, 0, pose, bone)
    const x = q[0], y = q[1], z = q[2], w = q[3]
    const a = pitch * share * .5, b = roll * share * .5
    const dx = a * (1 - 2 * (y * y + z * z)) + b * 2 * (x * z - y * w)
    const dy = a * 2 * (x * y - z * w) + b * 2 * (y * z + x * w)
    const dz = a * 2 * (x * z + y * w) + b * (1 - 2 * (x * x + y * y))
    const c = Math.sqrt(1 - a * a - b * b)
    const r = pose.rot, i = bone * 4
    const rx = r[i], ry = r[i + 1], rz = r[i + 2], rw = r[i + 3]
    r[i] = c * rx + dx * rw + dy * rz - dz * ry
    r[i + 1] = c * ry + dy * rw + dz * rx - dx * rz
    r[i + 2] = c * rz + dz * rw + dx * ry - dy * rx
    r[i + 3] = c * rw - dx * rx - dy * ry - dz * rz
  }
}
