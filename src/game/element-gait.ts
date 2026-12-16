// Element gait (Trial mode, Tim 16 Dec: "movement that is specific to the elements"), pure.
// Each element carries its body its own way, on top of the shared run and stance clips:
//   Earth  heavy and planted: low hips, a forward hunch, a slow rolling stride, square shoulders
//   Fire   aggressive: a strong forward lean on the run, shoulders up and in, a hard step bounce
//   Water  flowing: hips swaying side to side, a smooth stride with the bounce taken out
//   Air    light and springy: hips riding high, a bounce on every step, an open chest
// The numbers are angles in radians and offsets in metres; the captain applies them in
// `captain.ts` `applyElementGait` (Trial only), before the feet are planted.

import type { ElementId } from './elements.ts'

export type GaitNumbers = {
  /** spine lean forward at a full run (+ forward) */
  runLean: number
  /** spine lean forward standing */
  standLean: number
  /** hips lowered (m, + down) standing and running */
  standDrop: number
  runDrop: number
  /** per-step hip bounce (m, + more bounce, - less) at a full run */
  bounce: number
  /** hip roll side to side once per stride (rad) */
  sway: number
  /** shoulders raised (+) or settled (-) (rad, on the clavicles) */
  shoulders: number
  /** chest opened back (+) or closed (-) on the upper spine (rad) */
  chest: number
  /** the head held (+ chin down) against the lean (share of the lean taken back) */
  headKeep: number
  /** idle: the slow breathing sway's size (rad) and its period (s) */
  idleSway: number
  idlePeriod: number
}

export const ELEMENT_GAIT: Record<ElementId, GaitNumbers> = {
  earth: { runLean: 0.18, standLean: 0.09, standDrop: 0.05, runDrop: 0.065, bounce: -0.012, sway: 0.03, shoulders: -0.05, chest: -0.04, headKeep: 0.8, idleSway: 0.01, idlePeriod: 5.2 },
  fire: { runLean: 0.32, standLean: 0.1, standDrop: 0.025, runDrop: 0.02, bounce: 0.012, sway: 0.015, shoulders: 0.09, chest: -0.06, headKeep: 0.85, idleSway: 0.022, idlePeriod: 2.6 },
  water: { runLean: 0.08, standLean: 0.02, standDrop: 0.015, runDrop: 0.01, bounce: -0.02, sway: 0.092, shoulders: -0.02, chest: 0.02, headKeep: 0.7, idleSway: 0.035, idlePeriod: 4.2 },
  air: { runLean: 0.05, standLean: -0.03, standDrop: -0.01, runDrop: -0.02, bounce: 0.034, sway: 0.02, shoulders: -0.03, chest: 0.08, headKeep: 0.5, idleSway: 0.026, idlePeriod: 3.2 },
}

/** Run speeds over which the run's carriage fades in (m/s). */
export const GAIT_RUN = { from: 1.2, full: 4.5 }

export type GaitPose = {
  lean: number
  drop: number
  roll: number
  shoulders: number
  chest: number
  head: number
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** How much of the run's carriage applies at this speed. */
export function runShare(speed: number): number {
  const u = clamp01((speed - GAIT_RUN.from) / (GAIT_RUN.full - GAIT_RUN.from))
  return u * u * (3 - 2 * u)
}

/**
 * The element's carriage now. `phase` is the stride clock (0..1 for two steps), `time` the clock in
 * seconds for the idle sway, `stand` how much the captain is standing still (0..1).
 */
export function elementGait(el: ElementId, speed: number, phase: number, time: number, stand: number): GaitPose {
  const g = ELEMENT_GAIT[el]
  const r = runShare(speed)
  const st = clamp01(stand) * (1 - r)
  const step = Math.sin(phase * Math.PI * 4) // one rise a step, two a stride
  const stride = Math.sin(phase * Math.PI * 2)
  const breathe = Math.sin((time / g.idlePeriod) * Math.PI * 2)
  const lean = g.runLean * r + g.standLean * st
  return {
    lean,
    drop: g.runDrop * r + g.standDrop * st - g.bounce * r * step,
    roll: g.sway * r * stride + g.idleSway * st * breathe,
    shoulders: g.shoulders * Math.max(r, st),
    chest: g.chest * Math.max(r, st),
    head: -lean * g.headKeep,
  }
}
