// Which of the pack's sounds the game's events make. Pure. One happening gets ONE of them: the game's own cues
// (element-sfx.ts, with their recordings) play under it, quieter.

import type { Cue, CueAt } from '../game/element-sfx.ts'
import type { ElementId } from '../game/elements.ts'
import type { Surface } from '../game/footsteps.ts'
import { SHAPE_N } from '../game/bending-fireair-world.ts'
import type { BendFx } from '../game/bending-world.ts'
import { signPack } from '../game/bending-signature-sfx.ts'
import type { CombatSound } from './combat-sounds.ts'

/** The pack's sound under one of the game's cues, in every mode. Only for a cue of some size: small ones are the
 *  pebbles and footsteps of a move that has its big sound already. */
export const CUE_BED: Partial<Record<Cue, CombatSound>> = {
  groan: 'earth-pillar',
  quake: 'earth-slab',
  crumble: 'earth-shatter',
  grind: 'earth-rumble',
  wave: 'water-wave',
  hiss: 'water-jet',
  crack: 'ice-freeze',
  shatter: 'ice-shatter',
  ignite: 'fire-burst',
  boom: 'fire-burst',
  blade: 'air-blade',
}

export const BED = { minSize: 0.65, gain: 0.7 } as const

export const BLOCK_SOUND: Record<ElementId, CombatSound> = {
  earth: 'block-earth', water: 'block-water', fire: 'block-fire', air: 'block-air',
}

/** A parry throws the element back; a guard that breaks goes to pieces as its element does. */
export const PARRY_SOUND: Record<ElementId, CombatSound> = {
  earth: 'parry-earth', water: 'parry-water', fire: 'parry-fire', air: 'parry-air',
}
export const BREAK_SOUND: Record<ElementId, CombatSound> = {
  earth: 'earth-shatter', water: 'ice-shatter', fire: 'fire-burst', air: 'air-updraft',
}

/** The jumps' second and third stage, and the fifth blow of a chain. */
export const BOOST_SOUND: Record<ElementId, CombatSound> = {
  earth: 'boost-earth', water: 'boost-water', fire: 'boost-fire', air: 'boost-air',
}
export const FLIP_SOUND: Record<ElementId, CombatSound> = {
  earth: 'flip-earth', water: 'flip-water', fire: 'flip-fire', air: 'flip-air',
}
export const FINISH_SOUND: Record<ElementId, CombatSound> = {
  earth: 'finish-earth', water: 'finish-water', fire: 'finish-fire', air: 'finish-air',
}

/** What comes with one of the pack's sounds wherever it is played (from `minSize` up): a Ground Slam also breaks the
 *  ground, a wind blade cracks like a whip at its fastest, and a big bolt is answered by thunder from far off. */
export const WITH_SOUND: Partial<Record<CombatSound, { id: CombatSound; delay: number; minSize?: number }>> = {
  'ground-pound': { id: 'slam-quake', delay: 0.045 },
  'air-blade': { id: 'whip-crack', delay: 0.1, minSize: 0.75 },
  'lightning-crack': { id: 'thunder-far', delay: 0.6, minSize: 1.15 },
}

/** The foot on each kind of ground. */
export const STEP_SOUND: Record<Surface, CombatSound> = {
  grass: 'step-grass', dirt: 'step-dirt', stone: 'step-stone', wood: 'step-wood', water: 'step-water', lavaRock: 'step-lavaRock',
}

/** How big the bass under a hit's held moment is, by hit-feel.ts's tier. */
export const HIT_BASS = { light: 0.4, medium: 0.7, heavy: 1.1, finisher: 1.5 } as const

/** How much smaller the game's own cues play under the pack's sound. */
const UNDER = 0.6

/** Trial 2: the sounds of one happening in the bending world, given the ones it has without the pack. */
export function withPack(e: BendFx, cues: CueAt[]): CueAt[] {
  const lead = packSound(e)
  if (!lead) return cues
  const under = cues
    // (lightning borrowed the ice's crack before it had one of its own)
    .filter((q) => e.el !== 'fire' || q.cue !== 'crack')
    .map((q) => ({ ...q, size: q.size * UNDER }))
  return [lead, ...under].slice(0, 3)
}

