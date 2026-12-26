// Plays cues.ts through the game's own mixer: its Effects slider, its mute, its limiter. One source and one gain a sound
// (a panner where the place is known), and never more than rules.ts `CAP` lets through.
import { RATE } from '../../audio/dsp.ts'
import { RECIPES, TAKES, bakeCue } from './cues.ts'
import { CUES, VoiceCap, type CueId } from './rules.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'effects'): AudioNode | null
}

/** loudness of a sound of level 1 at gain 1, before the mixer */
const GAIN = 0.16

export class HitSound {
  readonly cap = new VoiceCap()
  private readonly bus: Bus
  private readonly takes: AudioBuffer[] = []
  private turn = 0

  constructor(bus: Bus) {
    this.bus = bus
  }

  get ready(): boolean {
    return this.takes.length === CUES.length * TAKES
  }

  /** Makes one sound more, if there is one to make and sound to make it for: once a frame, before the first blow. */
  prepare(): void {
    if (this.ready) return
    const ctx = this.bus.getContext()
    if (!ctx) return
    const n = this.takes.length
    const data = bakeCue(CUES[Math.floor(n / TAKES)], n % TAKES)
    const buf = ctx.createBuffer(1, data.length, RATE)
    buf.getChannelData(0).set(data)
    this.takes.push(buf)
  }

  /** True when it plays. A clock that stands still gets nothing: all of it would come out at once when it runs again. */
  play(cue: CueId, gain = 1, pan = 0): boolean {
    const { bus } = this
    const ctx = bus.getContext()
    if (!ctx || ctx.state !== 'running' || bus.muted || !(gain > 0.02)) return false
    const buf = this.takes[CUES.indexOf(cue) * TAKES + (this.turn % TAKES)]
    const into = bus.output('effects')
    if (!buf || !into) return false
    const now = ctx.currentTime
    const room = this.cap.ask(cue, buf.duration, now)
    if (room <= 0) return false
    this.turn++
    ring(ctx, into, buf, GAIN * RECIPES[cue].level * Math.min(1, gain) * room, now, pan)
    return true
  }
}

/** One source and one gain, gone again when it has ended. */
export function ring(ctx: AudioContext, into: AudioNode, buf: AudioBuffer, gain: number, at: number, pan = 0): void {
  const src = ctx.createBufferSource()
  src.buffer = buf
  const amp = ctx.createGain()
  amp.gain.value = gain
  src.connect(amp)
  let last: AudioNode = amp
  // (Safari before 14.1 has no StereoPanner: then it plays in the middle)
  if (Math.abs(pan) > 0.05 && typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner()
    p.pan.value = Math.max(-0.7, Math.min(0.7, pan))
    amp.connect(p)
    last = p
  }
  last.connect(into)
  src.onended = () => last.disconnect()
  src.start(at)
}
