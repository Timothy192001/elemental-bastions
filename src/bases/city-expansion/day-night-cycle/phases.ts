// The city's day as numbers: where sun and moon stand and what colour everything is at any hour, per faction.
// Pure (no three.js, no page), so it is tested on its own. Colours in the tables are 0xrrggbb as seen on a
// screen; what `sampleCycle` hands out is linear light.
import { FACTION_IDS, clamp, makeRng, type FactionId } from '../../core/index.ts'

export type CityPhase = 'dawn' | 'noon' | 'golden-hour' | 'dusk' | 'starlit-night'

export const CITY_PHASES: readonly CityPhase[] = ['dawn', 'noon', 'golden-hour', 'dusk', 'starlit-night']

export const PHASE_NAMES: Readonly<Record<CityPhase, string>> = {
  dawn: 'Dawn',
  noon: 'Noon',
  'golden-hour': 'Golden Hour',
  dusk: 'Dusk',
  'starlit-night': 'Starlit Night',
}

/** The hour each phase looks most like itself; what `setTimeOfDay('dusk')` goes to. */
export const PHASE_HOUR: Readonly<Record<CityPhase, number>> = {
  dawn: 6.1,
  noon: 12,
  'golden-hour': 18,
  dusk: 19.2,
  'starlit-night': 0,
}

/** The hour each phase begins. */
const PHASE_FROM: readonly (readonly [number, CityPhase])[] = [
  [5, 'dawn'],
  [8.5, 'noon'],
  [16.5, 'golden-hour'],
  [18.8, 'dusk'],
  [20.6, 'starlit-night'],
]

export type Rgb = [number, number, number]

/** Every number of a look that is not a colour. */
interface LookNumbers {
  sunPower: number
  moonPower: number
  /** Strength of the light that fills the shadows. */
  fillPower: number
  /** How dark a cast shadow is, 0..1. */
  shadowDepth: number
  /** Strength of the scene's environment map. */
  envPower: number
  fogNear: number
  fogFar: number
  exposure: number
  cloudCover: number
  stars: number
  /** Curtains of light in the sky (Tide). */
  aurora: number
  /** Smoke lit from below along the horizon (Flame). */
  ember: number
  /** The bright ring round the moon. */
  moonHalo: number
}

interface LookColors<C> {
  sun: C
  moon: C
  /** What cast shadows are tinted with: the light from the sky that still reaches them. */
  shadowTint: C
  /** Light thrown back up by the ground. */
  bounce: C
  fog: C
  zenith: C
  mid: C
  horizon: C
  /** Sky round the sun or moon. */
  glow: C
  cloudLit: C
  cloudShade: C
}

type Look = LookNumbers & LookColors<number>
export type LookNumber = keyof LookNumbers
export type LookColor = keyof LookColors<Rgb>

export const LOOK_COLORS: readonly LookColor[] = ['sun', 'moon', 'shadowTint', 'bounce', 'fog', 'zenith', 'mid', 'horizon', 'glow', 'cloudLit', 'cloudShade']
export const LOOK_NUMBERS: readonly LookNumber[] = ['sunPower', 'moonPower', 'fillPower', 'shadowDepth', 'envPower', 'fogNear', 'fogFar', 'exposure', 'cloudCover', 'stars', 'aurora', 'ember', 'moonHalo']

