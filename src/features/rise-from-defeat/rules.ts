// The face of a beaten fighter who gets up onto one knee, from the clock of the figure they get up in (pure).
import { mix, ramp } from '../../game/motion-math.ts'
import type { Weights } from '../hero-facial-expressions/face-shape.ts'

export const LOOK = {
  /** s into the figure at which the lids begin to part; they are a slit this long (s) before the head comes up */
  wakes: 0.3,
  slit: 1.5,
  /** the head comes up in the figure's last second; the eyes are open a little before it is there */
  lifts: 0.95,
  /** s after that until nothing is left of the hard breaths */
  rests: 3,
  /** how far shut the upper lids are: on the knee, and with the head up */
  lid: [0.5, 0.13],
  lower: [0.55, 0.38],
  /** worn out, and then gathered */
  knit: [0.5, 0.58],
  inner: [0.5, 0.2],
  press: [0, 0.42],
  jaw: [0, 0.4],
  /** the mouth at the height of a breath out, and with Reduce Motion */
  mouth: 0.5,
  quiet: 0.38,
  /** the blinks: s after the head is up, over and over */
  blinks: [1.1, 4.6, 8, 11.7],
  again: 14,
  blink: { shut: 0.08, open: 0.17 },
  /** the figure stands still, bowed, from `from` to `to` s before the head is up. In a match the end sheet comes down on the
   *  very moment the head does: this much faster through the stillness, and then through the lift */
  haste: { from: 1.8, to: 1, still: 1, lift: 0.25 },
} as const

/** What the figure's clock gains on a second of its own, `t` s into it. */
export function haste(t: number, up: number): number {
  const { from, to, still, lift } = LOOK.haste
  return t < up - from || t >= up ? 0 : t < up - to ? still : lift
}

/** 0 open .. 1 shut, of the blink alone, `t` s after the head is up. */
export function blinkAt(t: number): number {
  const { blinks, again, blink } = LOOK
  const u = t < again + blinks[0] ? t : ((t - blinks[0]) % again) + blinks[0]
  for (let i = 0; i < blinks.length; i++) {
    const d = u - blinks[i]
    if (d > 0 && d < blink.shut + blink.open) return d < blink.shut ? ramp(d, 0, blink.shut) : 1 - ramp(d, blink.shut, blink.shut + blink.open)
  }
  return 0
}

/**
 * Lays the look over `w`, a face with its eyes shut; returns how far the mouth is open. `t`: s into the figure, whose head
 * is up at `up`; `breath`: the angle of its breath (the chest rises with the sine). Allocates nothing.
 */
export function lookUp(w: Weights, t: number, up: number, breath: number, quiet: boolean): number {
  const L = LOOK
  const wake = ramp(t, L.wakes, up - L.slit)
  const lift = ramp(t, up - L.lifts, up - 0.1)
  const lid = mix(1, mix(L.lid[0], L.lid[1], lift), wake)
  w.lid = lid + (1 - lid) * blinkAt(t - up)
  w.lower = wake * mix(L.lower[0], L.lower[1], lift) * (1 - w.lid)
  // out while the chest falls
  const out = Math.max(0, -Math.cos(breath)) * wake * (1 - ramp(t, up, up + L.rests)) * (1 - 0.35 * lift)
  const open = L.mouth * out * (quiet ? L.quiet : 1)
  const held = wake * (1 - open / L.mouth)
  w.knit = mix(w.knit, mix(L.knit[0], L.knit[1], lift), wake)
  w.inner = mix(w.inner, mix(L.inner[0], L.inner[1], lift), wake)
  w.press = mix(w.press, mix(L.press[0], L.press[1], lift), held)
  w.jaw = mix(w.jaw, mix(L.jaw[0], L.jaw[1], lift), held)
  return open
}
