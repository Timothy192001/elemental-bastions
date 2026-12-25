// Natural human idle, walk, and sprint locomotion for a hero at home in their base (pure math over MotionBody).
// Keeps normal walking in the base on the real walk clip with relaxed, forward-and-back pendulum arms and grounded
// feet, instead of triggering the combat jog clip and rigid bent-back arms at standard base movement speed.

import { CALM_CLIP } from '../../game/calm-stance.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { clamp, quatBetween, quatCopy, quatInvMul, quatMix, quatMul, ramp } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT, type RigRest } from '../../game/motion-rig.ts'

const DEG = Math.PI / 180

const IDLE = makePose()
const WALK = makePose()
const JOG = makePose()
const OUT = makePose()
const JOINTS = makeJoints()
const Q = new Float32Array(12)
const ARMS = new Float64Array(12)

/** Smoothstep between a and b, clamped to [0, 1]. */
function smooth(x: number, a: number, b: number): number {
  const t = ramp(x, a, b)
  return t * t * (3 - 2 * t)
}

/** Unit vector in figure space (+X = left, +Y = up, +Z = forward) from lateral x and sagittal pitch (+ = forward). */
function segmentDir(out: Float64Array, i: number, x: number, pitch: number): void {
  const k = 1 / Math.sqrt(1 + x * x)
  out[i] = x * k
  out[i + 1] = -Math.cos(pitch) * k
  out[i + 2] = Math.sin(pitch) * k
}

/** Aim a bone toward a desired figure-space direction in ARMS[i..i+2], keeping axial twist natural. */
function aimSegment(p: Pose, bone: number, end: number, i: number, w: number): void {
  const { pos, turn } = JOINTS
  const a = bone * 3
  const b = end * 3
  quatBetween(Q, 0, pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], ARMS[i], ARMS[i + 1], ARMS[i + 2])
  quatMul(Q, 4, Q, 0, turn, bone * 4)
  quatInvMul(Q, 8, turn, PARENT[bone] * 4, Q, 4)
  quatMix(p.rot, bone * 4, p.rot, bone * 4, Q, 8, w)
  quatMul(turn, bone * 4, turn, PARENT[bone] * 4, p.rot, bone * 4)
}

/**
 * Natural human arm kinematics for idle, walk, and sprint.
 * - Idle: arms hang relaxed beside the hips with a soft ~16 deg elbow curve and clear robe gap.
 * - Walk: balanced opposite-phase pendulum swing (-18 deg back to +20 deg forward), relaxed 18-32 deg elbow flex,
 *   arms staying close and natural beside the body (never flared out or pinned behind the ribs).
 * - Sprint: fuller athletic swing and deeper ~55-65 deg runner elbow flex, still cleanly aligned.
 */
export function naturalArms(out: Float64Array, lead: number, moveW: number, sprintW: number): void {
  // Opposite-phase pendulum swing driven by right calf lead over left (in leg lengths).
  const swingAmp = (0.34 + 0.22 * sprintW) * moveW
  const rawSwing = swingAmp * Math.tanh(lead / 0.42)
  const lateralUpper = 0.165 + 0.025 * moveW + 0.02 * sprintW
  const lateralFore = 0.055 - 0.03 * sprintW

  for (let i = 0; i < 12; i += 6) {
    const side = i === 0 ? 1 : -1
    // Left arm swings forward when right leg leads (+lead); right arm opposes.
    const armSwing = rawSwing * side
    const bias = (-0.02 * (1 - moveW)) + (0.02 * moveW) - (0.08 * sprintW)
    const upperPitch = armSwing + bias

    // Soft natural elbow flex: slightly straighter on backswing, gently flexed on forward swing.
    const norm = swingAmp > 1e-4 ? armSwing / swingAmp : 0
    const walkFlex = 0.34 + 0.16 * Math.max(0, norm) - 0.08 * Math.max(0, -norm)
    const idleFlex = 0.28
    const sprintFlex = 1.02 + 0.14 * Math.max(0, norm)
    const elbowFlex = idleFlex * (1 - moveW) + (walkFlex * (1 - sprintW) + sprintFlex * sprintW) * moveW

    segmentDir(out, i, lateralUpper * side, upperPitch)
    segmentDir(out, i + 3, lateralFore * side, upperPitch + elbowFlex)
  }
}

