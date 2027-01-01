// A tail of cloth as a row of weights on a string, hung from the hip: gravity, the air it is pulled through and its own
// swing. Pure, in fixed arrays: nothing is made in a step.
import { WIND, gustAt } from '../../game/wind.ts'
import { ANEW, CARRY, CLOTH, MOST, STEP } from './rules.ts'

/** Places in `Rope.own`. */
const TIME = 0, BEAT = 1, X = 2, Y = 3, Z = 4

export class Rope {
  /** where each weight is, and how fast it goes; three numbers each, the first one is the hip */
  private readonly at: Float64Array
  private readonly speed: Float64Array
  private readonly was: Float64Array
  /** its clock, its ripple's beat, and where the hip was (numbers that change live in an array: a field would leave garbage) */
  private readonly own = new Float64Array(5)
  private hung = false
  private readonly link: number
  /** a link, and what is left of two when a joint is folded as far as it goes */
  private readonly lengths: Float64Array

  constructor(joints: number, link: number) {
    this.link = link
    this.lengths = new Float64Array([link, link * CLOTH.fold])
    this.at = new Float64Array(joints * 3)
    this.speed = new Float64Array(joints * 3)
    this.was = new Float64Array(joints * 3)
  }

  /** The next step hangs it anew: another body, or the same one somewhere else. */
  reset(): void {
    this.hung = false
  }

  private hang(x: number, y: number, z: number): void {
    const { at, speed, own, link } = this
    speed.fill(0)
    for (let i = 0; i < at.length; i += 3) {
      at[i] = x
      at[i + 1] = y - (i / 3) * link
      at[i + 2] = z
    }
    own[X] = x
    own[Y] = y
    own[Z] = z
    this.hung = true
  }

