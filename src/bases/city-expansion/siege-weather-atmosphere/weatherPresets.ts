// What each faction's city weather looks like, at peace and at the height of a siege. Pure numbers: no three.js.
//
// A `Ramp` is [at peace, at the height of a siege]; `ramp` reads one at an intensity.
import { clamp, type FactionId } from '../../core/index.ts'

export type Ramp = readonly [calm: number, siege: number]
export type Rgb = readonly [r: number, g: number, b: number]
export type SiegeWeatherQuality = 'low' | 'medium' | 'high'

/** The shapes the particle shader can draw (their place in this list is the number it gets). */
export const SPRITES = ['flake', 'dust', 'grit', 'ember', 'ash', 'leaf'] as const
export type Sprite = (typeof SPRITES)[number]

/** One kind of thing in the air. Lengths in metres, speeds in m/s. */
export interface Mote {
  sprite: Sprite
  /** Linear colours, each particle somewhere between the two. */
  colors: readonly [Rgb, Rgb]
  /** Brightness; over 1 it blooms. */
  gain: number
  /** 0 only adds light, 1 covers what is behind it. */
  solid: number
  /** true: shines by itself, whatever the hour. */
  glows: boolean
  size: readonly [number, number]
  /** Height of the air it fills; `low` keeps it at the ground, otherwise it goes up with the camera. */
  band: number
  low: boolean
  /** Upwards; negative falls. */
  rise: Ramp
  /** Share of the wind's speed it is carried at. */
  carried: number
  sway: number
  /** Share of them caught in small whirls (fixed: one that joined a whirl half way would jump), and how wide those are. */
  swirl: number
  swirlSize: number
  /** Turns over as it flies (a leaf); otherwise it faces the camera. */
  tumbles: boolean
  /** Drawn out along its flight: seconds of travel. */
  streak: Ramp
  alpha: Ramp
}

/** Soft banks of mist, haze, smoke or low cloud. */
export interface Bank {
  color: Rgb
  /** Middle of a bank above the ground. */
  height: readonly [number, number]
  width: readonly [number, number]
  tall: readonly [number, number]
  /** true: lies along the wind (cloud); false: stands upright (mist). */
  alongWind: boolean
  carried: number
  alpha: Ramp
  /** Share of the budget that is drawn. */
  share: Ramp
}

/** Ribbons of wind. */
export interface Streak {
  color: Rgb
  gain: number
  solid: number
  /** Above the ground; with `overWall`, above the wall's foot measured in wall heights. */
  height: readonly [number, number]
  overWall: boolean
  /** How far its middle is lifted. */
  arch: number
  length: readonly [number, number]
  width: readonly [number, number]
  /** 0 a few fine lines, 1 a sheet of blown grains. */
  grain: number
  /** Seconds from its start to its end, and how far it runs in that time. */
  life: Ramp
  run: number
  alpha: Ramp
  share: Ramp
}

/** What lies over the sky, whoever drew it. */
export interface Veil {
  /** How much of the sky's light it takes. */
  dark: Ramp
  glowColor: Rgb
  glow: Ramp
  /** How high the glow reaches: larger is lower. */
  glowFall: number
  /** true: the glow is fire, not daylight. */
  glowBurns: boolean
  cloudColor: Rgb
  cloud: Ramp
  /** Sky textures a second. */
  cloudSpeed: Ramp
}

/** Multipliers for the scene's own light and fog. */
export interface Grade {
  sun: Ramp
  fill: Ramp
  fogNear: Ramp
  fogFar: Ramp
  fogColor: Rgb
  fogTint: Ramp
  exposure: Ramp
}

export interface WeatherPreset {
  faction: FactionId
  /** Wind, m/s, and how much of it comes in gusts. */
  wind: Ramp
  gusts: Ramp
  motes: readonly [Mote, Mote]
  /** Share of the particles that are the second kind. */
  second: number
  moteShare: Ramp
  bank: Bank
  streak: Streak
  veil: Veil
  grade: Grade
}

