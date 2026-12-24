// The yard's sounds: the game's own combat pack (src/audio), standing alone, for the walkable city has no sound of its own
// yet. Made at the first drill, under the player's mute button and Effects slider.
import { CombatAudio, type PlayOptions } from '../../../audio/combat-audio.ts'
import type { CombatSound } from '../../../audio/combat-sounds.ts'
import { unlockOnGesture } from '../../../audio/unlock.ts'
import { groupLevel } from '../../../game/mix.ts'
import { getSettings } from '../../../game/settings.ts'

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
    const p = (pack ??= new CombatAudio())
    const level = groupLevel(getSettings(), 'effects', muted())
    p.setVolume(level)
    p.setMuted(level <= 0)
    if (level <= 0) return
    this.off = unlockOnGesture(window, () => p.unlock(), () => p.context)
    void p.unlock()?.resume().catch(() => undefined)
  }

  play(id: CombatSound, o?: PlayOptions): void {
    if (this.off) pack?.play(id, o)
  }

  stop(): void {
    this.off?.()
    this.off = null
    void pack?.context?.suspend().catch(() => undefined)
  }
}
