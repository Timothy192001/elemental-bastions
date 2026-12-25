// How the wind moves the cloth (pure): the same sum here, for the test, and on the graphics card (`SWAY_GLSL`).
//
// A corner knows how far across and down it is, how freely it moves and how far it leans out. It only ever goes along the
// cloth's own facing; what hangs on a wall leans at least as far as the waves are deep, so it never goes into the stone.
/** The clock goes round in this many seconds, and every wave a whole number of times: nothing jumps when it does. */
export const LOOP = 120

const turns = (n: number): number => (n * Math.PI * 2) / LOOP

/** Ripples that run down the cloth: radians a metre down, across, turns a loop, depth. */
export const WAVES = [
  [2.1, 0.7, 41, 0.4],
  [4.4, -1.9, 73, 0.22],
  [8.2, 3.3, 118, 0.09],
] as const
/** Folds it hangs in without any wind: radians a metre across, depth. */
export const FOLDS = [4.6, 0.24] as const
/** A gust that crosses the city: turns a loop, radians a metre along x and z, its share. */
export const GUST = [9, 0.05, 0.035, 0.3] as const

/** The lean that keeps cloth in front of what it hangs on. */
export const WALL_LEAN = WAVES.reduce<number>((n, w) => n + w[3], FOLDS[1])
export const FREE_LEAN: number = 0.1

const DEEP = 0.8

/** Metres the cloth stands out. `free`: how freely it moves; `x`, `z`: where in the city. */
export function swayOut(across: number, down: number, free: number, lean: number, phase: number, x: number, z: number, t: number): number {
  const gust = 1 - GUST[3] + GUST[3] * Math.sin(t * turns(GUST[0]) - x * GUST[1] - z * GUST[2])
  let w = lean + FOLDS[1] * Math.sin(across * FOLDS[0] + phase * 2.3)
  WAVES.forEach(([d, a, n, k], i) => { w += k * Math.sin(down * d + across * a - t * turns(n) + phase * (i + 1)) })
  return ((free * down * down) / (down + DEEP)) * gust * w
}

const f = (v: number): string => v.toFixed(5)

export const SWAY_GLSL = /* glsl */ `
attribute vec4 aSway; // across, down, freedom, phase
attribute float aLean;
uniform float uSway;
vec3 ebcsSway(vec2 at) { // out, and its slope across and down
  float a = aSway.x, d = aSway.y, p = aSway.w;
  float gust = ${f(1 - GUST[3])} + ${f(GUST[3])} * sin(uSway * ${f(turns(GUST[0]))} - at.x * ${f(GUST[1])} - at.y * ${f(GUST[2])});
  float fold = a * ${f(FOLDS[0])} + p * 2.3;
  vec3 w = vec3(aLean + ${f(FOLDS[1])} * sin(fold), ${f(FOLDS[0] * FOLDS[1])} * cos(fold), 0.0);
  float q;
${WAVES.map(([d, a, n, k], i) => `  q = d * ${f(d)} + a * ${f(a)} - uSway * ${f(turns(n))} + p * ${f(i + 1)};
  w += ${f(k)} * vec3(sin(q), ${f(a)} * cos(q), ${f(d)} * cos(q));`).join('\n')}
  float far = d + ${f(DEEP)};
  float k = aSway.z * gust * d / far;
  return vec3(k * d * w.x, k * d * w.y, k * d * w.z + k * (d + ${f(DEEP * 2)}) / far * w.x);
}
`
