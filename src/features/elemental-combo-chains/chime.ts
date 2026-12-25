// The chimes of a chain (Web Audio, no file). The game's mixer cannot be reached from a feature, so they have a context of
// their own for as long as a fight lasts, and obey the game's Master and Effects sliders, their switches and mute.
import { audioContextClass, unlockOnGesture, type GesturePage } from '../../audio/unlock.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'
import { chimeOf } from './rules.ts'

/** Loudness before the player's sliders: under the blow it goes with. */
export const TRIM = 0.13
const SILENT = 0.0001

/** What rings: partials as [times the note, loudness, seconds until it has died away]. */
export const BELLS: Readonly<Record<FactionId, readonly (readonly [number, number, number])[]>> = {
  // a struck blade, a glass bowl, a stone slab, a reed pipe
  flame: [[1, 1, 0.34], [2.76, 0.32, 0.16], [5.4, 0.12, 0.08]],
  tide: [[1, 1, 0.6], [2, 0.22, 0.42], [3.01, 0.08, 0.2]],
  stone: [[0.5, 0.8, 0.26], [1, 0.8, 0.2], [3.9, 0.16, 0.06]],
  gale: [[1, 0.85, 0.44], [1.004, 0.5, 0.44], [3, 0.1, 0.16]],
}

/** Rings a link into `out` from `t` on. */
export function ring(ctx: BaseAudioContext, out: AudioNode, faction: FactionId, link: number, t: number): void {
  for (const n of chimeOf(link))
    for (const [k, loud, dies] of BELLS[faction]) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const from = t + n.at
      o.type = 'sine'
      o.frequency.value = n.hz * k
      g.gain.setValueAtTime(SILENT, from)
      g.gain.linearRampToValueAtTime(n.gain * loud, from + 0.006)
      g.gain.exponentialRampToValueAtTime(SILENT, from + dies)
      o.connect(g).connect(out)
      o.onended = () => g.disconnect()
      o.start(from)
      o.stop(from + dies)
    }
}

export class Chime {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private gone = false
  private readonly deaf: () => void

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
    limiter.threshold.value = -12
    limiter.ratio.value = 12
    this.out = ctx.createGain()
    this.out.connect(limiter).connect(ctx.destination)
    return ctx
  }

  /** False when it stays silent: no tap yet, or the player wants none. Never late. */
  sound(faction: FactionId, link: number, v: MixVolumes, muted: boolean): boolean {
    const { ctx, out } = this
    const level = groupLevel(v, 'effects', muted)
    if (!ctx || !out || ctx.state !== 'running' || level <= 0) return false
    out.gain.value = level * TRIM
    ring(ctx, out, faction, link, ctx.currentTime + 0.01)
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
