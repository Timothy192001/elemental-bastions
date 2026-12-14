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
