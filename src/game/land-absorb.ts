/** Landing absorption (Tim 14 Dec: "like I'm watching a movie"), pure: a person dropping onto their feet
 *  takes the fall in the knees: the hips sink fast (about a tenth of a second), the chest folds over the
 *  knees, the arms come forward and out for balance, the head dips a little later than the chest, then the
 *  body rises more slowly than it fell. How deep and how long scale with the fall speed (m/s).
 *  Before this a soft landing was a 2 m/s kick into the stance's stiff dip spring: about 8 cm, gone in 0.2 s. */

export const ABSORB = {
  /** no absorption below this fall speed (m/s): a step off a kerb */
  from: 0.8,
  /** metres the hips sink per m/s of fall above `from` */
  perSpeed: 0.024,
  /** deepest sink (m) */
  most: 0.24,
  /** seconds to the deepest point: `peak` + `peakDeep` per metre of depth (a deeper landing takes longer) */
  peak: 0.085,
  peakDeep: 0.3,
  /** the shape's sharpness: above 1 the rise is quicker than the plain critically damped curve's tail */
  sharp: 1.6,
  /** done once the shape is under this share */
  rest: 0.01,
  /** the upper body per metre of sink: the upper chest's fold (rad; on top of the hips' own 1.8 at the
   *  low spine), the head's lag behind the chest (s), the head's dip (rad, then it lifts to look ahead),
   *  the arms forward and out (rad) */
  fold: 0.6,
  headLag: 0.05,
  headDip: 0.9,
  armFwd: 2.2,
  armOut: 1.3,
}

/** How deep (m) the hips sink for a landing at `fall` m/s. */
export function absorbDepth(fall: number): number {
  return Math.max(0, Math.min(ABSORB.most, (fall - ABSORB.from) * ABSORB.perSpeed))
}

/** Seconds from touchdown to the deepest point for a landing that sinks `depth` m. */
export function absorbPeak(depth: number): number {
  return ABSORB.peak + ABSORB.peakDeep * depth
}

/** The sink's share 0..1 at `t` seconds after touchdown (peak 1 at `absorbPeak`): the critically damped
 *  impulse response u·e^(1-u), sharpened, so it falls fast and rises slower than it fell. */
export function absorbShape(t: number, peak: number): number {
  if (t <= 0 || peak <= 0) return 0
  const u = t / peak
  return Math.pow(u * Math.exp(1 - u), ABSORB.sharp)
}

/** Is the landing over (the shape is under `rest` and falling)? */
export function absorbDone(t: number, peak: number): boolean {
  return t > peak && absorbShape(t, peak) < ABSORB.rest
}

/** A landing in progress: its depth and time since touchdown (t < 0 = none). */
export type Absorb = { depth: number; peak: number; t: number }

export function makeAbsorb(): Absorb {
  return { depth: 0, peak: ABSORB.peak, t: -1 }
}

/** The sink now (m). */
export function absorbNow(a: Absorb, lag = 0): number {
  return a.t < 0 ? 0 : a.depth * absorbShape(a.t - lag, a.peak)
}

/** A touchdown at `fall` m/s: starts a new landing unless the one in progress is still deeper. */
export function landOn(a: Absorb, fall: number): void {
  const depth = absorbDepth(fall)
  if (depth <= 0 || absorbNow(a) >= depth) return
  a.depth = depth
  a.peak = absorbPeak(depth)
  a.t = 0
}

export function stepAbsorb(a: Absorb, dt: number): void {
  if (a.t < 0) return
  a.t += dt
  if (absorbDone(a.t - ABSORB.headLag, a.peak)) a.t = -1
}
