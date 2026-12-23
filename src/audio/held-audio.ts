// Keeps the lasting sounds going (held-sounds.ts): told many times a second what is sounding and how loud it is here,
// it starts, follows and fades one looping source each. Only the loudest few play, and at most two of one kind, so a
// field full of walls costs a phone no more than a duel.

import { bakeJobs, type JobBaker } from './baker.ts'
import { RATE } from './dsp.ts'
import { HELD_IDS, type HeldSound } from './held-sounds.ts'

export const HELD = {
  /** loudness of a loop of level 1, before the mixer */
  gain: 0.15,
  /** loops at once, and of one kind */
  most: 6,
  each: 2,
  /** quieter than this it is not worth a voice (share of level 1) */
  floor: 0.03,
  /** one that plays is only given up for one this much louder */
  keep: 1.3,
  /** s (time constants) to come in, to follow, to go; and when a gone one is stopped */
  rise: 0.045,
  follow: 0.08,
  fall: 0.07,
  stop: 0.4,
  /** s between two looks at the list */
  every: 0.04,
} as const

/** A lasting sound as it is heard from here. */
export interface HeldHere {
  key: string
  id: HeldSound
  level: number
  rate: number
  pan: number
  lowpass: number
}

/** Which of them get a voice: the loudest, at most `each` of a kind. Pure. */
export function pickHeld(list: readonly HeldHere[], playing: (key: string) => boolean): HeldHere[] {
  const worth = (h: HeldHere): number => h.level * (playing(h.key) ? HELD.keep : 1)
  const n = new Map<HeldSound, number>()
  const keys = new Set<string>()
  const out: HeldHere[] = []
  for (const h of list.filter((o) => o.level >= HELD.floor).sort((a, b) => worth(b) - worth(a))) {
    const of = n.get(h.id) ?? 0
    if (of >= HELD.each || keys.has(h.key)) continue
    keys.add(h.key)
    n.set(h.id, of + 1)
    out.push(h)
    if (out.length >= HELD.most) break
  }
  return out
}

interface Loop {
  id: HeldSound
  src: AudioBufferSourceNode
  lp: BiquadFilterNode
  amp: GainNode
  pan: StereoPannerNode | null
  /** its own small difference in pitch */
  vary: number
}

export class HeldAudio {
  private ctx: BaseAudioContext | null = null
  private out: AudioNode | null = null
  private buffers = new Map<HeldSound, AudioBuffer>()
  private loops = new Map<string, Loop>()
  private last = -1
  private readonly bake: JobBaker
  /** for checks: loops started, by sound */
  readonly made: Partial<Record<HeldSound, number>> = {}

  constructor(bake: JobBaker = bakeJobs) {
    this.bake = bake
  }

  /** Plug into the mixer; the loops are made from here on. */
  attach(ctx: BaseAudioContext, out: AudioNode): void {
    if (this.ctx) return
    this.ctx = ctx
    this.out = out
    this.bake(HELD_IDS.map((id) => ({ id, take: 0 })), (id, _take, data) => {
      const buf = ctx.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      this.buffers.set(id, buf)
    })
  }

  get ready(): boolean {
    return this.buffers.size === HELD_IDS.length
  }

  /** The loops running now. */
  get running(): HeldSound[] {
    return [...this.loops.values()].map((l) => l.id)
  }

  /** Is it time to look again? (so the caller need not gather the list every frame) */
  due(): boolean {
    return !!this.ctx && this.ctx.currentTime - this.last >= HELD.every
  }

  /** All that sounds now. Whatever is not in it any more fades. */
  set(list: readonly HeldHere[]): void {
    const { ctx } = this
    if (!ctx) return
    const t = ctx.currentTime
    this.last = t
    const want = pickHeld(list, (key) => this.loops.has(key))
    const keys = new Set(want.map((h) => h.key))
    for (const [key, l] of this.loops) if (!keys.has(key)) this.drop(key, l, t)
    for (const h of want) {
      let l = this.loops.get(h.key)
      // (the same thing may turn into another: water into ice)
      if (l && l.id !== h.id) {
        this.drop(h.key, l, t)
        l = undefined
      }
      if (!l) {
        const made = this.start(h, t)
        if (made) this.loops.set(h.key, made)
        continue
      }
      l.amp.gain.setTargetAtTime(HELD.gain * h.level, t, HELD.follow)
      l.lp.frequency.setTargetAtTime(Math.min(h.lowpass, RATE / 2), t, HELD.follow)
      l.src.playbackRate.setTargetAtTime(h.rate * l.vary, t, HELD.follow)
      l.pan?.pan.setTargetAtTime(h.pan, t, HELD.follow)
    }
  }

  /** The match is over or stands still. */
  stop(): void {
    if (this.loops.size) this.set([])
  }

  private start(h: HeldHere, t: number): Loop | null {
    const buf = this.buffers.get(h.id)
    if (!buf) return null
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    const lp = ctx.createBiquadFilter()
    const amp = ctx.createGain()
    // (Safari before 14.1 has no StereoPanner: then it plays in the middle)
    const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null
    const vary = 0.97 + Math.random() * 0.06
    src.buffer = buf
    src.loop = true
    src.playbackRate.setValueAtTime(h.rate * vary, t)
    lp.type = 'lowpass'
    lp.Q.value = 0.5
    lp.frequency.setValueAtTime(Math.min(h.lowpass, RATE / 2), t)
    amp.gain.setValueAtTime(0, t)
    amp.gain.setTargetAtTime(HELD.gain * h.level, t, HELD.rise)
    src.connect(lp)
    lp.connect(amp)
    if (pan) {
      pan.pan.setValueAtTime(h.pan, t)
      amp.connect(pan)
      pan.connect(this.out!)
    } else amp.connect(this.out!)
    src.onended = () => {
      for (const n of [src, lp, amp, pan]) n?.disconnect()
    }
    src.start(t, Math.random() * buf.duration)
    this.made[h.id] = (this.made[h.id] ?? 0) + 1
    return { id: h.id, src, lp, amp, pan, vary }
  }

  private drop(key: string, l: Loop, t: number): void {
    this.loops.delete(key)
    l.amp.gain.setTargetAtTime(0, t, HELD.fall)
    l.src.stop(t + HELD.stop)
  }
}
