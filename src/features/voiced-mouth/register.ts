// Whoever shouts, grunts or cries out is seen to: the mouth follows the very recording that plays, syllable by syllable. Looks
// only: no sound is added or changed, nothing on the page. README.md.
import { AudioBus } from '../../game/audio.ts'
import type { SoundKey } from '../../game/sound-files.ts'
import type { Speaker, VoiceSound } from '../../game/voice-lines.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { mix } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'
import { MOUTH, NOBODY, heldAt, mouthOf, openAt, wide } from './rules.ts'

type Spot = { x: number; z: number } | undefined
/** What is private in the bus (the test says so if it changes). */
interface Bus {
  readonly ctx: (AudioContext & { outputLatency?: number }) | null
  readonly buffers: Map<SoundKey, AudioBuffer[]>
  readonly lastPick: Map<SoundKey, number>
  lastLen: number
  voice(v: VoiceSound, who: Speaker, at: Spot, always?: boolean): boolean
  sample(key: SoundKey, gain: number, rate?: number, delay?: number, lowpass?: number, pick?: number): boolean
}
interface Heard {
  bus: Bus | null
  mouth: Float32Array | null
  /** s on the bus's clock at which it is heard, how fast it plays, how long it lasts */
  from: number
  rate: number
  long: number
  wide: number
  x: number
  z: number
  /** the body whose mouth it is, once one was found there */
  graph: object | null
}

/** Voices at once: the bus plays four, and the player's own and dying cries beside them. */
const MOST = 8
/** m from where a voice comes to the body it belongs to (two fighters stand a metre apart), and s in which one is looked for */
const NEAR = 0.6
const FIND = 0.3

const plugin: FeaturePlugin = {
  id: 'voiced-mouth',
  label: 'Mouths that move with the voice',
  mount(ctx) {
    let live = true
    const heard: Heard[] = Array.from({ length: MOST }, () => ({ bus: null, mouth: null, from: 0, rate: 1, long: 0, wide: 0, x: 0, z: 0, graph: null }))
    let next = 0
    const mouths = new WeakMap<AudioBuffer, Float32Array>()
    const drives = new WeakMap<object, MotionDrive>()

    // ---- what is said, and where ----
    const bus = AudioBus.prototype as unknown as Bus
    const { voice, sample } = bus
    let who: Speaker | null = null
    let at: Spot
    const speak: Bus['voice'] = function (this: Bus, v, speaker, spot, always) {
      who = speaker
      at = spot
      try {
        return voice.call(this, v, speaker, spot, always)
      } finally {
        who = null
      }
    }
    const listen = (b: Bus, key: SoundKey, pick: number): void => {
      const k = wide(key)
      if (!k || !who || who.seed >= NOBODY || !b.ctx) return
      const place = at ?? ctx.player()
      const all = b.buffers.get(key)
      const buf = place && (all?.[pick] ?? all?.filter((q) => q)[b.lastPick.get(key) ?? 0])
      if (!place || !buf) return
      let mouth = mouths.get(buf)
      if (!mouth) mouths.set(buf, (mouth = mouthOf(buf.getChannelData(0), buf.sampleRate)))
      const h = heard[next]
      next = (next + 1) % MOST
      h.bus = b
      h.mouth = mouth
      h.from = b.ctx.currentTime + Math.min(0.3, b.ctx.outputLatency || 0)
      h.rate = buf.duration / b.lastLen
      h.long = Math.min(MOUTH.most, b.lastLen)
      h.wide = k
      h.x = place.x
      h.z = place.z
      h.graph = null
    }
    const play: Bus['sample'] = function (this: Bus, key, gain, rate, delay, lowpass, pick) {
      if (!live || !who) return sample.call(this, key, gain, rate, delay, lowpass, pick)
      // (it also says yes when too many play already: then the length of the last one stays)
      const was = this.lastLen
      this.lastLen = 0
      let ok = false
      try {
        ok = sample.call(this, key, gain, rate, delay, lowpass, pick)
        if (this.lastLen > 0) listen(this, key, pick ?? -1)
      } finally {
        if (this.lastLen <= 0) this.lastLen = was
      }
      return ok
    }
    bus.voice = speak
    bus.sample = play

    // ---- whose mouth it is ----
    const update = MotionDrive.prototype.update
    const known: typeof update = MotionDrive.prototype.update = function (this: MotionDrive, dt, s) {
      update.call(this, dt, s)
      if (live && drives.get(this.body.graph) !== this) drives.set(this.body.graph, this)
    }
    /** The voice this body is heard with now: the last one it began. */
    const voiceOf = (graph: object): Heard | null => {
      let mine: Heard | null = null
      for (let i = 0; i < MOST; i++) {
        const h = heard[i]
        if (!h.bus) continue
        const t = h.bus.ctx!.currentTime - h.from
        if (t > h.long) {
          h.bus = h.graph = null
          continue
        }
        if (!h.graph && t < FIND) {
          const m = drives.get(graph)?.body.root.matrixWorld.elements
          if (m && Math.abs(m[12] - h.x) < NEAR && Math.abs(m[14] - h.z) < NEAR) h.graph = graph
        }
        if (h.graph === graph && (!mine || h.from > mine.from)) mine = h
      }
      return mine
    }

    // ---- the mouth ----
    const step = Performance.prototype.step
    const voiced: typeof step = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !graph || !(dt > 0)) return
      const h = voiceOf(graph)
      if (!h) return
      const t = h.bus!.ctx!.currentTime - h.from
      const held = heldAt(t, h.long)
      const open = openAt(h.mouth!, t * h.rate) * h.wide * (quiet ? MOUTH.quiet : 1)
      // between two syllables it closes, whatever the face was at
      this.open = mix(this.open, open, held)
      const free = 1 - held * open
      const out = this.weights
      out.press *= free
      out.jaw *= free
      out.smileL *= free
      out.smileR *= free
      this.cheek = Math.max(this.cheek, 0.4 * held * open)
    }
    return () => {
      live = false
      if (Performance.prototype.step === voiced) Performance.prototype.step = step
      if (MotionDrive.prototype.update === known) MotionDrive.prototype.update = update
      if (bus.voice === speak) bus.voice = voice
      if (bus.sample === play) bus.sample = sample
    }
  },
}

export default plugin
