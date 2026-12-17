// Time of day (MASTER_PLAN 3.1): the look of the sky, sun, fill light and fog for each preset.
// Pure data and maths (no Three.js), so it can be tested; game.ts turns a preset into lights,
// fog, the sky shader's colours and the sky-made environment map.

export type TimeOfDay = 'noon' | 'gold' | 'dawn' | 'dusk' | 'night'

/** The default (Tim can change it: see "Decisions Tim can change" in MASTER_PLAN.md). */
export const DEFAULT_TIME: TimeOfDay = 'gold'

type RGB = [number, number, number]

export interface SkyLook {
  name: string
  // Sun height above the horizon and compass direction (degrees; azimuth 0 = +z, 90 = +x).
  sunElevation: number
  sunAzimuth: number
  sunColor: number
  sunIntensity: number
  // Fill from the sky above / the ground below (hemisphere light) and how strong the sky-made
  // environment map lights things.
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  envIntensity: number
  // Distance fog (colour, start, end in metres). Pushed back about 60% on 10 Dec (Tim: "the map is too foggy").
  fogColor: number
  fogNear: number
  fogFar: number
  exposure: number
  // Sky shader colours (display values, 0..1): horizon, middle and top of the sky, the glow
  // around the sun, the sunlit and shaded side of the clouds, and how cloudy (0..1).
  horizon: RGB
  mid: RGB
  zenith: RGB
  glow: RGB
  cloudLit: RGB
  cloudShade: RGB
  cloudCover: number
  // Low mist along the horizon (0..1).
  haze: number
  // Light through grass blades (share of their colour added as glow; nature.ts BLADE_GLOW). Default 0.16.
  bladeGlow?: number
  // Night only (realism pass): the fog colour is near black, so the fog may start close and reads as darkness
  // swallowing the distance, not as haze over the fighters (the 40 m clear rule in atmosphere.ts is for day).
  fogClose?: boolean
  // A soft light from the camera's side on fighters, fading out by 30 m from the camera (captain.ts
  // `RIM.viewFill`): how the reference's night keeps the survivor readable against a black wood. Default 0.
  viewFill?: number
  // Lamps, paper windows and lava glow fully lit whatever the sun's (here the moon's) height (city-look.ts CITY_NIGHT).
  lampsOn?: boolean
  // The far land's brightness (backdrop.ts FAR_LOOK: the skyline's colours are unlit). Default 1.
  farDim?: number
}

