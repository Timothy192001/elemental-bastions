// One world wind for everything that moves in the air (MASTER_PLAN 3.3): grass, tree crowns,
// falling leaves and petals. Pure numbers so the shaders and the tests agree; `WIND_GLSL` is the
// same maths for the GPU.
//
// The wind has three layers:
//  - a steady push in one direction (`base`);
//  - rolling waves: short ripples that run across the meadow (`wave*`);
//  - gusts: broad bands of stronger wind that travel across the field (`gust*`), curved a little
//    so they do not look like straight lines.

export const WIND = {
  /** Direction the wind blows toward (x, z), unit length. Roughly from the north-west corner. */
  dirX: 0.8,
  dirZ: 0.6,
  /** Steady push, 0..1 of a full bend. */
  base: 0.32,
  /** Rolling waves: metres between crests and their speed in m/s. */
  waveLength: 9,
  waveSpeed: 5.5,
  waveAmp: 0.32,
  /** Gust bands: metres between gusts, speed in m/s, how narrow (higher = sharper) and how strong. */
  gustLength: 64,
  gustSpeed: 9,
  gustSharp: 3,
  gustAmp: 0.9,
  /** How much the gust fronts curve (radians of phase across the wind). */
  gustCurve: 1.4,
}

/** The wind's own time (s), one for everything in the air: the clock the grass bends by, set once a frame (game.ts). */
export const WIND_CLOCK = { value: 0 }

const TAU = Math.PI * 2

/** Strength of the gust band at a point, 0..1 (1 in the middle of a gust). */
export function gustAt(x: number, z: number, t: number): number {
  const along = x * WIND.dirX + z * WIND.dirZ
  const across = -x * WIND.dirZ + z * WIND.dirX
  const ph = (along / WIND.gustLength) * TAU - (t * WIND.gustSpeed / WIND.gustLength) * TAU + Math.sin(across * 0.035) * WIND.gustCurve
  return Math.pow(0.5 + 0.5 * Math.sin(ph), WIND.gustSharp)
}

/** The rolling wave, -1..1. */
export function waveAt(x: number, z: number, t: number): number {
  const along = x * WIND.dirX + z * WIND.dirZ
  const across = -x * WIND.dirZ + z * WIND.dirX
  return Math.sin((along / WIND.waveLength) * TAU - (t * WIND.waveSpeed / WIND.waveLength) * TAU + Math.sin(across * 0.13))
}

/** How far the wind bends a plant at a point, about 0..1.4: steady push + waves (bigger in a gust) + gust. */
export function windBend(x: number, z: number, t: number): number {
  const g = gustAt(x, z, t)
  return WIND.base + waveAt(x, z, t) * WIND.waveAmp * (0.5 + g) + g * WIND.gustAmp
}

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

/** The same functions in GLSL. Needs `uniform float uWind;` (time in seconds) declared before it. */
/** Shared shader value: 0 in clear weather, 1 in a storm (stronger gusts; MASTER_PLAN 3.7). Every
 *  material that uses WIND_GLSL passes it as the uStorm uniform; one that does not just sees 0. */
export const STORM = { value: 0 }

export const WIND_GLSL = `
uniform float uStorm;
const vec2 EB_WIND_DIR = vec2(${f(WIND.dirX)}, ${f(WIND.dirZ)});
float ebGust(vec2 p, float t) {
  float along = dot(p, EB_WIND_DIR);
  float across = dot(p, vec2(-EB_WIND_DIR.y, EB_WIND_DIR.x));
  float ph = along / ${f(WIND.gustLength)} * 6.2831853 - t * ${f(WIND.gustSpeed / WIND.gustLength)} * 6.2831853 + sin(across * 0.035) * ${f(WIND.gustCurve)};
  return pow(0.5 + 0.5 * sin(ph), ${f(WIND.gustSharp)}) * (1.0 + uStorm * 0.8);
}
float ebWave(vec2 p, float t) {
  float along = dot(p, EB_WIND_DIR);
  float across = dot(p, vec2(-EB_WIND_DIR.y, EB_WIND_DIR.x));
  return sin(along / ${f(WIND.waveLength)} * 6.2831853 - t * ${f(WIND.waveSpeed / WIND.waveLength)} * 6.2831853 + sin(across * 0.13));
}
float ebWindBend(vec2 p, float t, float g) {
  return ${f(WIND.base)} + uStorm * 0.18 + ebWave(p, t) * ${f(WIND.waveAmp)} * (0.5 + g) + g * ${f(WIND.gustAmp)};
}
`

/** Plant and drifting-particle counts per quality tier (share of the most a device builds). */
export const PLANT_SHARE = {
  low: { grass: 0.32, small: 0.5, leaves: 40, petals: 60 },
  medium: { grass: 0.55, small: 0.75, leaves: 90, petals: 140 },
  high: { grass: 1, small: 1, leaves: 160, petals: 240 },
} as const
