// The trials' sounds: the game's combat pack (src/audio) standing alone, under the mute button and the Effects slider.
import { CombatAudio, type PlayOptions } from '../../audio/combat-audio.ts'
import type { CombatSound } from '../../audio/combat-sounds.ts'
import { unlockOnGesture } from '../../audio/unlock.ts'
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

export class DojoSound {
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

  readonly play = (id: CombatSound, o?: PlayOptions): void => {
    if (this.off) pack?.play(id, o)
  }

  stop(): void {
    this.off?.()
    this.off = null
    void pack?.context?.suspend().catch(() => undefined)
  }
}
