// How quickly one stride may give way to another when a fighter changes direction (pure, in place, nothing made per tick).

export const SWAP = {
  /** seconds in which the stride of one direction may give way whole to that of another: less than one step of a jog */
  time: 0.15,
  /** ... and in which what is laid over a straight run comes back after it */
  back: 0.2,
  /** a foot stretched this far across its own way (a share of its step) is stretched no more */
  across: 0.4,
}

/** What a body's stride is mixed from. */
export interface Mix {
  /** the share of each gait: walk ahead, left, back, right; jog the same; sprint */
  readonly w: Float32Array | Float64Array
  /** the share of standing still */
  still: number
  /** how much of the way it goes is straight ahead (what the arms swing by) */
  ahead: number
}
/** How the feet's way is stretched: a metre of it along (ux, uz) becomes (tx, tz). */
export interface Warp {
  ux: number
  uz: number
  tx: number
  tz: number
}
const GAITS = 9
/** (a sprint goes ahead, as the first walk and the first jog do) */
const WAYS = 4

/** The mix one body was last shown in. */
export class Shown {
  private readonly w = new Float64Array(GAITS)
  private still = 0
  private ahead = 0
  private on = false
  /** seconds since a mix was last held back */
  private since = Infinity
  private reach = 1

  /** The next mix is taken as it comes: the body flows into it by the game's own means. */
  forget(): void {
    this.on = false
  }

  /** Holds `m` back where it goes another way than the last one, so that it is no further from it than `h` seconds allow.
   *  One that only gets quicker or slower is left as it is. */
  hold(m: Mix, h: number): void {
    const { w } = this
    this.since += h
    if (this.on) {
      const most = h / SWAP.time
      let far = 0
      for (let d = 0; d < WAYS; d++) {
        let by = m.w[d] - w[d] + m.w[d + WAYS] - w[d + WAYS]
        if (d === 0) by += m.w[GAITS - 1] - w[GAITS - 1]
        far += Math.abs(by) / 2
      }
      if (far > most) {
        const k = most / far
        for (let i = 0; i < GAITS; i++) m.w[i] = w[i] + (m.w[i] - w[i]) * k
        this.since = 0
      }
      // (a body that turns back on its way passes through no speed at all: it does not stand for that one frame)
      if (m.still > this.still + most) m.still = this.still + most
      const by = m.ahead - this.ahead
      if (Math.abs(by) > most) m.ahead = this.ahead + Math.sign(by) * most
    }
    for (let i = 0; i < GAITS; i++) w[i] = m.w[i]
    this.still = m.still
    this.ahead = m.ahead
    this.on = true
  }

  /** The feet's way (ux, uz) is stretched to the ground there is to cover (tx, tz). While that ground still lies, or already
   *  lies, the other way than the feet go, stretching would throw them across: it goes out, and comes in again with the new stride. */
  stretch(t: Warp, h: number): void {
    const goes = Math.max(0, Math.min(1, 1 + (t.tx * t.ux + t.tz * t.uz) / SWAP.across))
    // (it comes back no quicker than a stride does; a body that keeps its way has all of it, always)
    this.reach = Math.min(goes, this.reach + h / SWAP.time)
    if (this.reach === 1) return
    t.tx = t.ux + (t.tx - t.ux) * this.reach
    t.tz = t.uz + (t.tz - t.uz) * this.reach
  }

  /** How much of what is laid over a straight run is due (0..1): all of it, but for a moment after a change of direction. */
  get due(): number {
    const u = Math.min(1, this.since / SWAP.back)
    return u * u * (3 - 2 * u)
  }
}

/** Takes the turns of `count` bones in `rot`, from bone `first`, back toward what they were in `was`: `k` of the new is left. */
export function ease(rot: Float32Array | Float64Array, was: Float64Array, first: number, count: number, k: number): void {
  for (let i = 0; i < count * 4; i += 4) {
    const b = first * 4 + i
    const near = was[i] * rot[b] + was[i + 1] * rot[b + 1] + was[i + 2] * rot[b + 2] + was[i + 3] * rot[b + 3] < 0 ? -k : k
    const x = was[i] * (1 - k) + rot[b] * near
    const y = was[i + 1] * (1 - k) + rot[b + 1] * near
    const z = was[i + 2] * (1 - k) + rot[b + 2] * near
    const w = was[i + 3] * (1 - k) + rot[b + 3] * near
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
    rot[b] = x * l
    rot[b + 1] = y * l
    rot[b + 2] = z * l
    rot[b + 3] = w * l
  }
}
