// The rally horn: two calls, made while they sound (Web Audio, no file). A feature cannot reach the game's mixer, so it has
// a context of its own, made at a tap, and obeys the game's Master and Effects sliders and mute.
import { audioContextClass, unlockOnGesture, type GesturePage } from '../../audio/unlock.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'
import type { Stance } from './rules.ts'

/** [s from the start, s it is blown, half tones over the city's own note] */
type Note = readonly [number, number, number]
/** Out: three quick steps up. In: a long one that comes down to rest. */
export const CALLS: Readonly<Record<Stance, readonly Note[]>> = {
  charge: [[0, 0.16, 0], [0.2, 0.16, 5], [0.4, 0.85, 7]],
  hold: [[0, 0.55, 7], [0.6, 0.8, 0]],
}
/** Each city's horn: its lowest note (Hz), and how bright it is. */
const PIPES: Readonly<Record<FactionId, readonly [number, number]>> = { stone: [98, 5], flame: [147, 9], tide: [131, 4], gale: [196, 6.5] }
const TRIM = 0.3
const FADE = 0.22

export class RallyHorn {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private level = 0
  private readonly deaf: () => void

  constructor(page: GesturePage) {
    this.deaf = unlockOnGesture(page, () => this.open(), () => this.ctx)
  }

  private open(): AudioContext | null {
    const Ctx = audioContextClass()
    if (this.ctx || !Ctx) return this.ctx
    this.ctx = new Ctx()
    this.out = this.ctx.createGain()
    this.out.connect(this.ctx.destination)
    return this.ctx
  }

  /** False when it stays silent: no tap yet, or the player wants none. */
  sound(faction: FactionId, stance: Stance, volumes: MixVolumes, muted: boolean): boolean {
    const { ctx, out } = this
    this.level = groupLevel(volumes, 'effects', muted)
    if (!ctx || !out || ctx.state !== 'running' || this.level <= 0) return false
    out.gain.value = this.level * TRIM
    const [low, open] = PIPES[faction]
    const now = ctx.currentTime + 0.02
    for (const [at, dur, up] of CALLS[stance]) {
      const hz = low * 2 ** (up / 12)
      const from = now + at
      const end = from + dur + FADE
      const amp = ctx.createGain()
      amp.gain.setValueAtTime(0.0001, from)
      amp.gain.linearRampToValueAtTime(0.5, from + 0.05)
      amp.gain.linearRampToValueAtTime(0.38, from + dur)
      amp.gain.exponentialRampToValueAtTime(0.0001, end)
      const bell = ctx.createBiquadFilter()
      bell.type = 'lowpass'
      bell.frequency.setValueAtTime(hz * 1.5, from)
      bell.frequency.exponentialRampToValueAtTime(hz * open, from + 0.12)
      bell.frequency.exponentialRampToValueAtTime(hz * open * 0.5, end)
      bell.connect(amp).connect(out)
      for (const [type, k, cents, gain] of [['sawtooth', 1, -6, 0.5], ['sawtooth', 1, 7, 0.5], ['square', 0.5, 0, 0.3]] as const) {
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = type
        o.detune.value = cents
        // (a lip finds its note from just below)
        o.frequency.setValueAtTime(hz * k * 0.94, from)
        o.frequency.exponentialRampToValueAtTime(hz * k, from + 0.06)
        g.gain.value = gain
        o.connect(g).connect(bell)
        o.start(from)
        o.stop(end)
        o.onended = () => g.disconnect()
      }
    }
    return true
  }

  dispose(): void {
    this.deaf()
    const { ctx } = this
    this.ctx = this.out = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined)
  }
}
