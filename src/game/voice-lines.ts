import { SOUND_FILES, type SoundKey } from './sound-files.ts'

/** Voices in battle (sound plan Step 4; Tim 14 Dec: "war cries, battle commands"), pure: the lines a
 *  fighter can shout and the kinds of voice. Chat A's `barks.ts` decides who shouts which line and when;
 *  `audio.ts` plays them (`bark`, `grunt`, `battleBed`, `event`). This file is the contract between the two. */

/** Every line a fighter can shout. */
export type VoiceLine =
  // pushes and orders
  | 'charge' // "Charge!"
  | 'forward' // "Forward!"
  | 'withMe' // "With me!"
  | 'takeThem' // "Take them!"
  | 'holdLine' // "Hold the line!"
  | 'standFast' // "Stand fast!"
  | 'followMe' // "Follow me!"
  | 'yesLord' // "Yes, lord!" (the war band answering an order)
  // trouble
  | 'helpMe' // "Help me!"
  | 'onMe' // "They're on me!"
  | 'manDown' // "Man down!"
  | 'revive' // "I've got you!" / "On your feet!"
  // seeing things
  | 'captainSpotted' // "Their captain! There!"
  | 'warlord' // "Warlord!"
  | 'archers' // "Archers!" / "Get down!"
  | 'loose' // "Loose!" (enemy archers' officer)
  // the siege and posts
  | 'gateBreaking' // "The gate's breaking!"
  | 'gateOpen' // "It's open, go!"
  | 'postTaken' // "The shrine is ours!"
  | 'postLost' // "We've lost the shrine!"
  | 'fallBack' // "Fall back!"
  | 'regroup' // "Regroup!"
  // wordless
  | 'cheer' // a short cheer after a kill or a big hit
  | 'kiai' // a sharp shout on a strike
  | 'warCry' // a long battle cry at the start of a charge
  | 'roar' // a brute's or warlord's roar

/** Whose voice: the player's side, the foe's soldiers, a brute, a warlord, one of the five heroes. */
export type VoiceKind = 'ally' | 'foe' | 'brute' | 'warlord' | 'hero'

/** Who is speaking: kind and a seed (a fighter's id) that keeps their voice the same each time. */
export interface Speaker {
  kind: VoiceKind
  seed: number
}

/** Wordless body sounds. */
export type GruntKind = 'effort' | 'pain' | 'cry' | 'breath'

/** One-off battle events the whole field hears. */
export type BattleEvent = 'horn' | 'drums' | 'cheer' | 'groan' | 'volley' | 'bell' | 'conch'

/** How big the fight is round the listener, given once a frame: fighters fighting within 20 m and beyond. */
export interface BattleBed {
  near: number
  far: number
}

/** Every line, for tests and the sound lab. */
export const VOICE_LINES: readonly VoiceLine[] = [
  'charge', 'forward', 'withMe', 'takeThem', 'holdLine', 'standFast', 'followMe', 'yesLord',
  'helpMe', 'onMe', 'manDown', 'revive', 'captainSpotted', 'warlord', 'archers', 'loose',
  'gateBreaking', 'gateOpen', 'postTaken', 'postLost', 'fallBack', 'regroup',
  'cheer', 'kiai', 'warCry', 'roar',
]

/** A speaker's voice: playback rate (pitch) and a low-pass for gruffness, the same for the same seed.
 *  Brutes and warlords lower, heroes fixed by seed. */
export function voiceOf(s: Speaker): { rate: number; dark: number } {
  const h = (((s.seed * 2654435761) >>> 0) % 1000) / 1000
  const base = s.kind === 'warlord' ? 0.78 : s.kind === 'brute' ? 0.86 : 0.94
  const spread = s.kind === 'warlord' ? 0.04 : 0.12
  return { rate: base + h * spread, dark: s.kind === 'warlord' || s.kind === 'brute' ? 1 : s.kind === 'foe' ? 0.4 : 0 }
}

/** Voice tuning: how loud, how many at once, how a crowd of voices is told apart. */
export const VOICE = {
  /** voices shouting or crying at once (the player's own always get through) */
  most: 4,
  /** loudness per sound kind, next to the fight's other recordings */
  gain: { bark: 0.42, effort: 0.2, effortBig: 0.3, pain: 0.3, cry: 0.36, crowd: 0.34, cheer: 0.32, yes: 0.3 },
  /** effort grunts only on strikes at least this heavy (0..1); big ones from here */
  effortFrom: 0.35,
  bigFrom: 0.75,
  /** low-pass (Hz) for dark voices: brutes and warlords; foes a little */
  dark: 2400,
  /** the battle bed: fighters near count fully, far ones by `farShare`; full at `full` fighters */
  bed: { farShare: 0.35, full: 14, gain: 0.15, ease: 1.5, lpFar: 900, lpNear: 7000 },
}

