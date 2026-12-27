// Where thrown moves and limbs have just been, and one strip drawn through all of it (pure: no three.js). Everything lies in
// arrays made once and written over; nothing is allocated while a fight goes on.

/** thrown moves with two ribbons each (one for each end of a wave), and bodies with four limbs each */
export const FLIERS = 10
export const BODIES = 3
export const LIMBS = 4
export const TRACKS = FLIERS * 2 + BODIES * LIMBS
export const limbTrack = (body: number, limb: number): number => FLIERS * 2 + body * LIMBS + limb

const SAMPLES = 16
/** pieces drawn between two samples */
const SMOOTH = 2
/** x y z, age, strength */
const ROW = 5
const FAINT = 0.02
export const ROWS = TRACKS * ((SAMPLES - 1) * SMOOTH + 3)

interface Kind {
  /** seconds until it is gone */
  readonly life: number
  /** places kept are at least this far apart (s; m, squared) */
  readonly every: number
  readonly step: number
  /** further than this in one frame it was put there, it did not fly there (m, squared: `Math.hypot` and `**` leave garbage) */
  readonly leap: number
}
export const FLYING: Kind = { life: 0.34, every: 0.34 / 14, step: 0.1 * 0.1, leap: 6 * 6 }
export const SWUNG: Kind = { life: 0.18, every: 0.18 / 14, step: 0.02 * 0.02, leap: 2.5 * 2.5 }
const kindOf = (t: number): Kind => (t < FLIERS * 2 ? FLYING : SWUNG)

/** Per vertex: place 3; the way it goes and its signed half width 4; age 0-1, side, alpha, faction 4. */
export interface Strip { readonly place: Float32Array; readonly way: Float32Array; readonly look: Float32Array }
export const makeStrip = (): Strip => ({ place: new Float32Array(ROWS * 6), way: new Float32Array(ROWS * 8), look: new Float32Array(ROWS * 8) })

export class Ribbons {
  /** Where the end of a ribbon is, for the next `put`: x y z, strength, half width. (Numbers handed over in a call are garbage.) */
  readonly now = new Float32Array(5)
  /** Reduce Motion: half as long and fainter. */
  calm = false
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

  /** The end of track `t` is at `now`. */
  put(t: number, look: number): void {
    const { rows: r, now } = this
    const kind = kindOf(t)
    const x = now[0]
    const y = now[1]
    const z = now[2]
    const strength = now[3]
    const o = t * SAMPLES * ROW
    let n = this.count[t]
    // (one that has not begun and does not show costs nothing)
    if (!n && strength <= FAINT) return
    if (n) {
      const dx = x - r[o]
      const dy = y - r[o + 1]
      const dz = z - r[o + 2]
      if (this.look[t] !== look || dx * dx + dy * dy + dz * dz > kind.leap) n = 0
    }
    this.wide[t] = now[4]
    this.look[t] = look
    // the newest place moves on until it is far enough from the one before; then it stays and another begins
    let keep = n === 1
    if (n > 1) {
      const dx = r[o] - r[o + ROW]
      const dy = r[o + 1] - r[o + ROW + 1]
      const dz = r[o + 2] - r[o + ROW + 2]
      keep = r[o + ROW + 3] - r[o + 3] >= kind.every && dx * dx + dy * dy + dz * dz >= kind.step
    }
    if (keep) {
      r.copyWithin(o + ROW, o, o + (SAMPLES - 1) * ROW)
      if (n < SAMPLES) n++
    }
    r[o] = x
    r[o + 1] = y
    r[o + 2] = z
    r[o + 3] = 0
    r[o + 4] = strength
    this.count[t] = n > 1 ? n : 1
  }

  private lifeOf(t: number): number {
    return kindOf(t).life * (this.calm ? 0.5 : 1)
  }

  /** `dt` seconds go by. */
  step(dt: number): void {
    const { rows: r, count } = this
    for (let t = 0; t < TRACKS; t++) {
      if (!count[t]) continue
      const o = t * SAMPLES * ROW
      for (let i = 0; i < count[t]; i++) r[o + i * ROW + 3] += dt
      const life = this.lifeOf(t)
      while (count[t] && r[o + (count[t] - 1) * ROW + 3] > life) count[t]--
    }
  }

  /** Writes all that shows as one strip; the ribbons are joined by rows of no width. Returns how many rows. */
  write(out: Strip): number {
    let n = 0
    for (let t = 0; t < TRACKS; t++) {
      const last = this.count[t] - 1
      if (last < 1 || !this.shows(t)) continue
      this.row(out, n++, t, 0, 0, last, true)
      for (let i = 0; i < last; i++) for (let s = 0; s < SMOOTH; s++) this.row(out, n++, t, i, s, last, false)
      this.row(out, n++, t, last - 1, SMOOTH, last, false)
      this.row(out, n++, t, last - 1, SMOOTH, last, true)
    }
    return n
  }

  /** Two vertices `s` pieces of the way from sample `i` to the next, on a smooth curve through its neighbours. */
  private row(out: Strip, n: number, t: number, i: number, s: number, last: number, shut: boolean): void {
    const f = s / SMOOTH
    const r = this.rows
    const p1 = (t * SAMPLES + i) * ROW
    const p2 = p1 + ROW
    const p0 = i > 0 ? p1 - ROW : p1
    const p3 = i + 2 <= last ? p2 + ROW : p2
    const age = Math.min(1, (r[p1 + 3] + (r[p2 + 3] - r[p1 + 3]) * f) / this.lifeOf(t))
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
      out.way[v * 4 + 3] = shut ? 0 : (e ? 1 : -1) * this.wide[t] * taper
      out.look[v * 4] = age
      out.look[v * 4 + 1] = e ? 1 : -1
      out.look[v * 4 + 2] = shut ? 0 : k * (this.calm ? 0.6 : 1)
      out.look[v * 4 + 3] = this.look[t]
    }
  }
}
