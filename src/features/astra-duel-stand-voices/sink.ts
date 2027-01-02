// The game's own sound, as rules.ts `Sink` wants it: `AudioBus.event('cheer' | 'groan', at)`, the positional crowd voices the
// sieges use, through the game's one AudioContext, its Voices slider, its mute and its limiter. Nothing of ours is in the
// signal path: no context, no node, no buffer.
import { AudioBus } from '../../game/audio.ts'
import { groupLevel } from '../../game/mix.ts'
import type { FeatureContext } from '../types.ts'
import type { Sink, Spot, VoiceKind } from './rules.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): { readonly state: string } | null
  getLevels(): Parameters<typeof groupLevel>[0]
  event(kind: VoiceKind, at?: Spot): void
}

/** The bus that answers the `audioDebug` hook: it asks the bus for its mixer, and so says which one it is. Null: none. */
export function findBus(ctx: FeatureContext): Bus | null {
  const proto = AudioBus.prototype
  const had = Object.prototype.hasOwnProperty.call(proto, 'getMixer')
  const own = proto.getMixer
  let bus: AudioBus | null = null
  const mine = function (this: AudioBus) {
    bus = this
    return own.call(this)
  }
  proto.getMixer = mine
  try {
    ctx.hook('audioDebug')
  } catch {
    // (no such hook: then there is nothing to hear)
  } finally {
    // (put back only what was ours: somebody may have stood in front of it since)
    if (proto.getMixer === mine) {
      if (had) proto.getMixer = own
      else delete (proto as Partial<AudioBus>).getMixer
    }
  }
  return bus
}

/** The bus as a sink. `ready` is false while the clock stands still (before the first tap, a tab in the background): voices
 *  started then would all come out at once when it runs again. Asked only when a voice is wanted, never a frame. */
export class BusSink implements Sink {
  private readonly bus: Bus
  /** voices handed to the bus */
  played = 0

  constructor(bus: Bus) {
    this.bus = bus
  }

  ready(): boolean {
    const { bus } = this
    if (bus.muted || bus.getContext()?.state !== 'running') return false
    // (mute wins over every slider; the Voices slider and the master at nothing: no voice is spent)
    return groupLevel(bus.getLevels(), 'voice', bus.muted) > 0.001
  }

  event(kind: VoiceKind, at: Spot): void {
    this.played++
    this.bus.event(kind, at)
  }
}