/** Fire's moves that are lightning. */
const SPARK: ReadonlySet<BendFx['move']> = new Set<BendFx['move']>(['fire-lightning', 'fire-static', 'fire-chain', 'fire-thunder', 'ball-lightning'])

/** The pack's sound for a happening, or null where the game's own says it all. */
export function packSound(e: BendFx): CueAt | null {
  const sign = signPack(e)
  if (sign !== undefined) return sign
  const k = Math.min(1.5, Math.max(0.3, e.size))
  const s = (cue: CombatSound, size: number): CueAt => ({ cue, size: Math.min(1.5, size) })
  // (earth and the hot and windy ones slam, water bursts)
  if (e.move === 'ground-pound' && (e.type === 'slam' || e.type === 'splash')) return s('ground-pound', 1.1)
  switch (e.el) {
    case 'earth':
      switch (e.type) {
        case 'stomp': return s('earth-rumble', 0.7 * k)
        case 'rise':
          if (e.kind === 'spikes') return e.n % 3 === 0 ? s('earth-spikes', 1.1) : null
          return e.kind === 'gauntlets' ? null : s('earth-pillar', 0.5 + 0.5 * k)
        case 'launch': return e.kind === 'half' || e.kind === 'ride' || e.kind === 'wall' ? s('earth-rumble', 1) : null
        case 'slam': return s('earth-slab', 1.2)
        case 'hit': return s('earth-slab', 0.7 * k)
        case 'break': return k > 0.5 ? s('earth-shatter', k) : null
        default: return null
      }
    case 'water':
      switch (e.type) {
        case 'rise': return s('water-wave', 0.8)
        case 'launch':
          switch (e.kind) {
            case 'jet': return s('water-jet', 1)
            case 'whip': return s('water-jet', 0.6)
            case 'spout': return s('water-wave', 1)
            case 'tide': return s('water-wave', 1.4)
            case 'iceline': return s('ice-freeze', 0.8)
            case 'icewall': return e.move === 'water-wall' ? s('water-wave', 1) : s('ice-freeze', 1.2)
            default: return null
          }
        case 'freeze': return s('ice-freeze', 1)
        case 'hit': return e.kind === 'iceline' ? s('ice-shatter', 0.6) : null
        case 'shatter': return s('ice-shatter', 0.9 * k)
        case 'burst': return e.kind === 'iceline' ? s('ice-freeze', 1.3) : s('ice-shatter', 1.3)
        default: return null
      }
    case 'fire': {
      const spark = SPARK.has(e.move)
      switch (e.type) {
        case 'swing': return spark ? s('lightning-crack', 1.2) : e.kind === 'arc' || e.kind === 'kick' ? s('fire-crescent', e.kind === 'arc' ? 1 : 0.7) : null
        case 'rise': return spark ? s('lightning-crack', 0.8) : s('fire-burst', 1.1)
        case 'slam': return spark ? s('lightning-crack', 1.4) : s('fire-burst', 0.5 * e.size)
        case 'launch':
          if (e.kind === 'updraft') return s('thunderbolt', 1.2) // called down on them
          if (e.kind === 'stream') return spark ? s('lightning-crack', 1.3) : s('fire-burst', 1.3)
          if (e.kind === 'bolt') return e.n === SHAPE_N.ball ? s('fire-burst', 0.8) : s('fire-crescent', e.n === SHAPE_N.crescent ? 1.2 : 0.5)
          return s('fire-burst', 1.2)
        default: return null
      }
    }
    case 'air':
      switch (e.type) {
        case 'swing': return s('air-blade', e.kind === 'arc' ? 1.1 : 0.8)
        case 'rise': return e.kind === 'whirl' || e.kind === 'firewall' ? s('air-cyclone', 0.9) : s('air-updraft', 1)
        case 'slam': return e.move === 'air-cyclone' ? s('air-cyclone', 1.3) : s('air-updraft', 0.4 * e.size)
        case 'launch':
          if (e.kind === 'twister') return s('air-cyclone', 1.3)
          if (e.kind === 'stream' || e.kind === 'firewall') return s('air-cyclone', 0.9)
          if (e.kind === 'updraft' || e.kind === 'blastwave') return s('air-updraft', 1.2)
          return e.n === SHAPE_N.gust ? s('air-updraft', 0.8) : s('air-blade', 0.9)
        default: return null
      }
  }
}
