// The light and air of a city at each hour, tuned per faction. Pure: no DOM, no Three.
//
// Everything that changes with the hour or the faction is one flat `AtmosphereLook`, so blending from
// any look to any other (even in the middle of another blend) is one function. Colours are linear RGB.
// Directions are the game's: azimuth 0 looks along +z, 90 along +x.
import { FACTION_SKIES } from '../../../game/faction-sky.ts'
import type { FactionId } from '../../core/index.ts'

export type TimeOfDay = 'dawn' | 'goldenHour' | 'midday' | 'twilight' | 'night'

export const TIMES_OF_DAY: readonly TimeOfDay[] = ['dawn', 'midday', 'goldenHour', 'twilight', 'night']

export type Rgb = [number, number, number]

export interface AtmosphereLook {
  /** Degrees. At night this is the moon. */
  sunAzimuth: number
  sunElevation: number
  /** 1 when the light is the moon: sun and moon change places in the dark, they never race across the sky. */
  moon: number
  sunColor: Rgb
  sunIntensity: number
  /** A light from behind, opposite the sun, that edges roofs and shoulders. */
  rimColor: Rgb
  rimIntensity: number
  hemiSky: Rgb
  hemiGround: Rgb
  hemiIntensity: number
  fogColor: Rgb
  /** For `THREE.FogExp2`. */
  fogDensity: number
  /** Suggestions for the renderer's exposure and the scene's environment intensity; the host applies them. */
  exposure: number
  envIntensity: number
  /** How strongly fires light their surroundings, and how brightly lanterns burn (0 = out). */
  fire: number
  lamps: number
  fireColor: Rgb
  lampColor: Rgb
  smokeColor: Rgb
  smoke: number
  /** Weight of the faction sky as the hour changes. */
  signature: number
  /** What drifts in the air. */
  moteColor: Rgb
  motes: number
  /** 0 = lit dust that covers, 1 = glows. */
  moteGlow: number
  /** Metres across. */
  moteSize: number
  /** Metres a second, up. */
  moteRise: number
  /** Share of the drifting cards that are wide, low mist. */
  mist: number
  /** Metres a second. */
  wind: number
  /** Beams over the plaza. */
  shafts: number
}

/** 0xrrggbb to linear RGB. */
export function linear(hex: number): Rgb {
  const one = (v: number): number => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return [one((hex >> 16) & 255), one((hex >> 8) & 255), one(hex & 255)]
}

/** The part of a look that belongs to the hour. */
export type TimeLook = Omit<
  AtmosphereLook,
  'signature' | 'fireColor' | 'lampColor' | 'smokeColor' | 'moteColor' | 'moteGlow' | 'moteSize' | 'moteRise' | 'wind'
>

export const TIME_LOOKS: Readonly<Record<TimeOfDay, Readonly<TimeLook>>> = {
  dawn: {
    sunAzimuth: 95,
    sunElevation: 10,
    moon: 0,
    sunColor: linear(0xffbf98),
    sunIntensity: 2.3,
    rimColor: linear(0xffa98c),
    rimIntensity: 0.5,
    hemiSky: linear(0xb4c4e8),
    hemiGround: linear(0x7c6a62),
    hemiIntensity: 0.75,
    fogColor: linear(0xd3bfc2),
    fogDensity: 0.0105,
    exposure: 1.02,
    envIntensity: 0.6,
    fire: 0.6,
    lamps: 0.55,
    smoke: 0.9,
    motes: 0.7,
    mist: 0.13,
    shafts: 0.75,
  },
  midday: {
    sunAzimuth: 160,
    sunElevation: 60,
    moon: 0,
    sunColor: linear(0xfff3df),
    sunIntensity: 3.6,
    rimColor: linear(0xffe6c4),
    rimIntensity: 0.25,
    hemiSky: linear(0xbfd8f5),
    hemiGround: linear(0x8d7f68),
    hemiIntensity: 0.85,
    fogColor: linear(0xbccfde),
    fogDensity: 0.0042,
    exposure: 1,
    envIntensity: 0.9,
    fire: 0.22,
    lamps: 0,
    smoke: 0.75,
    motes: 0.5,
    mist: 0.02,
    shafts: 0.4,
  },
  goldenHour: {
    sunAzimuth: 238,
    sunElevation: 19,
    moon: 0,
    sunColor: linear(0xffb873),
    sunIntensity: 3.5,
    rimColor: linear(0xff9d5c),
    rimIntensity: 0.75,
    hemiSky: linear(0xb3c3de),
    hemiGround: linear(0x94694a),
    hemiIntensity: 0.6,
    fogColor: linear(0xd9b083),
    fogDensity: 0.0068,
    exposure: 1.05,
    envIntensity: 0.75,
    fire: 0.5,
    lamps: 0.35,
    smoke: 0.9,
    motes: 1,
    mist: 0.05,
    shafts: 1,
  },
  twilight: {
    sunAzimuth: 262,
    sunElevation: 7,
    moon: 0,
    sunColor: linear(0xff8a66),
    sunIntensity: 1.5,
    rimColor: linear(0xff8f62),
    rimIntensity: 0.55,
    hemiSky: linear(0x7c86c4),
    hemiGround: linear(0x4c3f4c),
    hemiIntensity: 0.95,
    fogColor: linear(0x6f6488),
    fogDensity: 0.0092,
    exposure: 1.12,
    envIntensity: 0.4,
    fire: 0.85,
    lamps: 0.9,
    smoke: 0.8,
    motes: 0.8,
    mist: 0.09,
    shafts: 0.35,
  },
  night: {
    sunAzimuth: 140,
    sunElevation: 44,
    moon: 1,
    sunColor: linear(0x9db9ff),
    sunIntensity: 0.75,
    rimColor: linear(0xffa566),
    rimIntensity: 0.22,
    hemiSky: linear(0x53689c),
    hemiGround: linear(0x2b2a33),
    hemiIntensity: 0.55,
    fogColor: linear(0x141c2e),
    fogDensity: 0.0115,
    exposure: 1.2,
    envIntensity: 0.22,
    fire: 1,
    lamps: 1,
    smoke: 0.7,
    motes: 0.75,
    mist: 0.08,
    shafts: 0.22,
  },
}

