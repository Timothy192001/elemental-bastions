// The micro-motion on one body of the motion library: reads what it does, and lays the numbers of `motion.ts` and `gaze.ts`
// on the pose the library has just finished. The pose is changed where it lies (`graph.pose`), so whatever is laid over it
// afterwards (stances, emotes, reactions, cloth, the boots' last touch of the ground) starts from the living body. The
// library writes that pose afresh each tick from poses of its own: nothing adds up.
import type { MotionBody } from '../../game/motion-body.ts'
import { GRAPH } from '../../game/motion-graph.ts'
import { wrap } from '../../game/motion-math.ts'
import { copyPose, makePose, type Pose } from '../../game/motion-pose.ts'
import { Gaze, type Spot } from './gaze.ts'
import { layMicro, lookOf } from './lay.ts'
import { MicroMotion, shareIn } from './motion.ts'

/** What is needed of a `MotionDrive`. */
export interface Mover {
  readonly body: Pick<MotionBody, 'graph' | 'rest' | 'write'>
  readonly place: { readonly yaw: number; readonly vx: number; readonly vz: number }
}
/** What is needed of a `CaptainState`. */
export interface State {
  readonly alive: boolean
  readonly calm?: boolean
  readonly speed?: number
  readonly downT: number
  readonly stunned: boolean
  readonly flying: string
  /** where the game looks (radians from the way the body faces): in the city, and with no foe about, where the camera does */
  readonly lookYaw: number
  readonly foeDist: number
}

const look = { head: 0, chest: 0 }

export class Layer {
  readonly motion = new MicroMotion()
  readonly gaze: Gaze
  /** the library's pose before anything was laid on it, and the one it lies on now */
  private readonly kept = makePose()
  private laid: Pose | null = null
  private breaths = 0
  private sways = 0
  private readonly me = { x: 0, z: 0, yaw: 0 }

  readonly drive: Mover

  constructor(drive: Mover, seed = 1) {
    this.drive = drive
    this.gaze = new Gaze(seed)
  }

  /** After the library has posed the body, each frame. `x, z`: where it stands in the world. */
  update(dt: number, s: State, x: number, z: number, spots: readonly Spot[]): void {
    if (!(dt > 0)) return
    const { body, place } = this.drive
    const { graph } = body
    this.laid = null
    const cos = Math.cos(place.yaw)
    const sin = Math.sin(place.yaw)
    // One pair of lungs: the library's own count of breaths and of sways (it breathes quicker the harder it has worked).
    // They are not in its interface; without them this counts by itself.
    const own = graph as unknown as { breathT?: unknown; swayT?: unknown }
    const R = GRAPH.breath
    this.breaths = typeof own.breathT === 'number' ? own.breathT / R.time : this.breaths + (dt / R.time) * (1 + 0.75 * this.motion.effort)
    this.sways = typeof own.swayT === 'number' ? own.swayT / R.sway : this.sways + dt / R.sway
    const up = s.alive && s.downT < 0 && !s.stunned && !s.flying
    this.motion.update(dt, {
      vx: place.vx * cos - place.vz * sin,
      vz: place.vx * sin + place.vz * cos,
      yaw: place.yaw,
      fighting: /^(move|hit|evade|knock|blocked)/.test(graph.state),
      share: up ? shareIn(graph.state) : 0,
      breaths: this.breaths,
      sways: this.sways,
    })
    const w = this.motion.weight
    if (w <= 0) {
      this.gaze.update(dt, this.me, spots, null, false, false, 0, 0)
      return
    }
    lookOf(graph.pose, body.rest, look)
    this.me.x = x
    this.me.z = z
    this.me.yaw = place.yaw
    // (a guard keeps its eyes ahead)
    const free = s.foeDist === Infinity && !graph.state.startsWith('guard')
    const moving = Math.hypot(place.vx, place.vz) > 0.5
    this.gaze.update(dt, this.me, spots, wrap(s.lookYaw + Math.PI), free, moving, look.head, look.chest)
    // Track exertion without rewriting the moving arms and pelvis after foot IK.
    if ((graph.state === 'loco' && s.speed) || (s.calm && (s.speed || place.vx || place.vz))) return
    copyPose(this.kept, graph.pose)
    layMicro(graph.pose, body.rest, this.motion, this.gaze.turn * w)
    this.laid = graph.pose
    body.write(graph.pose, graph.loose)
  }

  /** The body as the library has it, at once. */
  dispose(): void {
    if (!this.laid) return
    copyPose(this.laid, this.kept)
    this.laid = null
    this.drive.body.write(this.kept, this.drive.body.graph.loose)
  }
}
