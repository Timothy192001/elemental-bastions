// How a shot and its burst are felt and heard: shake and hold for the camera, cues for the speakers. Pure.
// The cues are the game's own (`audio.element(cue, size, at)`), so nothing new has to be recorded.
import type { Cue } from '../../../game/element-sfx.ts'
import type { CannonEvent } from './cannonBattery.ts'
import type { AmmoId } from './elementalAmmoTypes.ts'

export interface CannonFeel {
  /** For `feel.addTrauma`, 0-1. */
  trauma: number
  /** Seconds the world may hold as it lands. */
  stop: number
  cues: readonly { cue: Cue; size: number; delay: number }[]
}

interface Punch {
  trauma: number
  stop: number
  shot: readonly Cue[]
  burst: readonly Cue[]
}

export const PUNCH: Readonly<Record<AmmoId, Punch>> = {
  'magma-mortar': { trauma: 0.42, stop: 0.05, shot: ['boom', 'ignite'], burst: ['boom', 'fireHit'] },
  // (nine of them land together: each only a little)
  'ember-scattershot': { trauma: 0.05, stop: 0, shot: ['boom', 'ignite'], burst: ['fireHit'] },
  'frost-lance': { trauma: 0.3, stop: 0.05, shot: ['thump', 'crack'], burst: ['shatter', 'crack'] },
  'surge-wave': { trauma: 0.36, stop: 0.03, shot: ['thump', 'splash'], burst: ['splash', 'wave'] },
  'shatter-boulder': { trauma: 0.5, stop: 0.07, shot: ['boom', 'groan'], burst: ['quake', 'crumble'] },
  'quake-mortar': { trauma: 0.6, stop: 0.07, shot: ['boom', 'groan'], burst: ['quake', 'boom', 'crumble'] },
  'cyclone-push': { trauma: 0.4, stop: 0.04, shot: ['thump', 'blade'], burst: ['thump', 'rustle'] },
  'razor-volley': { trauma: 0, stop: 0, shot: ['blade'], burst: [] },
}

export const FEEL = {
  /** Felt whole up to here, and not at all from there on (m from the listener). */
  near: 8,
  far: 55,
  /** Share of a burst's shake that its own shot gives at the cannon. */
  shot: 0.6,
  /** Holds only for what lands this near, and only if it met somebody. */
  stopWithin: 30,
} as const

/** What one event of the battery is worth at `distance` metres. A cut through a body is the host's own hit to voice. */
export function feelOf(e: CannonEvent, distance: number): CannonFeel {
  if (e.type === 'cut') return { trauma: 0, stop: 0, cues: [] }
  const p = PUNCH[e.spec.id]
  const near = 1 - Math.min(1, Math.max(0, (distance - FEEL.near) / (FEEL.far - FEEL.near)))
  const size = 0.9 + 0.15 * e.tier
  const shot = e.type === 'fired'
  // (a scatter's shot kicks as one, however little each coal does)
  const trauma = shot ? 0.45 * e.spec.kick * FEEL.shot : p.trauma
  return {
    trauma: Math.min(1, trauma * size * near * near),
    stop: !shot && e.hits > 0 && distance < FEEL.stopWithin ? p.stop : 0,
    cues: (shot ? p.shot : p.burst).map((cue, i) => ({ cue, size: size * (e.spec.count > 1 && !shot ? 0.45 : 1), delay: i * 0.05 })),
  }
}