export const SKIES: Record<TimeOfDay, SkyLook> = {
  // Late afternoon gold: a warm low sun, blue overhead turning amber at the horizon, soft clouds
  // lit gold on the sun side, long warm shadows.
  // Clear noon (Arena Duel): a high bright sun, deep blue sky and white clouds, short crisp shadows.
  noon: {
    name: 'Clear noon',
    sunElevation: 50,
    sunAzimuth: 35,
    sunColor: 0xfff1dc,
    sunIntensity: 4.2,
    hemiSky: 0xb4cdee,
    hemiGround: 0x8c8456,
    hemiIntensity: 0.75,
    envIntensity: 0.9,
    fogColor: 0x7db4f2,
    fogNear: 300,
    fogFar: 1600,
    exposure: 1.05,
    horizon: [0.42, 0.68, 0.98],
    mid: [0.13, 0.42, 0.95],
    zenith: [0.02, 0.18, 0.78],
    glow: [0.8, 0.88, 1.0],
    cloudLit: [1.0, 1.0, 1.0],
    cloudShade: [0.72, 0.76, 0.84],
    cloudCover: 0.86,
    haze: 0.04,
  },
  gold: {
    name: 'Late afternoon gold',
    sunElevation: 17,
    sunAzimuth: 65,
    sunColor: 0xffc58a,
    sunIntensity: 3.6,
    hemiSky: 0xbcd0e6,
    hemiGround: 0x8f6a44,
    hemiIntensity: 0.55,
    envIntensity: 0.8,
    fogColor: 0xd8b98c,
    fogNear: 120,
    fogFar: 520,
    exposure: 1.05,
    horizon: [1.0, 0.74, 0.46],
    mid: [0.74, 0.77, 0.82],
    zenith: [0.33, 0.52, 0.8],
    glow: [0.9, 0.5, 0.22],
    cloudLit: [1.0, 0.85, 0.64],
    cloudShade: [0.66, 0.66, 0.74],
    cloudCover: 0.45,
    haze: 0.12,
  },
  // Dawn mist: a pale sun just over the hills on the other side, pink-gold horizon, thick low mist.
  dawn: {
    name: 'Dawn mist',
    sunElevation: 9,
    sunAzimuth: -115,
    sunColor: 0xffd2b0,
    sunIntensity: 2.4,
    hemiSky: 0xc4cfe0,
    hemiGround: 0x7d7262,
    hemiIntensity: 0.8,
    envIntensity: 0.9,
    fogColor: 0xd9d6d6,
    fogNear: 75,
    fogFar: 400,
    exposure: 1.05,
    horizon: [0.97, 0.8, 0.74],
    mid: [0.8, 0.8, 0.86],
    zenith: [0.5, 0.62, 0.8],
    glow: [1.0, 0.76, 0.6],
    cloudLit: [1.0, 0.86, 0.8],
    cloudShade: [0.72, 0.72, 0.8],
    cloudCover: 0.3,
    haze: 0.3,
  },
  // Overcast dusk: a heavy cloud deck, the last red light under it, soft and moody.
  dusk: {
    name: 'Overcast dusk',
    sunElevation: 5,
    sunAzimuth: 80,
    sunColor: 0xff9466,
    sunIntensity: 1.3,
    hemiSky: 0x8f97ad,
    hemiGround: 0x5a4a40,
    // look plan Step 8: more fill at dusk (was 0.9 / 0.9) so a fighter in shade still reads on a phone
    hemiIntensity: 1.2,
    envIntensity: 1.05,
    fogColor: 0x8e7f82,
    fogNear: 80,
    fogFar: 410,
    exposure: 1.3,
    horizon: [0.88, 0.6, 0.48],
    mid: [0.55, 0.55, 0.62],
    zenith: [0.28, 0.32, 0.44],
    glow: [1.0, 0.5, 0.3],
    cloudLit: [0.95, 0.6, 0.45],
    cloudShade: [0.38, 0.38, 0.46],
    cloudCover: 0.85,
    haze: 0.33,
  },
  // Moonlit night (realism pass, Tim 13 Dec): a low cold moon for the key light, a near-black sky, deep blue
  // shade and dark fog, so the cities' lit windows, braziers and fire carry the warm side of the picture.
  // The moon stands in for the sun (same light, same shadows), so nothing new compiles.
  night: {
    name: 'Moonlit night',
    // high enough that a city wall's moon shadow does not swallow the streets behind it
    sunElevation: 38,
    sunAzimuth: -35,
    // moonlight is nearly neutral (a strongly blue light left brown ground black): the blue comes from the sky
    sunColor: 0xc9d3ee,
    sunIntensity: 1.8,
    // the sky fill is what lets you see at night: the sky-made environment map is nearly black and adds
    // no fill, so ground in a wall's moon shadow needs this much to read
    hemiSky: 0x8a98bb,
    hemiGround: 0x322b26,
    hemiIntensity: 4,
    envIntensity: 3,
    // the dark closes in: fighters near you read, the field past ~60 m sinks into blue-black
    fogColor: 0x0b1019,
    fogNear: 8,
    fogFar: 70,
    fogClose: true,
    viewFill: 0.45,
    lampsOn: true,
    farDim: 0.16,
    exposure: 1.5,
    bladeGlow: 0.015,
    horizon: [0.11, 0.13, 0.2],
    mid: [0.05, 0.065, 0.12],
    zenith: [0.012, 0.02, 0.055],
    glow: [0.6, 0.68, 0.85],
    cloudLit: [0.3, 0.35, 0.47],
    cloudShade: [0.05, 0.06, 0.09],
    cloudCover: 0.35,
    haze: 0.12,
  },
}

/** Unit vector from the ground toward the sun. */
export function sunDirection(look: SkyLook): [number, number, number] {
  const e = (look.sunElevation * Math.PI) / 180
  const a = (look.sunAzimuth * Math.PI) / 180
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]
}

/** Look plan Step 8: how bright the ground bounce is in the sky-made light map, as a share of `hemiGround`. */
export const BOUNCE = { strength: 0.8 }

/** The warm ground bounce under the horizon in the sky-made light map (display values 0..1). */
export function bounceColor(look: SkyLook): RGB {
  const h = look.hemiGround
  const k = BOUNCE.strength
  return [(((h >> 16) & 255) / 255) * k, (((h >> 8) & 255) / 255) * k, ((h & 255) / 255) * k]
}

/** Light reaching a shaded side (sky fill + light map) as a share of the sun's (Step 8: shade reads, never black). */
export function shadeShare(look: SkyLook): number {
  return (look.hemiIntensity + look.envIntensity) / look.sunIntensity
}

/** How long a shadow is compared with the height of what casts it, on flat ground. */
export function shadowLength(look: SkyLook): number {
  return 1 / Math.tan((look.sunElevation * Math.PI) / 180)
}

export function isTimeOfDay(v: unknown): v is TimeOfDay {
  return v === 'noon' || v === 'gold' || v === 'dawn' || v === 'dusk' || v === 'night'
}
