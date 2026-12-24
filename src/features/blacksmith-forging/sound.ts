// The forge's few sounds, made on the spot: a blow is a handful of ringing partials, the quench and the bellows are noise.
// Under the game's mute button and its Effects slider.
import { audioContextClass, unlockOnGesture } from '../../audio/unlock.ts'
import { makeRng } from '../../bases/core/index.ts'
import { groupLevel } from '../../game/mix.ts'
import { getSettings } from '../../game/settings.ts'
import type { Mark } from './rules.ts'

function muted(): boolean {
  try {
    return localStorage.getItem('eb_muted') === '1'
  } catch {
    return false
  }
}

/** An anvil's partials: pitch against the lowest, loudness, seconds. */
const RING = [[1, 0.5, 0.5], [2.76, 0.32, 0.36], [5.4, 0.2, 0.22], [8.93, 0.1, 0.12]] as const
const PITCH: Readonly<Record<Mark, number>> = { perfect: 620, good: 540, rough: 410, miss: 210 }

export class ForgeSound {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private noise: AudioBuffer | null = null
  private off: (() => void) | null = null

  /** Call inside a tap or a key press. */
  start(): void {
    if (this.off) return
    const level = groupLevel(getSettings(), 'effects', muted())
    const Make = audioContextClass()
    if (level <= 0 || !Make) return
    try {
      this.ctx ??= new Make()
    } catch {
      return // (no sound on this device: the forge works without)
    }
    const { ctx } = this
    this.out ??= ctx.createGain()
    this.out.gain.value = level * 0.5
    this.out.connect(ctx.destination)
    this.off = unlockOnGesture(window, () => ctx, () => ctx)
    void ctx.resume().catch(() => undefined)
  }

  stop(): void {
    this.off?.()
    this.off = null
    void this.ctx?.suspend().catch(() => undefined)
  }

  dispose(): void {
    this.stop()
    void this.ctx?.close().catch(() => undefined)
    this.ctx = this.out = this.noise = null
  }

  blow(m: Mark): void {
    for (const [k, gain, time] of RING) this.tone(PITCH[m] * k, gain * (m === 'miss' ? 0.5 : 1), m === 'miss' ? time * 0.3 : time)
    this.hiss(2600, 0.25, 0.05)
  }

  /** Out of the coals. */
  draw(m: Mark): void {
    this.hiss(m === 'miss' ? 380 : 700, 0.5, 0.45)
  }

  quench(m: Mark): void {
    this.hiss(m === 'miss' ? 1500 : 3800, 0.6, 0.9)
  }

  done(well: boolean): void {
    for (const [i, hz] of (well ? [392, 523, 784] : [262, 220]).entries()) this.tone(hz, 0.3, 0.5, i * 0.12)
  }

  private get live(): boolean {
    return !!this.off && this.ctx?.state === 'running'
  }

  private envelope(gain: number, time: number, wait = 0): GainNode {
    const g = this.ctx!.createGain()
    const at = this.ctx!.currentTime + wait
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(gain, at + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, at + time)
    g.connect(this.out!)
    return g
  }

  private tone(hz: number, gain: number, time: number, wait = 0): void {
    if (!this.live) return
    const o = this.ctx!.createOscillator()
    o.frequency.value = hz
    o.connect(this.envelope(gain, time, wait))
    o.start(this.ctx!.currentTime + wait)
    o.stop(this.ctx!.currentTime + wait + time + 0.02)
  }

  private hiss(hz: number, gain: number, time: number): void {
    if (!this.live) return
    const ctx = this.ctx!
    if (!this.noise) {
      const rng = makeRng(7)
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const d = this.noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1
    }
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = hz
    f.Q.value = 0.8
    src.connect(f).connect(this.envelope(gain, time))
    src.start()
    src.stop(ctx.currentTime + time + 0.02)
  }
}
