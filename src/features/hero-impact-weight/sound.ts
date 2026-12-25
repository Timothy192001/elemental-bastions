// The steps' sounds in the walkable city, which had none: the footsteps and landings of the game's own pack (src/audio),
// standing alone, under the Sound button and the Effects slider. Only these few are made, not the whole pack.
import { bakeJobs, type Baker, type Job } from '../../audio/baker.ts'
import { CombatAudio } from '../../audio/combat-audio.ts'
import { COMBAT_SOUNDS, type CombatSound } from '../../audio/combat-sounds.ts'
import { unlockOnGesture } from '../../audio/unlock.ts'
import { groupLevel } from '../../game/mix.ts'
import { getSettings } from '../../game/settings.ts'
import type { CitySurface, Step } from './rules.ts'

export const STEP_SOUND = { dirt: 'step-dirt', stone: 'step-stone', wood: 'step-wood' } as const satisfies Record<CitySurface, CombatSound>
/** From this hardness on a landing is a heavy one. */
export const HEAVY = 0.7
const OWN: readonly CombatSound[] = [...Object.values(STEP_SOUND), 'land-soft', 'land-heavy']

export function stepJobs(): Job<CombatSound>[] {
  return OWN.flatMap((id) => Array.from({ length: COMBAT_SOUNDS[id].takes }, (_, take) => ({ id, take }))).sort((a, b) => a.take - b.take)
}
const bake: Baker = (done) => bakeJobs(stepJobs(), done)

/** Seconds between two looks at the sliders and the Sound button. */
const LOOK = 0.4

function muted(): boolean {
  try {
    return localStorage.getItem('eb_muted') === '1'
  } catch {
    return false
  }
}

/** (kept from one visit to the next: made once) */
let pack: CombatAudio | null = null

export class WeightSound {
  /** for checks: what was asked for */
  readonly asked: Partial<Record<CombatSound, number>> = {}
  private off: (() => void) | null = null
  private wait = 0

  start(): void {
    if (this.off) return
    const p = (pack ??= new CombatAudio(bake))
    this.wait = 0
    this.off = unlockOnGesture(window, () => p.unlock(), () => p.context)
    // (the tap that opened the city may still count; if not, the first key or thumb that walks does)
    if (p.context) void p.context.resume().catch(() => undefined)
  }

  update(dt: number): void {
    if (!this.off || !pack || (this.wait -= dt) > 0) return
    this.wait = LOOK
    const level = groupLevel(getSettings(), 'effects', muted())
    if (pack.volume !== level) pack.setVolume(level)
  }

  private play(id: CombatSound, gain: number, size = 1): void {
    if (!this.off || !pack) return
    this.asked[id] = (this.asked[id] ?? 0) + 1
    pack.play(id, { gain, size })
  }

  step(on: CitySurface, s: Step): void {
    this.play(STEP_SOUND[on], s.loud)
  }

  land(on: CitySurface, hard: number): void {
    this.play(STEP_SOUND[on], 0.9)
    this.play(hard >= HEAVY ? 'land-heavy' : 'land-soft', 0.45 + 0.4 * hard)
  }

  /** The ground takes a charged throw: the weight under it, for the throw has a sound of its own. */
  release(level: number): void {
    this.play('land-heavy', 0.25 + 0.25 * level, 0.7 + 0.4 * level)
  }

  info(): { state: string; made: number; played: number; asked: WeightSound['asked'] } {
    return { state: pack?.context?.state ?? 'none', made: pack?.made.takes ?? 0, played: pack?.made.played ?? 0, asked: this.asked }
  }

  stop(): void {
    this.off?.()
    this.off = null
    void pack?.context?.suspend().catch(() => undefined)
  }
}