/** How a city dresses the hour: colours as 0xrrggbb, the rest as multipliers or plain numbers. */
export interface ThemeConfig {
  /** The hour's sun, rim, sky and fog colours are pulled toward these, by `tint` (0..1). */
  sun: number
  rim: number
  sky: number
  fog: number
  tint: number
  /** Multipliers on the hour's own numbers. */
  sunK: number
  rimK: number
  fogK: number
  moteK: number
  mistK: number
  smokeK: number
  shaftK: number
  fire: number
  lamp: number
  smoke: number
  mote: number
  moteGlow: number
  moteSize: number
  moteRise: number
  wind: number
  /** Fixtures: the stone and the metal they are made of. */
  stone: number
  metal: number
}

export const FACTION_THEMES: Readonly<Record<FactionId, Readonly<ThemeConfig>>> = {
  // Golden stone dust hanging in slow air.
  stone: {
    sun: 0xffd9a0, rim: 0xffb870, sky: 0xc4ccc0, fog: 0xc0ab84, tint: 0.24,
    sunK: 1, rimK: 1, fogK: 1, moteK: 1, mistK: 0.7, smokeK: 1, shaftK: 1.05,
    fire: 0xff8f38, lamp: 0xffc073, smoke: 0x8d877d, mote: 0xffd68a,
    moteGlow: 0.55, moteSize: 0.055, moteRise: 0.05, wind: 0.35,
    stone: 0x8a8678, metal: 0x565a54,
  },
  // Ash haze and embers climbing off the coals.
  flame: {
    sun: 0xffa063, rim: 0xff6a34, sky: 0xc09a92, fog: 0x9c6a54, tint: 0.3,
    sunK: 0.95, rimK: 1.5, fogK: 1.2, moteK: 1.1, mistK: 0.12, smokeK: 1.35, shaftK: 1,
    fire: 0xff7a2c, lamp: 0xff9a4a, smoke: 0x4d4644, mote: 0xff7a2a,
    moteGlow: 1, moteSize: 0.045, moteRise: 0.62, wind: 0.5,
    stone: 0x47423f, metal: 0x4a4240,
  },
  // Thin clear air, seed fluff and dust running on the wind.
  gale: {
    sun: 0xfff0d2, rim: 0xffdca6, sky: 0xcfe2f4, fog: 0xd8dcd6, tint: 0.24,
    sunK: 1.06, rimK: 0.9, fogK: 0.72, moteK: 0.9, mistK: 0.7, smokeK: 0.8, shaftK: 1.1,
    fire: 0xffa24c, lamp: 0xffdca0, smoke: 0xb4b2ac, mote: 0xfff0c8,
    moteGlow: 0.4, moteSize: 0.06, moteRise: 0.08, wind: 1.7,
    stone: 0xcac4b2, metal: 0x7d8284,
  },
  // Cold glints on the canals, moonlit mist and snow.
  tide: {
    sun: 0xbadeff, rim: 0x81deff, sky: 0x9cc8ea, fog: 0x9fc0d2, tint: 0.28,
    sunK: 0.95, rimK: 0.9, fogK: 1.18, moteK: 0.8, mistK: 2, smokeK: 0.85, shaftK: 0.95,
    fire: 0xff9c4c, lamp: 0xa8e6ff, smoke: 0xa3abb0, mote: 0xcdeeff,
    moteGlow: 0.5, moteSize: 0.051, moteRise: 0, wind: 0.45,
    stone: 0xc3d0d4, metal: 0x647782,
  },
}

/** A faction's theme with any of its values replaced. */
export function themeFor(faction: FactionId, change?: Partial<ThemeConfig>): ThemeConfig {
  return { ...FACTION_THEMES[faction], ...change }
}

const luma = (c: Readonly<Rgb>): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

