// One body's about-turn, laid over the finished pose. The outside boot is planted ahead of the place where the body will
// stand still, and stays there: the same boot brakes them, and once they have turned over it, pushes them off the other way.
// Pure: a pose in, the same pose out; nothing is made in a tick.
import type { Object3D } from 'three'
import type { DrivePlace } from '../../game/motion-drive.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp, quatAxis, quatCopy, quatMix, quatMul, quatTurn, ramp, smooth, wrap } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { TURN, outside, strideAt } from './rules.ts'

const joints = makeJoints()
const ankle = new Float32Array(3)
const knee = new Float32Array(3)
/** 0: the boot as it is to stand, 4: a turn, 8: a tilt */
const sole = new Float32Array(12)
const off = new Float32Array(3)

/** A boot flat on the ground, toes ahead (figure space): the foot's turn, and the ankle from the ball. */
interface Flat {
  readonly turn: Float32Array
  readonly up: Float32Array
}
const flats = new WeakMap<RigRest, Flat>()
function flatOf(rest: RigRest): Flat {
  let f = flats.get(rest)
  if (f) return f
  const j = placeJoints(makeJoints(), restPose(makePose(), rest), rest, BONE.ballR + 1)
  f = { turn: new Float32Array(8), up: new Float32Array(6) }
  for (let i = 0; i < 2; i++) {
    const { foot, ball } = LEG_BONES[i]
    quatCopy(f.turn, i * 4, j.turn, foot * 4)
    for (let k = 0; k < 3; k++) f.up[i * 3 + k] = j.pos[foot * 3 + k] - j.pos[ball * 3 + k]
  }
  flats.set(rest, f)
  return f
}

/** All that changes from tick to tick, in one array so that no number is boxed. */
const N = 24
const [T, SPEED, BRAKE, YAW, DX, DZ, STOPX, STOPZ, OUT, FREE, BODY, QUIT, HIGH, OLD] = Array.from({ length: 14 }, (_, i) => i)

export class AboutTurn {
  /** under way (the pose is being changed) */
  on = false
  /** the outside leg: 0 left, 1 right */
  outer: 0 | 1 = 0
  /** the body's hip bone, once it has been looked for */
  pelvis: Object3D | null = null
  /** for checks: how many there were */
  turns = 0
  private known = false
  private leaving = false
  /** the stride's clock has been put right */
  private told = false
  private readonly n = new Float64Array(N)
  /** per boot (left, right): where its ball was as this began, from the body (x, height, z), then where it is planted (x, z) and which way the toes go */
  private readonly boots = new Float64Array(12)

  reset(): void {
    this.on = this.known = this.leaving = this.told = false
    this.n.fill(0)
  }

  /** How much of it is on the trunk (0..1). */
  get weight(): number {
    return this.on ? this.n[BODY] : 0
  }

  /** How much of the push-off's short flight there is (0..1): both boots are off the ground, and nothing may pull them down. */
  get flight(): number {
    if (!this.on || this.leaving || this.n[OUT] < 0) return 0
    return 1 - smooth(this.n[QUIT] * 1.2 - 0.2)
  }

  /** How high the body is to be drawn, once the boots have been put on the ground: `high` is how high it is then (hips, m).
   *  A turn often begins in the middle of a stride's flight, 10 to 40 cm up: they come down from there, not in one frame. */
  settle(high: number, dt: number): number {
    const { n } = this
    if (this.on && n[T] < TURN.land && n[HIGH] > 0) high = Math.max(high, n[HIGH] - TURN.fall * dt)
    n[HIGH] = high
    return high
  }

