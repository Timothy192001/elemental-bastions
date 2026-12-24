// How each faction skins the same city. Pure.
import type { FactionId } from '../../core/index.ts'
import { BASE_THEMES } from '../../layout/index.ts'
import type { ThemeConfig, ThemeTweak } from './types.ts'

const base = (f: FactionId): { ground: number; wall: number; glow: number } => {
  const { ground, wall, glow } = BASE_THEMES[f].palette
  return { ground, wall, glow }
}

export const CITY_THEMES: Readonly<Record<FactionId, ThemeConfig>> = {
  stone: {
    palette: {
      ...base('stone'),
      trim: 0xa8a48f,
      roof: 0x3f5a48,
      timber: 0x5b4430,
      metal: 0x6d6a60,
      cloth: 0x4a6b3c,
      paving: 0x98927f,
      road: 0x858071,
      leaf: 0x567a3a,
    },
    wallPattern: 'ashlar',
    roofPitch: 0.62,
    eaveLift: 0.22,
    timbered: true,
    signature: 'cairn',
  },
  flame: {
    palette: {
      ...base('flame'),
      ground: 0x4d4440,
      wall: 0x645c5c,
      trim: 0x7d6a60,
      roof: 0x6b3a32,
      timber: 0x5a3e30,
      metal: 0x4b4644,
      cloth: 0x8f3430,
      paving: 0x6b6260,
      road: 0x544d4c,
      leaf: 0x7c5a34,
    },
    wallPattern: 'basalt',
    roofPitch: 0.85,
    eaveLift: 0.42,
    timbered: true,
    signature: 'firebowl',
  },
  gale: {
    palette: {
      ...base('gale'),
      trim: 0xc3b9a2,
      roof: 0x8b99a4,
      timber: 0x9a7a55,
      metal: 0xa89a7c,
      cloth: 0xc9985a,
      paving: 0xc9c2b0,
      road: 0xb3a88f,
      leaf: 0x8aa35c,
    },
    wallPattern: 'render',
    roofPitch: 1.05,
    eaveLift: 0.3,
    timbered: false,
    signature: 'windmast',
  },
  tide: {
    palette: {
      ...base('tide'),
      trim: 0xeef4f5,
      roof: 0x46718a,
      timber: 0x6c6259,
      metal: 0x8b9aa2,
      cloth: 0x3a739c,
      paving: 0xc4d2d6,
      road: 0xa7b7bd,
      leaf: 0x4f8f7c,
    },
    wallPattern: 'panel',
    roofPitch: 0.72,
    eaveLift: 0.16,
    timbered: false,
    signature: 'basin',
  },
}

/** A faction's skin, with changes laid over it. Always a fresh copy. */
export function themeFor(faction: FactionId, tweak: ThemeTweak = {}): ThemeConfig {
  const t = CITY_THEMES[faction]
  return { ...t, ...tweak, palette: { ...t.palette, ...tweak.palette } }
}
