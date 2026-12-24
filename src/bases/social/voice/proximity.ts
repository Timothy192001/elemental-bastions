// Pure: how loud a voice is from where you stand.
import { clamp } from '../../core/index.ts'

/** 'near': fades with distance. 'room': everybody in the voice room is heard alike, wherever they stand. */
export type VoiceRange = 'near' | 'room'

export const PROXIMITY = {
  /** metres: full volume up to `near`, silent from `far` */
  near: 3,
  far: 24,
  /** my mic stops going to somebody this far beyond `far` (so that it does not switch on and off at the edge) */
  slack: 3,
  /** how far to one side a voice goes (0..1) */
  pan: 0.6,
} as const

/** 1 beside you, 0 out of earshot. */
export function voiceGain(distance: number): number {
  if (!Number.isFinite(distance)) return 0
  const k = 1 - clamp((distance - PROXIMITY.near) / (PROXIMITY.far - PROXIMITY.near), 0, 1)
  return k * k
}

/** -1 left .. 1 right. `yaw` 0 faces +Z, as the camera; `dx, dz` from the ear to the voice. */
export function voicePan(yaw: number, dx: number, dz: number): number {
  const d = Math.hypot(dx, dz)
  if (d < 0.01) return 0
  // (close by it goes to the middle: nobody flips from ear to ear as you walk through them)
  return ((-Math.cos(yaw) * dx + Math.sin(yaw) * dz) / d) * PROXIMITY.pan * Math.min(1, d / PROXIMITY.near)
}

/** Whether my mic goes out to somebody that far off; `was`: whether it does now. */
export function inEarshot(distance: number, was: boolean): boolean {
  return distance < PROXIMITY.far + (was ? PROXIMITY.slack : 0)
}
