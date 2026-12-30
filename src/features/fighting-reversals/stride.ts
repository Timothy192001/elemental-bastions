// Where in the stride a reversal is taken up (pure): the place in which one boot stands where they need it, and both are as
// near as can be to where they are now.
import type { FullGraph } from '../../game/motion-graph.ts'
import { FEET_SIZE, phaseTime, sampleFeet, type FootPath } from '../../game/motion-legs.ts'
import { REVERSE } from './rules.ts'

interface Spring { x: number; v: number }
/** What is read and set of the motion library's graph; private there (the test fails if any of it is renamed). */
export type Stride = Omit<FullGraph, 'phase'> & {
  /** the stride's clock (0..1), and whether there is one */
  phase: number
  readonly moving: boolean
  /** how fast the body turns, and how far it still has to come round to where it faces */
  readonly spin: number
  readonly behind: number
  readonly duty: number
  /** the gaits and how much there is of each */
  readonly gaits: readonly { readonly path: FootPath }[]
  readonly w: ArrayLike<number>
  /** the way the stride goes, how far it is drawn out to the real speed, and the hips' own turn */
  readonly sx: Spring
  readonly sz: Spring
  readonly tx: Spring
  readonly tz: Spring
  readonly hip: Spring
  weigh(vx: number, vz: number, sprint: number, rest?: boolean): void
  /** let the pose flow into what is played from now on, in so many seconds */
  change(seconds: number): void
}

const all = new Float32Array(FEET_SIZE)
const one = new Float32Array(FEET_SIZE)

/** The feet of the stride as it is mixed now, at `u`, into `all`. */
function feetAt(g: Stride, u: number): void {
  all.fill(0)
  const { gaits, w, duty } = g
  for (let i = 0; i < gaits.length; i++) {
    const k = w[i]
    if (k < 0.02) continue
    const { path } = gaits[i]
    sampleFeet(one, path, phaseTime(path, u, duty))
    for (let n = 0; n < FEET_SIZE; n++) all[n] += one[n] * k
  }
}

/** Puts the stride's clock where a fighter who goes along (ux, uz) (figure space) stands on boot `on` (0 left, 1 right), or,
 *  if that is -1, on whichever can be nearest to `far` metres ahead of the hips. Returns the boot. */
export function standOn(g: Stride, ux: number, uz: number, far: number, on: number): 0 | 1 {
  const { balls } = g.legs
  const hc = Math.cos(g.hip.x)
  const hs = Math.sin(g.hip.x)
  let best = Infinity
  let at = g.phase
  let boot: 0 | 1 = on === 1 ? 1 : 0
  for (let n = 0; n < REVERSE.looks; n++) {
    const u = n / REVERSE.looks
    feetAt(g, u)
    for (let i = 0; i < 2; i++) {
      if (on === 1 - i) continue
      // this boot, and the other one, as the hips are turned
      const o = i * 6 + 3
      const p = 12 - o
      const x = all[o] * hc + all[o + 2] * hs
      const z = all[o + 2] * hc - all[o] * hs
      const dx = x - balls[i * 3]
      const dz = z - balls[i * 3 + 2]
      const ex = all[p] * hc + all[p + 2] * hs - balls[3 - i * 3]
      const ez = all[p + 2] * hc - all[p] * hs - balls[5 - i * 3]
      const off = on < 0 ? x * ux + z * uz - far : 0
      const cost = dx * dx + dz * dz + REVERSE.other * (ex * ex + ez * ez) + off * off + REVERSE.loose * (1 - Math.min(1, all[12 + i]))
      if (cost < best) {
        best = cost
        at = u
        boot = i as 0 | 1
      }
    }
  }
  g.phase = at
  return boot
}

/** The boot they stand on that is behind them on the new way (ux, uz), or -1. */
export function standing(g: Stride, ux: number, uz: number): -1 | 0 | 1 {
  const { legs } = g
  const { balls } = legs
  let least = 0.1
  let on: -1 | 0 | 1 = -1
  for (let i = 0; i < 2; i++) {
    const a = balls[i * 3] * ux + balls[i * 3 + 2] * uz
    if (a >= least || !legs.stands(i as 0 | 1)) continue
    least = a
    on = i as 0 | 1
  }
  return on
}

/** The stride goes the way of (ux, uz) from this tick on: the library eases its way through nothing instead, and its feet are
 *  mirrored about the hips while it does. */
export function goOver(g: Stride, vx: number, vz: number): 0 | 1 {
  const v = Math.sqrt(vx * vx + vz * vz)
  const ux = vx / v
  const uz = vz / v
  const { sx, sz, tx, tz } = g
  const t = Math.sqrt(tx.x * tx.x + tz.x * tz.x)
  sx.x = vx
  sz.x = vz
  tx.x = ux * t
  tz.x = uz * t
  sx.v = sz.v = tx.v = tz.v = 0
  const hc = Math.cos(g.hip.x) * REVERSE.pace
  const hs = Math.sin(g.hip.x) * REVERSE.pace
  g.weigh(ux * hc - uz * hs, ux * hs + uz * hc, 0, false)
  return standOn(g, ux, uz, -REVERSE.behind, standing(g, ux, uz))
}
