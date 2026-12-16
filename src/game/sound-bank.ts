/** Recorded sounds (Tim 14 Dec: "start on real recorded sounds"), pure: which recordings play for which
 *  game sound, how loud and at what pitch, and which variation comes next. The recordings are CC0 (see
 *  public/sfx/CREDITS.txt), built by tools/sfx/build-sfx.py; `SOUND_FILES` says how many of each.
 *  audio.ts loads them after the first tap and plays them through the same mixer, distance, pan and
 *  muffling as the synthesized sounds; until a sound's recordings have loaded (or offline before they
 *  were cached) the old synthesized version plays instead. */

import type { Cue } from './element-sfx.ts'
import type { ElementId } from './elements.ts'
import type { Surface } from './footsteps.ts'
import { SOUND_FILES, type SoundKey } from './sound-files.ts'

export { SOUND_FILES, type SoundKey }

/** One recording layer: which sound, how loud (before distance), its playback rate (pitch) and start delay. */
export interface Layer {
  key: SoundKey
  gain: number
  rate?: number
  delay?: number
}

/** Loudness of each recording family next to the synthesized mix (all recordings peak near full scale). */
export const BANK = {
  /** how far apart two playbacks of the same sound may differ in pitch (on top of mix.ts pitchVary) */
  rateSpread: 0.06,
  /** a hit on a fighter: light / heavy punch, plus a lacquer clack on armour */
  hit: { light: 0.17, heavy: 0.23, armour: 0.05 },
  /** a fist met by a guard, a parried blow */
  block: 0.15,
  parry: 0.09,
  /** the air a fist or kick moves: share of combat-sfx's whoosh gain into the recordings */
  whoosh: 2.2,
  /** footsteps: per unit of footsteps.ts's step loudness */
  step: { stone: 0.11, soft: 0.12, water: 0.09 },
  /** a landing, a dodge's swish */
  land: { soft: 0.13, heavy: 0.22 },
  dodge: 0.07,
  /** an element cue's recording at size 1 */
  cue: 0.2,
}

/** Element cues that play recordings, and whether the synthesized layer still plays under them
 *  (the deep sub-bass and long textured beds a phone's recordings lack). */
export const CUE_LAYERS: Partial<Record<Cue, { layers: Layer[]; keepSynth?: boolean }>> = {
  ignite: { layers: [{ key: 'fire-catch', gain: 1 }] },
  fireHit: { layers: [{ key: 'fire-hit', gain: 1.1 }] },
  boom: { layers: [{ key: 'boom', gain: 1.2 }], keepSynth: true },
  splash: { layers: [{ key: 'splash', gain: 0.9 }, { key: 'water-hit', gain: 0.5, delay: 0.02 }] },
  wave: { layers: [{ key: 'splash', gain: 1.1, rate: 0.7, delay: 0.38 }], keepSynth: true },
  crack: { layers: [{ key: 'ice', gain: 0.8, rate: 1.1 }] },
  shatter: { layers: [{ key: 'shatter', gain: 0.8 }, { key: 'ice', gain: 0.5 }] },
  groan: { layers: [{ key: 'rumble', gain: 0.9 }], keepSynth: true },
  crumble: { layers: [{ key: 'stones', gain: 0.9 }] },
  quake: { layers: [{ key: 'earth-hit', gain: 1.1 }], keepSynth: true },
  blade: { layers: [{ key: 'swoosh', gain: 1.0, rate: 1.15 }, { key: 'gust', gain: 0.4 }] },
  thump: { layers: [{ key: 'wind-hit', gain: 1.0 }] },
}

/** Element Charge (chat A's element-charge-run.ts): the rush of the element as the charger sets off.
 *  `cues` are the synthesized fallback until the recordings load. */
