// Watches the player's own body as it was last drawn: where each heel and ball of the foot comes down (rules.ts
// `BootContact`), how fast the hands and feet move against the hips (the cloth's rustle and a sleeve's snap), and which
// side of the body a foot is on (a step a touch to the left or right). It reads the bones' world matrices and nothing
// else, into fixed arrays: a frame makes no garbage.
import type * as THREE from 'three'
import { BootContact, FALL, FOLEY, Flap, Rustle } from './rules.ts'

/** The player's body, as much as is used of game/captain.ts's `Captain` (a match's fighter and the city's hero alike). */
export interface Body {
  readonly root: THREE.Object3D
  readonly animator: {
    touching(): {
      readonly boots: readonly { readonly foot: THREE.Object3D; readonly ball: THREE.Object3D }[]
      readonly parts: readonly { readonly bone: THREE.Object3D }[]
    }
  }
}

/** Told by the ear, as it happens. */
export interface Heard {
  /** Boot `boot` (0 left, 1 right) came down: `kind` FALL.first or FALL.second, `heel` which part came first, how fast it
   *  fell (m/s), how fast the body goes (m/s), and where it is to the ear (-1 left .. 1 right). */
  foot(boot: number, kind: number, heel: boolean, flat: boolean, fell: number, speed: number, pan: number): void
  /** A sleeve snapped, this loud. */
  flap(hand: number, loud: number, pan: number): void
}

// bones in the arrays below, three numbers each
const HEEL_L = 0
const BALL_L = 1
const HEEL_R = 2
const BALL_R = 3
const HAND_L = 4
const HAND_R = 5
const BONES = 6

export class Ear {
  readonly boots = [new BootContact(), new BootContact()] as const
  readonly rustle = new Rustle()
  readonly flaps = [new Flap(), new Flap()] as const
  /** for checks */
  readonly made = { falls: 0, seconds: 0, flaps: 0, shuffles: 0, held: 0 }
  /** m/s of the body over the ground, eased */
  speed = 0
  /** s in which no step is told: a landing, a roll; and s a jump may still last */
  quiet = 0
  aloft = 0
  /** mean speed of hands and feet against the hips, this frame (m/s) */
  arms = 0
  legs = 0
  private body: Body | null = null
  private readonly bones: (THREE.Object3D | null)[] = new Array<THREE.Object3D | null>(BONES).fill(null)
  private readonly last = new Float64Array(BONES * 3).fill(NaN)
  private readonly rel = new Float64Array(BONES)
  private rx = NaN
  private ry = NaN
  private rz = NaN
  private vx = 0
  private vy = 0
  private vz = 0

  get wearing(): Body | null {
    return this.body
  }

  /** Listen to this body from now on (null: nobody). Only here is anything looked up. */
  wear(body: Body | null): boolean {
    if (body === this.body) return !!body
    this.body = body
    this.bones.fill(null)
    this.reset()
    if (!body) return false
    const t = body.animator.touching()
    if (t.boots.length < 2) {
      this.body = null
      return false
    }
    this.bones[HEEL_L] = t.boots[0].foot
    this.bones[BALL_L] = t.boots[0].ball
    this.bones[HEEL_R] = t.boots[1].foot
    this.bones[BALL_R] = t.boots[1].ball
    for (const p of t.parts) {
      if (p.bone.name === 'hand_l') this.bones[HAND_L] = p.bone
      else if (p.bone.name === 'hand_r') this.bones[HAND_R] = p.bone
    }
    return true
  }

  /** Nothing heard before this is the same step (a new screen, a respawn, the first frame). */
  reset(): void {
    this.last.fill(NaN)
    this.rel.fill(0)
    this.rx = this.ry = this.rz = NaN
    this.vx = this.vy = this.vz = 0
    this.speed = this.arms = this.legs = 0
    for (const b of this.boots) b.reset()
    for (const f of this.flaps) f.reset()
    this.rustle.reset()
  }

