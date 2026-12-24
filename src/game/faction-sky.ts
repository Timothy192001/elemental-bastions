// Daylight on the home ground and the battlefield. Sky swatches are display RGB,
// lighting colours are sRGB hex (converted once by the lights).
import { FACTION_IDS, toFaction, type FactionId } from '../bases/core/types.ts'
import type { ElementId } from './elements.ts'
import { SKIES, type SkyLook, type TimeOfDay } from './sky.ts'

export const FACTION_SKIES: Record<FactionId, SkyLook> = {
  flame: {
    name: 'Caldera dusk',
    sunElevation: 16, sunAzimuth: 128, sunColor: 0xffaa6b, sunIntensity: 4.15,
    hemiSky: 0xc4bcdc, hemiGround: 0xbb7659, hemiIntensity: 1.48,
    envIntensity: 0.78, exposure: 1.08, viewFill: 0.12,
    fogColor: 0xe28d68, fogNear: 54, fogFar: 275, haze: 0.2,
    horizon: [1, 0.48, 0.15], mid: [0.56, 0.23, 0.29], zenith: [0.105, 0.09, 0.23],
    glow: [1, 0.55, 0.16], cloudLit: [1, 0.49, 0.21], cloudShade: [0.205, 0.13, 0.215],
    cloudCover: 0.69, cloudEdge: 0.19, cloudAlpha: 0.91,
  },
  tide: {
    name: 'Glacial twilight',
    sunElevation: 24, sunAzimuth: 218, sunColor: 0xc4e3ff, sunIntensity: 3.05,
    hemiSky: 0x99d4ed, hemiGround: 0x878ea2, hemiIntensity: 1.4,
    envIntensity: 0.71, exposure: 1.06, viewFill: 0.11, lampsOn: true,
    fogColor: 0x91c6d9, fogNear: 62, fogFar: 310, haze: 0.17,
    horizon: [0.57, 0.83, 0.91], mid: [0.075, 0.39, 0.49], zenith: [0.035, 0.102, 0.245],
    glow: [0.62, 0.87, 1], cloudLit: [0.76, 0.94, 1], cloudShade: [0.12, 0.305, 0.445],
    cloudCover: 0.38, cloudEdge: 0.22, cloudAlpha: 0.65,
  },
  stone: {
    name: 'Highland sunset',
    sunElevation: 21, sunAzimuth: 125, sunColor: 0xffce91, sunIntensity: 4.35,
    hemiSky: 0xc2d2ec, hemiGround: 0xbc825a, hemiIntensity: 1.05,
    envIntensity: 0.69, exposure: 1.02,
    fogColor: 0xe5ad82, fogNear: 65, fogFar: 335, haze: 0.24,
    horizon: [1, 0.67, 0.32], mid: [0.765, 0.47, 0.365], zenith: [0.18, 0.32, 0.54],
    glow: [1, 0.76, 0.37], cloudLit: [1, 0.81, 0.54], cloudShade: [0.41, 0.325, 0.35],
    cloudCover: 0.46, cloudEdge: 0.16, cloudAlpha: 0.82,
  },
  gale: {
    name: 'Above the cloud sea',
    sunElevation: 14, sunAzimuth: 57, sunColor: 0xffdfb0, sunIntensity: 3.65,
    hemiSky: 0xd1e7ff, hemiGround: 0xb6a185, hemiIntensity: 1.02,
    envIntensity: 0.61, exposure: 0.98,
    fogColor: 0xf2d9bd, fogNear: 78, fogFar: 385, haze: 0.12,
    horizon: [1, 0.81, 0.56], mid: [0.585, 0.78, 0.91], zenith: [0.19, 0.46, 0.735],
    glow: [1, 0.86, 0.57], cloudLit: [1, 0.945, 0.81], cloudShade: [0.51, 0.645, 0.81],
    cloudCover: 0.49, cloudEdge: 0.15, cloudAlpha: 0.9,
  },
}

/** Siege maps belong to the defender. Other arenas follow the player's selection,
 *  including rematches on the same map. Preserve explicit time overrides. */
export function battlefieldSky(map: string, side: ElementId, hour: TimeOfDay, mapHour?: TimeOfDay) {
  const faction = FACTION_IDS.find(f => map === 'base-siege-' + f) ?? toFaction(side)
  const themed = hour === 'gold' || (hour === mapHour && hour !== 'night')
  return { faction, look: themed ? FACTION_SKIES[faction] : SKIES[hour] }
}