/** Shape one city-hero pose for upright human posture, grounded legs, and relaxed natural arms. */
export function shapeCityPose(
  p: Pose,
  rest: RigRest,
  moveW: number,
  sprintW: number,
  turnRate: number,
  lookYaw: number,
  time: number,
): void {
  const P = placeJoints(JOINTS, p, rest, BONE.ballR + 1).pos

  // 1. Natural upright trunk posture: ~0.5 deg idle, ~2.5 deg walk, ~6 deg sprint.
  const neck = BONE.neck * 3
  const hip = BONE.pelvis * 3
  const pitch = Math.atan2(P[neck + 2] - P[hip + 2], P[neck + 1] - P[hip + 1])
  const targetLean = (0.5 + 2.1 * moveW + 3.4 * sprintW) * DEG
  const lift = (pitch - targetLean) * 0.92
  turnBone(p, BONE.pelvis, 1, 0, 0, -lift)
  turnBone(p, BONE.thighL, 1, 0, 0, lift)
  turnBone(p, BONE.thighR, 1, 0, 0, lift)
  turnBone(p, BONE.neck, 1, 0, 0, lift * 0.85)

  // 2. Subtle natural breathing at rest, gentle bank into turns, and relaxed head look.
  const breath = Math.sin(time * 1.7) * 0.011 * (1 - 0.5 * moveW)
  turnBone(p, BONE.spine2, 1, 0, 0, -breath)
  turnBone(p, BONE.spine3, 1, 0, 0, -breath * 0.7)

  const bank = clamp(-turnRate * 0.016 * moveW, -3.5 * DEG, 3.5 * DEG)
  if (Math.abs(bank) > 1e-4) {
    turnBone(p, BONE.spine1, 0, 0, 1, bank * 0.55)
    turnBone(p, BONE.spine2, 0, 0, 1, bank * 0.45)
  }

  const headTurn = clamp(lookYaw * 0.32, -0.35, 0.35)
  if (Math.abs(headTurn) > 1e-4) {
    turnBone(p, BONE.neck, 0, 1, 0, headTurn * 0.45)
    turnBone(p, BONE.head, 0, 1, 0, headTurn * 0.55)
  }

  // 3. Keep knees cleanly separated inside the robe while keeping boot soles level.
  if (moveW > 0.01) {
    const spread = 0.032 * moveW
    turnBone(p, BONE.thighL, 0, 0, 1, spread)
    turnBone(p, BONE.footL, 0, 0, 1, -spread)
    turnBone(p, BONE.thighR, 0, 0, 1, -spread)
    turnBone(p, BONE.footR, 0, 0, 1, spread)
  }

  // 4. Natural human arm swing in exact opposite phase to the legs.
  const lead = (P[BONE.calfR * 3 + 2] - P[BONE.calfL * 3 + 2]) / (rest.leg || 1)
  naturalArms(ARMS, lead, moveW, sprintW)
  placeJoints(JOINTS, p, rest, FINGER_START)
  aimSegment(p, BONE.armL, BONE.foreL, 0, 1)
  aimSegment(p, BONE.armR, BONE.foreR, 6, 1)
  placeJoints(JOINTS, p, rest, FINGER_START)
  aimSegment(p, BONE.foreL, BONE.handL, 3, 1)
  aimSegment(p, BONE.foreR, BONE.handR, 9, 1)

  // Keep wrists neutrally aligned with the forearm (palms naturally facing the body).
  quatCopy(p.rot, BONE.handL * 4, rest.turn, BONE.handL * 4)
  quatCopy(p.rot, BONE.handR * 4, rest.turn, BONE.handR * 4)
}

/** Smooth per-hero city locomotion state: normal human idle, walk, and sprint. */
export class CityWalk {
  private speed = 0
  private turn = 0
  private look = 0
  private phase = 0
  private time = 0

  /** Current smoothed locomotion weights (for inspection & tests). */
  get moveWeight(): number {
    return smooth(this.speed, 0.14, 0.85)
  }

  get sprintWeight(): number {
    return smooth(this.speed, 4.35, 5.45)
  }

  /** Apply clean human city gait over the motion body when the hero is calmly walking in their base. */
  update(dt: number, body: MotionBody, state: CaptainState): boolean {
    if (!state.calm || !state.grounded || !state.alive || state.downT >= 0 || state.flying || state.sliding) return false
    const step = Math.min(0.05, dt)
    if (!(step > 0)) return false

    this.time += step
    const kSpeed = 1 - Math.exp(-12 * step)
    const kTurn = 1 - Math.exp(-8 * step)
    const kLook = 1 - Math.exp(-7 * step)
    this.speed += (Math.max(0, state.speed) - this.speed) * kSpeed
    this.turn += (clamp(state.turnRate, -4, 4) - this.turn) * kTurn
    this.look += (clamp(state.lookYaw, -0.75, 0.75) - this.look) * kLook

    const moveW = this.moveWeight
    const sprintW = this.sprintWeight

    if (moveW > 0.002) {
      // Natural walking cadence: ~1.05 Hz at stroll, ~1.35 Hz at brisk base walk (3.9 m/s), ~1.68 Hz at sprint.
      const hz = 0.80 + 0.142 * Math.min(this.speed, 4.6) + 0.22 * sprintW
      this.phase = (this.phase + step * hz) % 1
    }

    const idleClip = (body.lib.named(CALM_CLIP) ?? body.lib.get('idle.earth')).clip
    const walkClip = body.lib.get('walk.f').clip
    const idleT = idleClip.duration > 0 ? this.time % idleClip.duration : 0
    samplePose(IDLE, idleClip, idleT)

    if (moveW <= 0.002) {
      copyPose(OUT, IDLE)
    } else {
      samplePose(WALK, walkClip, this.phase * walkClip.duration)
      if (sprintW > 0.002) {
        const jogClip = body.lib.get('jog.f').clip
        samplePose(JOG, jogClip, this.phase * jogClip.duration)
        mixPose(WALK, WALK, JOG, sprintW * 0.42)
      }
      mixPose(OUT, IDLE, WALK, moveW)
    }

    shapeCityPose(OUT, body.rest, moveW, sprintW, this.turn, this.look, this.time)
    copyPose(body.graph.pose, OUT)
    body.write(OUT, 1 - sprintW)
    return true
  }
}
