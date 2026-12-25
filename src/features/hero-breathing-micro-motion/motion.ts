// The small things a living body does all the time, as plain numbers (pure): how far the ribs fill and the shoulders rise,
// which leg has the weight, how late the shoulders come. `lay.ts` puts them on a pose. The library already breathes and
// shifts its weight a little (motion-graph.ts `finish`): this goes with that breath and that sway, never against them.
import { breathAt, weightAt } from '../../game/motion-follow.ts'
import { clamp, clamp01, ramp, smooth, wrap } from '../../game/motion-math.ts'

const DEG = Math.PI / 180

export const MICRO = {
  /** on top of the library's own. Radians of ribs and shoulders each way; the upper arms make room as the chest fills */
  breath: { ribs: 0.7 * DEG, shoulders: 1.1 * DEG, room: 0.9 * DEG },
  /** how much deeper at full effort (times), and how much of a breath still shows on the run: rested, and out of breath */
  effort: { deeper: 1.1, moving: [0.3, 0.75], build: 7, rest: 11, run: [3.6, 6.5] },
  /** the hips over the leg that stands (m), how far they drop there (m); that side's shoulder sinks (radians) */
  sway: { hips: 0.012, drop: 0.003, shoulders: 0.7 * DEG },
  /** the shoulders come late into a turn (radians per rad/s, at most) and the arms swing on past a stop (radians per m/s2,
   *  at most): one soft spring each (rad/s, share of critical damping), which goes past its place once */
  follow: { speed: 7.5, damp: 0.45, turn: 0.012, turnMost: 2.4 * DEG, swing: 0.0032, swingMost: 2.2 * DEG },
  /** seconds to come on, and to let go of the body when a move takes it */
  ease: { on: 0.6, off: 0.14 },
  /** what stays of it behind a raised guard */
  guard: 0.45,
} as const

/** What the body is doing now. */
export interface Doing {
  /** over the ground, m/s, in the figure's own directions: to its left, and ahead */
  vx: number
  vz: number
  /** the way it faces in the world (radians) */
  yaw: number
  /** a blow, a cast, a hit: work, whatever the feet do */
  fighting: boolean
  /** how much of the body is ours (`share`) */
  share: number
  /** breaths, and sways there and back, taken so far (the library's own count, so there is one pair of lungs) */
  breaths: number
  sways: number
}

/** How much of the body the micro-motion may have in this state of the library's graph (motion-graph.ts `state`). */
export function shareIn(state: string): number {
  if (/^(idle|loco|start|stop|pivot)$/.test(state)) return 1
  return state === 'land' ? 0.5 : /^guard(:loco)?$/.test(state) ? MICRO.guard : 0
}

interface Swing {
  x: number
  v: number
}
function swing(s: Swing, to: number, dt: number): number {
  const { speed, damp } = MICRO.follow
  s.v += ((to - s.x) * speed * speed - 2 * damp * speed * s.v) * dt
  return (s.x += s.v * dt)
}

export class MicroMotion {
  /** 0 = rested .. 1 = out of breath */
  effort = 0
  /** how much of all this shows now (0..1); the numbers below have it in them */
  weight = 0
  /** ribs open, both shoulders up, upper arms out from the sides (never in): radians */
  ribs = 0
  lift = 0
  room = 0
  /** hips over a leg (m, + = the left one) and down (m); the shoulders tipped toward that leg (radians) */
  hips = 0
  drop = 0
  tip = 0
  /** shoulders behind a turn (+ = to the left), arms ahead (radians) */
  late = 0
  arms = 0
  private on = 0
  private still = 1
  private first = true
  private yaw = 0
  private slowX = 0
  private slowZ = 0
  private readonly turn: Swing = { x: 0, v: 0 }
  private readonly ahead: Swing = { x: 0, v: 0 }

  update(time: number, d: Doing): void {
    // (a tab that comes back, or a body put somewhere else)
    const dt = Math.min(0.1, time)
    if (!(dt > 0)) return
    if (this.first) {
      this.yaw = d.yaw
      this.slowX = d.vx
      this.slowZ = d.vz
      this.first = false
    }
    const { breath: B, effort: E, sway: S, follow: F, ease } = MICRO
    const speed = Math.hypot(d.vx, d.vz)

    const work = d.fighting ? 1 : ramp(speed, E.run[0], E.run[1])
    this.effort += (work - this.effort) * (1 - Math.exp(-dt / (work > this.effort ? E.build : E.rest)))
    this.on = clamp(this.on + clamp(d.share - this.on, -dt / ease.off, dt / ease.on), 0, 1)
    this.still = clamp01(this.still + (speed < 0.25 ? dt / 0.7 : -dt / 0.25))
    const w = (this.weight = smooth(this.on))
    const still = smooth(this.still)

    const shows = still + (1 - still) * (E.moving[0] + (E.moving[1] - E.moving[0]) * this.effort)
    const deep = shows * w * (1 + E.deeper * this.effort)
    const b = breathAt(d.breaths)
    this.ribs = b * B.ribs * deep
    this.lift = b * B.shoulders * deep
    this.room = ((b + 1) / 2) * B.room * deep

    const s = weightAt(d.sways) * still * w
    this.hips = s * S.hips
    this.drop = Math.abs(s) * S.drop
    this.tip = s * S.shoulders

    // what is left of a change of speed once a slower memory of it is taken away (m/s2)
    const spin = clamp(wrap(d.yaw - this.yaw) / dt, -8, 8)
    this.yaw = d.yaw
    const k = 1 - Math.exp(-dt / 0.15)
    this.slowX += (d.vx - this.slowX) * k
    this.slowZ += (d.vz - this.slowZ) * k
    const late = clamp(-spin * F.turn, -F.turnMost, F.turnMost)
    const on = clamp((-(d.vz - this.slowZ) / 0.15) * F.swing, -F.swingMost, F.swingMost)
    const n = Math.ceil(dt * 120 - 1e-6)
    for (let i = 0; i < n; i++) {
      swing(this.turn, late, dt / n)
      swing(this.ahead, on, dt / n)
    }
    this.late = this.turn.x * w
    this.arms = this.ahead.x * w
  }
}
