// What each faction's sky and weather are made of, as plain numbers (pure: no three.js, no DOM).
// `weatherLook(faction, seed)` is the only way in: the same seed always gives the same city, another
// seed the same place on another day (sun a little further round, other clouds, a little more wind).
import { clamp, makeRng, type FactionId } from '../../core/index.ts'

export type WeatherQuality = 'low' | 'medium' | 'high'
export const WEATHER_QUALITIES: readonly WeatherQuality[] = ['low', 'medium', 'high']

export type Vec3 = readonly [number, number, number]

/** Colours are 0xrrggbb as seen on screen (sRGB). */
export interface SkyLook {
  zenith: number
  mid: number
  horizon: number
  /** Below the horizon. */
  ground: number
  /** The wide glow round where the sun is, and how strong. */
  glow: number
  glowPower: number
  sunColor: number
  /** Brightness of the disc itself (0: the sun is below the horizon). */
  disc: number
  /** 0..1 */
  stars: number
  cloudLit: number
  cloudShade: number
  /** Share of the sky under cloud, 0..1. */
  cover: number
  /** 0 thin streaked cirrus .. 1 heaped cumulus. */
  puff: number
  /** How opaque the thickest cloud is. */
  cloudAlpha: number
  /** Cloud drift, sky units a second. */
  cloudSpeed: number
  /** Fire's glow on the underside of the clouds, 0..1. */
  underlight: number
  /** Heat shimmer along the horizon, 0..1. */
  shimmer: number
}

export type Sprite = 'flake' | 'mote' | 'ember' | 'fluff'
export const SPRITES: readonly Sprite[] = ['flake', 'mote', 'ember', 'fluff']

export interface ParticleLook {
  sprite: Sprite
  /** A share of the particles that are something else (ash among the embers). */
  alt: { sprite: Sprite; share: number; color: number }
  colorA: number
  colorB: number
  /** Metres. */
  size: readonly [number, number]
  /** Up (+) or down (-), m/s. */
  rise: number
  /** How far they wander to the sides, m. */
  sway: number
  /** Stretch along the way they fly, s of travel. */
  streak: number
  alpha: number
  /** 1 covers what is behind it, 0 only adds light. */
  solid: number
  /** Brighter when seen against the sun, 0..1. */
  scatter: number
  /** Glows, flickers and cools as it rises, 0..1. */
  heat: number
  gain: number
}

export type ShaftKind = 'beam' | 'veil'

export interface ShaftLook {
  /** Sunbeams lean along the sunlight; veils of hot air stand upright. */
  kind: ShaftKind
  color: number
  alpha: number
  width: readonly [number, number]
  length: number
  /** How fast the dust or the hot air runs along it, lengths a second. */
  flow: number
}

export interface LightLook {
  /** To the main light (the sun, or the brightest part of the twilight), unit length. */
  sunDirection: Vec3
  sunColor: number
  sunIntensity: number
  skyColor: number
  groundColor: number
  hemiIntensity: number
  fogColor: number
  fogNear: number
  fogFar: number
  exposure: number
}

export interface WeatherLook {
  faction: FactionId
  seed: number
  sky: SkyLook
  /** Toward the sun as the sky draws it (may be under the horizon), unit length. */
  skySun: Vec3
  /** Where the wind blows (x, z), unit length, and how fast, m/s. */
  wind: { x: number; z: number; speed: number; gust: number }
  particles: ParticleLook
  aurora: { low: number; high: number; alpha: number } | null
  shafts: ShaftLook | null
  streamers: { color: number; alpha: number } | null
  light: LightLook
}

interface Draft {
  sky: SkyLook
  /** Degrees over the horizon of the sky's sun and of the light the city is lit by. */
  sunUp: number
  lightUp: number
  /** Degrees round, from +Z toward +X. */
  sunAround: number
  wind: { speed: number; gust: number }
  particles: ParticleLook
  aurora: WeatherLook['aurora']
  shafts: ShaftLook | null
  streamers: WeatherLook['streamers']
  light: Omit<LightLook, 'sunDirection'>
}