/** The day all four cities share; `FACTION_LOOK` says where each differs. */
const BASE: Readonly<Record<CityPhase, Look>> = {
  dawn: {
    sun: 0xffb98c, moon: 0xa9bfe8, shadowTint: 0x8d9cc8, bounce: 0x6b5a55, fog: 0xc9b4b8,
    zenith: 0x4a6aa6, mid: 0x9fa9cc, horizon: 0xf3bfa2, glow: 0xff9a66, cloudLit: 0xffd0b4, cloudShade: 0x8088ab,
    sunPower: 2.3, moonPower: 0.6, fillPower: 0.95, shadowDepth: 0.86, envPower: 0.6, fogNear: 45, fogFar: 420,
    exposure: 1.02, cloudCover: 0.5, stars: 0.06, aurora: 0, ember: 0, moonHalo: 0.2,
  },
  noon: {
    sun: 0xfff3df, moon: 0xa9bfe8, shadowTint: 0xb9cdea, bounce: 0x8f8672, fog: 0xc8d8e8,
    zenith: 0x2a62b4, mid: 0x6fa2dc, horizon: 0xc4dbee, glow: 0xfff0cc, cloudLit: 0xffffff, cloudShade: 0xb4c2d6,
    sunPower: 4.2, moonPower: 0, fillPower: 1.15, shadowDepth: 1, envPower: 0.85, fogNear: 90, fogFar: 620,
    exposure: 1, cloudCover: 0.45, stars: 0, aurora: 0, ember: 0, moonHalo: 0,
  },
  'golden-hour': {
    sun: 0xffb368, moon: 0xa9bfe8, shadowTint: 0x9aa6cf, bounce: 0x8c6644, fog: 0xdcb88e,
    zenith: 0x3f6bab, mid: 0xa9b3c4, horizon: 0xffc680, glow: 0xff9440, cloudLit: 0xffd8a2, cloudShade: 0x9a90a4,
    sunPower: 3.8, moonPower: 0, fillPower: 0.8, shadowDepth: 0.95, envPower: 0.7, fogNear: 65, fogFar: 520,
    exposure: 1.04, cloudCover: 0.5, stars: 0, aurora: 0, ember: 0, moonHalo: 0,
  },
  dusk: {
    sun: 0xff7a4a, moon: 0x9fb6e6, shadowTint: 0x6372ab, bounce: 0x4a3a40, fog: 0x7f6a80,
    zenith: 0x1d2c58, mid: 0x59598c, horizon: 0xe8875c, glow: 0xff6a34, cloudLit: 0xf09a78, cloudShade: 0x494a70,
    sunPower: 1.5, moonPower: 0.7, fillPower: 0.72, shadowDepth: 0.8, envPower: 0.4, fogNear: 45, fogFar: 430,
    exposure: 1.06, cloudCover: 0.5, stars: 0.18, aurora: 0, ember: 0, moonHalo: 0.3,
  },
  'starlit-night': {
    sun: 0xff7a4a, moon: 0xa6bff0, shadowTint: 0x3c5288, bounce: 0x1c2029, fog: 0x141d33,
    zenith: 0x050a1a, mid: 0x0d1730, horizon: 0x1e2c4a, glow: 0x5872a8, cloudLit: 0x5a6a8c, cloudShade: 0x10182b,
    sunPower: 0, moonPower: 0.95, fillPower: 0.62, shadowDepth: 0.82, envPower: 0.2, fogNear: 40, fogFar: 400,
    exposure: 1.12, cloudCover: 0.36, stars: 1, aurora: 0, ember: 0, moonHalo: 0.5,
  },
}

/** Tide: arctic air, blue shade, the aurora over the ice. Flame: smoke lit red from below. Stone: dust and amber.
 *  Gale: thin clean air, a big silver moon. */
