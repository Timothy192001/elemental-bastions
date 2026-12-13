// Tone curve and eye adaptation (look plan Step 10). Pure, no Three.js.
//
// The tone curve is picked once (renderer.toneMapping, read by the composer's output pass only, so a change
// rebuilds that one pass and never a material). Eye adaptation only moves the exposure number, a uniform:
// when the camera goes inside a city's walls (tall walls, packed houses, the Fire city's dark stone) the
// exposure eases up a little over about a second, and back down outside. It is worked out from where the
// camera is, not by reading the picture back from the GPU (a read-back stalls a phone every frame).

export type ToneCurve = 'aces' | 'agx' | 'neutral'
export const TONE_CURVES: readonly ToneCurve[] = ['aces', 'agx', 'neutral']

export const TONE = {
  /** the curve the game uses; the others stay as a hidden setting (`eb_settings.toneCurve`) */
  pick: 'aces' as ToneCurve,
  /** exposure multiplier per curve, so each lands the golden field at about the same brightness */
  exposure: { aces: 1, agx: 1.25, neutral: 0.85 } as Record<ToneCurve, number>,
}

export const EYE = {
  /** exposure multiplier at the heart of a city (inside its walls) */
  cityLift: 1.12,
  /** full lift within `inner` m of a city's centre, none past `outer` (the wall ring is 44 m) */
  inner: 30,
  outer: 46,
  /** seconds for the eye to get about two thirds of the way there */
  ease: 0.45,
  /** never more than this far from the time of day's own exposure, either way */
  clamp: 0.2,
}

export function isToneCurve(v: unknown): v is ToneCurve {
  return v === 'aces' || v === 'agx' || v === 'neutral'
}

/** How far inside a city's walls a point is (0 outside, 1 well inside, smooth). */
export function insideCity(x: number, z: number, cities: readonly { x: number; z: number }[]): number {
  let best = 0
  for (const c of cities) {
    const d = Math.hypot(x - c.x, z - c.z)
    const t = Math.min(1, Math.max(0, (EYE.outer - d) / (EYE.outer - EYE.inner)))
    best = Math.max(best, t * t * (3 - 2 * t))
  }
  return best
}

/** The exposure the eye wants: the time of day's centre, times the curve's, lifted by how enclosed it is. */
export function eyeTarget(base: number, curve: ToneCurve, enclosed: number): number {
  const centre = base * TONE.exposure[curve]
  const want = centre * (1 + (EYE.cityLift - 1) * Math.min(1, Math.max(0, enclosed)))
  return Math.min(centre * (1 + EYE.clamp), Math.max(centre * (1 - EYE.clamp), want))
}

/** One frame of easing toward the target (frame-rate independent; a long frame never overshoots). */
export function easeExposure(current: number, target: number, dt: number): number {
  const k = 1 - Math.exp(-Math.max(0, dt) / EYE.ease)
  return current + (target - current) * k
}
