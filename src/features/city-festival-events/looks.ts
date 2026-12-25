// Every number and colour of the picture (pure). Colours come from the factions' tokens; the gold is everybody's.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'

export type FestQuality = 'low' | 'medium' | 'high'

/** What each quality pays for. `low` is for phones. */
export const BUDGET: Readonly<Record<FestQuality, { people: number; confetti: number; hung: number; sky: number; coins: number }>> = {
  low: { people: 8, confetti: 110, hung: 24, sky: 14, coins: 20 },
  medium: { people: 14, confetti: 220, hung: 40, sky: 26, coins: 32 },
  high: { people: 20, confetti: 340, hung: 48, sky: 36, coins: 40 },
}

/** Reduce motion: this share of the confetti, everything this much slower, and nobody jumps. */
export const CALM = { confetti: 0.35, pace: 0.4 } as const

/** What flies among the paper: embers climb, the rest comes down. */
export type Flake = 'ember' | 'drop' | 'leaf' | 'petal'

export interface FestLook {
  /** the lanterns' paper, by turns */
  lanterns: readonly [number, number]
  /** their shape: how wide and how high (m) */
  shape: readonly [number, number]
  /** the confetti's paper */
  paper: readonly [number, number, number]
  flake: Flake
  flakeColor: number
  /** the share of it that is flakes */
  share: number
  /** metres a second */
  go: readonly [number, number, number]
}

const hex = (s: string): number => parseInt(s.slice(1), 16)
const T = FACTION_TOKENS
const GOLD = 0xffc65a

export const LOOKS: Readonly<Record<FactionId, FestLook>> = {
  flame: {
    lanterns: [0xff5a2a, GOLD], shape: [0.27, 0.4], paper: [hex(T.flame.hud.accent), GOLD, hex(T.flame.details.banner)],
    flake: 'ember', flakeColor: hex(T.flame.materials.glow.emissive), share: 0.45, go: [0.3, -0.75, 0.2],
  },
  tide: {
    lanterns: [0x5fc8ff, 0xe8f6ff], shape: [0.21, 0.52], paper: [hex(T.tide.hud.accent), 0xffffff, hex(T.tide.materials.glow.emissive)],
    flake: 'drop', flakeColor: hex(T.tide.hud.accent), share: 0.35, go: [0.25, -0.8, 0.2],
  },
  stone: {
    lanterns: [0xffa347, 0xffd98a], shape: [0.27, 0.36], paper: [GOLD, hex(T.stone.details.banner), hex(T.stone.materials.trim.albedo)],
    flake: 'leaf', flakeColor: 0x86a83c, share: 0.4, go: [0.18, -0.85, 0.12],
  },
  gale: {
    lanterns: [0xffe6b0, 0x6fd6cf], shape: [0.24, 0.44], paper: [0xffffff, hex(T.gale.details.banner), hex(T.gale.materials.metal.albedo)],
    flake: 'petal', flakeColor: 0xffb9c8, share: 0.55, go: [1.5, -0.6, 0.9],
  },
}

export const CHEST_LOOK = {
  wood: 0x6b3d20, dark: 0x3d2212, gold: 0xf0bd52, plinth: { stone: 0x857d70, flame: 0x4a4549, tide: 0xb3c3cd, gale: 0xe9e0d0 } satisfies Record<FactionId, number>,
} as const

/** The box of air round the camera that the confetti lives in (m). */
export const AIR = { x: 24, y: 13, z: 24 } as const

/** Lanterns let go over the city: how far out, how high they get, and how fast (m, m/s). */
export const SKY = { near: 9, far: 44, top: 46, rise: [0.55, 1.05] } as const

export const confettiCount = (q: FestQuality, share: number, calm: boolean): number => {
  const k = Math.min(1, Math.max(0, share)) * (calm ? CALM.confetti : 1)
  return k ? Math.max(1, Math.round(BUDGET[q].confetti * k)) : 0
}
