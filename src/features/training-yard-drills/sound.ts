// A drill's sounds: the game's combat pack (src/audio) standing alone, under the mute button and the Effects slider.
import { CombatAudio, type PlayOptions } from '../../audio/combat-audio.ts'
import type { CombatSound } from '../../audio/combat-sounds.ts'
import { unlockOnGesture } from '../../audio/unlock.ts'
import { CHAIN, type Drill } from './drill.ts'
import { isKick } from '../../game/combo.ts'
import { groupLevel } from '../../game/mix.ts'
import { getSettings } from '../../game/settings.ts'

function muted(): boolean {
  try {
    return localStorage.getItem('eb_muted') === '1'
  } catch {
    return false
  }
}

let pack: CombatAudio | null = null

export class DrillSound {
  private off: (() => void) | null = null

  /** Call inside a tap or a key press. */
  start(): void {
    if (this.off) return
    const level = groupLevel(getSettings(), 'effects', muted())
    if (level <= 0) return
    const p = (pack ??= new CombatAudio())
    p.setVolume(level)
    p.setMuted(false)
    this.off = unlockOnGesture(window, () => p.unlock(), () => p.context)
    void p.unlock()?.resume().catch(() => undefined)
  }

  private play(id: CombatSound, o?: PlayOptions): void {
    if (this.off) pack?.play(id, o)
  }

  /** What the last step of the drill sounds like. */
  heard(d: Drill): void {
    if (d.swing >= 0) this.play(isKick(d.el, CHAIN[d.swing]) ? 'kick-swish' : 'punch-swish', { gain: 0.6 })
    if (d.power > 0) {
      this.play(d.finisher ? 'hit-heavy' : 'hit-thud', { size: Math.min(1.4, d.power) })
      if (d.finisher) this.play(`finish-${d.el}`, { gain: 0.8 })
    }
    if (d.met === 'parried') {
      this.play(`parry-${d.el}`)
      if (d.word === 'perfect') this.play('deflect-clang', { gain: 0.7 })
    } else if (d.met === 'blocked') this.play(`block-${d.el}`, { gain: 0.8 })
    else if (d.met === 'hit') this.play('hit-thud', { gain: 0.6 })
  }

  stop(): void {
    this.off?.()
    this.off = null
    void pack?.context?.suspend().catch(() => undefined)
  }
}