  /** The body has stopped being heard (a paused match, a menu): the cloth settles, nothing else moves. */
  rest(dt: number): void {
    this.rustle.step(dt, 0, 0)
    this.rx = NaN
  }

  /** Each frame while the body is out there. */
  step(dt: number, to: Heard): void {
    const { body } = this
    if (!body || !(dt > 0)) return
    this.quiet -= dt
    this.aloft -= dt
    const re = body.root.matrixWorld.elements
    const x = re[12]
    const y = re[13]
    const z = re[14]
    const first = this.rx !== this.rx
    const dx = x - this.rx
    const dy = y - this.ry
    const dz = z - this.rz
    this.rx = x
    this.ry = y
    this.rz = z
    // (the first look, a respawn, a body carried off by the game in one go)
    if (first || !(dx * dx + dz * dz < 9)) {
      for (const b of this.boots) b.reset()
      this.last.fill(NaN)
      this.vx = this.vy = this.vz = 0
      return
    }
    const k = Math.min(1, dt * 14)
    const ivx = dx / dt
    const ivy = dy / dt
    const ivz = dz / dt
    this.vx += (ivx - this.vx) * k
    this.vy += (ivy - this.vy) * k
    this.vz += (ivz - this.vz) * k
    this.speed = Math.sqrt(this.vx * this.vx + this.vz * this.vz)
    // each limb's speed against the hips' own, this frame
    const { bones, last, rel } = this
    for (let i = 0; i < BONES; i++) {
      const b = bones[i]
      if (!b) {
        rel[i] = 0
        continue
      }
      const e = b.matrixWorld.elements
      const j = i * 3
      const lx = last[j]
      const ux = (e[12] - lx) / dt - ivx
      const uy = (e[13] - last[j + 1]) / dt - ivy
      const uz = (e[14] - last[j + 2]) / dt - ivz
      rel[i] = lx === lx ? Math.sqrt(ux * ux + uy * uy + uz * uz) : 0
      last[j] = e[12]
      last[j + 1] = e[13]
      last[j + 2] = e[14]
    }
    // (a limb that moves 40 m/s against the hips is a pose put on in one go, not a movement)
    const arms = 0.5 * (cap(rel[HAND_L]) + cap(rel[HAND_R]))
    const legs = 0.5 * (cap(rel[BALL_L]) + cap(rel[BALL_R]))
    this.arms = arms
    this.legs = legs
    this.rustle.step(dt, arms, legs)
    // which way is the body's left, flat on the ground (its +X: motion-rig.ts)
    let ax = re[0]
    let az = re[2]
    const al = Math.sqrt(ax * ax + az * az) || 1
    ax /= al
    az /= al
    for (let h = 0; h < 2; h++) {
      const loud = this.flaps[h].step(dt, cap(rel[HAND_L + h]))
      if (loud > 0) {
        this.made.flaps++
        to.flap(h, loud, h === 0 ? -0.18 : 0.18)
      }
    }
    const air = this.aloft > 0 || Math.abs(this.vy) > 3.2
    for (let i = 0; i < 2; i++) {
      const heel = bones[i * 2]!.matrixWorld.elements
      const ball = bones[i * 2 + 1]!.matrixWorld.elements
      const boot = this.boots[i]
      const r = boot.step(dt, heel[12], heel[13], heel[14], ball[12], ball[13], ball[14])
      if (r === FALL.none) continue
      if (air || this.quiet > 0) {
        this.made.held++
        continue
      }
      // a touch to whichever side of the body the boot is on (the body's left is the ear's left from behind)
      const side = ((ball[12] - x) * ax + (ball[14] - z) * az) / 0.28
      const pan = -0.14 * (side > 1 ? 1 : side < -1 ? -1 : side)
      if (r === FALL.first) {
        this.made.falls++
        if (this.speed < FOLEY.contact.still_body) this.made.shuffles++
      } else this.made.seconds++
      to.foot(i, r, boot.first === 0, boot.flat, boot.fell, this.speed, pan)
    }
  }
}

const cap = (v: number): number => (v < 25 ? v : 0)