const hex = (c: number): Rgb => {
  const ch = (s: number): number => {
    const v = ((c >> s) & 255) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return [ch(16), ch(8), ch(0)]
}

export const WEATHER_PRESETS: Readonly<Record<FactionId, Readonly<WeatherPreset>>> = {
  tide: {
    faction: 'tide',
    wind: [2.2, 9],
    gusts: [0.35, 0.9],
    motes: [
      {
        sprite: 'flake', colors: [hex(0xf4faff), hex(0xdcecf8)], gain: 1.1, solid: 1, glows: false,
        size: [0.02, 0.055], band: 14, low: false, rise: [-0.9, -1.9], carried: 0.8, sway: 0.35,
        swirl: 0.22, swirlSize: 1.6, tumbles: false, streak: [0, 0.018], alpha: [0.85, 0.95],
      },
      // spindrift lifted off the ground and the wall tops
      {
        sprite: 'dust', colors: [hex(0xffffff), hex(0xd3eafa)], gain: 1.1, solid: 0.7, glows: false,
        size: [0.012, 0.03], band: 3, low: true, rise: [0.05, 0.25], carried: 1.15, sway: 0.2,
        swirl: 0.35, swirlSize: 1.2, tumbles: false, streak: [0.012, 0.03], alpha: [0.25, 0.8],
      },
    ],
    second: 0.3,
    moteShare: [0.65, 1],
    bank: {
      color: hex(0xd6e4ee), height: [0.8, 3], width: [12, 22], tall: [3, 6], alongWind: false,
      carried: 0.4, alpha: [0.2, 0.34], share: [0.6, 1],
    },
    streak: {
      color: hex(0xe6f5ff), gain: 1, solid: 0.6, height: [0.75, 1.5], overWall: true, arch: 1.6, length: [9, 18], width: [0.25, 0.8],
      grain: 0.45, life: [3.4, 1.5], run: 20, alpha: [0.16, 0.42], share: [0.3, 1],
    },
    veil: {
      dark: [0.02, 0.36], glowColor: hex(0xb9cddd), glow: [0.12, 0.3], glowFall: 4.2, glowBurns: false,
      cloudColor: hex(0x93a7b8), cloud: [0.18, 0.62], cloudSpeed: [0.004, 0.016],
    },
    grade: {
      sun: [0.97, 0.62], fill: [1, 0.86], fogNear: [0.9, 0.5], fogFar: [0.92, 0.6], fogColor: hex(0xa9bccb), fogTint: [0.12, 0.6],
      exposure: [1, 0.94],
    },
  },

  stone: {
    faction: 'stone',
    wind: [1.1, 7.5],
    gusts: [0.25, 0.85],
    motes: [
      {
        sprite: 'dust', colors: [hex(0xffd27a), hex(0xeba348)], gain: 0.95, solid: 0.6, glows: false,
        size: [0.011, 0.036], band: 9, low: false, rise: [0.06, 0.25], carried: 0.5, sway: 0.5,
        swirl: 0.3, swirlSize: 1.8, tumbles: false, streak: [0, 0.02], alpha: [0.7, 0.9],
      },
      {
        sprite: 'grit', colors: [hex(0xb98a58), hex(0x7d5a3a)], gain: 1, solid: 1, glows: false,
        size: [0.011, 0.032], band: 2.2, low: true, rise: [0, 0.2], carried: 1.2, sway: 0.12,
        swirl: 0.17, swirlSize: 1.2, tumbles: false, streak: [0.012, 0.028], alpha: [0.3, 0.9],
      },
    ],
    second: 0.38,
    moteShare: [0.65, 1],
    bank: {
      color: hex(0xe3b67c), height: [1.5, 5], width: [14, 26], tall: [5, 9], alongWind: false,
      carried: 0.45, alpha: [0.16, 0.32], share: [0.6, 1],
    },
    streak: {
      color: hex(0xdcb07a), gain: 1, solid: 0.75, height: [0.15, 1.1], overWall: false, arch: 0.35, length: [7, 15], width: [0.35, 1],
      grain: 1, life: [4, 1.6], run: 16, alpha: [0.1, 0.42], share: [0.25, 1],
    },
    veil: {
      dark: [0, 0.32], glowColor: hex(0xf2b36a), glow: [0.22, 0.5], glowFall: 3.6, glowBurns: false,
      cloudColor: hex(0xc79a68), cloud: [0.06, 0.45], cloudSpeed: [0.002, 0.011],
    },
    grade: {
      sun: [1, 0.72], fill: [1, 0.88], fogNear: [0.95, 0.5], fogFar: [0.95, 0.62], fogColor: hex(0xcf9f68), fogTint: [0.15, 0.6],
      exposure: [1, 0.95],
    },
  },

  flame: {
    faction: 'flame',
    wind: [1.3, 5.5],
    gusts: [0.3, 0.75],
    motes: [
      {
        sprite: 'ember', colors: [[1, 0.3, 0.035], [0.9, 0.12, 0.012]], gain: 3, solid: 0, glows: true,
        size: [0.014, 0.04], band: 10, low: false, rise: [0.8, 2.6], carried: 0.7, sway: 0.45,
        swirl: 0.4, swirlSize: 1.3, tumbles: false, streak: [0.012, 0.03], alpha: [0.85, 1],
      },
      {
        sprite: 'ash', colors: [hex(0x8d8580), hex(0x35302e)], gain: 1, solid: 1, glows: false,
        size: [0.02, 0.058], band: 12, low: false, rise: [-0.45, -0.8], carried: 0.8, sway: 0.5,
        swirl: 0.25, swirlSize: 1.8, tumbles: true, streak: [0, 0], alpha: [0.75, 0.95],
      },
    ],
    second: 0.5,
    moteShare: [0.6, 1],
    bank: {
      color: hex(0x57433c), height: [6, 15], width: [22, 42], tall: [7, 13], alongWind: false,
      carried: 0.6, alpha: [0.12, 0.36], share: [0.5, 1],
    },
    streak: {
      color: hex(0xb58a72), gain: 1, solid: 0.6, height: [0.3, 5], overWall: false, arch: 1.4, length: [7, 13], width: [0.2, 0.6],
      grain: 0.7, life: [4.2, 2], run: 13, alpha: [0.05, 0.24], share: [0.15, 0.8],
    },
    veil: {
      dark: [0.08, 0.44], glowColor: [0.95, 0.24, 0.05], glow: [0.2, 0.62], glowFall: 3.4, glowBurns: true,
      cloudColor: hex(0x4a3a36), cloud: [0.22, 0.7], cloudSpeed: [0.003, 0.01],
    },
    grade: {
      sun: [0.95, 0.62], fill: [0.98, 0.84], fogNear: [0.9, 0.5], fogFar: [0.92, 0.6], fogColor: hex(0x8a5240), fogTint: [0.15, 0.62],
      exposure: [1, 0.96],
    },
  },

  gale: {
    faction: 'gale',
    wind: [4.5, 12],
    gusts: [0.5, 0.95],
    motes: [
      {
        sprite: 'leaf', colors: [hex(0x4f7a3c), hex(0x9a8a3e)], gain: 1.05, solid: 1, glows: false,
        size: [0.055, 0.12], band: 9, low: false, rise: [-0.35, 0.3], carried: 0.75, sway: 0.7,
        swirl: 0.72, swirlSize: 2.3, tumbles: true, streak: [0, 0], alpha: [1, 1],
      },
      {
        sprite: 'dust', colors: [hex(0xfffbe8), hex(0xe6efe0)], gain: 1.2, solid: 0.5, glows: false,
        size: [0.011, 0.03], band: 9, low: false, rise: [0.1, 0.4], carried: 1, sway: 0.5,
        swirl: 0.4, swirlSize: 1.8, tumbles: false, streak: [0.01, 0.022], alpha: [0.5, 0.8],
      },
    ],
    second: 0.6,
    moteShare: [0.65, 1],
    bank: {
      color: hex(0xf1f5f8), height: [15, 34], width: [26, 52], tall: [4, 9], alongWind: true,
      carried: 1.5, alpha: [0.18, 0.36], share: [0.6, 1],
    },
    streak: {
      color: hex(0xffffff), gain: 1.15, solid: 0.35, height: [0.8, 11], overWall: false, arch: 1.8, length: [10, 22], width: [0.12, 0.45],
      grain: 0.1, life: [2.4, 1.2], run: 26, alpha: [0.2, 0.4], share: [0.4, 1],
    },
    veil: {
      dark: [0, 0.3], glowColor: hex(0xdfeaf2), glow: [0.12, 0.22], glowFall: 4.2, glowBurns: false,
      cloudColor: hex(0xeef3f7), cloud: [0.4, 0.75], cloudSpeed: [0.014, 0.04],
    },
    grade: {
      sun: [1, 0.74], fill: [1, 0.9], fogNear: [1, 0.6], fogFar: [1, 0.72], fogColor: hex(0xb7c6d0), fogTint: [0.05, 0.5],
      exposure: [1, 0.95],
    },
  },
}

/** The most drawn at once. Banks are few because they cover much of the picture. */
export const SIEGE_WEATHER_BUDGET: Readonly<Record<SiegeWeatherQuality, Readonly<{ motes: number; banks: number; streaks: number }>>> = {
  low: { motes: 360, banks: 6, streaks: 6 },
  medium: { motes: 800, banks: 12, streaks: 14 },
  high: { motes: 1600, banks: 18, streaks: 26 },
}

/** Boxes of air that go with the camera and repeat, m; pieces a ribbon is made of. */
export const AIR = { motes: 32, banks: 120, streaks: 70, ribbon: 14 } as const

/** Triangles drawn, the veil's one included. */
export function siegeWeatherTriangles(shown: { motes: number; banks: number; streaks: number }): number {
  return 1 + shown.motes * 2 + shown.banks * 2 + shown.streaks * AIR.ribbon * 2
}

export function isSiegeWeatherQuality(v: unknown): v is SiegeWeatherQuality {
  return v === 'low' || v === 'medium' || v === 'high'
}

export const ramp = (r: Ramp, k: number): number => r[0] + (r[1] - r[0]) * k

/** The scene's light and fog at one intensity: numbers to multiply by, and a colour to lean toward. */
export interface GradeNow {
  sun: number
  fill: number
  fogNear: number
  fogFar: number
  fogColor: Rgb
  fogTint: number
  exposure: number
}

/** Writes into `out`, so a frame makes no objects. */
export function gradeAt(preset: Readonly<WeatherPreset>, intensity: number, out: GradeNow): GradeNow {
  const k = clamp(intensity, 0, 1)
  const g = preset.grade
  out.sun = ramp(g.sun, k)
  out.fill = ramp(g.fill, k)
  out.fogNear = ramp(g.fogNear, k)
  out.fogFar = ramp(g.fogFar, k)
  out.fogColor = g.fogColor
  out.fogTint = ramp(g.fogTint, k)
  out.exposure = ramp(g.exposure, k)
  return out
}

/** How many of each are drawn at one intensity (whole numbers, never over the budget). */
export function shownAt(preset: Readonly<WeatherPreset>, quality: SiegeWeatherQuality, intensity: number): { motes: number; banks: number; streaks: number } {
  const b = SIEGE_WEATHER_BUDGET[quality]
  const k = clamp(intensity, 0, 1)
  return {
    motes: Math.ceil(b.motes * ramp(preset.moteShare, k)),
    banks: Math.ceil(b.banks * ramp(preset.bank.share, k)),
    streaks: Math.ceil(b.streaks * ramp(preset.streak.share, k)),
  }
}
