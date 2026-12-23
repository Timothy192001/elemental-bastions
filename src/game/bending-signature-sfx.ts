// How the signature moves sound: for every beat of each (bending-signature-world.ts `BEAT`) the game's own cues, and the
// one sound of the combat pack that lies over them (src/audio/combat-events.ts). Pure.

import type { CombatSound } from '../audio/combat-sounds.ts'
import { BEAT } from './bending-signature-world.ts'
import type { BendFx } from './bending-world.ts'
import type { Cue, CueAt } from './element-sfx.ts'

type Say = readonly [cue: Cue, size: number, delay?: number]
interface Voice {
  cues: readonly Say[]
  pack?: readonly [CombatSound, number]
}
type Beats = Partial<Record<number, Voice>>

const v = (pack: Voice['pack'] | null, ...cues: Say[]): Voice => ({ cues, pack: pack ?? undefined })

const VOICES: Record<string, Beats> = {
  'stone-jaws': {
    [BEAT.begin]: v(['earth-rumble', 0.7], ['quake', 0.6], ['grind', 0.6, 0.05]),
    [BEAT.open]: v(['earth-pillar', 1.2], ['groan', 1.2], ['crumble', 0.8, 0.06]),
    [BEAT.main]: v(['earth-slab', 1.5], ['quake', 1.4], ['crumble', 1.1, 0.05]),
    [BEAT.last]: v(['earth-shatter', 1.2], ['crumble', 1.1]),
  },
  'falling-mountain': {
    [BEAT.begin]: v(['earth-pillar', 1.3], ['groan', 1.3], ['quake', 0.8, 0.05]),
    [BEAT.open]: v(null, ['grind', 0.9], ['blade', 0.7, 0.05]),
    [BEAT.main]: v(['ground-pound', 1.4], ['quake', 1.5], ['crumble', 1.3, 0.06]),
    [BEAT.last]: v(['earth-shatter', 1], ['crumble', 0.9]),
  },
  'magma-rift': {
    [BEAT.begin]: v(['earth-rumble', 0.9], ['groan', 0.8], ['quake', 0.6, 0.05]),
    [BEAT.main]: v(['earth-shatter', 1.4], ['quake', 1.2], ['sizzle', 1.1, 0.05]),
    [BEAT.small]: v(null, ['sizzle', 0.4]),
    [BEAT.last]: v(null, ['crumble', 0.7], ['sizzle', 0.7, 0.05]),
  },
  'serpent-tide': {
    [BEAT.begin]: v(['water-jet', 0.9], ['wave', 1.1], ['pull', 0.8, 0.05]),
    [BEAT.open]: v(['water-wave', 1], ['wave', 1.2], ['hiss', 0.6, 0.05]),
    [BEAT.main]: v(['water-wave', 1.5], ['splash', 1.5], ['wave', 1.2, 0.06]),
  },
  'hail-lances': {
    [BEAT.begin]: v(['ice-freeze', 1.2], ['pull', 0.6], ['crack', 0.7, 0.2]),
    [BEAT.small]: v(['ice-shatter', 0.5], ['shatter', 0.5]),
    [BEAT.main]: v(['ice-shatter', 1.4], ['shatter', 1.2], ['quake', 0.6, 0.03]),
    [BEAT.last]: v(['ice-shatter', 0.7], ['shatter', 0.6]),
  },
  maelstrom: {
    [BEAT.begin]: v(['water-wave', 0.9], ['wave', 1.1], ['pull', 0.9, 0.06]),
    [BEAT.small]: v(null, ['wave', 0.6]),
    [BEAT.main]: v(['water-jet', 1.4], ['splash', 1.5], ['wave', 1.3, 0.05]),
    [BEAT.last]: v(null, ['splash', 1]),
  },
  'twin-dragons': {
    [BEAT.begin]: v(['fire-crescent', 1.3], ['ignite', 1.2], ['flame', 1.2, 0.05]),
    [BEAT.main]: v(['fire-burst', 1.5], ['boom', 1.3], ['fireHit', 1.1, 0.04]),
  },
  'ball-lightning': {
    [BEAT.begin]: v(['lightning-crack', 0.8], ['ignite', 0.5], ['hiss', 0.7, 0.04]),
    [BEAT.small]: v(['lightning-crack', 0.7], ['hiss', 0.4]),
    [BEAT.main]: v(['thunderbolt', 1.2], ['boom', 1.3], ['fireHit', 0.8, 0.04]),
  },
  'fire-whirl': {
    [BEAT.begin]: v(['fire-crescent', 0.9], ['ignite', 0.9], ['flame', 0.9, 0.05]),
    [BEAT.open]: v(['fire-burst', 1.4], ['flame', 1.5], ['rustle', 1.1, 0.05]),
    [BEAT.main]: v(['fire-burst', 1.5], ['boom', 1.2], ['flame', 1.3, 0.05]),
  },
  downburst: {
    [BEAT.begin]: v(['air-updraft', 0.7], ['rustle', 0.9]),
    [BEAT.main]: v(['air-cyclone', 1.4], ['boom', 1], ['thump', 1.4, 0.02]),
  },
  'sky-prison': {
    [BEAT.begin]: v(['air-cyclone', 0.7], ['rustle', 0.9]),
    [BEAT.open]: v(['air-updraft', 1.3], ['thump', 0.9], ['rustle', 1.2, 0.05]),
    [BEAT.last]: v(['air-blade', 1.4], ['thump', 1.3], ['rustle', 1.1, 0.05]),
  },
  thunderclap: {
    [BEAT.small]: v(['air-updraft', 0.6], ['pull', 0.6], ['rustle', 0.7, 0.03]),
    [BEAT.main]: v(['air-blade', 1.5], ['boom', 1.5], ['thump', 1.5, 0.02]),
  },
}

const voiceOf = (e: BendFx): Voice | null => (e.kind === 'sign' && e.type !== 'hit' && e.type !== 'block' ? (VOICES[e.move]?.[e.n] ?? null) : null)

/** The cues of a signature's beat, or null where the usual ones say it (a hit, a wall struck, one that was stopped). */
export function signCues(e: BendFx): CueAt[] | null {
  const s = voiceOf(e)
  return s && s.cues.map(([cue, size, delay = 0]) => ({ cue, size, delay }))
}

/** ... and the pack's sound over them; undefined: the usual one. */
export function signPack(e: BendFx): CueAt | null | undefined {
  const s = voiceOf(e)
  if (!s) return undefined
  return s.pack ? { cue: s.pack[0], size: s.pack[1] } : null
}

