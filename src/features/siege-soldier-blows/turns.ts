// Whose turn it is with which blow. A siege only says that a soldier strikes (`Figure.swing`); this remembers for each what
// they struck with last and how far the blow they are at has come. Arrays made once, nothing left behind in a frame.
import type { TroopRole } from '../../bases/army/roster/index.ts'
import type { Figure } from '../../bases/integration/stage3/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { ORDER } from '../../game/elements.ts'
import { BLOW, blowsOf, lasts, CHAIN } from './rules.ts'

const ROLES: readonly TroopRole[] = ['vanguard', 'shieldbearer', 'ranged', 'breacher']
type Table<T> = Readonly<Record<ElementId, T>>
const table = <T>(make: (el: ElementId) => T): Table<T> => Object.fromEntries(ORDER.map((el) => [el, make(el)])) as Record<ElementId, T>
const PLANS = table((el) => Object.fromEntries(ROLES.map((r) => [r, Uint8Array.from(blowsOf(el, r))])) as Record<TroopRole, Uint8Array>)
const LASTS = table((el) => Float64Array.from({ length: CHAIN }, (_, i) => lasts(el, i)))

export class Turns {
  private readonly slots = new Map<number, number>()
  private readonly free: number[] = []
  private frame = 0
  private readonly seen = new Uint32Array(BLOW.most)
  /** the blow somebody is at (-1 none), its seconds, the siege's own clock last time, and how many they have struck */
  private readonly step = new Int8Array(BLOW.most)
  private readonly t = new Float32Array(BLOW.most)
  private readonly was = new Float32Array(BLOW.most)
  private readonly count = new Uint32Array(BLOW.most)
  /** 1: the siege has them strike again while they are still at the last blow; it comes right after */
  private readonly due = new Uint8Array(BLOW.most)
  /** how far the blow `next` answered with has come, on the siege's clock (0 to `BLOW.swing`) */
  readonly shown = new Float64Array(1)

  constructor() {
    this.clear()
  }

  begin(): void {
    this.frame++
  }

  /** A new siege: nobody is known. */
  clear(): void {
    this.slots.clear()
    this.free.length = 0
    for (let i = BLOW.most - 1; i >= 0; i--) this.free.push(i)
  }

  /** The blow a soldier shows in this picture, `dt` seconds after the last, or -1. `shown` says how far it has come. */
  next(f: Figure, el: ElementId, dt: number): number {
    const i = this.slotOf(f.key)
    if (i < 0) return -1
    this.seen[i] = this.frame
    const now = f.alive ? f.swing : -1
    if (now >= 0 && (this.was[i] < 0 || now < this.was[i])) this.due[i] = 1
    else if (now < 0) this.due[i] = 0
    this.was[i] = now
    this.t[i] += dt
    if (this.step[i] < 0) {
      if (!this.due[i]) return -1
      const plan = PLANS[el][f.role]
      // (neighbours begin at different places, so a rank never strikes as one)
      this.step[i] = plan[(f.key + this.count[i]++) % plan.length]
      this.t[i] = this.due[i] = 0
    }
    const step = this.step[i]
    const share = this.t[i] / LASTS[el][step]
    // (one picture without a blow between two, for the pose to flow from one into the other)
    if (!f.alive || share >= 1 || (now < 0 && (f.pace > BLOW.leave || f.hitT < BLOW.flinch))) {
      this.step[i] = -1
      return -1
    }
    this.shown[0] = share * BLOW.swing
    return step
  }

  private slotOf(key: number): number {
    const had = this.slots.get(key)
    if (had !== undefined) return had
    if (!this.free.length) this.sweep()
    const i = this.free.pop()
    if (i === undefined) return -1
    this.slots.set(key, i)
    this.step[i] = this.was[i] = -1
    this.t[i] = this.count[i] = this.due[i] = 0
    return i
  }

  /** The places of those who have not been drawn for a while go to others. */
  private sweep(): void {
    for (const [key, i] of this.slots) {
      if (this.frame - this.seen[i] < 30) continue
      this.slots.delete(key)
      this.free.push(i)
    }
  }
}
