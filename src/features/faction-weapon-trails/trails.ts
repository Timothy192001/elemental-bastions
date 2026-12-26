// Where six limbs have just been, and the strips drawn through it (pure: no three.js). All of it lives in arrays made once:
// nothing is allocated while a fight goes on.
import { LONGEST_LIFE, TRACKS, WATCH, gate, type Style } from './rules.ts'

/** Two places kept are at least this far apart in time (s): a fast screen fills no more of them than a slow one. */
export const EVERY = 1 / 75
export const SAMPLES = Math.ceil(LONGEST_LIFE / EVERY) + 3
/** x y z, half of a sheet (x y z), age, strength */
const ROW = 8
const AGE = 6
const K = 7
/** a limb that is this far off in one step (m) was put there, it did not swing there */
const LEAP = 2.5
const FAINT = 0.012

/** Vertices for the most there can be: two a row, and an empty row at either end of a strip. */
export const maxRows = (smooth: number): number => TRACKS.length * ((SAMPLES - 1) * smooth + 3)
/** per vertex: place 3; the way it goes and half its width 4; age 0-1, side, alpha, chance 4 */
export interface Strips { readonly place: Float32Array; readonly way: Float32Array; readonly look: Float32Array }
export const makeStrips = (smooth: number): Strips => {
  const n = maxRows(smooth) * 2
  return { place: new Float32Array(n * 3), way: new Float32Array(n * 4), look: new Float32Array(n * 4) }
}

export class Trails {
  /** each limb's now, six numbers a track: its middle, and half of the sheet. Filled by the caller before `step`. */
  readonly now = new Float32Array(TRACKS.length * 6)
  private readonly rows = TRACKS.map(() => new Float32Array(SAMPLES * ROW))
  private count = 0
  /** something shows */
  live = false

  clear(): void {
    this.count = 0
    this.live = false
  }

  /** Strength of a track at the limb, for checks. */
  strength(track: number): number {
    return this.count ? this.rows[track][K] : 0
  }

  /** `dt` later: `now` holds where the limbs are, (bx, by, bz) is how far the whole body has gone meanwhile. */
  step(dt: number, style: Style, strike: number, evade: number, bx: number, by: number, bz: number): void {
    if (!(dt > 0)) return
    const { rows, now } = this
    const had = this.count
    if (had) for (let t = 0; t < rows.length; t++) {
      const x = now[t * 6] - rows[t][0]
      const y = now[t * 6 + 1] - rows[t][1]
      const z = now[t * 6 + 2] - rows[t][2]
      if (x * x + y * y + z * z > LEAP * LEAP) {
        this.count = 0
        break
      }
    }
    const fresh = !this.count
    // (the last place stays if it is far enough from the one before; else it only moves on)
    const keep = !fresh && (this.count < 2 || rows[0][ROW + AGE] - rows[0][AGE] >= EVERY - 1e-6)
    if (fresh) this.count = 1
    else if (keep) this.count = Math.min(SAMPLES, this.count + 1)
    const ease = 1 - Math.exp(-WATCH.ease * dt)
    const { life, rise } = style
    this.live = false
    for (let t = 0; t < rows.length; t++) {
      const r = rows[t]
      const o = t * 6
      const dx = fresh ? 0 : now[o] - r[0]
      const dy = fresh ? 0 : now[o + 1] - r[1]
      const dz = fresh ? 0 : now[o + 2] - r[2]
      const was = fresh ? 0 : r[K]
      if (keep) r.copyWithin(ROW, 0, (SAMPLES - 1) * ROW)
      for (let i = keep ? 1 : 0; i < this.count; i++) {
        r[i * ROW + AGE] += dt
        r[i * ROW + 1] += rise * dt
      }
      const { from } = TRACKS[t]
      let want = 0
      if (!fresh) {
        // (squares, not `Math.hypot`: that makes garbage at each call)
        const x = dx - bx
        const y = dy - by
        const z = dz - bz
        if (strike > 0) want = strike * gate(Math.sqrt(x * x + y * y + z * z) / dt, from)
        if (evade > 0) want = Math.max(want, evade * gate(Math.sqrt(dx * dx + dy * dy + dz * dz) / dt, from))
      }
      for (let i = 0; i < 6; i++) r[i] = now[o + i]
      r[AGE] = 0
      r[K] = was + (want - was) * ease
      if (r[K] < FAINT && want === 0) r[K] = 0
      for (let i = 0; i < this.count && !this.live; i++) this.live = r[i * ROW + K] > FAINT && r[i * ROW + AGE] < life
    }
  }