  /** One tick, before the pose is made: is there a turn, and where are they in it? */
  tell(place: DrivePlace, dt: number, may: boolean, leg: number): void {
    const { n } = this
    const { vx, vz, wishX, wishZ, yaw } = place
    const v = Math.sqrt(vx * vx + vz * vz)
    const spin = wrap(yaw - n[YAW])
    n[YAW] = yaw
    if (!this.on) {
      const w = Math.sqrt(wishX * wishX + wishZ * wishZ)
      const dx = n[DX]
      const dz = n[DZ]
      if (this.known && may && w > 0.5 && n[SPEED] >= TURN.from && v >= TURN.still && Math.abs(spin) > TURN.spin * dt &&
          (wishX * dx + wishZ * dz) / w < TURN.against && vx * dx + vz * dz > 0.9 * v) {
        this.on = true
        this.leaving = this.told = false
        this.turns++
        this.outer = outside(spin)
        n[T] = n[BODY] = n[QUIT] = 0
        n[BRAKE] = TURN.brake
        n[OUT] = n[FREE] = -1
        this.known = false
      } else {
        // the fastest they were lately, and the way they went then (a wish against it is a turn)
        this.known = may && v > 1
        n[SPEED] = Math.max(v, n[SPEED] - 30 * dt)
        if (this.known && w > 0.1 && vx * wishX + vz * wishZ > 0) {
          n[DX] = vx / v
          n[DZ] = vz / v
        } else if (!this.known) n[SPEED] = 0
        return
      }
    }
    // ---- under way
    const along = vx * n[DX] + vz * n[DZ]
    n[T] += dt
    const back = wishX * n[DX] + wishZ * n[DZ]
    if (!this.leaving && (!may || back > 0.2)) this.leaving = true
    if (this.leaving) {
      n[QUIT] += dt / TURN.quit
      if (n[QUIT] >= 1) this.reset()
      return
    }
    if (n[T] > dt * 1.5 && along > 0) n[BRAKE] += (clamp((n[SPEED] - along) / dt, TURN.brakes[0], TURN.brakes[1]) - n[BRAKE]) * 0.5
    n[SPEED] = along
    const stop = along > 0 ? (along * along) / (2 * n[BRAKE]) : 0
    n[STOPX] = place.x + n[DX] * stop
    n[STOPZ] = place.z + n[DZ] * stop
    const { boots, outer } = this
    const side = outer === 1 ? 1 : -1
    for (let i = 0; i < 2; i++) {
      const o = i * 6
      const mine = i === outer
      // (until it is down it goes where it will be needed)
      if (n[T] > (mine ? TURN.plant : TURN.down) + dt * 0.5 || (n[T] > dt * 1.5 && along <= 0)) continue
      const far = leg * (mine ? TURN.ahead : -TURN.behind)
      boots[o + 3] = n[STOPX] + n[DX] * far
      boots[o + 4] = n[STOPZ] + n[DZ] * far
      boots[o + 5] = Math.atan2(n[DX], n[DZ]) + side * TURN.toes[mine ? 0 : 1]
    }
    if (n[FREE] < 0 && along < -TURN.lift) n[FREE] = 0
    if (n[OUT] < 0 && (along < -TURN.gone || n[T] > TURN.most)) this.push()
    if (n[FREE] >= 0) n[FREE] += dt / TURN.stride
    if (n[OUT] >= 0) {
      n[OUT] += dt / TURN.stride
      n[QUIT] += dt / TURN.rise
      if (n[QUIT] >= 1 && n[OUT] >= 1 && n[FREE] * TURN.stride >= TURN.drives) {
        const sp = -along
        this.reset()
        n[YAW] = yaw
        n[SPEED] = sp
      }
    }
  }

  /** Where the stride's clock is to be put as the stride takes over from the turn, once (else -1): so that the boot that
   *  lands next is the inside one, and not the one that has just pushed off. */
  clock(state: string): number {
    if (!this.on || this.leaving || this.told || state === 'pivot' || this.n[SPEED] >= 0) return -1
    this.told = true
    return strideAt(this.outer)
  }

  /** The outside boot has done its work. */
  private push(): void {
    this.n[OUT] = 0
    if (this.n[FREE] < 0) this.n[FREE] = 0
  }

  /** Lay it over the pose. */
  lay(pose: Pose, rest: RigRest, place: DrivePlace, dt: number): void {
    const { n, boots, outer } = this
    const cs = Math.cos(place.yaw)
    const sn = Math.sin(place.yaw)
    const { pos } = joints
    placeJoints(joints, pose, rest, FINGER_START)
    if (n[T] <= dt * 1.01) {
      // where the stride had them
      for (let i = 0; i < 2; i++) {
        const b = LEG_BONES[i].ball * 3
        boots[i * 6] = pos[b] * cs + pos[b + 2] * sn
        boots[i * 6 + 1] = pos[b + 1]
        boots[i * 6 + 2] = pos[b + 2] * cs - pos[b] * sn
      }
    }
    const into = ramp(n[T], 0, TURN.into)
    const all = this.leaving ? 1 - smooth(n[QUIT]) : 1
    const body = into * (this.leaving ? all : 1 - smooth(n[QUIT]))
    n[BODY] = body
    this.trunk(pose, cs, sn, body)
    // (the legs are told anew from where the hips are now, to where the stride's own pose has the ankles)
    for (let i = 0; i < 2; i++) {
      const b = LEG_BONES[i].foot * 3
      n[OLD + i * 3] = pos[b]
      n[OLD + 1 + i * 3] = pos[b + 1]
      n[OLD + 2 + i * 3] = pos[b + 2]
    }
    this.hips(pose, body)
    placeJoints(joints, pose, rest, BONE.ballR + 1)
    let long = 0
    for (let i = 0; i < 2; i++) {
      const gone = i === outer ? n[OUT] : n[FREE]
      const k = all * (gone < 0 ? 1 : 1 - smooth(gone))
      const far = this.boot(pose, rest, place, i as 0 | 1, k, cs, sn)
      if (i === outer) long = far
    }
    if (n[OUT] < 0 && n[T] > TURN.down && n[SPEED] < 0 && long > TURN.long) this.push()
  }

