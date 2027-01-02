// How deep each fold of a face is, from the weights its shape is drawn with. Pure.
import { clamp01, mix } from '../../game/motion-math.ts'
import type { Weights } from '../hero-facial-expressions/face-shape.ts'

/** Places in `Creases.depth`, and in the shader's `uCrease`. Left and right are the fighter's own. */
export const FROWN = 0, RAISE = 1, SQUINT = 2, FOLD_LEFT = 3, FOLD_RIGHT = 4

/** Skin folds with the muscle and smooths out after it (time constants, s). */
export const FOLDS = 0.03, SMOOTHS = 0.16

/** The aperture says nothing about a squint once the lids have met. */
const SHUT = 0.9

export class Creases {
  /** 0 smooth .. 1 as deep as it gets */
  readonly depth = new Float32Array(5)

  /** `w`: what the face shows now. Allocates nothing. */
  step(dt: number, w: Readonly<Weights>): void {
    if (!(dt > 0)) return
    const d = this.depth
    const folds = 1 - Math.exp(-dt / FOLDS), smooths = 1 - Math.exp(-dt / SMOOTHS)
    // a face at rest (MOOD.calm) stays smooth
    this.ease(FROWN, (w.knit - 0.2) / 1.1, folds, smooths)
    this.ease(RAISE, (w.inner - 0.12) / 0.7, folds, smooths)
    // The lower lid is let go of while the eye shuts. Undo that, and hold through a blink, or the corners would flicker.
    if (w.lid < SHUT) this.ease(SQUINT, (w.lower / (1 - w.lid) - 0.3) / 0.6, folds, smooths)
    const teeth = 0.8 * w.stretch
    this.ease(FOLD_LEFT, Math.max(teeth, (w.smileL - 0.15) / 0.75), folds, smooths)
    this.ease(FOLD_RIGHT, Math.max(teeth, (w.smileR - 0.15) / 0.75), folds, smooths)
    for (let i = 0; i < d.length; i++) if (d[i] < 1e-3) d[i] = 0
  }

  private ease(i: number, want: number, folds: number, smooths: number): void {
    const now = this.depth[i], to = clamp01(want)
    this.depth[i] = mix(now, to, to > now ? folds : smooths)
  }

  clear(): void {
    this.depth.fill(0)
  }
}
