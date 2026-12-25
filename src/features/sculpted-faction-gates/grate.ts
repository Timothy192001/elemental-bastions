// The portcullis: how it moves with the doors (pure), and its iron.
import type { FactionId } from '../../bases/core/index.ts'
import { GATE_LOOKS, GRATE } from './looks.ts'
import type { Sculptor } from './sculpt.ts'
import { stud } from './signs.ts'

/** `up`: 0 on the sill .. 1 raised. `shut`: seconds the doors have been closed. */
export interface GrateState { up: number; shut: number }

/** It starts up as soon as the doors stir, and comes down only once they have been shut for a moment. */
export function stepGrate(g: GrateState, doors: number, dt: number): void {
  g.shut = doors > 0 ? 0 : g.shut + dt
  if (doors > 0) g.up = Math.min(1, g.up + dt / GRATE.up)
  else if (g.shut > GRATE.rest) g.up = Math.max(0, g.up - dt / GRATE.down)
}

/** Where it hangs, 0..1: hauled up a tooth of the ratchet at a time, or evenly with Reduce Motion. */
export function ratchet(up: number, calm: boolean): number {
  if (calm || up <= 0 || up >= 1) return Math.min(1, Math.max(0, up))
  const k = up * GRATE.teeth
  const i = Math.floor(k)
  const f = k - i
  return (i + 0.35 * f + 0.65 * f * f * (3 - 2 * f)) / GRATE.teeth
}

/** How high it is raised: up to the fixed iron in the arch, but never out through the deck over it. */
export const raisedTo = (crown: number, deck: number): number => Math.min(crown - GRATE.head, (deck - 0.25) / 2)

/** The moving iron, its points at y = 0, `half` wide either way and `h` tall. */
export function drawGrate(s: Sculptor, faction: FactionId, half: number, h: number): void {
  const { iron, bronze } = GATE_LOOKS[faction]
  const look = GATE_LOOKS[faction]
  const [w, n] = [half - 0.08, Math.round((half * 2) / (faction === 'stone' ? 0.72 : 0.62))]
  const x = (i: number): number => -w + 0.08 + ((w * 2 - 0.16) * i) / n
  const foot = 0.42
  const wide = faction === 'stone' ? 0.15 : faction === 'gale' ? 0.085 : 0.115
  for (let i = 0; i <= n; i++) {
    s.box('metal', wide, h - foot, wide * 0.8, [x(i), foot + (h - foot) / 2, 0], iron, [0, 0, 0], 0.018)
    // the points, each faction's own
    const [r, top] = [wide * 0.95, foot + 0.02]
    if (faction === 'stone') s.turned('metal', [[0, 0], [r * 1.1, 0.24], [r * 1.1, top]], iron, [x(i), 0, 0], 4)
    else if (faction === 'tide') s.turned('metal', [[0, 0], [r * 0.5, 0.12], [r * 1.25, 0.24], [r * 0.8, 0.34], [r * 0.7, top]], iron, [x(i), 0, 0], 5)
    else s.turned('metal', [[0, 0], [r * 1.3, 0.26], [r * 0.6, 0.31], [r * 0.7, top]], iron, [x(i), 0, 0], 4)
    if (faction === 'flame' && !s.lite) for (const k of [-1, 1]) s.beam('metal', 0.03, 0.04, [x(i), 0.32, 0], [x(i) + k * 0.13, 0.44, 0], iron)
  }
  // the beam over the points, and the bars across
  s.box('metal', w * 2, 0.2, 0.17, [0, foot + 0.14, 0], iron, [0, 0, 0], 0.025)
  for (let i = 0; i <= n; i++) if (!s.lite || i % 2 === 0) stud(s, look, 0.05, [x(i), foot + 0.14, 0.084], bronze)
  const rows = Math.max(3, Math.round((h - 1) / 0.85))
  for (let j = 1; j <= rows; j++) {
    const y = foot + 0.14 + ((h - foot - 0.26) * j) / rows
    if (faction === 'tide') {
      s.tube('metal', Array.from({ length: n + 1 }, (_, i) => [x(i), y + (i % 2 ? 0.07 : -0.07) * (j < rows ? 1 : 0), 0.055] as const), 0.042, iron, n * (s.lite ? 2 : 3), 4)
    } else s.box('metal', w * 2, faction === 'stone' ? 0.16 : 0.1, 0.06, [0, y, 0.06], iron, [0, 0, 0], 0.015)
    if (!s.lite) for (let i = 0; i <= n; i++) stud(s, look, 0.036, [x(i), y, 0.088])
  }
  if (faction !== 'gale') return
  // Gale's is braced corner to corner
  const cells = 4
  for (let i = 0; i < cells; i++) {
    const [a, b] = [-w + (w * 2 * i) / cells, -w + (w * 2 * (i + 1)) / cells]
    s.beam('metal', 0.05, 0.03, [a, foot + 0.2, -0.05], [b, h, -0.05], bronze)
    s.beam('metal', 0.05, 0.03, [b, foot + 0.2, -0.05], [a, h, -0.05], bronze)
  }
}
