// The raiders' war horns: one call a formation, made while it sounds (Web Audio; no file, no borrowed tune). The game's mixer
// cannot be reached from a feature, so it has a context of its own, made at the player's first tap in a raid and closed
// with it, and obeys the Master and Effects sliders, their switches and mute.
import { audioContextClass, unlockOnGesture, type GesturePage } from '../../audio/unlock.ts'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'
import type { FormationId } from './formations.ts'

/** Seconds from the start, seconds blown, Hz, and Hz it slides to. */
export type Note = readonly [at: number, dur: number, hz: number, to?: number]
export type CallId = FormationId | 'far' | 'squad' | 'rest'

export interface Call {
  notes: readonly Note[]
  /** 0-1: a horn far off is quieter and darker */
  loud: number
  open: number
}

export const CALLS: Readonly<Record<CallId, Call>> = {
  // quick and high: light feet
  skirmishers: { loud: 0.8, open: 7, notes: [[0, 0.14, 196], [0.2, 0.14, 196], [0.4, 0.6, 261.6]] },
  // two level blasts that do not give way
  'shield-wall': { loud: 0.9, open: 5, notes: [[0, 0.65, 130.8], [0, 0.65, 196], [0.8, 0.95, 130.8], [0.8, 0.95, 196]] },
  // deep, and it heaves
  'siege-push': { loud: 1, open: 4.5, notes: [[0, 0.75, 87.3, 98], [0.9, 1.15, 87.3, 130.8], [0.9, 1.15, 130.8]] },
  // everything at once, climbing
  'champion-assault': { loud: 1, open: 7, notes: [[0, 0.3, 146.8], [0.38, 0.3, 174.6], [0.76, 1.2, 220], [0.76, 1.2, 146.8], [0.76, 1.2, 110]] },
  far: { loud: 0.4, open: 2.6, notes: [[0, 1.3, 130.8, 146.8]] },
  squad: { loud: 0.55, open: 5, notes: [[0, 0.5, 146.8, 164.8]] },
  // they are called back
  rest: { loud: 0.45, open: 3, notes: [[0, 0.5, 174.6], [0.6, 1.1, 146.8, 130.8]] },
}

const FADE = 0.22
const SILENT = 0.0001
/** Loudness before the player's sliders. */
export const TRIM = 0.36
export const lengthOf = (c: Call): number => Math.max(...c.notes.map(([at, dur]) => at + dur)) + FADE

/** Blows it into `out` from `t` on. */
export function blow(ctx: BaseAudioContext, out: AudioNode, call: Call, t: number): void {
  const bus = ctx.createGain()
  const echo = ctx.createDelay(0.5)
  const back = ctx.createGain()
  bus.gain.value = call.loud
  echo.delayTime.value = 0.21
  back.gain.value = 0.25
  bus.connect(out)
  bus.connect(echo).connect(back).connect(out)
  for (const [at, dur, hz, to] of call.notes) {
    const from = t + at
    const end = from + dur + FADE
    const amp = ctx.createGain()
    const rise = Math.min(0.08, dur * 0.4)
    amp.gain.setValueAtTime(SILENT, from)
    amp.gain.linearRampToValueAtTime(0.3, from + rise)
    amp.gain.linearRampToValueAtTime(0.24, from + dur)
    amp.gain.exponentialRampToValueAtTime(SILENT, end)
    // it opens as it is blown harder
    const bell = ctx.createBiquadFilter()
    bell.type = 'lowpass'
    bell.frequency.setValueAtTime(hz * 1.4, from)
    bell.frequency.exponentialRampToValueAtTime(hz * call.open, from + rise * 2)
    bell.frequency.exponentialRampToValueAtTime(hz * call.open * 0.5, end)
    bell.connect(amp).connect(bus)
    for (const [type, cents, k, gain] of [['sawtooth', -6, 1, 0.5], ['sawtooth', 6, 1, 0.5], ['triangle', 0, 0.5, 0.45]] as const) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = type
      o.detune.value = cents
      o.frequency.setValueAtTime(hz * k * 0.95, from)
      o.frequency.exponentialRampToValueAtTime(hz * k, from + 0.07)
      if (to) {
        o.frequency.setValueAtTime(hz * k, from + dur * 0.4)
        o.frequency.exponentialRampToValueAtTime(to * k, from + dur * 0.8)
      }
      g.gain.value = gain
      o.connect(g).connect(bell)
      o.start(from)
      o.stop(end)
    }
  }
  const last = ctx.createOscillator()
  last.onended = () => {
    bus.disconnect()
    back.disconnect()
  }
  last.start(t)
  last.stop(t + lengthOf(call) + 0.3)
}

export class WarHorn {
  /** calls blown (for checks) */
  blown = 0
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private level = -1
  private gone = false
  private until = 0
  private readonly deaf: () => void

  constructor(page: GesturePage) {
    this.deaf = unlockOnGesture(page, () => this.open(), () => this.ctx)
  }

  /** Inside a gesture. */
  private open(): AudioContext | null {
    if (this.ctx || this.gone) return this.ctx
    const Ctx = audioContextClass()
    if (!Ctx) return null
    const ctx = (this.ctx = new Ctx())
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.ratio.value = 12
    this.out = ctx.createGain()
    this.out.gain.value = Math.max(0, this.level) * TRIM
    this.out.connect(limiter).connect(ctx.destination)
    return ctx
  }

  setLevel(v: MixVolumes, muted: boolean): void {
    const level = groupLevel(v, 'effects', muted)
    if (level === this.level) return
    this.level = level
    if (this.ctx) this.out!.gain.setTargetAtTime(level * TRIM, this.ctx.currentTime, 0.03)
  }

  /** False when it stays silent: no tap yet, the player wants none, or one is still being blown. Never late. */
  sound(id: CallId): boolean {
    const { ctx, out } = this
    if (!ctx || !out || ctx.state !== 'running' || this.level <= 0 || ctx.currentTime < this.until) return false
    blow(ctx, out, CALLS[id], ctx.currentTime + 0.02)
    this.until = ctx.currentTime + lengthOf(CALLS[id])
    this.blown++
    return true
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.deaf()
    const { ctx } = this
    this.ctx = this.out = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined)
  }
}
