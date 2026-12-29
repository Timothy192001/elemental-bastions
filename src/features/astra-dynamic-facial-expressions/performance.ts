import { breathAt } from '../../game/motion-follow.ts'
import { GRAPH } from '../../game/motion-graph.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import type { Weights } from '../hero-facial-expressions/face-shape.ts'
import type { BodyState, Mood } from '../hero-facial-expressions/mood.ts'

const cycle = GRAPH.breath.time

type State = BodyState & { speed?: number; grounded?: boolean; hitWeight?: number; castLead?: number }

function ease(now: number, want: number, dt: number, attack: number, release: number): number {
  return want + (now - want) * Math.exp(-dt / (now < want ? attack : release))
}

/** One clock per wearer. Keep the input from the gaze and blink layers intact. */
export class Performance {
  // Fixed numeric fields avoid boxing fractional writes on the clock's
  // dynamically keyed weights in Node 22. Hold this pose through hit-stop.
  readonly weights: Weights = {
    lid: 0, lower: 0, knit: 0, inner: 0, smileL: 0, smileR: 0,
    press: 0, jaw: 0, stretch: 0, yaw: 0, pitch: 0,
  }
  private breath = 0
  private effort = 0
  private action = 0
  private strain = 0
  private impact = 0
  private recoil = 0
  private relief = 0
  private won = false
  private sinceWin = 0
  open = 0
  cheek = 0

  step(dt: number, s: State, mood: Mood, w: Readonly<Weights>, casting: boolean, graph: { breathT?: number } | undefined,
    quiet: boolean, fine: boolean): void {
    if (!(dt > 0)) return
    const hurt = mood === 'flinch'
    const won = mood === 'smirk'
    const active = s.alive && !hurt && !won
    const run = active && s.grounded !== false ? ramp(s.speed ?? 0, 3.4, 5.9) : 0
    // A cast can be a single simulation tick. Keep the tension through contact,
    // even on a body without a motion library. Drop a cancelled wind-up on hit.
    this.action = !active ? 0 : s.cast ? Math.min(0.65, (s.castLead ?? 0.1) + 0.16)
      : casting || s.comboStep >= 0 ? 0.09 : Math.max(0, this.action - dt)
    this.strain = ease(this.strain, this.action > 0 ? 1 : active && s.charging ? 0.48 : 0, dt, 0.061, 0.145)
    this.effort = ease(this.effort, run, dt, 0.14, 0.28)
    this.impact = ease(this.impact, hurt ? 1 : 0, dt, 0.027, 0.086)
    this.recoil = ease(this.recoil, hurt ? 0.78 + 0.22 * (s.hitWeight ?? 0) : 0, dt, 0.052, 0.14)

    if (won && !this.won) this.sinceWin = 0
    this.won = won
    this.sinceWin += dt
    const sigh = ramp(this.sinceWin, 0, 0.24) * (1 - ramp(this.sinceWin, 0.32, 1.06))
    this.relief = ease(this.relief, won ? sigh : 0, dt, 0.075, 0.16)
    // Portraits have no graph. Sample the body's clock only when it can
    // affect the pose, and skip the breathing curve during combat.
    this.breath += dt
    const still = mood === 'calm' ? (1 - this.effort) * (1 - this.strain) : 0
    const air = quiet || !still ? 0 : still * breathAt((graph?.breathT ?? this.breath) / cycle)
    const strength = quiet ? 0.38 : 1
    const pain = this.impact * strength
    const cry = this.recoil * strength
    const cast = this.strain * (1 - this.impact) * strength
    const grit = this.effort * (1 - this.strain) * (1 - this.impact) * strength
    const release = this.relief * strength
    const drive = grit + cast

    // Draw the inner brows in and up on impact, down on effort. Preserve
    // the aperture of a blink, including the shorter secondary blinks.
    const out = this.weights
    out.yaw = w.yaw
    out.pitch = w.pitch
    out.knit = mix(w.knit, 1.05, drive) + 0.3 * cast - 0.08 * air
    out.inner = mix(w.inner, -0.34, drive) + 0.54 * pain + 0.48 * release
    const close = Math.min(1, 0.16 * grit + 0.1 * cast + 0.99 * pain + 0.33 * release)
    out.lid = w.lid + (1 - w.lid) * close
    out.lower = mix(w.lower * (1 - close), 0.94 * (1 - out.lid), drive)
    out.press = mix(w.press, 1, grit) * (1 - cast) * (1 - cry)
    out.jaw = mix(w.jaw, 1, grit) * (1 - 0.85 * cast) * (1 - cry)
    out.stretch = mix(w.stretch, 0.36, grit) + 0.9 * cast
    out.smileL = w.smileL * ((1 - drive) * (1 - release))
    out.smileR = w.smileR * ((1 - drive) * (1 - 0.82 * release))
    this.cheek = Math.min(1, 0.52 * grit + 0.77 * cast + pain + 0.42 * release)
    const exhale = fine ? Math.max(0, -air) * 0.063 : 0
    const target = s.alive ? Math.min(1, cry + 0.68 * ramp(cast, 0.35 * strength, strength) * strength
      + 0.45 * release + exhale) : 0
    this.open = ease(this.open, target, dt, 0.032, 0.061)
  }
}
