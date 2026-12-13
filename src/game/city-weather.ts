// Look plan Step 71: weathering on the cities' stone (pure; the same maths runs in GLSL in `bases.ts`).
// Every element's stone gets darker near its footing and streaked under the tops; then each land adds its own:
// moss on Earth (on what faces up and low down), soot on Fire (patches high up, by the braziers' smoke),
// salt and algae on Water (a green band at the waterline, white salt above it), Air stays pale and clean.
import type { ElementId } from './elements.ts'

export interface WallWeather {
  /** How much darker the footing is (0..1) and how high (m above the city floor) the grime reaches. */
  grime: number
  grimeH: number
  /** Rain streaks: how dark (0..1). */
  streak: number
  /** Moss / algae colour (linear 0..1) and how much on up-facing faces and on the low band. */
  moss: [number, number, number]
  mossUp: number
  mossLow: number
  /** Soot (dark) on patches high on the wall: share 0..1. */
  soot: number
  /** Salt bloom (pale) just above the low band. */
  salt: number
}

export const WALL_WEATHER: Record<ElementId, WallWeather> = {
  earth: { grime: 0.32, grimeH: 2.4, streak: 0.16, moss: [0.2, 0.3, 0.1], mossUp: 0.55, mossLow: 0.4, soot: 0, salt: 0 },
  fire: { grime: 0.3, grimeH: 2.0, streak: 0.12, moss: [0.12, 0.1, 0.08], mossUp: 0, mossLow: 0, soot: 0.5, salt: 0 },
  air: { grime: 0.1, grimeH: 1.4, streak: 0.05, moss: [0.4, 0.42, 0.3], mossUp: 0, mossLow: 0, soot: 0, salt: 0 },
  water: { grime: 0.26, grimeH: 2.2, streak: 0.14, moss: [0.12, 0.22, 0.14], mossUp: 0.15, mossLow: 0.55, soot: 0, salt: 0.25 },
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * How a point of city stone is weathered. `h` = metres above the city floor, `up` = the face normal's y (-1..1),
 * `n` = a noise value 0..1 at the point. Returns darkening (0..1, multiply by 1 - dark), the moss share and
 * the salt share (each 0..1).
 */
export function weatherAt(id: ElementId, h: number, up: number, n: number): { dark: number; moss: number; salt: number } {
  const w = WALL_WEATHER[id]
  const low = 1 - smooth(0, w.grimeH, h)
  const sootK = w.soot * smooth(4, 9, h) * smooth(0.55, 0.8, n)
  const dark = Math.min(0.85, w.grime * low + w.streak * smooth(0.6, 0.95, n) + sootK)
  const moss = Math.min(1, w.mossUp * smooth(0.55, 0.9, up) * smooth(0.35, 0.7, n) + w.mossLow * (1 - smooth(0.2, 1.1, h)))
  const salt = w.salt * smooth(0.9, 1.3, h) * (1 - smooth(1.6, 2.4, h)) * smooth(0.3, 0.6, n)
  return { dark, moss, salt }
}

/** The same rule in GLSL (`ebWeather(h, up, n)` returns dark, moss, salt) for one element's numbers. */
export function weatherGlsl(id: ElementId): string {
  const w = WALL_WEATHER[id]
  const f = (v: number) => v.toFixed(3)
  return `
vec3 ebWeather(float h, float up, float n) {
  float low = 1.0 - smoothstep(0.0, ${f(w.grimeH)}, h);
  float sootK = ${f(w.soot)} * smoothstep(4.0, 9.0, h) * smoothstep(0.55, 0.8, n);
  float dark = min(0.85, ${f(w.grime)} * low + ${f(w.streak)} * smoothstep(0.6, 0.95, n) + sootK);
  float moss = min(1.0, ${f(w.mossUp)} * smoothstep(0.55, 0.9, up) * smoothstep(0.35, 0.7, n) + ${f(w.mossLow)} * (1.0 - smoothstep(0.2, 1.1, h)));
  float salt = ${f(w.salt)} * smoothstep(0.9, 1.3, h) * (1.0 - smoothstep(1.6, 2.4, h)) * smoothstep(0.3, 0.6, n);
  return vec3(dark, moss, salt);
}
const vec3 EB_MOSS = vec3(${w.moss.map(f).join(', ')});
`
}

/** Look plan Step 72.2: paper windows (and lanterns) glow as the sun goes down: brightness by day and at night. */
export const WINDOW_GLOW = { day: 0.7, night: 1.45, fromY: 0.32, toY: 0.06 }

/** 0 in full day .. 1 at dusk, from the sun direction's height (y of the unit vector). */
export function windowGlow(sunY: number): number {
  const t = Math.min(1, Math.max(0, (WINDOW_GLOW.fromY - sunY) / (WINDOW_GLOW.fromY - WINDOW_GLOW.toY)))
  return t * t * (3 - 2 * t)
}