/** What a voice sound plays: a recording key, loudness, a pitch and a low-pass (0 = none); `pick` is the
 *  variation to play (a spoken order: one speaker always speaks in the same voice), else any. */
export interface VoiceSound {
  key: SoundKey
  gain: number
  rate: number
  lowpass: number
  pick?: number
}

/** The spoken orders' recordings (made by tools/sfx/make-orders.py): key per line, or null for a line
 *  that is not spoken (wordless lines, and `yesLord`, which plays the recorded "yes"). */
export function sayKey(line: VoiceLine): SoundKey | null {
  const k = `say-${line}`
  return k in SOUND_FILES ? (k as SoundKey) : null
}

function sound(key: SoundKey, gain: number, who: Speaker, rateK = 1): VoiceSound {
  const v = voiceOf(who)
  return { key, gain, rate: v.rate * rateK, lowpass: v.dark > 0 ? VOICE.dark / v.dark : 0 }
}

/** The recording a shouted line plays: spoken orders in one of the generated voices (by seed), wordless
 *  lines from the recorded packs. Null only for a line with no recording. */
export function barkSound(line: VoiceLine, who: Speaker): VoiceSound | null {
  const hero = who.kind === 'hero'
  const big = who.kind === 'brute' || who.kind === 'warlord'
  const g = VOICE.gain
  switch (line) {
    case 'cheer':
      return hero ? sound('victory', g.cheer, who) : sound('cheer', g.cheer, who)
    case 'kiai':
      return sound('effort-big', g.effortBig, who)
    case 'roar':
      return sound('effort-big', g.effortBig * 1.2, who, big ? 0.82 : 0.9)
    case 'warCry':
      return hero ? sound('effort-big', g.effortBig * 1.1, who) : sound('crowd', g.crowd, who)
    case 'charge': {
      // a hero shouts it; a soldier's charge is half the time the crowd's yell
      const key = sayKey('charge')
      if (hero || !key || who.seed % 2 === 0) {
        if (!key) return hero ? null : sound('crowd', g.crowd, who)
        const v = sound(key, g.bark, who)
        v.pick = Math.abs(Math.floor(who.seed)) % SOUND_FILES[key]
        return v
      }
      return sound('crowd', g.crowd, who)
    }
    case 'yesLord':
      return sound('yes', g.yes, who)
    default: {
      const key = sayKey(line)
      if (!key) return null
      const v = sound(key, g.bark, who)
      v.pick = Math.abs(Math.floor(who.seed)) % SOUND_FILES[key]
      return v
    }
  }
}

/** The recording a body sound plays: heroes have their own voice, everyone else the crowd's voices.
 *  Null when the sound is too slight to voice (a light jab). */
export function gruntSound(kind: GruntKind, weight: number, who: Speaker): VoiceSound | null {
  const hero = who.kind === 'hero'
  const w = Math.max(0, Math.min(1, weight))
  const g = VOICE.gain
  switch (kind) {
    case 'effort':
      if (w < VOICE.effortFrom) return null
      return w >= VOICE.bigFrom ? sound('effort-big', g.effortBig, who) : sound('effort', g.effort * (0.7 + 0.3 * w), who)
    case 'pain':
      return sound(hero ? 'pain' : 'pain-crowd', g.pain * (0.6 + 0.4 * w), who)
    case 'cry':
      return sound('cry', g.cry, who)
    case 'breath':
      return null
  }
}

/** How loud and how bright the battle bed is for a fight of this size round the listener. */
export function bedLevel(bed: BattleBed): { gain: number; lowpass: number } {
  const b = VOICE.bed
  const n = Math.max(0, bed.near) + Math.max(0, bed.far) * b.farShare
  const k = Math.min(1, n / b.full)
  const nearShare = n > 0 ? Math.max(0, bed.near) / n : 0
  return { gain: b.gain * Math.sqrt(k), lowpass: b.lpFar + (b.lpNear - b.lpFar) * nearShare }
}
