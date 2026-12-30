// One other fighter's sprint: the player's own layers of it, laid on this body in the same order, with a memory of its own.
import type { Object3D } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import { refineSprint } from '../astra-ref-run-biomechanics-polish/sprint.ts'
import { flight } from '../astra-ref-sprinter-airborne/flight.ts'
import { Flight } from '../astra-sprint-flight-knee/flight.ts'
import { SprintPose } from '../astra-sprint-realism-v2/pose.ts'
import { Carriage } from '../astra-wave5-sprint-ref-strip-verify/pose.ts'
import { HandOver } from '../claude-run-cast-blend/blend.ts'
import { kindOf } from '../claude-run-cast-blend/rules.ts'
import { BOUNCE, Range, rise } from '../sprint-smooth-bounce/bounce.ts'
import { Leg } from '../sprint-smooth-bounce/stand.ts'
import { Rest } from './rest.ts'
import { SPRINT, falls, left, settle, stride } from './rules.ts'

type Stride = FullGraph & { readonly phase: number; readonly duty: number }

/** The settings that matter here. */
export interface Look { calm: boolean; low: boolean }

/** States in which the soles are on the floor; a body thrown or rolling falls as its clip has it. */
const ON_FOOT = /^(idle|loco|start|stop|pivot|guard)/

/** On the ground and nobody else's: no dodge, guard, blow taken or fall. */
const free = (s: CaptainState): boolean =>
  s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching && !s.charging && !s.blocking &&
  !s.stunned && !s.staggered && s.downT < 0 && s.dashT < 0

export class Runner {
  /** 1 = the player (who has these layers already), -1 = somebody else, 0 = not known yet */
  whose: -1 | 0 | 1 = 0
  /** for checks: ticks that were a sprint */
  ticks = 0
  private readonly knees = new Flight()
  private readonly trunk = new SprintPose()
  private readonly arms = new Carriage()
  private readonly hand = new HandOver()
  private readonly range = new Range()
  private readonly rest: Rest
  private readonly legs: Leg[] = []
  private readonly pelvis: Object3D | undefined
  /** how much of a sprint this tick is, how settled it is, and what the flight keeps of the hips' height */
  private weight = 0
  private steady = 0
  private come = 0
  private held = 0
  private locked = false
  private landing = false
  private vx = 0
  private vz = 0
  /** the even bounce: how far it has joined, and what it moved the hips by last (m) */
  private joined = 0
  private shift = 0
  /** the hips over the ground as shown last (m) */
  private tall = 0
  /** seconds since the last tick of a sprint */
  private since = Infinity

  constructor(private readonly drive: MotionDrive) {
    const { body } = drive
    this.knees.bind(body)
    this.trunk.bind(body)
    this.arms.bind(body)
    this.rest = new Rest(body)
    const bone = (n: string): Object3D | undefined => body.root.getObjectByName(n)
    this.pelvis = bone('pelvis')
    for (const s of ['l', 'r']) {
      const [thigh, calf, foot, ball] = [bone(`thigh_${s}`), bone(`calf_${s}`), bone(`foot_${s}`), bone(`ball_${s}`)]
      if (thigh && calf && foot && ball && calf.parent === thigh && foot.parent === calf) this.legs.push(new Leg(thigh, calf, foot, ball))
    }
  }

  /** Put somewhere else, or given to another fighter. */
  reset(): void {
    this.whose = 0
    this.weight = this.steady = this.come = this.held = this.joined = this.shift = 0
    this.locked = false
    this.since = Infinity
    this.knees.bind(this.drive.body)
    this.hand.reset()
    this.range.reset()
    this.rest.reset()
  }

