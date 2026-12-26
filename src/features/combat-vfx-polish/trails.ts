// Where many limbs have just been, and one strip drawn through all of it (pure: no three.js). Everything lies in arrays made
// once; nothing is allocated while a fight goes on.

/** full bodies with four limbs each, and soldiers of a siege with the striking hand */
export const BODIES = 4
export const LIMBS = 4
export const HANDS = 6
export const TRACKS = BODIES * LIMBS + HANDS
export const handTrack = (i: number): number => BODIES * LIMBS + i

export const TRAIL = {
  /** seconds until it is gone */
  life: 0.2,
  /** half as wide as this at the limb (m) */
  hand: 0.055,
  foot: 0.07,
  /** places kept are at least this far apart (s; m) */
  every: 1 / 80,
  step: 0.02,
  /** further than this in one frame it was put there, it did not swing there (m) */
  leap: 2.5,
  /** pieces drawn between two places */
  smooth: 3,
} as const
const SAMPLES = Math.ceil(TRAIL.life / TRAIL.every) + 2
/** x y z, age, strength */
const ROW = 5
const FAINT = 0.02
/** squared (`Math.hypot` leaves garbage behind) */
const LEAP = TRAIL.leap ** 2
const STEP = TRAIL.step ** 2
export const ROWS = TRACKS * ((SAMPLES - 1) * TRAIL.smooth + 3)

/** Per vertex: place 3; the way it goes and its signed half width 4; age 0-1, side, alpha, faction 4. */
export interface Strip { readonly place: Float32Array; readonly way: Float32Array; readonly look: Float32Array }
export const makeStrip = (): Strip => ({ place: new Float32Array(ROWS * 6), way: new Float32Array(ROWS * 8), look: new Float32Array(ROWS * 8) })

export class Trails {
  private readonly rows = new Float32Array(TRACKS * SAMPLES * ROW)
  private readonly count = new Uint8Array(TRACKS)
  private readonly wide = new Float32Array(TRACKS)
  private readonly look = new Uint8Array(TRACKS)

  /** Something of this track still shows. */
  shows(t: number): boolean {
    for (let i = 0, o = t * SAMPLES * ROW; i < this.count[t]; i++, o += ROW) if (this.rows[o + 4] > FAINT) return true
    return false
  }

  drop(t: number): void {
    this.count[t] = 0
  }

  clear(): void {
    this.count.fill(0)
  }

  /** Where the limb is for the next `put`: x y z, strength, half width. (Numbers handed over in a call are garbage.) */
  readonly now = new Float32Array(5)

  /** The limb of track `t` is at `now`. */
  put(t: number, look: number): void {
    const r = this.rows
    const { now } = this
    const x = now[0]
    const y = now[1]
    const z = now[2]
    const strength = now[3]
    const o = t * SAMPLES * ROW
    let n = this.count[t]
    // (one that has not begun and does not trail costs nothing)
    if (!n && strength <= FAINT) return
    if (n && (this.look[t] !== look || (x - r[o]) ** 2 + (y - r[o + 1]) ** 2 + (z - r[o + 2]) ** 2 > LEAP)) n = 0
    this.wide[t] = now[4]
    this.look[t] = look
    // the newest place moves on with the limb until it is far enough from the one before; then it stays and another begins
    const keep = n > 0 && (n < 2 || (r[o + ROW + 3] - r[o + 3] >= TRAIL.every && (r[o] - r[o + ROW]) ** 2 + (r[o + 1] - r[o + ROW + 1]) ** 2 + (r[o + 2] - r[o + ROW + 2]) ** 2 >= STEP))
    if (keep) {
      r.copyWithin(o + ROW, o, o + (SAMPLES - 1) * ROW)
      n = Math.min(SAMPLES, n + 1)
    }
    r[o] = x
    r[o + 1] = y
    r[o + 2] = z
    r[o + 3] = 0
    r[o + 4] = strength
    this.count[t] = Math.max(1, n)
  }

  /** `dt` seconds go by. */
  step(dt: number): void {
    const r = this.rows
    for (let t = 0; t < TRACKS; t++) {
      const o = t * SAMPLES * ROW
      for (let i = 0; i < this.count[t]; i++) r[o + i * ROW + 3] += dt
      while (this.count[t] && r[o + (this.count[t] - 1) * ROW + 3] > TRAIL.life) this.count[t]--
    }
  }

  /** Writes all that shows as one strip; the limbs' own are joined by rows of no width. Returns how many rows. */
  write(out: Strip): number {
    let n = 0
    for (let t = 0; t < TRACKS; t++) {
      const last = this.count[t] - 1
      if (last < 1 || !this.shows(t)) continue
      const { smooth } = TRAIL
      this.row(out, n++, t, 0, 0, last, true)
      for (let i = 0; i < last; i++) for (let s = 0; s < smooth; s++) this.row(out, n++, t, i, s, last, false)
      this.row(out, n++, t, last - 1, smooth, last, false)
      this.row(out, n++, t, last - 1, smooth, last, true)
    }
    return n
  }

  /** Two vertices `s` pieces of the way from place `i` to the next, on a smooth curve through its neighbours. */
  private row(out: Strip, n: number, t: number, i: number, s: number, last: number, shut: boolean): void {
    const f = s / TRAIL.smooth
    const r = this.rows
    const p1 = (t * SAMPLES + i) * ROW
    const p2 = p1 + ROW
    const p0 = i > 0 ? p1 - ROW : p1
    const p3 = i + 2 <= last ? p2 + ROW : p2
    const age = Math.min(1, (r[p1 + 3] + (r[p2 + 3] - r[p1 + 3]) * f) / TRAIL.life)
    const k = Math.min(1, r[p1 + 4] + (r[p2 + 4] - r[p1 + 4]) * f)
    // (drawn out to a point: by its age, and where its oldest place ends sooner)
    const along = (i + f) / last
    const taper = Math.sqrt(Math.max(0, 1 - Math.max(age, along * along)))
    for (let e = 0; e < 2; e++) {
      const v = n * 2 + e
      for (let c = 0; c < 3; c++) {
        const w = r[p0 + c]
        const x = r[p1 + c]
        const y = r[p2 + c]
        const z = r[p3 + c]
        const b = 2 * w - 5 * x + 4 * y - z
        const d = 3 * (x - y) + z - w
        out.place[v * 3 + c] = x + 0.5 * f * (y - w + f * (b + f * d))
        out.way[v * 4 + c] = 0.5 * (y - w + f * (2 * b + 3 * f * d))
      }
      out.way[v * 4 + 3] = shut ? 0 : (e ? 1 : -1) * this.wide[t] * taper * (0.5 + 0.5 * k)
      out.look[v * 4] = age
      out.look[v * 4 + 1] = e ? 1 : -1
      out.look[v * 4 + 2] = shut ? 0 : k * (1 - age)
      out.look[v * 4 + 3] = this.look[t]
    }
  }
}
