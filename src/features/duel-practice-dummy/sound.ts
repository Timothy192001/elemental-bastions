// A bout's sounds: the game's combat pack (src/audio) standing alone, under the mute button and the Effects slider.
import { CombatAudio, type PlayOptions } from '../../audio/combat-audio.ts'
import type { CombatSound } from '../../audio/combat-sounds.ts'
import { unlockOnGesture } from '../../audio/unlock.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Reaction } from '../../game/aura.ts'
import { groupLevel } from '../../game/mix.ts'
import { getSettings } from '../../game/settings.ts'
import type { Blow } from './rules.ts'

const BURST: Readonly<Record<FactionId, CombatSound>> = { stone: 'earth-slab', tide: 'ice-freeze', flame: 'fire-burst', gale: 'air-cyclone' }
const FINISH: Readonly<Record<FactionId, CombatSound>> = { stone: 'finish-earth', tide: 'finish-water', flame: 'finish-fire', gale: 'finish-air' }
const REACT: Readonly<Record<Reaction, CombatSound>> = {
  steam: 'parry-water', quench: 'parry-water', melt: 'parry-fire', magma: 'parry-fire', freeze: 'ice-freeze', shatter: 'ice-shatter',
  mire: 'parry-earth', mudlock: 'parry-earth', sandblast: 'parry-air', swirl: 'parry-air',
}

function muted(): boolean {
  try {
    return localStorage.getItem('eb_muted') === '1'
  } catch {
    return false
  }
}

let pack: CombatAudio | null = null

export class BoutSound {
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

  swing(kick: boolean): void {
    this.play(kick ? 'kick-swish' : 'punch-swish', { gain: 0.6 })
  }

  blow(b: Blow): void {
    this.play(b.finisher || b.burst || b.foot ? 'hit-heavy' : 'hit-thud', { size: b.burst ? 1.3 : 1 })
    if (b.burst) this.play(BURST[b.of], { gain: 0.8 })
    else if (b.finisher) this.play(FINISH[b.of], { gain: 0.8 })
    if (b.reaction) this.play(REACT[b.reaction], { gain: 0.9, delay: 0.03 })
  }

  best(): void {
    this.play('deflect-clang', { gain: 0.7, size: 0.7 })
  }

  stop(): void {
    this.off?.()
    this.off = null
    void pack?.context?.suspend().catch(() => undefined)
  }
}