  /** `dt` seconds on, with the hip now at x, y, z; the joints are written to `out`, each a link from the last. */
  step(dt: number, x: number, y: number, z: number, out: Float64Array): void {
    const { at, speed, was, own, link } = this
    let mx = x - own[X], my = y - own[Y], mz = z - own[Z]
    const far = Math.sqrt(mx * mx + my * my + mz * mz)
    if (!this.hung || !(far < ANEW)) {
      this.hang(x, y, z)
      mx = my = mz = 0
    } else if (far > CARRY * dt) {
      // (put somewhere: what no body runs is no wind)
      const over = 1 - (CARRY * dt) / far
      for (let i = 0; i < at.length; i += 3) {
        at[i] += mx * over
        at[i + 1] += my * over
        at[i + 2] += mz * over
      }
      own[X] += mx * over
      own[Y] += my * over
      own[Z] += mz * over
      mx *= 1 - over
      my *= 1 - over
      mz *= 1 - over
    }
    const steps = dt > 0 ? Math.min(MOST, Math.ceil(dt / STEP - 1e-6)) : 0
    const h = steps ? dt / steps : 0
    const last = at.length - 3
    // the air: a breeze that is always there, stronger in a gust (as `astra-ref-ribbon-speed` has it)
    const breeze = 0.25 + 0.9 * gustAt(x, z, own[TIME])
    const wx = WIND.dirX * breeze, wz = WIND.dirZ * breeze
    const keep = Math.exp(-CLOTH.damp * h)
    // (the hip's own pace: only what swings against it is damped)
    const gx = h ? (mx / dt) * (1 - keep) : 0, gy = h ? (my / dt) * (1 - keep) : 0, gz = h ? (mz / dt) * (1 - keep) : 0
    for (let n = 1; n <= steps; n++) {
      own[TIME] += h
      // the stream past the hip sets the ripple's beat
      const ux = h ? wx - mx / dt : 0, uz = h ? wz - mz / dt : 0
      const flat = Math.sqrt(ux * ux + uz * uz)
      own[BEAT] = (own[BEAT] + (CLOTH.beat + CLOTH.faster * flat) * h) % (Math.PI * 2)
      const wake = Math.min(1, flat / CLOTH.full)
      const wave = CLOTH.ripple * CLOTH.across * flat * flat * wake
      const sx = flat > 1e-3 ? -uz / flat : 0, sz = flat > 1e-3 ? ux / flat : 0
      for (let i = 0; i < at.length; i++) was[i] = at[i]
      const share = n / steps
      at[0] = own[X] + mx * share
      at[1] = own[Y] + my * share
      at[2] = own[Z] + mz * share
      for (let i = 3; i <= last; i += 3) {
        // the way the tail lies here, and the air across it and along it
        let tx = was[i] - was[i - 3], ty = was[i + 1] - was[i - 2], tz = was[i + 2] - was[i - 1]
        const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1
        tx /= l
        ty /= l
        tz /= l
        const ax = wx - speed[i], ay = -speed[i + 1], az = wz - speed[i + 2]
        const d = ax * tx + ay * ty + az * tz
        const cx = ax - d * tx, cy = ay - d * ty, cz = az - d * tz
        const c = CLOTH.across * Math.sqrt(cx * cx + cy * cy + cz * cz)
        const a = CLOTH.along * (d < 0 ? -d : d)
        // sideways and up and down, a little apart, so that the tip goes round and not to and fro
        const phase = own[BEAT] - (i / 3) * CLOTH.later
        const swing = wave * (i / last)
        const side = Math.sin(phase) * swing, lift = Math.sin(phase + 1.9) * swing * 0.7
        // (what slows it may at most stop it, however coarse the step)
        const most = 0.5 / h
        const cc = c < most ? c : most, aa = a < most ? a : most
        speed[i] = (speed[i] + (cx * cc + tx * d * aa + sx * side) * h) * keep + gx
        speed[i + 1] = (speed[i + 1] + (cy * cc + ty * d * aa + lift - CLOTH.gravity) * h) * keep + gy
        speed[i + 2] = (speed[i + 2] + (cz * cc + tz * d * aa + sz * side) * h) * keep + gz
        at[i] += speed[i] * h
        at[i + 1] += speed[i + 1] * h
        at[i + 2] += speed[i + 2] * h
      }
      // every link as long as it was cut, no joint folded shut
      for (let i = 3; i <= last; i += 3) this.pull(i - 3, i)
      for (let i = 6; i <= last; i += 3) this.pull(i - 6, i)
      for (let i = last; i >= 3; i -= 3) this.pull(i - 3, i)
      for (let i = 3; i <= last; i++) speed[i] = (at[i] - was[i]) / h
    }
    own[X] = x
    own[Y] = y
    own[Z] = z
    out[0] = x
    out[1] = y
    out[2] = z
    for (let i = 3; i <= last; i += 3) {
      const dx = at[i] - at[i - 3], dy = at[i + 1] - at[i - 2], dz = at[i + 2] - at[i - 1]
      const m = link / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1)
      out[i] = out[i - 3] + dx * m
      out[i + 1] = out[i - 2] + dy * m
      out[i + 2] = out[i - 1] + dz * m
    }
  }

  /** Brings two weights a link apart, or the ends of two links no nearer than a joint folds; the hip does not give. (Only
   *  whole numbers are handed over, and the lengths lie in an array: a fraction worked out anew here is garbage each time.) */
  private pull(a: number, b: number): void {
    const at = this.at
    const fold = b - a > 3 ? 1 : 0
    const length = this.lengths[fold]
    const x = at[b] - at[a], y = at[b + 1] - at[a + 1], z = at[b + 2] - at[a + 2]
    const d = Math.sqrt(x * x + y * y + z * z) || 1e-6
    if (fold && d >= length) return
    const off = (d - length) / d
    const wb = a ? 0.5 : 1, wa = a ? 0.5 : 0
    at[a] += x * off * wa
    at[a + 1] += y * off * wa
    at[a + 2] += z * off * wa
    at[b] -= x * off * wb
    at[b + 1] -= y * off * wb
    at[b + 2] -= z * off * wb
  }
}
