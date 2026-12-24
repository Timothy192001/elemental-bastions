// What a siege sounds like, moment by moment: which of the game's own sounds each one plays. Pure. No sound is made
// here: the cues are `src/game/siege-sfx.ts`'s, `src/audio/`'s and the battle events of `src/game/voice-lines.ts`.
import type { CombatSound } from '../../../audio/combat-sounds.ts'
import type { Mood } from '../../../game/score.ts'
import type { SiegeCue } from '../../../game/siege-sfx.ts'
import type { BattleEvent } from '../../../game/voice-lines.ts'
import type { FactionId } from '../../core/index.ts'

export type SiegeMoment =
  | 'stage1' // the assault on the outer walls begins
  | 'stage2' // the fight inside begins
  | 'march' // a Shield March sets off
  | 'shieldUp' | 'shieldHit' | 'shieldBroken'
  | 'turretFire' | 'turretImpact' | 'turretDown'
  | 'counterFire' | 'counterHit' // the troops shoot back
  | 'squadDown' | 'soldiersFell'
  | 'atWall'
  | 'breachStart' | 'breachBlow' // a wall-breach art gathers, and each blow of it
  | 'wallCrack' | 'wallBurn' | 'wallFreeze' | 'iceShatter'
  | 'breach' | 'gateBreach' // a part of the wall, or the gate, falls
  | 'postCleared' // a guard post inside is taken
  | 'won' | 'lost' // by the player

/** How much a moment matters: more voices are kept free for the higher ones (`limits.ts`). */
export type Rank = 0 | 1 | 2 | 3

export type SiegeSound =
  | { play: 'siege'; cue: SiegeCue; size: number }
  | { play: 'pack'; id: CombatSound; size: number }
  | { play: 'event'; event: BattleEvent }
  | { play: 'cry' }

export interface MomentRule {
  rank: Rank
  /** Seconds before the same moment (of the same faction) is heard again: many at once are one sound. */
  gap: number
  /** The first one matters most: when voices run short the later ones go. */
  sounds: readonly SiegeSound[]
  /** Sounds that depend on whose element it is; they come before `sounds`. */
  by?: Readonly<Record<FactionId, readonly SiegeSound[]>>
  /** How far music and ambience dip under it, 0-1. */
  duck?: number
}

const siege = (cue: SiegeCue, size = 1): SiegeSound => ({ play: 'siege', cue, size })
const pack = (id: CombatSound, size = 1): SiegeSound => ({ play: 'pack', id, size })
const event = (e: BattleEvent): SiegeSound => ({ play: 'event', event: e })
const each = (stone: SiegeSound, flame: SiegeSound, tide: SiegeSound, gale: SiegeSound): MomentRule['by'] =>
  ({ stone: [stone], flame: [flame], tide: [tide], gale: [gale] })

const FALL = { rank: 3, gap: 0.8, duck: 1 } as const

export const MOMENTS: Readonly<Record<SiegeMoment, MomentRule>> = {
  stage1: { rank: 3, gap: 10, sounds: [event('drums')] },
  stage2: { rank: 3, gap: 10, sounds: [event('horn'), event('drums')] },
  march: { rank: 3, gap: 14, sounds: [event('drums')] },
  shieldUp: {
    rank: 1, gap: 0.5, sounds: [],
    by: each(pack('block-earth', 1.2), pack('block-fire', 1.2), pack('block-water', 1.2), pack('block-air', 1.2)),
  },
  shieldHit: {
    rank: 0, gap: 0.4, sounds: [],
    by: each(pack('block-earth', 0.6), pack('block-fire', 0.6), pack('block-water', 0.6), pack('block-air', 0.6)),
  },
  shieldBroken: { rank: 2, gap: 0.6, sounds: [pack('guard-break', 1.3)] },
  turretFire: {
    rank: 1, gap: 0.14, sounds: [],
    by: each(pack('earth-slab', 1.2), pack('fire-crescent', 1.3), pack('water-jet', 1.2), pack('air-blade', 1.2)),
  },
  turretImpact: {
    rank: 1, gap: 0.12, sounds: [],
    by: each(pack('slam-quake', 0.9), pack('fire-burst', 1.2), pack('ice-shatter', 1), pack('air-cyclone', 0.9)),
  },
  turretDown: { rank: 3, gap: 0.6, sounds: [pack('earth-shatter', 1.4), siege('splinter', 1.3)], duck: 0.5 },
  counterFire: { rank: 0, gap: 0.6, sounds: [event('volley')] },
  counterHit: { rank: 0, gap: 0.35, sounds: [pack('hit-heavy', 0.7)] },
  squadDown: { rank: 2, gap: 1, sounds: [event('groan')] },
  soldiersFell: { rank: 0, gap: 0.7, sounds: [{ play: 'cry' }] },
  atWall: { rank: 2, gap: 2, sounds: [siege('ramBoom', 0.8)] },
  breachStart: {
    rank: 2, gap: 1.5, sounds: [],
    by: each(siege('grind', 1.2), pack('fire-burst', 1.3), pack('water-wave', 1.5), siege('draft', 1.4)),
  },
  breachBlow: {
    rank: 2, gap: 0.3, sounds: [],
    by: each(pack('slam-quake', 1.4), pack('fire-burst', 1.2), pack('ice-freeze', 1.2), pack('air-cyclone', 1.4)),
  },
  wallCrack: { rank: 2, gap: 0.5, sounds: [pack('earth-shatter', 0.8), pack('earth-rumble', 0.8)] },
  wallBurn: { rank: 2, gap: 0.8, sounds: [siege('burn', 1)] },
  wallFreeze: { rank: 2, gap: 0.8, sounds: [pack('ice-freeze', 1.2), siege('iceForm', 0.9)] },
  iceShatter: { rank: 2, gap: 0.5, sounds: [pack('ice-shatter', 1.6)] },
  breach: { ...FALL, sounds: [pack('earth-shatter', 1.8), siege('collapse', 1.6), event('cheer')] },
  gateBreach: { ...FALL, sounds: [pack('slam-quake', 1.5), siege('splinter', 1.8), event('cheer')] },
  postCleared: { rank: 3, gap: 1, sounds: [event('conch')] },
  won: { rank: 3, gap: 5, sounds: [event('cheer'), event('horn')] },
  lost: { rank: 3, gap: 5, sounds: [event('groan'), event('bell')] },
}

/** The siege's phases, by the names of the siege's own state (`../core`). */
export type SiegePhaseName =
  | 'intro_cutscene' | 'stage1_outer_siege' | 'breach_transition' | 'stage2_inner_citadel' | 'results'

export interface SiegeMoodIn {
  phase: SiegePhaseName
  /** How hot the fight round the player is, 0-1. */
  fight: number
  /** The player's side is close to losing. */
  losing?: boolean
}

/** The music of a siege, in the score's own moods: war drums on the march, everything once the wall is open. */
export function siegeMood(i: SiegeMoodIn): Mood {
  const fight = i.fight > 0 ? Math.min(1, i.fight) : 0
  switch (i.phase) {
    case 'intro_cutscene': return { tension: 0.4, state: 'march' }
    case 'results': return { tension: 0.1, state: 'even' }
    case 'breach_transition': return { tension: 0.8, state: 'walls' }
    case 'stage1_outer_siege':
      return i.losing ? { tension: Math.max(fight, 0.6), state: 'losing' } : { tension: Math.max(fight, 0.45), state: 'march' }
    case 'stage2_inner_citadel':
      return i.losing ? { tension: Math.max(fight, 0.7), state: 'losing' } : { tension: Math.max(fight, 0.75), state: 'walls' }
  }
}
