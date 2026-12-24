// What an upgrade sounds like: the building work, then the drums and the horn. Pure: it names sounds the game already
// has and says when; whoever has the game's `AudioBus` plays them.
import type { FactionId } from '../../core/index.ts'
import type { AudioBus } from '../../../game/audio.ts'
import type { Cue } from '../../../game/element-sfx.ts'
import type { SiegeCue } from '../../../game/siege-sfx.ts'
import type { BattleEvent } from '../../../game/voice-lines.ts'
import type { UpgradeKind } from './news.ts'

/** What is used of the game's `AudioBus`. */
export type UpgradeAudio = Pick<AudioBus, 'event' | 'element' | 'siege'>

export type UpgradeSound = { at: number; size?: number } & ({ event: BattleEvent } | { element: Cue } | { siege: SiegeCue })

export type WorkBeat = 'start' | 'swap'

const HORN: Readonly<Record<FactionId, BattleEvent>> = { stone: 'conch', tide: 'conch', flame: 'horn', gale: 'horn' }
const ELEMENT: Readonly<Record<FactionId, readonly [work: Cue, crown: Cue]>> = {
  stone: ['groan', 'quake'],
  tide: ['pull', 'splash'],
  flame: ['flame', 'ignite'],
  gale: ['rustle', 'blade'],
}

/** The sounds of the work, `at` seconds after the beat. */
export function workSounds(faction: FactionId, beat: WorkBeat): UpgradeSound[] {
  return beat === 'start'
    ? [{ at: 0, siege: 'creak' }, { at: 0.25, siege: 'creak', size: 0.7 }]
    : [{ at: 0, element: ELEMENT[faction][0] }, { at: 0.05, siege: 'grind', size: 0.8 }]
}

/** The celebration, `at` seconds after the last stone: more of it the more has been built. */
export function fanfare(faction: FactionId, kind: UpgradeKind): UpgradeSound[] {
  const out: UpgradeSound[] = [
    { at: 0, element: ELEMENT[faction][1], size: kind === 'city' ? 1.3 : 0.9 },
    { at: 0, event: 'drums' },
    { at: 0.3, event: HORN[faction] },
  ]
  if (kind === 'city') out.push({ at: 1.1, event: 'cheer' })
  return out
}

/** Seconds before the drums and the horn come again; an upgrade before that has the element's sound alone. */
export const FANFARE_GAP = 5

export function playSound(audio: UpgradeAudio, s: UpgradeSound): void {
  if ('event' in s) audio.event(s.event)
  else if ('element' in s) audio.element(s.element, s.size ?? 1)
  else audio.siege(s.siege, s.size ?? 1)
}
