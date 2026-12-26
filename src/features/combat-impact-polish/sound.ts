// Plays layers.ts through the game's own mixer: its one AudioContext, its Effects slider, its mute, its limiter. One source
// and one gain a layer, never more of them than rules.ts `CAP` lets through.
import { RATE } from '../../audio/dsp.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { LAYER_IDS, STACKS, TAKES, bakeLayer, layerOf } from './layers.ts'
import { Voices, type StackId } from './rules.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'effects'): AudioNode | null
}

/** a layer of gain 1 before the mixer, and the most that `loud` may ask for (the last blow of a chain peaks at 0.8 there) */
const GAIN = 0.14
const MOST = 2

export class LayerSound {
  readonly voices = new Voices()
  private readonly bus: Bus
  private readonly takes: AudioBuffer[] = []
  private turn = 0

  constructor(bus: Bus) {
    this.bus = bus
  }

  get ready(): boolean {
    return this.takes.length === LAYER_IDS.length * TAKES
  }

  /** Makes one take more, if there is one to make and sound to make it for: once a frame, before the first blow. */
  prepare(): void {
    if (this.ready) return
    const ctx = this.bus.getContext()
    if (!ctx) return
    const n = this.takes.length
    const data = bakeLayer(LAYER_IDS[Math.floor(n / TAKES)], n % TAKES)
    const buf = ctx.createBuffer(1, data.length, RATE)
    buf.getChannelData(0).set(data)
    this.takes.push(buf)
  }

  /** True when any of it plays. A clock that stands still gets nothing: all of it would come out at once when it runs again. */
  play(id: StackId, f: FactionId, loud: number, pan = 0, delay = 0): boolean {
    const { bus, voices } = this
    if (!(loud > 0.03)) return false
    const ctx = bus.getContext()
    if (!ctx || ctx.state !== 'running' || bus.muted || !this.ready) return false
    const into = bus.output('effects')
    if (!into) return false
    const stack = STACKS[id]
    const now = ctx.currentTime
    const room = voices.ask(id, stack.length, now)
    this.turn++
    for (let i = 0; i < room; i++) {
      const l = stack[i]
      const buf = this.takes[LAYER_IDS.indexOf(layerOf(l, f)) * TAKES + (this.turn % TAKES)]
      const at = now + delay + l.at
      voices.hold(now, at + buf.duration)
      // (each blow a touch higher or lower than the last)
      ring(ctx, into, buf, GAIN * l.gain * Math.min(MOST, loud), at, 0.94 + 0.12 * ((this.turn * 0.618034) % 1), pan)
    }
    return room > 0
  }
}

/** One source and one gain (a panner where it is off to a side), gone again when it has ended. */
function ring(ctx: AudioContext, into: AudioNode, buf: AudioBuffer, gain: number, at: number, rate: number, pan: number): void {
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = rate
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
