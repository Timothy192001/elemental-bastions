// What each faction's city sounds like: its standing air, its passing sounds, and how it tunes the shared districts. Pure.
import type { FactionId, Rng } from '../../core/index.ts'
import { drilling, farDrums, flurries, nowAndThen, smithing, type Rhythm } from './rhythm.ts'
import type { CitySound } from './sounds.ts'
import type { CueId } from './types.ts'

/** Noise through one filter whose pitch and loudness ride the wind. */
export interface AirLayer {
  id: string
  filter: BiquadFilterType
  /** Hz in a lull and in a full gust */
  hz: readonly [number, number]
  q: number
  gain: number
  /** 0..1: how much of the loudness is lost in a lull */
  swell: number
  /** how fast it breathes, 1 = the wind */
  pace: number
}

/** A held tone: each pitch twice, a hair apart, so it slowly beats (once in 8 s or so). */
export interface HumLayer {
  id: string
  tones: readonly (readonly [hz: number, loud: number])[]
  gain: number
}

export interface Passing {
  id: string
  rhythm: (rnd: Rng) => Rhythm
  gain: number
  /** only in a gust, and louder the harder it blows */
  windy?: boolean
}

export interface CityAir {
  air: readonly AirLayer[]
  hum?: HumLayer
  passing: readonly Passing[]
  /** the district sounds' pitch here */
  tune: { anvil: number; drum: number }
}

export const CITY_AIR: Readonly<Record<FactionId, CityAir>> = {
  tide: {
    air: [
      { id: 'current', filter: 'lowpass', hz: [340, 560], q: 0.8, gain: 0.1, swell: 0.35, pace: 1.6 },
      { id: 'ripple', filter: 'bandpass', hz: [900, 1350], q: 1.1, gain: 0.055, swell: 0.6, pace: 3.1 },
      { id: 'crisp-wind', filter: 'bandpass', hz: [2100, 3600], q: 1.4, gain: 0.03, swell: 0.75, pace: 1 },
    ],
    passing: [
      { id: 'lap', rhythm: (r) => nowAndThen(r, 'lap', [1.8, 5], 0.15), gain: 0.1 },
      { id: 'creak', rhythm: (r) => nowAndThen(r, 'ice-creak', [6, 15], 0.18), gain: 0.15 },
      { id: 'drip', rhythm: (r) => flurries(r, 'drip', { count: [1, 4], gap: [0.5, 1.4], rest: [3, 8], wobble: 0.12 }), gain: 0.06 },
    ],
    tune: { anvil: 1.1, drum: 1.08 },
  },
  stone: {
    air: [
      { id: 'warm-breeze', filter: 'bandpass', hz: [280, 620], q: 0.6, gain: 0.095, swell: 0.65, pace: 0.8 },
      { id: 'dust', filter: 'bandpass', hz: [1700, 2300], q: 0.8, gain: 0.012, swell: 0.8, pace: 1.3 },
    ],
    hum: { id: 'mountain-hum', tones: [[55, 0.6], [110, 0.8], [165, 0.5], [220, 0.25]], gain: 0.03 },
    passing: [
      { id: 'masons', rhythm: (r) => flurries(r, 'chisel', { count: [4, 9], gap: [0.3, 0.42], rest: [3, 8] }), gain: 0.06 },
      { id: 'drums', rhythm: farDrums, gain: 0.2 },
      { id: 'blocks', rhythm: (r) => nowAndThen(r, 'block', [14, 30]), gain: 0.12 },
    ],
    tune: { anvil: 0.86, drum: 0.88 },
  },
  flame: {
    air: [
      { id: 'mountain-fire', filter: 'lowpass', hz: [80, 125], q: 1.4, gain: 0.26, swell: 0.4, pace: 0.7 },
      { id: 'hearth', filter: 'bandpass', hz: [300, 460], q: 0.7, gain: 0.06, swell: 0.45, pace: 4.2 },
      { id: 'embers', filter: 'bandpass', hz: [2600, 3400], q: 0.8, gain: 0.01, swell: 0.6, pace: 5 },
    ],
    passing: [
      { id: 'braziers', rhythm: (r) => nowAndThen(r, 'crackle', [0.5, 1.5], 0.15), gain: 0.13 },
      { id: 'bellows', rhythm: (r) => flurries(r, 'bellows', { count: [3, 6], gap: [2.5, 2.8], rest: [5, 11] }), gain: 0.1 },
      { id: 'tremor', rhythm: (r) => nowAndThen(r, 'tremor', [16, 34], 0.1), gain: 0.26 },
    ],
    tune: { anvil: 1, drum: 0.94 },
  },
  gale: {
    air: [
      { id: 'highland', filter: 'bandpass', hz: [420, 1050], q: 0.7, gain: 0.075, swell: 0.7, pace: 1.1 },
      { id: 'whistle', filter: 'bandpass', hz: [560, 1180], q: 16, gain: 0.1, swell: 0.95, pace: 1.1 },
      { id: 'whistle-high', filter: 'bandpass', hz: [1150, 2050], q: 22, gain: 0.05, swell: 1, pace: 1.7 },
    ],
    passing: [
      { id: 'bamboo', rhythm: (r) => flurries(r, 'bamboo', { count: [3, 9], gap: [0.09, 0.42], rest: [1.5, 5] }), gain: 0.075, windy: true },
      { id: 'brass', rhythm: (r) => flurries(r, 'brass', { count: [2, 5], gap: [0.25, 1.1], rest: [4, 10], wobble: 0.002 }), gain: 0.04, windy: true },
      { id: 'flags', rhythm: (r) => nowAndThen(r, 'flag', [2, 6], 0.15), gain: 0.06, windy: true },
    ],
    tune: { anvil: 1.05, drum: 1 },
  },
}

export interface District {
  /** what stands in the air there */
  bed?: { sound: CitySound; gain: number }
  beats: readonly Passing[]
}

export const DISTRICTS: Readonly<Record<CueId, District>> = {
  market: {
    bed: { sound: 'murmur', gain: 0.17 },
    beats: [
      { id: 'coins', rhythm: (r) => nowAndThen(r, 'coins', [2, 6], 0.08), gain: 0.07 },
      { id: 'crates', rhythm: (r) => nowAndThen(r, 'crate', [4, 10], 0.12), gain: 0.14 },
    ],
  },
  forge: { beats: [{ id: 'smith', rhythm: smithing, gain: 0.24 }] },
  drill: { beats: [{ id: 'squad', rhythm: drilling, gain: 0.26 }] },
}

/** Every sound a city of this faction can make. */
export function soundsOf(faction: FactionId): CitySound[] {
  const own: Record<FactionId, CitySound[]> = {
    tide: ['lap', 'ice-creak', 'drip'],
    stone: ['chisel', 'far-drum', 'block'],
    flame: ['crackle', 'bellows', 'tremor'],
    gale: ['bamboo', 'brass', 'flag'],
  }
  return [...own[faction], 'murmur', 'march', 'drum', 'anvil', 'tap', 'coins', 'crate', 'shout', 'staves', 'quench']
}

export function tuneOf(faction: FactionId, sound: CitySound): number {
  const t = CITY_AIR[faction].tune
  return sound === 'anvil' || sound === 'tap' ? t.anvil : sound === 'drum' ? t.drum : 1
}