const DRAFTS: Readonly<Record<FactionId, Draft>> = {
  // Clear arctic twilight: the last light under the horizon, first stars, an aurora, a few flurries.
  tide: {
    sky: {
      zenith: 0x0b1b3a, mid: 0x2f5a86, horizon: 0xa9bccb, ground: 0x51687c,
      glow: 0xf0a886, glowPower: 0.75, sunColor: 0xffc9a4, disc: 0, stars: 0.9,
      cloudLit: 0xd9a9a4, cloudShade: 0x33506f, cover: 0.3, puff: 0.1, cloudAlpha: 0.55, cloudSpeed: 0.0035,
      underlight: 0.15, shimmer: 0,
    },
    sunUp: -3, lightUp: 24, sunAround: 38,
    wind: { speed: 0.9, gust: 0.5 },
    particles: {
      sprite: 'flake', alt: { sprite: 'mote', share: 0.45, color: 0xdfeaf5 },
      colorA: 0xf4f9ff, colorB: 0xc4d8ea, size: [0.018, 0.05], rise: -0.85, sway: 0.4, streak: 0.012,
      alpha: 0.9, solid: 1, scatter: 0.15, heat: 0, gain: 0.95,
    },
    aurora: { low: 0x1cff4e, high: 0xa040ff, alpha: 1 },
    shafts: null,
    streamers: null,
    light: {
      sunColor: 0xbfd2f2, sunIntensity: 1.5, skyColor: 0x7fa3cc, groundColor: 0x5a6b7c, hemiIntensity: 1.3,
      fogColor: 0x8fa6ba, fogNear: 60, fogFar: 420, exposure: 1.05,
    },
  },
  // Late sun over terracotta: thin high cloud, golden dust on the air, beams through it.
  stone: {
    sky: {
      zenith: 0x5b7f97, mid: 0xc58a63, horizon: 0xe9a56c, ground: 0xa9744c,
      glow: 0xffb469, glowPower: 0.8, sunColor: 0xfff0d2, disc: 9, stars: 0,
      cloudLit: 0xfff0db, cloudShade: 0xc08d6c, cover: 0.42, puff: 0.22, cloudAlpha: 0.65, cloudSpeed: 0.004,
      underlight: 0.1, shimmer: 0.12,
    },
    sunUp: 27, lightUp: 27, sunAround: -34,
    wind: { speed: 0.8, gust: 0.6 },
    particles: {
      sprite: 'mote', alt: { sprite: 'fluff', share: 0.06, color: 0xffe9c4 },
      colorA: 0xffd894, colorB: 0xe2a560, size: [0.011, 0.036], rise: 0.05, sway: 0.7, streak: 0,
      alpha: 0.75, solid: 0.25, scatter: 0.8, heat: 0, gain: 1.7,
    },
    aurora: null,
    shafts: { kind: 'beam', color: 0xffd9a0, alpha: 0.24, width: [1.4, 4.2], length: 34, flow: 0.018 },
    streamers: null,
    light: {
      sunColor: 0xffdcae, sunIntensity: 3.1, skyColor: 0xb9c3c8, groundColor: 0x9b6a48, hemiIntensity: 0.9,
      fogColor: 0xe0b88f, fogNear: 70, fogFar: 460, exposure: 1,
    },
  },
  // Dusk over the volcano: obsidian overhead, a furnace along the horizon, smoke lit from below.
  flame: {
    sky: {
      zenith: 0x0d0b10, mid: 0x3a171b, horizon: 0xc2481f, ground: 0x24110f,
      glow: 0xff7a2c, glowPower: 1.1, sunColor: 0xffa24d, disc: 5, stars: 0.12,
      cloudLit: 0x6e2a1d, cloudShade: 0x17131a, cover: 0.62, puff: 0.72, cloudAlpha: 0.94, cloudSpeed: 0.006,
      underlight: 0.9, shimmer: 1,
    },
    sunUp: 2.2, lightUp: 19, sunAround: 22,
    wind: { speed: 0.9, gust: 0.7 },
    particles: {
      sprite: 'ember', alt: { sprite: 'mote', share: 0.35, color: 0x5d5450 },
      colorA: 0xff9a34, colorB: 0xff2a04, size: [0.024, 0.07], rise: 1.25, sway: 0.75, streak: 0.05,
      alpha: 1, solid: 0, scatter: 0, heat: 1, gain: 3.6,
    },
    aurora: null,
    shafts: { kind: 'veil', color: 0xff7434, alpha: 0.09, width: [7, 13], length: 4.2, flow: 0.42 },
    streamers: null,
    light: {
      sunColor: 0xff9a5c, sunIntensity: 2.2, skyColor: 0x6b4a50, groundColor: 0x6a2c18, hemiIntensity: 1.1,
      fogColor: 0x5c2a20, fogNear: 45, fogFar: 380, exposure: 1.1,
    },
  },
  // High and bright: deep clean blue, heaped clouds racing past, wind you can see.
  gale: {
    sky: {
      zenith: 0x1f5fae, mid: 0x5b9bd8, horizon: 0xcfe2ef, ground: 0x93aab6,
      glow: 0xfff3dc, glowPower: 0.35, sunColor: 0xfffaf0, disc: 11, stars: 0,
      cloudLit: 0xffffff, cloudShade: 0x8fa6bf, cover: 0.46, puff: 0.9, cloudAlpha: 0.97, cloudSpeed: 0.02,
      underlight: 0, shimmer: 0,
    },
    sunUp: 44, lightUp: 44, sunAround: -48,
    wind: { speed: 6.5, gust: 0.55 },
    particles: {
      sprite: 'fluff', alt: { sprite: 'mote', share: 0.4, color: 0xf2f7ea },
      colorA: 0xffffff, colorB: 0xe4ecd8, size: [0.018, 0.055], rise: -0.12, sway: 0.9, streak: 0.012,
      alpha: 0.8, solid: 0.9, scatter: 0.35, heat: 0, gain: 1,
    },
    aurora: null,
    shafts: null,
    streamers: { color: 0xffffff, alpha: 0.6 },
    light: {
      sunColor: 0xfff6e6, sunIntensity: 3.4, skyColor: 0xa9cbea, groundColor: 0x7f8f6e, hemiIntensity: 1.05,
      fogColor: 0xc3d8e6, fogNear: 110, fogFar: 640, exposure: 1,
    },
  },
}

