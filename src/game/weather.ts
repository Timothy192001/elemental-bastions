// Weather (MASTER_PLAN 3.7). Pure rules and numbers (no three.js): the match setting (Clear / Rain
// / Mist (look plan Step 17.2) / Random), how a rainy sky changes a time-of-day look, rain and splash counts per quality tier,
// and where ash falls near the Fire base. The drawing is in weather-fx.ts.
import { LAYOUTS } from './elements.ts'
import type { SkyLook } from './sky.ts'

export type WeatherSetting = 'clear' | 'rain' | 'mist' | 'random'
export type Weather = 'clear' | 'rain' | 'mist'

export const WEATHER_ORDER: WeatherSetting[] = ['clear', 'rain', 'mist', 'random']
export const WEATHER_NAMES: Record<WeatherSetting, string> = { clear: 'Clear', rain: 'Rain', mist: 'Mist', random: 'Random' }

/** The default (Tim can change it: see "Decisions Tim can change" in MASTER_PLAN.md). */
export const DEFAULT_WEATHER: WeatherSetting = 'clear'

/** Shared shader value: how wet the world is (0 dry, 1 soaked). Ground, water. */
export const WET = { value: 0 }

/** Chance of rain, and of mist, when the setting is Random. */
export const RANDOM_RAIN = 0.4
export const RANDOM_MIST = 0.2

export function normalizeWeather(v: unknown): WeatherSetting {
  return WEATHER_ORDER.includes(v as WeatherSetting) ? (v as WeatherSetting) : DEFAULT_WEATHER
}

/** The weather a match gets; `roll` is a random number in 0..1 (used only for Random). */
export function pickWeather(setting: WeatherSetting, roll: number): Weather {
  if (setting === 'random') return roll < RANDOM_RAIN ? 'rain' : roll < RANDOM_RAIN + RANDOM_MIST ? 'mist' : 'clear'
  return setting
}

export const RAIN = {
  // the sky: a heavy grey deck that swallows most of the sun
  sunK: 0.28,
  hemiK: 0.9,
  envK: 0.7,
  fogNearK: 0.4,
  // look plan Step 12.3: the distance fog never starts nearer than this, so a fighter within 40 m is never fogged
  fogNearMin: 45,
  fogFarK: 0.55,
  exposureK: 0.9,
  grey: [0.5, 0.54, 0.6] as [number, number, number],
  greyMix: 0.7,
  cloudCover: 0.97,
  hazeAdd: 0.35,
  // stronger wind gusts (shared shader value, 0 = clear)
  storm: 1,
  // falling streaks and splashes per quality tier
  drops: { low: 1200, medium: 2600, high: 4200 },
  splashes: { low: 50, medium: 110, high: 180 },
  splashLife: 0.32,
  splashNear: 16,
  // the box of rain around the camera (metres) and how fast it falls (m/s)
  box: 34,
  height: 22,
  fall: 14,
}

const greyed = (c: [number, number, number]): [number, number, number] => {
  const lum = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15
  return c.map((v, i) => v + (RAIN.grey[i] * (0.55 + lum * 0.45) - v) * RAIN.greyMix) as [number, number, number]
}

function mixHex(a: number, b: [number, number, number], k: number): number {
  const ch = (s: number, v: number) => Math.round(((a >> s) & 255) + (v * 255 - ((a >> s) & 255)) * k)
  return (ch(16, b[0]) << 16) | (ch(8, b[1]) << 8) | ch(0, b[2])
}

/** Look plan Step 17.2: mist. Low cloud drifting through the field, soft light, the distance closer in;
 *  nothing about play changes (Step 17.3). Drawn by weather-fx.ts (cards) and the sky / fog below. */
export const MIST = {
  sunK: 0.55,
  hemiK: 1.15,
  envK: 0.95,
  fogNearK: 0.55,
  fogFarK: 0.42,
  exposureK: 1.02,
  pale: [0.8, 0.82, 0.84] as [number, number, number],
  paleMix: 0.55,
  cloudCover: 0.75,
  hazeAdd: 0.5,
  // drifting cards round the camera: how many per tier, the box (m), size (m), height of their middle above
  // the ground under the camera, drift speed (m/s), how see-through, and no card closer than `near` m
  cards: { low: 14, medium: 24, high: 36 },
  box: 140,
  width: [16, 30] as [number, number],
  tall: [4, 7] as [number, number],
  lift: 1.8,
  drift: 0.9,
  alpha: 0.22,
  near: 9,
}