const FACTION_LOOK: Readonly<Record<FactionId, Readonly<Partial<Record<CityPhase, Partial<Look>>>>>> = {
  tide: {
    dawn: { shadowTint: 0x86a6d6, horizon: 0xf0c4c0, mid: 0x98b4d8, fog: 0xc2c6d8, aurora: 0.06 },
    noon: { sun: 0xfdf6ee, sunPower: 3.7, shadowTint: 0xadd0f2, bounce: 0xa9bccb, horizon: 0xd2e6f2, fog: 0xd0e1ec },
    'golden-hour': { sun: 0xffc08a, shadowTint: 0x8fb0dc, bounce: 0x9c8f8c, horizon: 0xffcfa6, fog: 0xd2bfb4 },
    dusk: { shadowTint: 0x527cb4, mid: 0x4d6796, horizon: 0xd98f86, fog: 0x647292, zenith: 0x142c58, aurora: 0.3 },
    'starlit-night': { moon: 0xa8d2f0, shadowTint: 0x2f6c88, bounce: 0x1a3038, zenith: 0x030d1c, mid: 0x07202e, horizon: 0x174050, fog: 0x0f2a38, cloudCover: 0.2, aurora: 1, moonPower: 0.85, moonHalo: 0.35 },
  },
  flame: {
    dawn: { sun: 0xff9a68, shadowTint: 0x8a86a6, mid: 0xa8909a, horizon: 0xe8946c, fog: 0xa88880, cloudShade: 0x6a5f6c, ember: 0.3, cloudCover: 0.58 },
    noon: { sun: 0xffe6c4, sunPower: 3.5, shadowTint: 0xb2b2c0, bounce: 0x8a6650, zenith: 0x4a6690, mid: 0x9aa0aa, horizon: 0xd2bca4, fog: 0xc2aa98, cloudShade: 0x8f8a8e, cloudCover: 0.56, ember: 0.08 },
    'golden-hour': { sun: 0xff9a4c, shadowTint: 0x8c86a8, bounce: 0x94543a, zenith: 0x4a5478, mid: 0xb08e88, horizon: 0xff9a58, fog: 0xc48866, cloudShade: 0x70606c, ember: 0.35, cloudCover: 0.6 },
    dusk: { sun: 0xff5a30, fillPower: 1.1, shadowTint: 0x7a6088, bounce: 0x5c2c22, zenith: 0x1c1a30, mid: 0x55344a, horizon: 0xe05a30, fog: 0x6a3e3c, cloudLit: 0xe0643c, cloudShade: 0x3a2a38, ember: 0.8, cloudCover: 0.6, stars: 0.08 },
    'starlit-night': { moon: 0xc6b4c4, moonPower: 1, fillPower: 1.25, shadowTint: 0x7c5052, bounce: 0x5a2416, zenith: 0x08060c, mid: 0x1c0d12, horizon: 0x54200f, fog: 0x2c1210, glow: 0x8a5a58, cloudLit: 0x7c2e18, cloudShade: 0x150c10, cloudCover: 0.55, ember: 1, stars: 0.55, moonHalo: 0.25 },
  },
  stone: {
    dawn: { sun: 0xffbe88, shadowTint: 0x9a9cbc, bounce: 0x7c6450, horizon: 0xf4c49a, fog: 0xccb6a2 },
    noon: { sun: 0xfff0d2, shadowTint: 0xc0c8d6, bounce: 0xa08460, horizon: 0xe0d8c4, fog: 0xd6ccb6 },
    'golden-hour': { sun: 0xffae58, bounce: 0xa06a38, horizon: 0xffc470, fog: 0xe0b47c, shadowTint: 0x9c9cb8 },
    dusk: { shadowTint: 0x746c94, bounce: 0x60442c, horizon: 0xf0985a, fog: 0x8a6c62, mid: 0x66587c },
    'starlit-night': { moon: 0xd8cdb4, moonPower: 0.95, fillPower: 0.8, shadowTint: 0x645a62, bounce: 0x3a2814, zenith: 0x080a14, mid: 0x18171e, horizon: 0x4a3420, fog: 0x2a2018, glow: 0x8c7858, cloudLit: 0x6c5c4a, cloudShade: 0x17151a, moonHalo: 0.4 },
  },
  gale: {
    dawn: { shadowTint: 0x9cb0d8, mid: 0xb0c0de, horizon: 0xfad0b2, fog: 0xd0c8d0 },
    noon: { shadowTint: 0xb4d2f6, zenith: 0x1f5cba, fog: 0xccdff0, cloudCover: 0.52 },
    'golden-hour': { sun: 0xffc07c, shadowTint: 0x9cb2de, horizon: 0xffd29a, fog: 0xdcc6a8 },
    dusk: { shadowTint: 0x7484b8, mid: 0x6a70a6, horizon: 0xe8a48c, fog: 0x8a88a4 },
    'starlit-night': { moon: 0xdce6f6, moonPower: 1.5, shadowTint: 0x5a6e96, bounce: 0x2c323e, zenith: 0x070c1c, mid: 0x16213a, horizon: 0x3c4c6a, fog: 0x26324a, glow: 0xa8bcdc, cloudLit: 0xb4c4de, cloudShade: 0x1e2940, cloudCover: 0.48, moonHalo: 1 },
  },
}

/** The hours between which one look turns into the next. The night and the middle of the day hold still a while. */
const KEYS: readonly (readonly [number, CityPhase])[] = [
  [0, 'starlit-night'],
  [4.3, 'starlit-night'],
  [6.1, 'dawn'],
  [9, 'noon'],
  [15, 'noon'],
  [18, 'golden-hour'],
  [19.2, 'dusk'],
  [21, 'starlit-night'],
  [24, 'starlit-night'],
]

export const ORBIT = {
  sunrise: 5.4,
  sunset: 19.5,
  /** Highest the sun climbs, degrees. */
  sunTop: 58,
  // The moon is only up while the sun is down, so there is never a second key light.
  moonrise: 19.6,
  moonset: 5.3,
  moonTop: 46,
  /** Cast shadows never get longer than from a light this high (sine of the height). */
  lowestLight: 0.12,
} as const

/** What a city looks like at one moment. Colours are linear. */
export interface CityLight extends LookNumbers, LookColors<Rgb> {
  hour: number
  phase: CityPhase
  /** Toward the sun / moon, unit length, y up; below 0 it is under the horizon. */
  sunDir: Rgb
  moonDir: Rgb
  /** The one light that casts shadows: the sun, or the moon at night. `keyPower` is 0 as one takes over from the other. */
  keyDir: Rgb
  keyColor: Rgb
  keyPower: number
  /** 0 by day .. 1 once the sun is gone: what lamps are lit by. */
  darkness: number
}

/** What one seed changes: which way the sun goes over, how cloudy, where the sky's patterns start. */
export interface DayVariation {
  azimuth: number
  cover: number
  skyX: number
  skyY: number
}

export const mod = (v: number, m: number): number => ((v % m) + m) % m

export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export const isCityFaction = (v: unknown): v is FactionId => FACTION_IDS.includes(v as FactionId)
export const isCityPhase = (v: unknown): v is CityPhase => CITY_PHASES.includes(v as CityPhase)

