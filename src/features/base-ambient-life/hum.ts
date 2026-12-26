// The faction's own people, humming at their work somewhere in the yard: two wordless voices under the city's wind. They sing
// into the city's own sound (city-audio), so the Ambience slider, Master, mute and the zones' damping hold for them, and
// no second AudioContext is needed. The nodes are made once; a phrase is a few ramps on the audio thread.
import type { CityAudioEngine } from '../../bases/city-expansion/city-audio/index.ts'
import { makeRng, type Rng } from '../../bases/core/index.ts'
import { HUMS, nextPhrase, type Hum as Song, type Phrase } from './rules.ts'

type Graph = NonNullable<CityAudioEngine['graph']>

/** Two throats a voice, a hair apart (cents). */
const APART = [-5, 4] as const
const VIBRATO = { hz: 4.6, cents: 7 } as const
/** Seconds to come in and to fall silent when the yard is left. */
const HUSH = 0.6

export class Hum {
  /** for checks */
  phrases = 0
  private readonly graph: Graph
  private readonly song: Song
  private readonly rnd: Rng
  private readonly out: GainNode
  private readonly voices: { gain: GainNode; throats: OscillatorNode[] }[] = []
  private readonly own: AudioNode[] = []
  private readonly phrase: Phrase = { low: 0, high: 0, seconds: 0 }
  private next: number
  private on = false

  constructor(engine: Pick<CityAudioEngine, 'faction' | 'seed'>, graph: Graph) {
    const { ctx } = graph
    const now = ctx.currentTime
    this.graph = graph
    this.song = HUMS[engine.faction]
    this.rnd = makeRng(engine.seed + 911)
    this.next = now + 2
    const keep = <T extends AudioNode>(n: T): T => {
      this.own.push(n)
      return n
    }
    this.out = keep(ctx.createGain())
    this.out.gain.value = 0
    this.out.connect(graph.city)
    const vowel = this.song.vowel.map((hz, i) => {
      const b = keep(ctx.createBiquadFilter())
      b.type = 'bandpass'
      b.frequency.value = hz
      b.Q.value = i ? 6 : 3.5
      const g = keep(ctx.createGain())
      g.gain.value = i ? 0.4 : 1
      b.connect(g).connect(this.out)
      return b
    })
    const wave = keep(ctx.createOscillator())
    wave.frequency.value = VIBRATO.hz
    const cents = keep(ctx.createGain())
    cents.gain.value = VIBRATO.cents
    wave.connect(cents)
    wave.start(now)
    for (let v = 0; v < 2; v++) {
      const gain = keep(ctx.createGain())
      gain.gain.value = 0
      for (const b of vowel) gain.connect(b)
      this.voices.push({
        gain,
        throats: APART.map((c) => {
          const o = keep(ctx.createOscillator())
          o.type = 'sawtooth'
          o.detune.value = c
          o.frequency.value = this.song.notes[0]
          cents.connect(o.detune)
          o.connect(gain)
          o.start(now)
          return o
        }),
      })
    }
    // (they end with the city's own sound, whoever closes it)
    graph.nodes.push(...this.own)
    for (const n of this.own) if ('stop' in n) graph.endless.push(n as OscillatorNode)
  }

  /** Whose sound it is in. */
  in(graph: Graph): boolean {
    return this.graph === graph
  }

  /** Each frame. `here`: somebody walks the yard. */
  update(here: boolean): void {
    const now = this.graph.ctx.currentTime
    if (here !== this.on) {
      this.on = here
      this.out.gain.setTargetAtTime(here ? this.song.gain : 0, now, HUSH)
    }
    if (!here || now < this.next) return
    const p = nextPhrase(this.song, this.rnd, this.phrase)
    this.next = now + p.seconds
    this.phrases++
    this.sing(0, p.low, now, 1)
    // the second voice joins in a little later
    this.sing(1, p.high, now + 0.7, 0.75)
  }

  private sing(voice: number, hz: number, at: number, loud: number): void {
    const { gain, throats } = this.voices[voice]
    const [swell, hold, fade] = this.song.breath
    for (const o of throats) o.frequency.setTargetAtTime(hz, at, 0.12)
    gain.gain.setTargetAtTime(loud, at, swell / 3)
    gain.gain.setTargetAtTime(0, at + swell + hold, fade / 3)
  }

  /** Out of a city that goes on sounding. */
  dispose(): void {
    const { endless, nodes } = this.graph
    for (const n of this.own) {
      if ('stop' in n) {
        try {
          (n as OscillatorNode).stop()
        } catch {
          // (it has ended with its city)
        }
        const i = endless.indexOf(n as OscillatorNode)
        if (i >= 0) endless.splice(i, 1)
      }
      n.disconnect()
      const k = nodes.indexOf(n)
      if (k >= 0) nodes.splice(k, 1)
    }
  }
}
