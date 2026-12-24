// The pieces of a fallen wall: where each one is thrown from, how it flies, tumbles and comes to rest. Pure and made of
// flat arrays: nothing is allocated once the pool is built, and a pool with nothing moving costs nothing.
import type { Rng } from '../../core/index.ts'
import type { BreachStyle } from './look.ts'

export const FREE = 0
/** Thrown; caught in the whirl; lying still; sinking away; growing out of a frozen wall. */
export const FLY = 1
export const WHIRL = 2
export const REST = 3
export const SINK = 4
export const CLING = 5

export const DEBRIS = {
  gravity: 13,
  bounce: 0.24,
  keep: 0.5,
  /** Loose pieces lie this long, then sink out of the way in (s). */
  lie: [2.5, 5],
  sink: 1.2,
  /** Heaped pieces come up in (s), under the dust. */
  grow: 0.22,
  /** How fast a long piece tips over to lie flat (1/s). */
  tip: 9,
  whirl: { spin: 5.5, rise: 3.4, fling: 7 },
} as const

export class DebrisPool {
  readonly max: number
  readonly mode: Uint8Array
  /** Kept for good: a heap beside a gap. */
  readonly kept: Uint8Array
  readonly part: Int16Array
  /** Place, throw, turn, spin and size: three numbers a piece. */
  readonly at: Float32Array
  readonly v: Float32Array
  readonly turn: Float32Array
  readonly spin: Float32Array
  readonly size: Float32Array
  /** Seconds until it does what it does next; how long it has been doing this; its scale; the ground under it. */
  readonly wait: Float32Array
  readonly age: Float32Array
  readonly scale: Float32Array
  readonly floor: Float32Array
  /** The whirl's middle. */
  readonly mid: Float32Array
  /** One past the last piece in use; whether anything has to be drawn anew. */
  used = 0
  dirty = false
  /** Pieces that may still move. */
  moving = 0
  private next = 0
  private readonly long: boolean

  /** `long` pieces (beams, crystals; their length is their height) end up lying flat. */
  constructor(max: number, long = false) {
    this.long = long
    this.max = max
    this.mode = new Uint8Array(max)
    this.kept = new Uint8Array(max)
    this.part = new Int16Array(max)
    const three = (): Float32Array => new Float32Array(max * 3)
    this.at = three()
    this.v = three()
    this.turn = three()
    this.spin = three()
    this.size = three()
    this.wait = new Float32Array(max)
    this.age = new Float32Array(max)
    this.scale = new Float32Array(max)
    this.floor = new Float32Array(max)
    this.mid = new Float32Array(max * 2)
  }

  /** A free place, or a loose piece's (the longest ago written comes first); -1 when only heaps are left. */
  slot(): number {
    let loose = -1
    for (let n = 0; n < this.max; n++) {
      const i = (this.next + n) % this.max
      if (this.mode[i] === FREE) return this.take(i)
      if (loose < 0 && !this.kept[i]) loose = i
    }
    return loose < 0 ? -1 : this.take(loose)
  }

  private take(i: number): number {
    this.next = (i + 1) % this.max
    this.used = Math.max(this.used, i + 1)
    this.kept[i] = 0
    this.wait[i] = this.age[i] = 0
    this.scale[i] = 1
    this.v.fill(0, i * 3, i * 3 + 3)
    this.spin.fill(0, i * 3, i * 3 + 3)
    this.dirty = true
    this.moving++
    return i
  }

  /** What grew on a frozen part follows its frost; at none it is gone. */
  cling(part: number, frost: number): void {
    for (let i = 0; i < this.used; i++) {
      if (this.mode[i] !== CLING || this.part[i] !== part) continue
      const k = Math.max(0, Math.min(1, frost * 1.6 - this.wait[i]))
      if (k !== this.scale[i]) this.dirty = true
      this.scale[i] = k
      if (frost <= 0) this.mode[i] = FREE
    }
  }

  clinging(part: number): boolean {
    for (let i = 0; i < this.used; i++) if (this.mode[i] === CLING && this.part[i] === part) return true
    return false
  }

  /** The ice on a part breaks off and flies outward from (x, z). */
  letGo(part: number, x: number, z: number, rnd: Rng): void {
    for (let i = 0; i < this.used; i++) {
      if (this.mode[i] !== CLING || this.part[i] !== part) continue
      const o = i * 3
      this.mode[i] = FLY
      this.moving++
      this.age[i] = 0
      this.wait[i] = 0
      this.v[o] = (this.at[o] - x) * 1.1 + (rnd() - 0.5) * 5
      this.v[o + 1] = 2 + rnd() * 5
      this.v[o + 2] = (this.at[o + 2] - z) * 1.1 + (rnd() - 0.5) * 5
      for (let c = 0; c < 3; c++) this.spin[o + c] = (rnd() - 0.5) * 14
    }
  }

  step(dt: number, rnd: Rng): void {
    if (!this.moving) return
    this.dirty = true
    let moving = 0
    let last = 0
    for (let i = 0; i < this.used; i++) {
      const m = this.mode[i]
      if (m === FREE) continue
      const o = i * 3
      if (m === CLING) {
        last = i + 1
        continue
      }
      this.age[i] += dt
      if (m === REST) {
        if (this.kept[i]) this.scale[i] = Math.min(1, this.age[i] / DEBRIS.grow)
        else if (this.age[i] > this.wait[i]) this.become(i, SINK)
        if (!this.kept[i] || this.scale[i] < 1) moving++
        if (this.long && !this.kept[i]) this.tip(o, dt)
      } else if (m === SINK) {
        this.scale[i] = 1 - this.age[i] / DEBRIS.sink
        this.at[o + 1] -= dt * 0.35
        if (this.scale[i] <= 0) {
          this.mode[i] = FREE
          continue
        }
        moving++
      } else {
        moving++
        if (this.wait[i] > 0) {
          this.wait[i] -= dt
          if (m === FLY) {
            // still in the wall: it only shivers
            last = i + 1
            continue
          }
          if (this.wait[i] <= 0) this.fling(i, rnd)
          else this.carry(i, dt)
        } else this.fall(i, dt, rnd)
        for (let c = 0; c < 3; c++) this.turn[o + c] += this.spin[o + c] * dt
      }
      last = i + 1
    }
    this.moving = moving
    this.used = last
  }