  /** The trunk leans against the way they came, whichever way they face just now. */
  private trunk(pose: Pose, cs: number, sn: number, w: number): void {
    if (w <= 0.001) return
    const { n } = this
    const { pos } = joints
    const p = BONE.pelvis * 3
    const c = BONE.neck * 3
    const up = pos[c + 1] - pos[p + 1]
    // against the way they came, in the figure's own space
    const ax = -(n[DX] * cs - n[DZ] * sn)
    const az = -(n[DX] * sn + n[DZ] * cs)
    const pitch = Math.atan2(pos[c + 2] - pos[p + 2], up)
    const roll = Math.atan2(pos[c] - pos[p], up)
    const along = (az * TURN.lean - pitch) * w
    const across = (ax * TURN.lean - roll) * w
    const angle = Math.sqrt(along * along + across * across)
    if (angle < 1e-4) return
    const x = along / angle
    const z = -across / angle
    turnBone(pose, BONE.pelvis, x, 0, z, angle * TURN.hips)
    turnBone(pose, BONE.spine1, x, 0, z, angle * (1 - TURN.hips) * 0.6)
    turnBone(pose, BONE.spine2, x, 0, z, angle * (1 - TURN.hips) * 0.4)
    turnBone(pose, BONE.neck, x, 0, z, -angle * TURN.neck)
  }

  private hips(pose: Pose, w: number): void {
    const h = pose.hips
    const to = -TURN.sink
    if (h[1] > to) h[1] += (to - h[1]) * w
  }

  /** One boot: from where the stride had it to its place on the ground, there while it stands, and back into the stride.
   *  Returns how long the leg is (share of its length). */
  private boot(pose: Pose, rest: RigRest, place: DrivePlace, i: 0 | 1, k: number, cs: number, sn: number): number {
    const { n, boots, outer } = this
    const flat = flatOf(rest)
    const o = i * 6
    const mine = i === outer
    const { thigh, calf, foot, ball } = LEG_BONES[i]
    const { pos, turn } = joints
    const g = OLD + i * 3
    const u = smooth(n[T] / (mine ? TURN.plant : TURN.down))
    // the toes go round after the body once it has turned far enough over them
    const wx = boots[o + 3]
    const wz = boots[o + 4]
    const toe = clamp(wrap(boots[o + 5] - place.yaw), -TURN.twist, TURN.twist)
    boots[o + 5] = place.yaw + toe
    // from the body to the ball's place (world), and into the figure's own space
    const rx = boots[o] + (wx - place.x - boots[o]) * u
    const rz = boots[o + 2] + (wz - place.z - boots[o + 2]) * u
    const floor = place.ground(wx, wz) - place.y + rest.ball
    const lift = u < 1 ? 4 * u * (1 - u) * TURN.swing[mine ? 0 : 1] : 0
    const by = boots[o + 1] + (floor - boots[o + 1]) * u + lift
    const bx = rx * cs - rz * sn
    const bz = rx * sn + rz * cs
    // the heel comes up behind the body
    const h = thigh * 3
    const behind = clamp(-(bz - pos[h + 2]) / rest.leg, 0, 1)
    const heel = mine ? TURN.push * ramp(behind, 0.15, 0.6) : TURN.heel * ramp(behind, -0.1, 0.35)
    quatAxis(sole, 4, 0, 1, 0, toe)
    quatAxis(sole, 8, 1, 0, 0, heel)
    quatMul(sole, 4, sole, 4, sole, 8)
    quatTurn(off, 0, sole, 4, flat.up[i * 3], flat.up[i * 3 + 1], flat.up[i * 3 + 2])
    quatMul(sole, 0, sole, 4, flat.turn, i * 4)
    const w = k * smooth(n[T] / TURN.into)
    quatMix(sole, 0, turn, foot * 4, sole, 0, w)
    const s = k
    ankle[0] = n[g] + (bx + off[0] - n[g]) * s
    ankle[1] = n[g + 1] + (by + off[1] - n[g + 1]) * s
    ankle[2] = n[g + 2] + (bz + off[2] - n[g + 2]) * s
    if (!mine && n[FREE] > 0) {
      const x = (n[FREE] * TURN.stride) / TURN.drives
      if (x < 1) ankle[1] += TURN.drive * Math.sin(Math.PI * smooth(x)) * (this.leaving ? 1 - smooth(n[QUIT]) : 1)
    }
    // the knee over the toes; as much of the stride's own as there is of the stride
    const c = calf * 3
    const a = foot * 3
    const mx = pos[c] - (pos[h] + pos[a]) * 0.5
    const my = pos[c + 1] - (pos[h + 1] + pos[a + 1]) * 0.5
    const mz = pos[c + 2] - (pos[h + 2] + pos[a + 2]) * 0.5
    const m = Math.sqrt(mx * mx + my * my + mz * mz) || 1
    knee[0] = (mx / m) * (1 - w) + (Math.sin(toe) * 0.6 + (i === 0 ? 0.25 : -0.25)) * w
    knee[1] = (my / m) * (1 - w)
    knee[2] = (mz / m) * (1 - w) + w
    const lx = ankle[0] - pos[h]
    const ly = ankle[1] - pos[h + 1]
    const lz = ankle[2] - pos[h + 2]
    solveLeg(pose, joints, rest, i, ankle, knee, sole)
    // the toes stay flat under a heel that is up
    if (heel * w > 0.01) turnBone(pose, ball, Math.cos(toe), 0, -Math.sin(toe), -heel * w)
    return Math.sqrt(lx * lx + ly * ly + lz * lz) / rest.leg
  }
}
