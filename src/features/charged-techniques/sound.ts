// Four short tones that climb while a move charges, one voice an element. They lie over the hum the game already holds under
// a charge (warrior-audio) and go through the game's own mixer: its Effects slider, its mute, its limiter.
import { Clip, RATE } from '../../audio/dsp.ts'
import { CHARGE_ELEMENTS, type ChargeElement } from '../../game/hold-charge.ts'
import { STEPS, rateOf, stepsAt } from './rules.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'effects'): AudioNode | null
}

const GAIN = 0.09
const SECONDS = 0.34

const VOICES: Readonly<Record<ChargeElement, (c: Clip) => Clip>> = {
  stone: (c) => c.strike({ gain: 0.7, modes: [[196, 0.24, 1], [392, 0.14, 0.7], [811, 0.07, 0.4]] }).noise({ dur: 0.03, gain: 0.3, filter: 'band', from: 900, q: 0.8, attack: 0.05, fall: 3 }),
  flame: (c) => c.tone({ dur: 0.26, gain: 0.5, from: 330, to: 350, attack: 0.08, fall: 2 }).noise({ dur: 0.24, gain: 0.45, filter: 'band', from: 900, to: 2300, q: 0.8, attack: 0.3, fall: 2 }),
  tide: (c) => c.tone({ dur: 0.2, gain: 0.7, from: 420, to: 640, attack: 0.05, fall: 2.4 }).tone({ at: 0.05, dur: 0.18, gain: 0.3, from: 840, to: 1230, attack: 0.06, fall: 2.6 }),
  gale: (c) => c.noise({ dur: 0.3, gain: 0.8, filter: 'band', from: 780, to: 1050, q: 9, attack: 0.25, fall: 2 }).tone({ dur: 0.26, gain: 0.2, from: 523, to: 530, attack: 0.2, fall: 2 }),
}
export const bakeTone = (el: ChargeElement): Float32Array => VOICES[el](new Clip(SECONDS, 4201 + CHARGE_ELEMENTS.indexOf(el) * 97)).finish(0.5, 0.9)

export class RisingTone {
  /** tones asked for in this charge, and the pitch of the last one (for checks) */
  steps = 0
  rate = 0
  private readonly buffers: AudioBuffer[] = []
  private readonly bus: Bus | null

  constructor(bus: Bus | null) {
    this.bus = bus
  }

  /** Once a frame. */
  update(on: boolean, el: ChargeElement, level: number): void {
    if (this.buffers.length < CHARGE_ELEMENTS.length) this.prepare()
    const n = stepsAt(on, level)
    // (several at once after a slow frame are one: the highest)
    if (n > this.steps) this.play(el, (this.rate = rateOf(STEPS[n - 1].semi)), n / STEPS.length)
    this.steps = n
  }

  /** One of the four a frame, once there is sound to make them for. */
  private prepare(): void {
    const ctx = this.bus?.getContext()
    if (!ctx) return
    const data = bakeTone(CHARGE_ELEMENTS[this.buffers.length])
    const b = ctx.createBuffer(1, data.length, RATE)
    b.getChannelData(0).set(data)
    this.buffers.push(b)
  }

  private play(el: ChargeElement, rate: number, k: number): void {
    const { bus } = this
    const ctx = bus?.getContext()
    const buffer = this.buffers[CHARGE_ELEMENTS.indexOf(el)]
    if (!bus || !ctx || ctx.state !== 'running' || bus.muted || !buffer) return
    const into = bus.output('effects')
    if (!into) return
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    const amp = ctx.createGain()
    amp.gain.value = GAIN * (0.5 + 0.5 * k)
    src.connect(amp)
    amp.connect(into)
    src.onended = () => amp.disconnect()
    src.start()
  }
}
