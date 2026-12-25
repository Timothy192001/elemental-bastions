// The champion's horn: one call a faction, made while it sounds (Web Audio, no file, no borrowed tune). The game's mixer
// cannot be reached from a feature, so it has a context of its own, made at the player's first tap in a raid, and obeys
// the game's Master and Effects sliders, their switches and mute.
import { audioContextClass, unlockOnGesture, type GesturePage } from '../../audio/unlock.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'

export interface Note {
  /** s from the start, and s it is blown */
  at: number
  dur: number
  hz: number
  /** it slides up or down to this (Hz) */
  to?: number
  gain?: number
}

export interface HornCall {
  notes: readonly Note[]
  /** how open the horn is: its filter in multiples of the note */
  open: number
  /** share of an octave below, and of breath */
  low: number
  breath: number
}

/** Seconds a note takes to die away, and the longest a call may be: it ends with the banner. */
const FADE = 0.2
export const LONGEST = 2.5
/** Loudness before the player's sliders: over the drums, under nothing that hurts. */
export const TRIM = 0.42

const HORNS: Readonly<Record<FactionId, HornCall>> = {
  // a long blast, a breath, and up a fourth: something heavy has got to its feet
  stone: { open: 6, low: 0.55, breath: 0.05, notes: [
    { at: 0, dur: 0.8, hz: 110 }, { at: 0.92, dur: 0.16, hz: 110 }, { at: 1.14, dur: 1.1, hz: 146.8 }, { at: 1.14, dur: 1.1, hz: 110, gain: 0.7 },
  ] },
  // two barks and a climb that does not come down again
  flame: { open: 10, low: 0.3, breath: 0.04, notes: [
    { at: 0, dur: 0.13, hz: 164.8 }, { at: 0.2, dur: 0.13, hz: 164.8 }, { at: 0.4, dur: 0.5, hz: 246.9 }, { at: 0.98, dur: 1.25, hz: 261.6, to: 329.6 }, { at: 0.98, dur: 1.25, hz: 164.8, gain: 0.7 },
  ] },
  // a shell blown far off: two slow swells that slide
  tide: { open: 4.5, low: 0.4, breath: 0.12, notes: [
    { at: 0, dur: 1.05, hz: 146.8, to: 220 }, { at: 1.12, dur: 1.15, hz: 174.6, to: 293.7 }, { at: 1.12, dur: 1.15, hz: 146.8, gain: 0.6 },
  ] },
  // high horns in pairs, a fifth apart, more wind than metal
  gale: { open: 7, low: 0.12, breath: 0.2, notes: [
    { at: 0, dur: 0.36, hz: 220 }, { at: 0, dur: 0.36, hz: 329.6, gain: 0.6 }, { at: 0.48, dur: 0.36, hz: 293.7 }, { at: 0.48, dur: 0.36, hz: 440, gain: 0.5 },
    { at: 0.98, dur: 1.25, hz: 329.6 }, { at: 0.98, dur: 1.25, hz: 493.9, gain: 0.45 },
  ] },
}
export const hornOf = (faction: FactionId): HornCall => HORNS[faction]
export const lengthOf = (c: HornCall): number => Math.max(...c.notes.map((n) => n.at + n.dur)) + FADE

const SILENT = 0.0001

/** Blows it into `out` from `t` on; the last node to end is returned (its `onended` is the end of the call). */
export function blow(ctx: BaseAudioContext, out: AudioNode, call: HornCall, t: number): AudioScheduledSourceNode {
  // one short echo off the walls
  const bus = ctx.createGain()
  const echo = ctx.createDelay(0.5)
  const back = ctx.createGain()
  echo.delayTime.value = 0.17
  back.gain.value = 0.22
  bus.connect(out)
  bus.connect(echo).connect(back).connect(out)
  const air = call.breath > 0 ? breathOf(ctx) : null
  for (const n of call.notes) {
    const from = t + n.at
    const end = from + n.dur + FADE
    const amp = ctx.createGain()
    const peak = (n.gain ?? 1) * 0.34
    const rise = Math.min(0.07, n.dur * 0.4)
    amp.gain.setValueAtTime(SILENT, from)
    amp.gain.linearRampToValueAtTime(peak, from + rise)
    amp.gain.linearRampToValueAtTime(peak * 0.8, from + n.dur)
    amp.gain.exponentialRampToValueAtTime(SILENT, end)
    amp.connect(bus)
    // brass opens as it is blown harder: the filter follows the breath
    const horn = ctx.createBiquadFilter()
    horn.type = 'lowpass'
    horn.Q.value = 1.2
    const top = Math.max(n.hz, n.to ?? 0) * call.open
    horn.frequency.setValueAtTime(n.hz * 1.5, from)
    horn.frequency.exponentialRampToValueAtTime(top, from + rise * 2)
    horn.frequency.exponentialRampToValueAtTime(top * 0.55, end)
    horn.connect(amp)
    const pipe = (type: OscillatorType, k: number, cents: number, gain: number): void => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = type
      o.detune.value = cents
      // (a lip finds its note from just below)
      o.frequency.setValueAtTime(n.hz * k * 0.94, from)
      o.frequency.exponentialRampToValueAtTime(n.hz * k, from + 0.06)
      if (n.to) {
        o.frequency.setValueAtTime(n.hz * k, from + n.dur * 0.35)
        o.frequency.exponentialRampToValueAtTime(n.to * k, from + n.dur * 0.75)
      }
      g.gain.value = gain
      o.connect(g).connect(horn)
      o.start(from)
      o.stop(end)
    }
    pipe('sawtooth', 1, -6, 0.5)
    pipe('sawtooth', 1, 7, 0.5)
    pipe('square', 0.5, 0, call.low)
    if (!air) continue
    const src = ctx.createBufferSource()
    const g = ctx.createGain()
    src.buffer = air
    src.loop = true
    g.gain.value = call.breath
    src.connect(g).connect(horn)
    src.start(from)
    src.stop(end)
  }
  const last = ctx.createOscillator()
  last.start(t)
  last.stop(t + lengthOf(call) + 0.2)
  last.onended = () => bus.disconnect()
  return last
}

function breathOf(ctx: BaseAudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.7), ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return buf
}

/** The one horn of a raid. */
export class Horn {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private level = -1
  private gone = false
  private readonly deaf: () => void
  /** calls blown (for checks) */
  blown = 0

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

  /** False when it stays silent: no tap yet, or the player wants none. Never late. */
  sound(faction: FactionId): boolean {
    const { ctx, out } = this
    if (!ctx || !out || ctx.state !== 'running' || this.level <= 0) return false
    blow(ctx, out, hornOf(faction), ctx.currentTime + 0.02)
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
