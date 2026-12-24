// How feet fall at any pace (pure): a march at 1.45 m/s, a run past 2.6, everything between.
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
export const soft = (k: number): number => {
  const t = Math.max(0, Math.min(1, k))
  return t * t * (3 - 2 * t)
}

/** 0 walking, 1 running. */
export const running = (speed: number): number => soft((speed - 1.75) / 1.1)
/** How full the stride is at a walk. */
export const fullness = (speed: number): number => Math.max(0.4, Math.min(1.08, 0.3 + speed * 0.62))

/** Metres for two steps. */
export function strideAt(speed: number): number {
  return mix(1.16 * fullness(speed), 0.55 + 0.62 * speed, running(speed))
}

/** One ankle over a whole stride: heel down, flat, off the toes, through. Gives [forward, up, pitch]; the foot that is down keeps still on the ground. */
export function footfall(phase: number, speed: number): [number, number, number] {
  const f = phase - Math.floor(phase), r = running(speed), k = mix(fullness(speed), 1, r)
  const duty = mix(0.6, 0.34, r), travel = strideAt(speed) * duty, ahead = mix(0.27 * k, Math.min(0.42, travel * 0.4), r)
  const down = (s: number): [number, number, number] => {
    const z = ahead - travel * s
    if (s < 0.16) return [z, 0.085 + 0.012 * (1 - s / 0.16) * k, -0.3 * (1 - s / 0.16) * k * (1 - r * 0.7)]
    if (s < 0.58) return [z, 0.085, 0]
    // The heel comes up and the ankle turns about the ball of the foot.
    const t = mix(0.78, 1.05, r) * Math.pow((s - 0.58) / 0.42, 1.35) * k
    return [z + 0.12 - 0.12 * Math.cos(t) + 0.065 * Math.sin(t), 0.02 + 0.12 * Math.sin(t) + 0.065 * Math.cos(t), t]
  }
  if (f < duty) return down(f / duty)
  const s = (f - duty) / (1 - duty), a = down(1), b = down(0)
  // Leaves and lands at the ground's own pace, quickest halfway; at a run the heel is drawn up behind.
  const e = soft(s) * 1.08 - 0.08 * s
  return [mix(a[0], b[0], e), mix(a[1], b[1], s) + Math.sin(s * Math.PI) * mix(0.05 * k, 0.16, r) + Math.sin(Math.min(1, s * 1.7) * Math.PI) * 0.12 * r, mix(a[2], b[2], soft(Math.min(1, s * 1.35))) + Math.sin(Math.min(1, s * 1.7) * Math.PI) * 0.6 * r]
}
