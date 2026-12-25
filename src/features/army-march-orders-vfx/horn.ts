// The army's answer to an order, made while it sounds (Web Audio; no file, no borrowed tune): drums at once, and the squads'
// horns from both sides after the captain's call (war-gate-army-orders blows that one). A feature cannot reach the game's
// mixer, so it has a context of its own, made at a tap, and obeys the Master and Effects sliders and mute.
import { audioContextClass, unlockOnGesture, type GesturePage } from '../../audio/unlock.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'
import type { Call } from './rules.ts'

/** [s, how hard 0-1] */
type Beat = readonly [number, number]
/** [s, s it is blown, half tones over the city's own note, -1 left to 1 right] */
type Note = readonly [number, number, number, number]
export interface Answer {
  drums: readonly Beat[]
  /** shields struck together */
  shields: readonly Beat[]
  horns: readonly Note[]
}

export const ANSWERS: Readonly<Record<Call | 'formed', Answer>> = {
  // a gallop that draws together, and horns that climb
  charge: {
    drums: [[0, 0.9], [0.28, 0.5], [0.42, 0.6], [0.7, 0.9], [0.94, 0.55], [1.06, 0.65], [1.28, 0.95], [1.46, 0.7], [1.58, 1]],
    shields: [],
    horns: [[1.56, 0.2, 7, -0.6], [1.8, 0.95, 12, -0.6], [1.68, 0.18, 0, 0.6], [1.9, 0.85, 7, 0.6]],
  },
  // three strokes, shields set down on the last, and one long open fifth
  hold: {
    drums: [[0, 0.85], [0.75, 0.85], [1.5, 1]],
    shields: [[1.5, 1], [1.56, 0.7]],
    horns: [[1.72, 1.2, 0, -0.6], [1.8, 1.12, 7, 0.6]],
  },
  formed: { drums: [[0, 0.7], [0.16, 0.9]], shields: [[0.16, 0.5]], horns: [] },
}
/** Each city's lowest note (Hz), and how bright its horns are. */
const PIPES: Readonly<Record<FactionId, readonly [number, number]>> = { stone: [98, 4], flame: [147, 7], tide: [131, 3.5], gale: [196, 5.5] }
const FADE = 0.25
const SILENT = 0.0001
export const TRIM = 0.26
export const lengthOf = (a: Answer): number => Math.max(...a.drums.map(([t]) => t + 0.5), ...a.horns.map(([t, d]) => t + d + FADE))

function drum(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, t: number, hard: number, shield: boolean): void {
  const amp = ctx.createGain()
  const end = t + (shield ? 0.14 : 0.42)
  amp.gain.setValueAtTime(hard * (shield ? 0.35 : 0.9), t)
  amp.gain.exponentialRampToValueAtTime(SILENT, end)
  amp.connect(out)
  const skin = ctx.createBufferSource()
  const tone = ctx.createBiquadFilter()
  const slap = ctx.createGain()
  skin.buffer = noise
  tone.type = 'bandpass'
  tone.frequency.value = shield ? 1900 : 320
  tone.Q.value = shield ? 2.5 : 0.8
  slap.gain.value = shield ? 2 : 0.5
  skin.connect(tone).connect(slap).connect(amp)
  skin.start(t)
  skin.stop(end)
  if (shield) return
  const body = ctx.createOscillator()
  body.frequency.setValueAtTime(125, t)
  body.frequency.exponentialRampToValueAtTime(52, t + 0.12)
  body.connect(amp)
  body.start(t)
  body.stop(end)
}

function horn(ctx: BaseAudioContext, out: AudioNode, [low, open]: readonly [number, number], t: number, [at, dur, up, side]: Note): void {
  const from = t + at
  const end = from + dur + FADE
  const hz = low * 2 ** (up / 12)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(SILENT, from)
  amp.gain.linearRampToValueAtTime(0.34, from + 0.07)
  amp.gain.linearRampToValueAtTime(0.26, from + dur)
  amp.gain.exponentialRampToValueAtTime(SILENT, end)
  const bell = ctx.createBiquadFilter()
  bell.type = 'lowpass'
  bell.frequency.setValueAtTime(hz * 1.4, from)
  bell.frequency.exponentialRampToValueAtTime(hz * open, from + 0.15)
  bell.frequency.exponentialRampToValueAtTime(hz * open * 0.5, end)
  // (older iPhones have no panner: then it is in the middle)
  const pan = ctx.createStereoPanner?.()
  if (pan) {
    pan.pan.value = side
    bell.connect(amp).connect(pan).connect(out)
  } else bell.connect(amp).connect(out)
  for (const cents of [-7, 6]) {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.detune.value = cents
    o.frequency.setValueAtTime(hz * 0.95, from)
    o.frequency.exponentialRampToValueAtTime(hz, from + 0.07)
    o.connect(bell)
    o.start(from)
    o.stop(end)
  }
}

export class AnswerHorn {
  /** answers sounded (for checks) */
  sounded = 0
  private ctx: AudioContext | null = null
  private noise: AudioBuffer | null = null
  private now: GainNode | null = null
  private readonly deaf: () => void

  constructor(page: GesturePage) {
    this.deaf = unlockOnGesture(page, () => this.open(), () => this.ctx)
  }

  private open(): AudioContext | null {
    const Ctx = audioContextClass()
    if (this.ctx || !Ctx) return this.ctx
    const ctx = (this.ctx = new Ctx())
    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.45), ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return ctx
  }

  /** False when it stays silent: no tap yet, or the player wants none. A new order cuts the last one's answer short. */
  sound(faction: FactionId, what: Call | 'formed', volumes: MixVolumes, muted: boolean): boolean {
    const { ctx, noise } = this
    if (what !== 'formed') this.hush()
    const level = groupLevel(volumes, 'effects', muted)
    if (!ctx || !noise || ctx.state !== 'running' || level <= 0) return false
    const a = ANSWERS[what]
    const bus = ctx.createGain()
    bus.gain.value = level * TRIM
    bus.connect(ctx.destination)
    const t = ctx.currentTime + 0.02
    for (const [at, hard] of a.drums) drum(ctx, bus, noise, t + at, hard, false)
    for (const [at, hard] of a.shields) drum(ctx, bus, noise, t + at, hard, true)
    for (const n of a.horns) horn(ctx, bus, PIPES[faction], t, n)
    const last = ctx.createOscillator()
    last.onended = () => {
      bus.disconnect()
      if (this.now === bus) this.now = null
    }
    last.start(t)
    last.stop(t + lengthOf(a) + 0.1)
    if (what !== 'formed') this.now = bus
    this.sounded++
    return true
  }

  hush(): void {
    if (this.ctx && this.now) this.now.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04)
    this.now = null
  }

  dispose(): void {
    this.deaf()
    const { ctx } = this
    this.ctx = this.now = this.noise = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined)
  }
}
