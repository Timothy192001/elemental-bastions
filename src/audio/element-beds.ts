// The elements in the air round a fight: a quiet loop for yours and a quieter one for your foe's, on the mixer's
// Ambience bus. They swell a little as the fight gets hot and sink back between rounds. A loop is made the first time
// its element is on the field, fades in and out, and stops altogether once it has not been wanted for a while.

import type { ElementId } from '../game/elements.ts'
import { bakeJobs, type JobBaker } from './baker.ts'
import { RATE } from './dsp.ts'

export const BEDS = {
  /** loudness of your own, at rest and in the hottest fight */
  rest: 0.02,
  hot: 0.046,
  /** your foe's against yours */
  foe: 0.6,
  /** evens the four out */
  trim: { earth: 1.35, water: 1.3, fire: 0.85, air: 1.25 } as Record<ElementId, number>,
  /** s to follow a change; s without use before a loop is stopped */
  ease: 0.9,
  idle: 6,
} as const

const ELS: readonly ElementId[] = ['earth', 'water', 'fire', 'air']

/** How loud each element's bed should be. Pure. */
export function bedLevels(mine: ElementId | null, foe: ElementId | null, heat: number): Record<ElementId, number> {
  const k = BEDS.rest + (BEDS.hot - BEDS.rest) * Math.min(1, Math.max(0, heat))
  const out: Record<ElementId, number> = { earth: 0, water: 0, fire: 0, air: 0 }
  if (mine) out[mine] = k * BEDS.trim[mine]
  if (foe && foe !== mine) out[foe] = k * BEDS.foe * BEDS.trim[foe]
  return out
}

interface Loop {
  src: AudioBufferSourceNode
  amp: GainNode
  /** when it was last wanted (audio clock) */
  at: number
}

export class ElementBeds {
  private ctx: BaseAudioContext | null = null
  private out: AudioNode | null = null
  private made = new Map<ElementId, AudioBuffer | null>()
  private loops = new Map<ElementId, Loop>()
  private readonly bake: JobBaker
  /** the last levels asked for (for checks) */
  levels = bedLevels(null, null, 0)

  constructor(bake: JobBaker = bakeJobs) {
    this.bake = bake
  }

  attach(ctx: BaseAudioContext, out: AudioNode): void {
    if (this.ctx) return
    this.ctx = ctx
    this.out = out
  }

  /** The loops running now. */
  get running(): ElementId[] {
    return [...this.loops.keys()]
  }

  /** A few times a second. */
  set(mine: ElementId | null, foe: ElementId | null, heat: number): void {
    const { ctx, out } = this
    this.levels = bedLevels(mine, foe, heat)
    if (!ctx || !out) return
    const t = ctx.currentTime
    for (const el of ELS) {
      const want = this.levels[el]
      let l = this.loops.get(el)
      if (want > 0 && !l) {
        const buf = this.buffer(el)
        if (!buf) continue
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.loop = true
        const amp = ctx.createGain()
        amp.gain.setValueAtTime(0, t)
        src.connect(amp)
        amp.connect(out)
        src.start(t)
        l = { src, amp, at: t }
        this.loops.set(el, l)
      }
      if (!l) continue
      l.amp.gain.setTargetAtTime(want, t, BEDS.ease)
      if (want > 0) l.at = t
      else if (t - l.at > BEDS.idle) {
        l.src.stop(t)
        l.src.disconnect()
        l.amp.disconnect()
        this.loops.delete(el)
      }
    }
  }

  /** The match is over: everything fades and ends. */
  stop(): void {
    this.levels = bedLevels(null, null, 0)
    const t = this.ctx?.currentTime ?? 0
    for (const l of this.loops.values()) {
      l.amp.gain.setTargetAtTime(0, t, BEDS.ease / 2)
      l.src.stop(t + BEDS.ease * 3)
      const { src, amp } = l
      src.onended = () => {
        src.disconnect()
        amp.disconnect()
      }
    }
    this.loops.clear()
  }

  /** The element's loop, or null while it is being made. */
  private buffer(el: ElementId): AudioBuffer | null {
    const got = this.made.get(el)
    if (got !== undefined) return got
    this.made.set(el, null)
    this.bake([{ id: `bed-${el}` as const, take: 0 }], (_id, _take, data) => {
      const buf = this.ctx!.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      this.made.set(el, buf)
    })
    return null
  }
}
