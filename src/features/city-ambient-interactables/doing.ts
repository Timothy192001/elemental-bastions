// What the hero is doing with one of the things, second by second (pure): a few steps to the spot, a turn, the doing
// itself, and letting go. A push of the stick ends it at any time; nothing here ever holds the player.
import { clamp01, smooth, wrap } from '../../game/motion-math.ts'
import type { WalkerInput } from '../../bases/walker/index.ts'
import type { Kind, Spot } from './places.ts'

export const DOING = {
  /** s each takes once the hero stands right; the bench: s until they sit */
  seconds: { bell: 2.5, bird: 2.6, brazier: 1.7, bench: 0.95 } as Readonly<Record<Kind, number>>,
  /** when the bell is struck, the brazier catches, and the hand strokes the bird */
  strikes: [0.78, 1.72],
  catches: 0.85,
  strokes: [0.62, 1.15, 1.68],
  /** s for the body to be taken and handed back, and at once when they walk off */
  ease: 0.3,
  cut: 0.24,
  /** a push this far of the stick means it; one that was held as it began counts after `held` s */
  push: 0.25,
  held: 0.8,
  /** the way there: near enough (m), the longest it may take (s), and how far off is no use (m) */
  near: 0.07,
  walk: 1.6,
  lost: 0.4,
  /** rad/s of the turn */
  turn: 6.5,
} as const

export type Phase = 'go' | 'turn' | 'do' | 'leave'
/** What is needed of a walker's state. */
export interface Body { x: number; z: number; yaw: number; speed: number; turnRate: number }

export class Doing {
  phase: Phase = 'go'
  /** s into the doing; on the bench it runs back as they get up */
  t = 0
  /** how much of the body is ours, 0..1 */
  weight = 0
  over = false
  private clock = 0
  private from = 0
  private left = 0
  private held: boolean | null = null

  readonly kind: Kind
  readonly index: number
  readonly spot: Spot

  constructor(kind: Kind, index: number, spot: Spot) {
    this.kind = kind
    this.index = index
    this.spot = spot
  }

  get seated(): boolean {
    return this.kind === 'bench' && this.phase === 'do'
  }

  /** Lets go: from the bench they rise first. */
  stop(): void {
    if (this.phase === 'leave' || this.over) return
    if (this.phase !== 'do') return void (this.over = true)
    this.phase = 'leave'
    this.from = this.weight
    this.t = Math.min(this.t, DOING.seconds[this.kind])
    this.left = this.kind === 'bench' ? this.t : DOING.cut
  }

  /** Before the walker's step: `input` as the hands gave it, changed in place to what the legs should do. */
  steer(dt: number, s: Body, input: WalkerInput, camYaw: number): void {
    if (this.over) return
    this.clock += dt
    const pushed = Math.hypot(input.moveX, input.moveY) > DOING.push
    this.held ??= pushed
    if (!pushed) this.held = false
    if (pushed && (!this.held || this.clock > DOING.held)) this.stop()
    // put somewhere else (the map's "Run there", another view)
    if (this.phase !== 'go' && Math.hypot(s.x - this.spot.x, s.z - this.spot.z) > 0.6) this.over = true
    if (this.over) return
    if (this.phase === 'leave') {
      // off the bench the legs are needed to stand up with
      if (this.kind === 'bench' && this.left > DOING.cut) input.moveX = input.moveY = 0
      return
    }
    input.moveX = input.moveY = 0
    input.sprint = false
    if (this.phase !== 'go') return
    const dx = this.spot.x - s.x
    const dz = this.spot.z - s.z
    const d = Math.hypot(dx, dz)
    if (d < DOING.near || this.clock > DOING.walk) {
      if (d > DOING.lost) this.over = true
      else this.phase = 'turn'
      return
    }
    // the world's way there, as the stick would have to be pushed from where the camera looks
    const k = Math.min(0.75, Math.max(0.22, d * 1.5)) / d
    const [sin, cos] = [Math.sin(camYaw), Math.cos(camYaw)]
    input.moveX = (-dx * cos + dz * sin) * k
    input.moveY = (dx * sin + dz * cos) * k
  }

  /** After it. */
  settle(dt: number, s: Body): void {
    if (this.over || !(dt > 0)) return
    const { spot } = this
    if (this.phase === 'turn' || this.phase === 'do') {
      const k = Math.min(1, dt * 7)
      s.x += (spot.x - s.x) * k
      s.z += (spot.z - s.z) * k
      const off = wrap(spot.yaw - s.yaw)
      const by = Math.max(-DOING.turn * dt, Math.min(DOING.turn * dt, off * Math.min(1, dt * 11)))
      s.yaw += by
      if (this.phase === 'turn') {
        s.turnRate = -by / dt
        if (Math.abs(off) < 0.06 && s.speed < 0.3) this.phase = 'do'
        return
      }
    }
    const { ease, cut, seconds } = DOING
    const all = seconds[this.kind]
    if (this.phase === 'do') {
      this.t += dt
      this.weight = smooth(clamp01(this.t / ease))
      if (this.kind === 'bench') return
      this.weight = Math.min(this.weight, smooth(clamp01((all - this.t) / ease)))
      if (this.t >= all) this.over = true
    } else if (this.phase === 'leave') {
      this.left -= dt * (this.kind === 'bench' ? 1.5 : 1)
      if (this.kind === 'bench') this.t = Math.max(0, this.left)
      this.weight = this.from * smooth(clamp01(this.left / (this.kind === 'bench' ? ease : cut)))
      if (this.left <= 0) this.over = true
    }
  }
}

/** Did the clock pass `at` in this step? */
export const passed = (was: number, now: number, at: number): boolean => was < at && now >= at

/** How far the rope is drawn down (m): twice, quickly down and slower up. */
export function pullOf(t: number): number {
  let pull = 0
  for (const at of DOING.strikes) {
    const u = t < at ? clamp01((t - at + 0.34) / 0.34) : clamp01(1 - (t - at) / 0.5)
    pull = Math.max(pull, 0.42 * smooth(u))
  }
  return pull
}

/** The hand along the bird's back, 0 (its head) to 1 (its tail), and how far it is lifted off (m). */
export function strokeOf(t: number): { along: number; lift: number } {
  const [first, second] = DOING.strokes
  const each = second - first
  const u = clamp01((t - first) / (each * DOING.strokes.length)) * DOING.strokes.length
  const n = Math.min(DOING.strokes.length - 1, Math.floor(u))
  const k = u - n
  // down along the feathers, and back over them
  return k < 0.68 ? { along: smooth(k / 0.68), lift: 0 } : { along: 1 - smooth((k - 0.68) / 0.32), lift: Math.sin(((k - 0.68) / 0.32) * Math.PI) * 0.07 }
}
