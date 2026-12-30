// When a fighter's Balance is broken, for how long, and how much of it their body shows. Pure: tests/broken-balance.vitest.ts.
import { BALANCE } from '../../game/balance.ts'
import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'

export const BROKEN = {
  /** a stagger at least this long (s) is a broken Balance: a heavy blow staggers for 1.05 at most, a broken guard for 0.8 */
  least: BALANCE.brokenPlayer - 0.01,
  /** the blow itself throws the body back for this long (s), at the clip's own pace and not stretched over the whole break */
  thrown: 0.8,
  /** s after the blow at which the body begins to give way, and at which it has */
  give: [0.08, 0.42],
  /** the last of the break (s): they pull themselves up, and the guard comes back as the opening closes */
  rise: 0.42,
  /** out of it at once when the body is needed (a fall, a safety roll, a jump), and in again: s */
  leave: 0.1,
  enter: 0.15,
  /** how low the hips hang, from where they are when the legs are straight (leg lengths; a stance is 0.24). A height, not so
   *  much lower than the clip: the recoil under it ends upright, and they would bob up in the middle of it */
  low: 0.35,
  /** ... and round in a slow circle (m) */
  sway: [0.03, 0.018],
  /** the trunk's fold forward, how far the head hangs over it, and the tip from side to side (radians) */
  fold: 0.5,
  hang: 0.3,
  tip: 0.075,
  /** the breath in the ribs and shoulders (radians) */
  ribs: 0.05,
  shoulders: 0.07,
  /** where the upper arm and the forearm hang: out to their side, up, ahead; and how far they swing with the sway */
  upper: [0.3, -1, 0.1],
  fore: [0.1, -1, 0.42],
  swing: 0.13,
  /** seconds for one sway round and for one breath */
  round: 2.3,
  breath: 0.95,
} as const

/** What the motion graph calls a body that has lost the ground under its feet (motion-graph.ts). */
const FALLS: ReadonlySet<string> = new Set(['knockback', 'flung', 'fall', 'lie', 'kipup', 'roll', 'die'])
export const falling = (state: string): boolean => FALLS.has(state)

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** 0 = upright, 1 = hanging: `t` s into a break of `len` s. */
export function slumpAt(t: number, len: number): number {
  if (t <= 0 || t >= len) return 0
  return Math.min(smooth(ramp(t, BROKEN.give[0], BROKEN.give[1])), smooth((len - t) / BROKEN.rise))
}

/** One body's break. */
export class Break {
  /** how much of it is on the body (0..1) */
  shown = 0
  /** seconds since the blow, and how long the break is */
  t = 0
  len = 0
  /** the fighter cannot act: `false` as soon as the game lets them, however long it goes on calling them staggered */
  held = false
  private staggers = -1
  /** the game has said "stunned" since the blow (a foe held still for a picture never is) */
  private stunned = false
  private free = 0

  /** Before the body is posed. `falls`: it is on its way to the ground, or up from it. True on the tick of the blow. */
  tell(dt: number, s: CaptainState, falls = false): boolean {
    const fresh = this.staggers >= 0 && s.staggers > this.staggers && s.alive
    this.staggers = s.staggers
    const broke = fresh && s.staggerLen >= BROKEN.least
    if (fresh) {
      this.held = broke
      this.t = 0
      this.len = broke ? s.staggerLen : 0
      this.stunned = false
    } else if (this.len > 0) this.t += dt
    if (s.stunned) this.stunned = true
    if (this.held && (this.t >= this.len || !s.alive || (this.stunned && !s.stunned))) this.held = false
    const stands = this.held && !falls && s.grounded && s.downT < 0 && !s.flying && !s.dodging && !s.jumped && s.dashT < 0
    this.free = stands ? Math.min(1, this.free + dt / BROKEN.enter) : Math.max(0, this.free - dt / BROKEN.leave)
    this.shown = this.free > 0 ? slumpAt(Math.min(this.t, this.len - 1e-3), this.len) * smooth(this.free) : 0
    return broke
  }

  /** The game goes on calling a fighter staggered for as long again after a break (`sinceStagger` starts at minus its length,
   *  so that no second stagger is chained on to it), and a staggered body shows no blow. Whether that is so now. */
  get over(): boolean {
    return this.len > 0 && !this.held
  }

  reset(): void {
    this.shown = this.t = this.len = this.free = 0
    this.held = this.stunned = false
    this.staggers = -1
  }
}