export const CHARGE_LAYERS: Record<ElementId, { layers: Layer[]; cues: Cue[] }> = {
  fire: { layers: [{ key: 'fire-catch', gain: 1, rate: 1.1 }, { key: 'swoosh', gain: 0.6, rate: 0.85, delay: 0.04 }], cues: ['ignite', 'flame'] },
  water: { layers: [{ key: 'splash', gain: 0.8, rate: 1.15 }, { key: 'swoosh', gain: 0.6, rate: 0.9, delay: 0.03 }], cues: ['pull', 'hiss'] },
  earth: { layers: [{ key: 'rumble', gain: 0.8, rate: 1.2 }, { key: 'stones', gain: 0.7, delay: 0.05 }], cues: ['groan', 'crumble'] },
  air: { layers: [{ key: 'gust', gain: 1, rate: 1.15 }, { key: 'swoosh', gain: 0.8, rate: 1.1 }], cues: ['blade'] },
}

/** Guard walls (chat A's guard-wall.ts): the element wall going up as a block starts. Quieter than a
 *  move: a fighter blocks often. */
export const GUARD_LAYERS: Record<ElementId, { layers: Layer[]; cues: Cue[] }> = {
  fire: { layers: [{ key: 'fire-catch', gain: 0.7, rate: 0.85 }], cues: ['ignite'] },
  water: { layers: [{ key: 'splash', gain: 0.55, rate: 0.85 }], cues: ['pull'] },
  earth: { layers: [{ key: 'stones', gain: 0.6, rate: 0.9 }, { key: 'earth-hit', gain: 0.35, rate: 1.2 }], cues: ['crumble'] },
  air: { layers: [{ key: 'gust', gain: 0.6, rate: 1.05 }], cues: ['thump'] },
}

/** The recordings for one footstep's ground layer (wood keeps its synthesized knock). */
export function stepKey(surface: Surface): { key: SoundKey; gain: number } | null {
  switch (surface) {
    case 'stone':
    case 'lavaRock':
      return { key: 'step-stone', gain: BANK.step.stone }
    case 'grass':
    case 'dirt':
      return { key: 'step-soft', gain: BANK.step.soft }
    case 'water':
      return { key: 'step-water', gain: BANK.step.water }
    default:
      return null
  }
}

/** An element cue's size → loudness and playback rate (bigger is louder and lower, like the synth). */
export function cueScale(size: number): { gain: number; rate: number } {
  const k = Math.min(2, Math.max(0.3, size))
  return { gain: Math.sqrt(k), rate: 1 / (0.85 + 0.15 * k) }
}

/** The next variation of a sound with `count` recordings: random, never the one played last time. */
export function pickVariant(count: number, last: number, rand: number): number {
  if (count <= 1) return 0
  const i = Math.floor(Math.min(0.999999, Math.max(0, rand)) * (count - 1))
  return i >= last && last >= 0 ? i + 1 : i
}

/** A small random pitch spread around `rate`. */
export function spreadRate(rate: number, rand: number): number {
  return rate * (1 + (Math.min(1, Math.max(0, rand)) * 2 - 1) * BANK.rateSpread)
}

/** The served path of one recording (under the site's base URL). */
export function soundPath(key: SoundKey, i: number): string {
  return `sfx/${key}-${i}.mp3`
}

/** The order to load the recordings in: the fight's sounds first, the rarer ones last. */
export const LOAD_ORDER: readonly SoundKey[] = [
  'hit-light', 'hit-heavy', 'swish', 'swoosh', 'block', 'step-stone', 'step-soft', 'thud',
  'fire-hit', 'water-hit', 'earth-hit', 'wind-hit', 'fire-catch', 'splash', 'stones', 'boom',
  'clink', 'thwack', 'blast', 'ice', 'shatter', 'rumble', 'gust', 'step-water', 'zap', 'heal',
  // voices and the battle (voice-lines.ts) after the fight's sounds
  'effort', 'pain', 'pain-crowd', 'cry', 'effort-big', 'yes', 'victory', 'cheer', 'horn', 'crowd',
  'crowd-loop', 'drums',
  // spoken orders (tools/sfx/make-orders.py), the commonest first
  'say-charge', 'say-holdLine', 'say-withMe', 'say-fallBack', 'say-forward', 'say-takeThem', 'say-helpMe',
  'say-manDown', 'say-revive', 'say-regroup', 'say-standFast', 'say-followMe', 'say-onMe', 'say-archers',
  'say-loose', 'say-warlord', 'say-captainSpotted', 'say-gateBreaking', 'say-gateOpen', 'say-postTaken',
  'say-postLost',
]