  private become(i: number, mode: number): void {
    this.mode[i] = mode
    this.age[i] = 0
  }

  /** Turns are yaw, then pitch, then roll: no roll and a quarter turn of pitch is flat, whichever way it points. */
  private tip(o: number, dt: number): void {
    const k = 1 - Math.exp(-DEBRIS.tip * dt), t = this.turn
    t[o] += ((Math.round(t[o] / Math.PI - 0.5) + 0.5) * Math.PI - t[o]) * k
    t[o + 2] += (Math.round(t[o + 2] / Math.PI) * Math.PI - t[o + 2]) * k
  }

  private carry(i: number, dt: number): void {
    const o = i * 3, w = i * 2
    const dx = this.at[o] - this.mid[w], dz = this.at[o + 2] - this.mid[w + 1]
    const h = this.at[o + 1] - this.floor[i]
    const r = Math.hypot(dx, dz)
    // pulled to the funnel's side, which leans out the higher it goes
    const r2 = r + (1.2 + h * 0.32 - r) * (1 - Math.exp(-3 * dt))
    const a = Math.atan2(dx, dz) + DEBRIS.whirl.spin * dt * Math.min(1, this.age[i] * 3)
    this.at[o] = this.mid[w] + Math.sin(a) * r2
    this.at[o + 2] = this.mid[w + 1] + Math.cos(a) * r2
    this.at[o + 1] += DEBRIS.whirl.rise * dt * Math.min(1, this.age[i] * 2)
  }

  private fling(i: number, rnd: Rng): void {
    const o = i * 3, w = i * 2
    const a = Math.atan2(this.at[o] - this.mid[w], this.at[o + 2] - this.mid[w + 1])
    const f = DEBRIS.whirl.fling * (0.5 + rnd() * 0.5)
    this.v[o] = (Math.cos(a) + Math.sin(a) * 0.6) * f
    this.v[o + 1] = 1 + rnd() * 2
    this.v[o + 2] = (-Math.sin(a) + Math.cos(a) * 0.6) * f
    this.become(i, FLY)
  }

  private fall(i: number, dt: number, rnd: Rng): void {
    const o = i * 3
    this.v[o + 1] -= DEBRIS.gravity * dt
    for (let c = 0; c < 3; c++) this.at[o + c] += this.v[o + c] * dt
    const low = this.floor[i] + Math.min(this.size[o], this.size[o + 1], this.size[o + 2]) * 0.38
    // (on its way up it may still be lower than it will lie)
    if (this.at[o + 1] > low || this.v[o + 1] > 0) return
    this.at[o + 1] = low
    if (this.v[o + 1] < -2.2) {
      this.v[o + 1] *= -DEBRIS.bounce
      this.v[o] *= DEBRIS.keep
      this.v[o + 2] *= DEBRIS.keep
      for (let c = 0; c < 3; c++) this.spin[o + c] *= 0.5
      return
    }
    this.spin.fill(0, o, o + 3)
    this.become(i, REST)
    this.wait[i] = DEBRIS.lie[0] + rnd() * (DEBRIS.lie[1] - DEBRIS.lie[0])
  }

  clear(): void {
    this.mode.fill(FREE)
    this.kept.fill(0)
    this.used = this.moving = this.next = 0
    this.dirty = true
  }

  count(mode: number): number {
    let n = 0
    for (let i = 0; i < this.used; i++) if (this.mode[i] === mode) n++
    return n
  }
}

export interface Throw {
  /** m/s along the wall, up, and into the base. */
  along: number
  up: number
  into: number
  spin: number
  wait: number
  whirl: boolean
}

/** How a piece `u` (-1..1 along the gap) and `h` (0..1 up it) leaves the wall. Writes into `out`. */
export function throwFor(style: BreachStyle, u: number, h: number, rnd: Rng, out: Throw): Throw {
  const j = rnd() - 0.5
  out.whirl = style === 'gale'
  if (style === 'stone') {
    // struck in from outside: the middle goes first and furthest
    out.along = u * 2.2 + j * 2
    out.into = 3 + (1 - Math.abs(u)) * 4.5 + rnd() * 2
    out.up = 1 + h * 2.5 + rnd() * 2
    out.spin = 6
    out.wait = Math.abs(u) * 0.12 + rnd() * 0.05
  } else if (style === 'flame') {
    // burnt through: it slumps where it stands, the top last
    out.along = j * 1.6
    out.into = (rnd() - 0.4) * 2.4
    out.up = -rnd() * 0.5
    out.spin = 3
    out.wait = h * 0.45 + rnd() * 0.2
  } else if (style === 'tide') {
    // shattered: every way at once
    out.along = u * 5 + j * 4
    out.into = (rnd() - 0.4) * 11
    out.up = 2 + h * 3 + rnd() * 4
    out.spin = 13
    out.wait = 0
  } else {
    out.along = out.into = out.up = 0
    out.spin = 7
    // caught at once, let go one after another
    out.wait = 0.9 + rnd() * 1.3
  }
  return out
}
