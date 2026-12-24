// The War Gate's iron portcullis on its winch. Pure rules: no DOM, no Three.
//
// It moves one tooth of the ratchet at a time. Going up, each heave lifts it a little too far and it drops back on the
// pawl; going down, the brake lets it run faster from tooth to tooth until it strikes the sill. Every catch is a 'clank'
// at the very moment the iron stops, so sound, dust and picture agree. A change of mind waits for the next tooth.
import { clamp } from '../../core/index.ts'

export const PORTCULLIS = {
  /** Teeth from raised to dropped. */
  teeth: 10,
  /** Knocking the pawl out, before anything moves (s). */
  release: 0.35,
  /** One heave on the winch (s): the share of it spent pulling, and how far past the tooth it goes. */
  heave: 0.42,
  pull: 0.62,
  over: 0.07,
  /** The first tooth going down takes `first` s, each next `gain` times that, never under `least`. */
  first: 0.34,
  gain: 0.82,
  least: 0.11,
  /** After the sill: it jumps this share of its way, for this long (s). */
  bounce: 0.018,
  settle: 0.4,
  /** Dropped this far, nobody gets under it. */
  blocksAt: 0.6,
  /** Damage the gate behind it still takes while it is down. */
  ward: 0.7,
} as const

export type PortcullisState = 'raised' | 'lowering' | 'lowered' | 'raising'

/** `released`: the pawl is out. `clank`: caught on a tooth. `slammed`: on the sill. `locked`: all the way up. */
export interface PortcullisEvent {
  type: 'released' | 'clank' | 'slammed' | 'locked'
  /** How hard, 0-1: for loudness, dust and camera shake. */
  strength: number
}

export class Portcullis {
  /** 0 raised .. 1 dropped: for `WarGateModule.setPortcullis`. */
  share: number
  private readonly onEvent: (e: PortcullisEvent) => void
  /** The tooth it hangs on, and the one it is wanted on. */
  private tooth: number
  private goal: number
  /** The stroke under way: 1 down, -1 up, 0 none; its time so far. */
  private stroke = 0
  private t = 0
  /** Which way the winch is set, how many strokes it has made that way, and how long the pawl still takes. */
  private set = 0
  private run = 0
  private wait = 0
  private still: number = PORTCULLIS.settle

  constructor(onEvent: (e: PortcullisEvent) => void = () => {}, lowered = false) {
    this.onEvent = onEvent
    this.tooth = this.goal = lowered ? PORTCULLIS.teeth : 0
    this.share = lowered ? 1 : 0
  }

  get state(): PortcullisState {
    if (this.goal === PORTCULLIS.teeth) return this.tooth === this.goal && !this.stroke ? 'lowered' : 'lowering'
    return this.tooth === this.goal && !this.stroke ? 'raised' : 'raising'
  }

  /** Nobody gets through. */
  get blocks(): boolean {
    return this.share >= PORTCULLIS.blocksAt
  }

  /** False when it is down or on its way down already. */
  lower(): boolean {
    return this.want(PORTCULLIS.teeth)
  }

  raise(): boolean {
    return this.want(0)
  }

  private want(goal: number): boolean {
    if (this.goal === goal) return false
    this.goal = goal
    return true
  }

  private strokeTime(): number {
    const p = PORTCULLIS
    return this.stroke < 0 ? p.heave : Math.max(p.least, p.first * p.gain ** this.run)
  }

  update(dt: number): void {
    const p = PORTCULLIS
    let left = dt > 0 ? dt : 0
    this.still += left
    while (left > 0) {
      if (!this.stroke) {
        if (this.tooth === this.goal) {
          this.set = this.wait = 0
          break
        }
        const way = Math.sign(this.goal - this.tooth)
        if (way !== this.set) {
          this.set = way
          this.run = 0
          this.wait = p.release
          this.onEvent({ type: 'released', strength: 0.35 })
        }
        const use = Math.min(this.wait, left)
        this.wait -= use
        left -= use
        if (this.wait > 0) break
        this.stroke = way
        this.t = 0
      }
      const time = this.strokeTime()
      const use = Math.min(time - this.t, left)
      this.t += use
      left -= use
      if (this.t < time - 1e-9) break
      this.tooth += this.stroke
      this.stroke = 0
      this.run++
      if (this.tooth === p.teeth) {
        this.still = left
        this.onEvent({ type: 'slammed', strength: 1 })
      } else if (this.tooth === 0) this.onEvent({ type: 'locked', strength: 0.6 })
      else this.onEvent({ type: 'clank', strength: this.set < 0 ? 0.45 : Math.min(0.8, 0.35 + this.run * 0.06) })
    }
    this.share = this.place()
  }

  private place(): number {
    const p = PORTCULLIS
    let at = this.tooth / p.teeth
    if (this.stroke) {
      const u = clamp(this.t / this.strokeTime(), 0, 1)
      let go = u ** 1.8
      if (this.stroke < 0) {
        const v = u / p.pull
        const w = (u - p.pull) / (1 - p.pull)
        go = v < 1 ? (1 + p.over) * v * v * (3 - 2 * v) : 1 + p.over * (1 - w * w)
      }
      at += (this.stroke * go) / p.teeth
    } else if (this.tooth === p.teeth && this.still < p.settle) {
      const u = this.still / p.settle
      at -= p.bounce * Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u) ** 2
    }
    return clamp(at, 0, 1)
  }
}