/** What one quality level may spend. Steps only change counts and uniforms, so none compiles a shader. */
export interface WeatherBudget {
  particles: number
  /** Side of the box of air round the camera that they fill, m: smaller with fewer, so it looks as thick. */
  box: number
  curtains: number
  shafts: number
  streamers: number
  /** Noise layers of the clouds: 1 shape only .. 3 with a second deck and torn edges. */
  cloudDetail: number
}

export const WEATHER_BUDGET: Readonly<Record<WeatherQuality, WeatherBudget>> = {
  low: { particles: 260, box: 15, curtains: 1, shafts: 4, streamers: 6, cloudDetail: 1 },
  medium: { particles: 700, box: 20, curtains: 2, shafts: 8, streamers: 12, cloudDetail: 2 },
  high: { particles: 1500, box: 26, curtains: 3, shafts: 14, streamers: 22, cloudDetail: 3 },
}

/** Pieces along one curtain or streamer. */
export const STRIP_SEGMENTS = 72

/** Triangles a city's weather draws at a quality (the sky itself is one triangle pair). */
export function weatherTriangles(look: WeatherLook, quality: WeatherQuality): number {
  const b = WEATHER_BUDGET[quality]
  let strips = 0
  if (look.aurora) strips += b.curtains
  if (look.streamers) strips += b.streamers
  return 2 + b.particles * 2 + (look.shafts ? b.shafts * 2 : 0) + strips * STRIP_SEGMENTS * 2
}

export function isWeatherQuality(v: unknown): v is WeatherQuality {
  return v === 'low' || v === 'medium' || v === 'high'
}

export function isWeatherFaction(v: unknown): v is FactionId {
  return typeof v === 'string' && Object.hasOwn(DRAFTS, v)
}

/** Any number as a whole seed, so 1.5, -3 and NaN are all safe. */
export function wholeSeed(seed: number): number {
  return Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0
}

function toward(up: number, around: number): Vec3 {
  const e = (up * Math.PI) / 180
  const a = (around * Math.PI) / 180
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]
}

/** One city's sky and weather. */
export function weatherLook(faction: FactionId, seed: number): WeatherLook {
  const d = DRAFTS[faction]
  const whole = wholeSeed(seed)
  const rnd = makeRng(whole ^ 0x51f15e)
  const vary = (by: number): number => (rnd() * 2 - 1) * by
  const around = d.sunAround + vary(16)
  const nudge = vary(0.12)
  const up = d.sunUp * (1 + nudge)
  const lightUp = d.lightUp * (1 + nudge)
  const heading = rnd() * Math.PI * 2
  return {
    faction,
    seed: whole,
    sky: {
      ...d.sky,
      cover: clamp(d.sky.cover + vary(0.06), 0, 1),
      cloudSpeed: d.sky.cloudSpeed * (1 + vary(0.2)),
    },
    skySun: toward(up, around),
    wind: { x: Math.sin(heading), z: Math.cos(heading), speed: d.wind.speed * (1 + vary(0.2)), gust: d.wind.gust },
    particles: { ...d.particles, alt: { ...d.particles.alt }, sway: d.particles.sway * (1 + vary(0.15)) },
    aurora: d.aurora && { ...d.aurora, alpha: d.aurora.alpha * (1 + vary(0.15)) },
    shafts: d.shafts && { ...d.shafts },
    streamers: d.streamers && { ...d.streamers },
    light: { ...d.light, sunDirection: toward(lightUp, around) },
  }
}

/** Four numbers in [0, 1) for each of `count` instances, the same for the same seed. */
export function instanceSeeds(seed: number, layer: number, count: number): Float32Array {
  const rnd = makeRng(wholeSeed(seed) ^ Math.imul(layer + 1, 0x9e3779b1))
  const out = new Float32Array(count * 4)
  // 0.99999994 is the largest float under 1: rounding to 32 bits must not reach 1
  for (let i = 0; i < out.length; i++) out[i] = Math.min(rnd(), 0.99999994)
  return out
}

/** Wind distance over time (s of steady wind): it swells and drops but never blows backwards (gust under 1). */
export function windTravel(time: number, gust: number): number {
  const w = 0.37
  return time + (gust * Math.sin(time * w)) / w
}