  /** Before the body is posed. */
  before(dt: number, s: CaptainState, v: number): void {
    const { vx, vz, yaw } = this.drive.place
    this.held = 0
    this.locked = false
    this.weight = dt <= SPRINT.late && free(s) && v > SPRINT.speed[0] ? stride(v, (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / v) : 0
  }

  /** On the pose fresh from the graph, before it goes onto the bones. */
  lay(dt: number, body: MotionBody, look: Look): void {
    if (!(this.weight > 0) || body.graph.state !== 'loco') {
      this.come = 0
      return
    }
    this.come = Math.min(1, this.come + dt / SPRINT.join)
    this.weight *= ramp(this.come, 0, 1)
    this.rest.raw(body.graph.pose)
    this.held = flight(body, this.weight, false)
    if (!look.calm) refineSprint(body, this.weight, look.low)
  }

  /** Once the body is posed: trunk, arms and knees, and the way from one kind of moving to the next. */
  after(dt: number, s: CaptainState, v: number, look: Look): void {
    const { body, place, casting } = this.drive
    const { vx, vz, wishX, wishZ, yaw } = place
    const { graph } = body
    const run = this.weight > 0 && graph.state === 'loco' && !casting
    const dx = vx - this.vx
    const dz = vz - this.vz
    this.vx = vx
    this.vz = vz
    if (run) {
      this.since = 0
      this.ticks++
      this.steady = settle(this.steady, vx * wishX + vz * wishZ > SPRINT.true * v && dx * dx + dz * dz < SPRINT.push * dt * dt, dt)
      const k = ramp(this.steady, 0, 1) * this.weight
      if (k > 0 && !look.calm) {
        this.trunk.apply(body, k)
        this.arms.apply(body, k, false)
        this.knees.apply(body, place, k, (vx * Math.sin(yaw) + vz * Math.cos(yaw)) * dt)
        this.locked = k === 1
      }
      this.rest.shown()
    } else {
      this.steady = 0
      if (this.since > SPRINT.after) return
      this.since += dt
      if (this.since > SPRINT.after) {
        this.hand.reset()
        return
      }
    }
    if (run || kindOf(graph.state) === 2) {
      // into a blow or a cast, as the player's body goes (the shoulders' turn under it stays the player's alone)
      const { legs } = this.drive as unknown as { legs: number }
      this.hand.update(dt, body, v, legs, free(s), false)
    } else {
      this.hand.reset()
      if (s.alive && s.downT < 0) this.rest.lay(left(this.since))
    }
  }

  /** Before the soles are brought to the floor: a leg that stands is the graph's own, whatever swing was left in it. */
  hold(): void {
    this.landing = this.locked && this.knees.hold(this.drive.body)
  }

  /** Drawn as small as the crowd, a body is not brought to the floor and its bones' places in the world are old: nothing to
   *  even out, and nothing anybody could see of it. */
  far(): void {
    this.joined = this.shift = 0
    // (no fall is measured from a height that is not known)
    this.tall = -Infinity
    this.range.reset()
  }

  /** ... and after: that pulls a body in flight down onto its lower boot (it was at `y`), and here it goes up again. */
  ground(dt: number, y: number): void {
    const { root, rest } = this.drive.body
    const { vx, vz } = this
    const down = y - root.position.y
    if (down > 0) {
      const keep = this.landing && (vx * vx + vz * vz) * dt * dt > 0.09 * rest.leg * rest.leg ? 1 : this.held
      if (keep > 0) {
        root.position.y += down * keep
        root.updateMatrixWorld(true)
      }
    }
    this.even(dt)
    this.fall(dt)
  }

  /** A run that ends in mid-flight, by a guard or a stop, leaves the body in the air: it comes down as a body does. */
  private fall(dt: number): void {
    const { root } = this.drive.body
    const holder = root.parent
    if (!this.pelvis || !holder) return
    const floor = holder.matrixWorld.elements[13]
    let tall = this.pelvis.matrixWorld.elements[13] - floor
    if (this.since > 0 && this.since < SPRINT.caught && ON_FOOT.test(this.drive.body.graph.state)) {
      const up = this.tall - falls(this.since) * dt - tall
      if (up > 1e-3) {
        root.position.y += up / (holder.matrixWorld.elements[5] || 1)
        root.updateMatrixWorld(true)
        tall += up
      }
    }
    this.tall = tall
  }

  /** The hips' rise and fall as one curve, as `sprint-smooth-bounce` has it for the player. */
  private even(dt: number): void {
    const { body, casting } = this.drive
    const { root, rest } = body
    const holder = root.parent
    const { pelvis, legs, range } = this
    if (!pelvis || legs.length !== 2 || !holder) return
    const graph = body.graph as Stride
    const { phase, duty } = graph
    if (this.weight > 0 && graph.state === 'loco' && !casting && duty > 0.05 && duty < 0.4 && phase >= 0 && phase < 1) {
      const height = pelvis.matrixWorld.elements[13] - holder.matrixWorld.elements[13]
      range.see(phase, height)
      const tall = range.top - range.low
      if (range.ready && tall > BOUNCE.least) {
        const steep = Math.max(Math.abs(graph.legs.feet[0].gy), Math.abs(graph.legs.feet[1].gy)) / rest.leg
        this.joined = Math.min(1, this.joined + dt / BOUNCE.join)
        this.shift = (range.low + tall * rise(phase, duty) - height) * ramp(this.joined, 0, 1) * this.weight * ramp(steep, 0.12, 0.025)
      } else this.joined = this.shift = 0
    } else {
      if (!this.shift) return
      range.reset()
      this.joined = 0
      this.shift *= Math.exp(-dt / BOUNCE.leave)
    }
    let by = this.shift
    if (Math.abs(by) < 5e-4) {
      if (!this.joined) this.shift = 0
      return
    }
    // Past its time on the ground a boot that is still held may peel off it, straight up: the leg has no more to give.
    const over = this.joined > 0 && phase % 0.5 > duty
    for (let i = 0; i < 2; i++) {
      const leg = legs[i]
      leg.read()
      if (graph.legs.stands(i as 0 | 1)) {
        if (!over) by = Math.min(by, leg.room())
      }
      // a boot that has just left the ground is not pushed back into it
      else if (by < 0) by = Math.max(by, Math.min(0, holder.matrixWorld.elements[13] + rest.ball - leg.ball.matrixWorld.elements[13]))
    }
    this.shift = by
    root.position.y += by / (holder.matrixWorld.elements[5] || 1)
    for (let i = 0; i < 2; i++) if (graph.legs.stands(i as 0 | 1)) legs[i].stand(by, over ? Math.max(0, by - legs[i].room()) : 0)
    root.updateMatrixWorld(true)
  }
}