const paled = (c: [number, number, number]): [number, number, number] =>
  c.map((v, i) => v + (MIST.pale[i] - v) * MIST.paleMix) as [number, number, number]

/** The time-of-day look under this weather (the same object for clear weather). */
export function weatherLook(look: SkyLook, w: Weather): SkyLook {
  if (w === 'mist') {
    return {
      ...look,
      name: `${look.name}, mist`,
      sunIntensity: look.sunIntensity * MIST.sunK,
      hemiIntensity: look.hemiIntensity * MIST.hemiK,
      envIntensity: look.envIntensity * MIST.envK,
      // a dark night fog stays dark: only closer (realism pass)
      fogColor: look.fogClose ? look.fogColor : mixHex(look.fogColor, MIST.pale, MIST.paleMix),
      fogNear: look.fogClose ? look.fogNear * 0.8 : Math.max(RAIN.fogNearMin, look.fogNear * MIST.fogNearK),
      fogFar: look.fogFar * MIST.fogFarK,
      exposure: look.exposure * MIST.exposureK,
      horizon: paled(look.horizon),
      mid: paled(look.mid),
      zenith: paled(look.zenith),
      glow: look.glow.map((v) => v * 0.7) as [number, number, number],
      cloudLit: paled(look.cloudLit),
      cloudShade: paled(look.cloudShade),
      cloudCover: Math.max(look.cloudCover, MIST.cloudCover),
      haze: Math.min(1, look.haze + MIST.hazeAdd),
    }
  }
  if (w === 'clear') return look
  return {
    ...look,
    name: `${look.name}, rain`,
    sunIntensity: look.sunIntensity * RAIN.sunK,
    hemiIntensity: look.hemiIntensity * RAIN.hemiK,
    envIntensity: look.envIntensity * RAIN.envK,
    fogColor: look.fogClose ? look.fogColor : mixHex(look.fogColor, RAIN.grey, RAIN.greyMix),
    fogNear: look.fogClose ? look.fogNear * 0.8 : Math.max(RAIN.fogNearMin, look.fogNear * RAIN.fogNearK),
    fogFar: look.fogFar * RAIN.fogFarK,
    exposure: look.exposure * RAIN.exposureK,
    horizon: greyed(look.horizon),
    mid: greyed(look.mid),
    zenith: greyed(look.zenith),
    glow: greyed(look.glow).map((v) => v * 0.5) as [number, number, number],
    cloudLit: greyed(look.cloudLit),
    cloudShade: greyed(look.cloudShade).map((v) => v * 0.8) as [number, number, number],
    cloudCover: Math.max(look.cloudCover, RAIN.cloudCover),
    haze: Math.min(1, look.haze + RAIN.hazeAdd),
  }
}

/** Ash drifting down around the Fire base (always, whatever the weather). */
export const ASH = {
  x: LAYOUTS.fire.x,
  z: LAYOUTS.fire.z,
  full: 28, // thick within this many metres of the base centre
  reach: 75, // none past this
  count: { low: 120, medium: 240, high: 380 },
}

/** The ash follows the Fire city on a map switch (maps.ts `useMap`). */
export function applyMapAsh(): void {
  ASH.x = LAYOUTS.fire.x
  ASH.z = LAYOUTS.fire.z
}

/** How thick the ash is at (x, z): 1 at the Fire base, fading to 0 by `ASH.reach`. */
export function ashDensity(x: number, z: number): number {
  const d = Math.hypot(x - ASH.x, z - ASH.z)
  if (d <= ASH.full) return 1
  if (d >= ASH.reach) return 0
  const t = (d - ASH.full) / (ASH.reach - ASH.full)
  return 1 - t * t * (3 - 2 * t)
}