export function phaseAt(hour: number): CityPhase {
  const h = mod(hour, 24)
  let found: CityPhase = 'starlit-night'
  for (const [from, phase] of PHASE_FROM) if (h >= from) found = phase
  return found
}

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

export const linearRgb = (hex: number): Rgb => [toLinear(((hex >> 16) & 255) / 255), toLinear(((hex >> 8) & 255) / 255), toLinear((hex & 255) / 255)]

export const luminance = (c: Readonly<Rgb>): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

type LinearLook = LookNumbers & LookColors<Rgb>

const LINEAR = Object.fromEntries(
  FACTION_IDS.map((f) => [
    f,
    Object.fromEntries(
      CITY_PHASES.map((p) => {
        const look: Look = { ...BASE[p], ...FACTION_LOOK[f][p] }
        return [p, { ...look, ...Object.fromEntries(LOOK_COLORS.map((c) => [c, linearRgb(look[c])])) }]
      }),
    ),
  ]),
) as unknown as Record<FactionId, Record<CityPhase, LinearLook>>

export function dayVariation(seed: number): DayVariation {
  const r = makeRng(Math.imul(Math.trunc(seed) || 0, 7919) + 17)
  return { azimuth: (r() - 0.5) * 0.5, cover: (r() - 0.5) * 0.14, skyX: r() * 8, skyY: r() * 8 }
}

const black = (): Rgb => [0, 0, 0]

export function emptyLight(): CityLight {
  return {
    ...LINEAR.stone.noon,
    ...(Object.fromEntries(LOOK_COLORS.map((c) => [c, black()])) as unknown as LookColors<Rgb>),
    hour: 12, phase: 'noon', sunDir: black(), moonDir: black(), keyDir: black(), keyColor: black(), keyPower: 0, darkness: 0,
  }
}

/** East (+x) to west (-x) by way of the south (-z); `turn` swings the whole path round. */
function onArc(out: Rgb, share: number, top: number, turn: number): void {
  const up = Math.sin(share * Math.PI) * top
  const az = Math.PI / 2 + share * Math.PI + turn
  out[0] = Math.sin(az) * Math.cos(up)
  out[1] = Math.sin(up)
  out[2] = Math.cos(az) * Math.cos(up)
}

/** A body's share of its way over the sky: 0 rising, 1 setting, on past 1 (to 2) under the horizon. */
function share(hour: number, rise: number, set: number): number {
  const up = mod(set - rise, 24)
  const since = mod(hour - rise, 24)
  return since <= up ? since / up : 1 + (since - up) / (24 - up)
}

/** The city at `hour` (any number; days wrap). Fills and returns `out`, so nothing is made every frame. */
export function sampleCycle(faction: FactionId, hour: number, vary: DayVariation, out: CityLight = emptyLight()): CityLight {
  const h = mod(hour, 24)
  let i = 0
  while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++
  const t = smooth(KEYS[i][0], KEYS[i + 1][0], h)
  const a = LINEAR[faction][KEYS[i][1]]
  const b = LINEAR[faction][KEYS[i + 1][1]]
  for (const n of LOOK_NUMBERS) out[n] = a[n] + (b[n] - a[n]) * t
  for (const c of LOOK_COLORS) for (let k = 0; k < 3; k++) out[c][k] = a[c][k] + (b[c][k] - a[c][k]) * t
  out.cloudCover = clamp(out.cloudCover + vary.cover, 0, 1)
  out.hour = h
  out.phase = phaseAt(h)

  const rad = Math.PI / 180
  onArc(out.sunDir, share(h, ORBIT.sunrise, ORBIT.sunset), ORBIT.sunTop * rad, vary.azimuth)
  onArc(out.moonDir, share(h, ORBIT.moonrise, ORBIT.moonset), ORBIT.moonTop * rad, vary.azimuth + 0.5)
  const day = out.sunDir[1] > 0
  const from = day ? out.sunDir : out.moonDir
  const color = day ? out.sun : out.moon
  out.keyPower = (day ? out.sunPower : out.moonPower) * smooth(0, day ? 0.07 : 0.2, from[1])
  const y = Math.max(ORBIT.lowestLight, from[1])
  const flat = Math.sqrt(1 - y * y) / (Math.hypot(from[0], from[2]) || 1)
  out.keyDir[0] = from[0] * flat
  out.keyDir[1] = y
  out.keyDir[2] = from[2] * flat
  for (let k = 0; k < 3; k++) out.keyColor[k] = color[k]
  out.darkness = 1 - smooth(0.02, 0.3, out.sunDir[1])
  return out
}

/** How much light falls on level ground: what a lamp has to compete with. */
export function groundLight(l: CityLight): number {
  return l.keyPower * l.keyDir[1] * luminance(l.keyColor) + l.fillPower * luminance(l.shadowTint)
}
