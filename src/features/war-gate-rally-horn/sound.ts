// The War Horn: a short lift, then one long chord, each faction's own, made as it sounds (Web Audio; no file, no borrowed
// tune). A feature cannot reach the game's mixer, so it has a context of its own, made at the first call (always a press)
// and asleep between two; it obeys the Master and Effects sliders and mute.
import { audioContextClass, wake } from '../../audio/unlock.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'

/** [s, s it is held, half tones over the lowest note, how loud 0-1] */
export type Note = readonly [number, number, number, number]
export interface Call {
  /** the lowest note (Hz), how far the bell opens (times the note), and how far a voice is out of tune with its twin (cents) */
  low: number
  bright: number
  beat: number
  notes: readonly Note[]
}

export const CALLS: Readonly<Record<FactionId, Call>> = {
  // two octaves and their fifth, low and level
  stone: { low: 73.4, bright: 5, beat: 5, notes: [[0, 0.42, 0, 0.8], [0.5, 1.9, 0, 1], [0.5, 1.9, 7, 0.8], [0.56, 1.8, 12, 0.7], [0.62, 1.7, 19, 0.35]] },
  // a minor chord that comes in one voice after the other
  tide: { low: 98, bright: 4, beat: 11, notes: [[0, 0.4, 7, 0.7], [0.45, 2, 0, 1], [0.62, 1.8, 7, 0.75], [0.79, 1.6, 15, 0.6], [0.96, 1.4, 22, 0.35]] },
  // a quick double call, then a bright major chord
  flame: { low: 110, bright: 8, beat: 8, notes: [[0, 0.14, 7, 0.8], [0.2, 0.14, 7, 0.9], [0.42, 1.7, 0, 1], [0.42, 1.7, 7, 0.8], [0.45, 1.65, 12, 0.7], [0.48, 1.6, 16, 0.6]] },
  // open fourths, high and thin
  gale: { low: 130.8, bright: 6, beat: 14, notes: [[0, 0.35, 5, 0.6], [0.35, 1.9, 0, 0.9], [0.4, 1.85, 5, 0.75], [0.48, 1.75, 10, 0.65], [0.56, 1.65, 17, 0.45]] },
}
export const FADE = 0.45
export const TRIM = 0.2
const SILENT = 0.0001
export const lengthOf = (c: Call): number => Math.max(...c.notes.map(([at, held]) => at + held + FADE))

function voice(ctx: BaseAudioContext, out: AudioNode, c: Call, t: number, [at, held, up, loud]: Note): void {
  const from = t + at
  const end = from + held + FADE
  const hz = c.low * 2 ** (up / 12)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(SILENT, from)
  amp.gain.linearRampToValueAtTime(loud * 0.3, from + 0.09)
  amp.gain.linearRampToValueAtTime(loud * 0.24, from + held)
  amp.gain.exponentialRampToValueAtTime(SILENT, end)
  // the bell opens as it is blown harder: that is what makes it brass
  const bell = ctx.createBiquadFilter()
  bell.type = 'lowpass'
  bell.frequency.setValueAtTime(hz * 1.3, from)
  bell.frequency.exponentialRampToValueAtTime(hz * c.bright, from + 0.2)
  bell.frequency.exponentialRampToValueAtTime(hz * c.bright * 0.45, end)
  bell.connect(amp).connect(out)
  for (const cents of [-c.beat / 2, c.beat / 2]) {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.detune.value = cents
    o.frequency.setValueAtTime(hz * 0.94, from)
    o.frequency.exponentialRampToValueAtTime(hz, from + 0.09)
    o.connect(bell)
    o.start(from)
    o.stop(end)
  }
}

/** Writes one call into any context, from `t` on. */
export function write(ctx: BaseAudioContext, out: AudioNode, faction: FactionId, t: number): void {
  for (const n of CALLS[faction].notes) voice(ctx, out, CALLS[faction], t, n)
}

export class WarHorn {
  /** calls sounded (for checks) */
  sounded = 0
  private ctx: AudioContext | null = null
  private last = 0

  /** Inside a press. False when it stays silent. */
  sound(faction: FactionId, volumes: MixVolumes, muted: boolean): boolean {
    const level = groupLevel(volumes, 'effects', muted)
    const Ctx = audioContextClass()
    if (level <= 0 || !Ctx) return false
    const ctx = (this.ctx ??= new Ctx())
    wake(ctx)
    const bus = ctx.createGain()
    bus.gain.value = level * TRIM
    bus.connect(ctx.destination)
    // (until it is awake its clock stands still, and so do the notes)
    const t = ctx.currentTime + 0.04
    write(ctx, bus, faction, t)
    const end = ctx.createOscillator()
    const mine = ++this.last
    end.onended = () => {
      bus.disconnect()
      if (mine === this.last && ctx.state === 'running') void ctx.suspend().catch(() => undefined)
    }
    end.start(t)
    end.stop(t + lengthOf(CALLS[faction]) + 0.1)
    this.sounded++
    return true
  }

  dispose(): void {
    const { ctx } = this
    this.ctx = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined)
  }
}
