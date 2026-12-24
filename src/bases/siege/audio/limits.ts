// How many of a siege's sounds may run at once. Pure. The mixer's limiter stops clipping as such; this keeps a siege
// from leaning on it, and from using up the 24 voices of `src/game/audio.ts` that the hero's own blows need too.
import { COMBAT_SOUNDS } from '../../../audio/combat-sounds.ts'
import { SIEGE_SFX, siegeScale, siegeVoices } from '../../../game/siege-sfx.ts'
import type { Rank, SiegeSound } from './moments.ts'

export const LIMITS = {
  /**
   * Voices a siege may have running when a sound of each rank asks to start. The top one is over the game's 24: the
   * combat pack's sounds are counted here but have voices of their own there, and a falling wall must be heard whole.
   */
  room: [6, 9, 15, 30] as readonly number[],
  /** The first sound of a moment of the highest rank always gets in, even then. */
  sure: 32,
  /** Metres past which a moment is not heard, and how near the ones of the highest rank are brought. */
  far: 65,
  near: 22,
  /** Rough voices and length (s) of the recorded battle events. */
  event: { drums: [1, 10], volley: [5, 0.6], horn: [1, 3], conch: [1, 3], cheer: [1, 2], groan: [1, 2], bell: [3, 2] },
  cry: [1, 1],
} as const

/** Voices a sound takes, and for how long. */
export function costOf(s: SiegeSound): readonly [voices: number, seconds: number] {
  if (s.play === 'event') return LIMITS.event[s.event]
  if (s.play === 'cry') return LIMITS.cry
  if (s.play === 'pack') return [1, COMBAT_SOUNDS[s.id].seconds]
  let long = 0
  for (const l of SIEGE_SFX[s.cue]) long = Math.max(long, (l.delay ?? 0) + (l.spread ?? 0) + l.dur)
  return [siegeVoices(s.cue), long * siegeScale(s.size).dur]
}

/** Keeps count of what is running. Nothing is allocated after it is made. */
export class VoiceRoom {
  private readonly ends = new Float64Array(32)
  private readonly voices = new Uint8Array(32)

  live(now: number): number {
    let n = 0
    for (let i = 0; i < this.ends.length; i++) if (this.ends[i] > now) n += this.voices[i]
    return n
  }

  /** Takes the room if there is any for this rank; `sure` for the first sound of a moment. */
  take(voices: number, seconds: number, rank: Rank, now: number, first = false): boolean {
    if (this.live(now) + voices > (first && rank === 3 ? LIMITS.sure : LIMITS.room[rank])) return false
    for (let i = 0; i < this.ends.length; i++) {
      if (this.ends[i] > now) continue
      this.ends[i] = now + seconds
      this.voices[i] = voices
      return true
    }
    return false
  }

  clear(): void {
    this.ends.fill(0)
  }
}