/** `c` pulled toward `hex`'s colour but kept as bright as it was, so a tint never turns night into day. */
function tinted(c: Readonly<Rgb>, hex: number, k: number): Rgb {
  const t = linear(hex)
  const s = luma(c) / Math.max(1e-4, luma(t))
  return [c[0] + (t[0] * s - c[0]) * k, c[1] + (t[1] * s - c[1]) * k, c[2] + (t[2] * s - c[2]) * k]
}

/** The whole look of a faction's city at an hour. */
export function atmosphereLook(faction: FactionId, time: TimeOfDay, change?: Partial<ThemeConfig>): AtmosphereLook {
  const base = TIME_LOOKS[time]
  const t = themeFor(faction, change)
  const sky = FACTION_SKIES[faction]
  const signature = +(time === 'goldenHour')
  return {
    signature,
    ...base,
    sunColor: tinted(base.sunColor, t.sun, base.moon ? t.tint * 0.3 : t.tint),
    sunIntensity: base.sunIntensity * t.sunK,
    rimColor: tinted(base.rimColor, t.rim, Math.min(1, t.tint * 2)),
    rimIntensity: base.rimIntensity * t.rimK,
    hemiSky: tinted(base.hemiSky, t.sky, t.tint),
    hemiGround: [...base.hemiGround],
    fogColor: tinted(base.fogColor, t.fog, t.tint * 1.4),
    fogDensity: base.fogDensity * t.fogK,
    // The default hour shares its key and bounce with the faction's battlefield.
    // CityWorld also scales the environment by courtyard albedo and night exposure.
    ...(signature ? {
      sunElevation: sky.sunElevation, sunAzimuth: sky.sunAzimuth,
      sunColor: tinted(linear(sky.sunColor), t.sun, 0.12),
      sunIntensity: sky.sunIntensity * t.sunK,
      rimColor: linear(t.rim),
      hemiSky: linear(sky.hemiSky), hemiGround: linear(sky.hemiGround),
      hemiIntensity: sky.hemiIntensity,
      fogColor: linear(sky.fogColor), exposure: sky.exposure, envIntensity: sky.envIntensity,
    } : {}),
    fireColor: linear(t.fire),
    lampColor: linear(t.lamp),
    smokeColor: linear(t.smoke),
    smoke: base.smoke * t.smokeK,
    moteColor: linear(t.mote),
    motes: base.motes * t.moteK,
    moteGlow: t.moteGlow,
    moteSize: t.moteSize,
    moteRise: t.moteRise,
    mist: Math.min(0.3, base.mist * t.mistK),
    wind: t.wind,
    shafts: base.shafts * t.shaftK,
  }
}

const RAD = Math.PI / 180

/** Toward the sun (or moon), a unit vector. */
export function sunDirection(azimuth: number, elevation: number): Rgb {
  const flat = Math.cos(elevation * RAD)
  return [Math.sin(azimuth * RAD) * flat, Math.sin(elevation * RAD), Math.cos(azimuth * RAD) * flat]
}

/** Lights further apart than this (degrees) change places in the dark instead of sweeping. */
export const SWEEP_MOST = 95

/** Whether the light goes out and comes back elsewhere on the way from `a` to `b`. */
export function changesPlaces(a: Readonly<AtmosphereLook>, b: Readonly<AtmosphereLook>): boolean {
  if (a.moon !== b.moon) return true
  const p = sunDirection(a.sunAzimuth, a.sunElevation)
  const q = sunDirection(b.sunAzimuth, b.sunElevation)
  return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < Math.cos(SWEEP_MOST * RAD)
}

/** The look `k` (0..1) of the way from `a` to `b`. */
export function mixLook(a: Readonly<AtmosphereLook>, b: Readonly<AtmosphereLook>, k: number): AtmosphereLook {
  const t = Math.min(1, Math.max(0, k))
  const out = {} as Record<string, number | number[]>
  for (const key of Object.keys(b) as (keyof AtmosphereLook)[]) {
    const p = a[key]
    const q = b[key]
    out[key] =
      typeof p === 'number' ? p + ((q as number) - p) * t : p.map((v, i) => v + ((q as Rgb)[i] - v) * t)
  }
  const look = out as unknown as AtmosphereLook
  if (changesPlaces(a, b)) {
    const from = t < 0.5 ? a : b
    look.sunAzimuth = from.sunAzimuth
    look.sunElevation = from.sunElevation
    look.sunColor = [...from.sunColor]
    look.moon = from.moon
    const lit = Math.abs(1 - 2 * t)
    look.sunIntensity = from.sunIntensity * lit
    look.rimIntensity = from.rimIntensity * lit
    look.shafts = from.shafts * lit
  } else {
    // the short way round
    const turn = ((((b.sunAzimuth - a.sunAzimuth) % 360) + 540) % 360) - 180
    look.sunAzimuth = (a.sunAzimuth + turn * t + 360) % 360
  }
  return look
}

/** Eases a blend in and out. */
export const ease = (t: number): number => t * t * (3 - 2 * t)
