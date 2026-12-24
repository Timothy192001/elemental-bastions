// How cloth moves, as plain numbers (pure): the same sums run on the graphics card (`CLOTH_GLSL`) and here, for tests.
//
// One clock drives everything and goes round every `LOOP` seconds. Every speed is a whole number of turns per loop, so
// nothing jumps when it does, however long a base stays open.
export const LOOP = 120

/** Radians a second for `turns` turns in a loop. */
export const turns = (n: number): number => (n * Math.PI * 2) / LOOP

/** The clock, one tick on. A tick is never longer than a tenth of a second, nor backwards. */
export function stepClock(time: number, dt: number): number {
  return (time + (dt > 0 ? Math.min(dt, 0.1) : 0)) % LOOP
}

export const CLOTH = {
  /** ripples running to the free edge: turns down the cloth, across it, turns a loop, size */
  waves: [
    [5.2, 1.3, 46, 0.055],
    [9.1, -2.4, 83, 0.021],
    [2.6, 3.1, 29, 0.034],
  ],
  /** how far the wind leans it out, as a share of its length */
  lean: 0.13,
  /** soft folds it hangs in even with no wind: how many, how deep */
  folds: 3,
  fold: 0.026,
  /** gusts: turns a loop, and metres from one to the next */
  gust: 17,
  gustSpan: 26,
} as const

export interface ClothSpot {
  /** 0..1 across, from the edge that is held; 0..1 from the top to the free end. */
  u: number
  d: number
  /** the cloth's length (m) */
  length: number
  /** held down its side as well (a street pennant), or only along its top */
  side: boolean
  phase: number
  /** where it hangs in the world, along the wind (m) */
  along: number
}

const free = (u: number, d: number, side: boolean): number => Math.pow(d, 1.2) * (side ? Math.pow(u, 0.8) : 1)

/** How far a point of cloth is out of its plane, and how far that lifts it (m). */
export function clothOffset(s: ClothSpot, time: number, wind: number): { out: number; lift: number } {
  const f = free(s.u, s.d, s.side)
  const gust = 0.62 + 0.38 * Math.sin(turns(CLOTH.gust) * time - (s.along * Math.PI * 2) / CLOTH.gustSpan + s.phase * 0.15)
  let wave = 0
  for (const [down, across, t, size] of CLOTH.waves) wave += size * Math.sin(down * s.d + across * s.u - turns(t) * time + s.phase)
  const lean = CLOTH.lean * gust * wind
  const out = f * s.length * (lean + wave * gust * wind) + s.length * CLOTH.fold * s.d * (s.side ? s.u : 1) * Math.cos(s.u * Math.PI * 2 * CLOTH.folds + s.phase)
  return { out, lift: s.length * 0.5 * lean * lean * f * f * 2.2 }
}

const n = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`)

/** `aCloth`: u, d, width, length. `aPhase` per copy. */
export const CLOTH_GLSL = /* glsl */ `
attribute vec4 aCloth;
attribute float aPhase;
uniform float uTime;
uniform float uWind;
uniform float uSide;
vec2 ebCloth(float u, float d) {
  d = max(d, 0.0);
  float hold = mix(1.0, pow(max(u, 0.0), 0.8), uSide);
  float f = pow(d, 1.2) * hold;
  float along = dot(instanceMatrix[3].xz, vec2(0.8, 0.6));
  float gust = 0.62 + 0.38 * sin(${n(turns(CLOTH.gust))} * uTime - along * ${n((Math.PI * 2) / CLOTH.gustSpan)} + aPhase * 0.15);
  float wave = 0.0;
${CLOTH.waves.map(([a, b, t, s]) => `  wave += ${n(s)} * sin(${n(a)} * d + ${n(b)} * u - ${n(turns(t))} * uTime + aPhase);`).join('\n')}
  float lean = ${n(CLOTH.lean)} * gust * uWind;
  float o = f * aCloth.w * (lean + wave * gust * uWind) + aCloth.w * ${n(CLOTH.fold)} * d * mix(1.0, u, uSide) * cos(u * ${n(Math.PI * 2 * CLOTH.folds)} + aPhase);
  return vec2(o, aCloth.w * 1.1 * lean * lean * f * f);
}
`
