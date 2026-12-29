// The knees of one body that comes out of a sprint. Where hips and boots are is up to the layers before this one; between
// them a leg has one freedom left, the way its knee points, and that is all that is changed here. Pure: a pose in, the
// same pose out, and nothing is made in a tick.
import type { DrivePlace } from '../../game/motion-drive.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { quatCopy, quatTurn } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, type RigRest } from '../../game/motion-rig.ts'
import { KNEE, onFoot } from './rules.ts'

const joints = makeJoints()
const ankle = new Float32Array(3)
const pole = new Float32Array(3)
const sole = new Float32Array(4)
const cap = new Float32Array(3)

/** Legs as they are made, folded the way a knee folds. The solver keeps the fold a leg comes with, even a wrong one, so a
 *  leg that came out turned round is laid anew from these. */
interface Sound {
  /** thigh and shin, left and right (turns in their parents' spaces) */
  readonly turns: Float32Array
  /** straight ahead, as each thigh has it: where its kneecap is */
  readonly caps: Float32Array
}
const sounds = new WeakMap<RigRest, Sound>()

function soundOf(rest: RigRest): Sound {
  let s = sounds.get(rest)
  if (s) return s
  s = { turns: new Float32Array(16), caps: new Float32Array(6) }
  const p = restPose(makePose(), rest)
  const j = placeJoints(makeJoints(), p, rest, BONE.ballR + 1)
  const back = new Float32Array(4)
  for (let i = 0; i < 2; i++) {
    const { thigh, calf } = LEG_BONES[i]
    for (let k = 0; k < 4; k++) back[k] = j.turn[thigh * 4 + k] * (k < 3 ? -1 : 1)
    quatTurn(s.caps, i * 3, back, 0, 0, 0, 1)
    turnBone(p, calf, 1, 0, 0, KNEE.fold)
    quatCopy(s.turns, i * 8, p.rot, thigh * 4)
    quatCopy(s.turns, i * 8 + 4, p.rot, calf * 4)
  }
  sounds.set(rest, s)
  return s
}

export class StopKnees {
  /** for checks: legs that had to be laid anew */
  mended = 0
  /** seconds this still goes on */
  private left = 0
  /** which way the knees pointed when last shown (unit, square to the leg; left, right) */
  private readonly was = new Float64Array(6)
  private known = false

  reset(): void {
    this.left = 0
    this.known = false
  }

  /** One tick. True when the pose was changed. */
  step(pose: Pose, rest: RigRest, place: DrivePlace, state: string, dt: number): boolean {
    if (!onFoot(state)) {
      this.reset()
      return false
    }
    if (state === 'stop') this.left = KNEE.after
    else if (this.left > 0) this.left = Math.max(0, this.left - dt)
    else if (place.vx * place.vx + place.vz * place.vz < KNEE.slow * KNEE.slow) {
      this.known = false
      return false
    }
    const act = this.left > 0 && this.known
    const { was } = this
    const pos = placeJoints(joints, pose, rest, BONE.ballR + 1).pos
    const sound = soundOf(rest)
    let changed = false
    for (let i = 0; i < 2; i++) {
      const o = i * 3
      const { thigh, calf, foot } = LEG_BONES[i]
      const h = thigh * 3
      const c = calf * 3
      const a = foot * 3
      // the line from hip to ankle (unit), and straight ahead square to it
      let lx = pos[a] - pos[h]
      let ly = pos[a + 1] - pos[h + 1]
      let lz = pos[a + 2] - pos[h + 2]
      const l = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1
      lx /= l
      ly /= l
      lz /= l
      const f = Math.sqrt(1 - lz * lz) || 1
      const fx = (-lx * lz) / f
      const fy = (-ly * lz) / f
      const fz = (1 - lz * lz) / f
      // the way the knee points: off that line
      let kx = pos[c] - pos[h]
      let ky = pos[c + 1] - pos[h + 1]
      let kz = pos[c + 2] - pos[h + 2]
      const s = kx * lx + ky * ly + kz * lz
      kx -= lx * s
      ky -= ly * s
      kz -= lz * s
      const out = Math.sqrt(kx * kx + ky * ky + kz * kz)
      const folded = out > KNEE.straight
      kx = folded ? kx / out : fx
      ky = folded ? ky / out : fy
      kz = folded ? kz / out : fz
      if (act) {
        let wrong = false
        const ahead = kx * fx + ky * fy + kz * fz
        if (ahead < KNEE.ahead) {
          // onto the edge of what a knee may do, on the side it is on
          const sx = kx - fx * ahead
          const sy = ky - fy * ahead
          const sz = kz - fz * ahead
          const w = Math.sqrt(1 - KNEE.ahead * KNEE.ahead) / (Math.sqrt(sx * sx + sy * sy + sz * sz) || 1)
          kx = fx * KNEE.ahead + sx * w
          ky = fy * KNEE.ahead + sy * w
          kz = fz * KNEE.ahead + sz * w
          wrong = true
        }
        // ... and there no faster than a knee turns
        const cos = was[o] * kx + was[o + 1] * ky + was[o + 2] * kz
        const angle = Math.acos(cos > 1 ? 1 : cos < -1 ? -1 : cos)
        const most = KNEE.turn * dt
        const sin = Math.sin(angle)
        if (angle > most && sin > 1e-3) {
          const u = Math.sin(angle - most) / sin
          const v = Math.sin(most) / sin
          kx = was[o] * u + kx * v
          ky = was[o + 1] * u + ky * v
          kz = was[o + 2] * u + kz * v
          wrong = folded
        }
        // a thigh turned round on its own line: the joints may lie right, and still the kneecap looks the other way
        quatTurn(cap, 0, joints.turn, thigh * 4, sound.caps[o], sound.caps[o + 1], sound.caps[o + 2])
        if (wrong || cap[0] * kx + cap[1] * ky + cap[2] * kz < KNEE.ahead) {
          const { turns } = sound
          ankle[0] = pos[a]
          ankle[1] = pos[a + 1]
          ankle[2] = pos[a + 2]
          pole[0] = kx
          pole[1] = ky
          pole[2] = kz
          quatCopy(sole, 0, joints.turn, foot * 4)
          quatCopy(pose.rot, thigh * 4, turns, i * 8)
          quatCopy(pose.rot, calf * 4, turns, i * 8 + 4)
          placeJoints(joints, pose, rest, BONE.ballR + 1)
          solveLeg(pose, joints, rest, i as 0 | 1, ankle, pole, sole)
          this.mended++
          changed = true
        }
      }
      was[o] = kx
      was[o + 1] = ky
      was[o + 2] = kz
    }
    this.known = true
    return changed
  }
}