  /** Writes what shows as one long strip; the limbs' own strips are joined by rows without any width. Returns its rows. */
  write(out: Strips, style: Style, smooth: number, alpha = 1): number {
    if (!this.live) return 0
    let n = 0
    for (let t = 0; t < this.rows.length; t++) {
      const r = this.rows[t]
      // from the place before the first that shows to the one after the last
      let a = -1
      let b = -1
      for (let i = 0; i < this.count; i++) if (r[i * ROW + K] > FAINT && r[i * ROW + AGE] < style.life) {
        if (a < 0) a = i
        b = i
      }
      if (a < 0) continue
      a = Math.max(0, a - 1)
      b = Math.min(this.count - 1, b + 1)
      if (a === b) continue
      this.row(out, n++, t, a, 0, 1, style, 0, true)
      for (let i = a; i < b; i++) for (let s = 0; s < smooth; s++) this.row(out, n++, t, i, s, smooth, style, alpha, false)
      this.row(out, n++, t, b - 1, 1, 1, style, alpha, false)
      this.row(out, n++, t, b - 1, 1, 1, style, 0, true)
    }
    return n
  }

  /** The two vertices `s` parts of `of` on the way from place `i` to the next, on a smooth curve through its neighbours.
   *  (Whole numbers: a fraction handed on may be put on the heap, some four hundred times a frame.) */
  private row(out: Strips, n: number, t: number, i: number, s: number, of: number, style: Style, alpha: number, shut: boolean): void {
    const f = s / of
    const r = this.rows[t]
    const { sheet, half, alpha: own } = TRACKS[t]
    const p1 = i * ROW
    const p2 = p1 + ROW
    const p0 = i > 0 ? p1 - ROW : p1
    const p3 = i + 2 < this.count ? p2 + ROW : p2
    const u = Math.min(1, (r[p1 + AGE] + (r[p2 + AGE] - r[p1 + AGE]) * f) / style.life)
    const k = r[p1 + K] + (r[p2 + K] - r[p1 + K]) * f
    // wider as it is left behind, and drawn out to a point at its very end
    const wide = shut ? 0 : (1 + (style.spread - 1) * u) * Math.sqrt(1 - u * u) * (0.45 + 0.55 * k)
    const a = Math.min(1, k) * own * alpha * (1 - u)
    for (let e = 0; e < 2; e++) {
      const side = e ? 1 : -1
      const v = n * 2 + e
      for (let c = 0; c < 3; c++) {
        const w = r[p0 + c]
        const x = r[p1 + c]
        const y = r[p2 + c]
        const z = r[p3 + c]
        const at = x + 0.5 * f * (y - w + f * (2 * w - 5 * x + 4 * y - z + f * (3 * (x - y) + z - w)))
        const h = r[p1 + 3 + c] + (r[p2 + 3 + c] - r[p1 + 3 + c]) * f
        // (a sheet narrows toward the hand's side: the elbow's end goes first)
        out.place[v * 3 + c] = sheet ? at + h * (shut ? 0 : e ? 1 : 1 - 2 * Math.sqrt(1 - u)) : at
        out.way[v * 4 + c] = 0.5 * (y - w + f * (2 * (2 * w - 5 * x + 4 * y - z) + 3 * f * (3 * (x - y) + z - w)))
      }
      out.way[v * 4 + 3] = sheet ? 0 : half * wide
      out.look[v * 4] = u
      out.look[v * 4 + 1] = side
      out.look[v * 4 + 2] = a
      out.look[v * 4 + 3] = (t * 0.377) % 1
    }
  }
}
