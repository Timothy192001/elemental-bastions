// The light half of an arena: what the match setup and the game's rules need before anything is fetched. Takes the
// first lines of a manifest (its name, bounds and light) and gives the game's own `MapDef`. No three.js scene here.
import type { MapDef } from '../game/map-defs.ts'
import type { ElementId } from '../game/elements.ts'
import type { SkyLook } from '../game/sky.ts'
import { fieldSize, nearestTime, toBastionsSky } from './forge/runtime/adapters/elemental-bastions.ts'
import type { MapManifest } from './forge/runtime/types.ts'
import type { ArenaCard } from './format.ts'
import type { ForgeArena } from './types.ts'

type Rgb = [number, number, number]
const each = <T>(value: () => T): Record<ElementId, T> => ({ earth: value(), fire: value(), air: value(), water: value() })

export function arenaSky(card: ArenaCard): SkyLook {
  return toBastionsSky(card.environment)
}

/**
 * The map the game plays. An arena takes the duels (Duel, Trial, Trial 2) on its middle, and Last Stand with the
 * horde coming in from all four sides: that needs 20 m of field outside the square the heroes hold.
 */
export function arenaMapDef(card: ArenaCard, forge: ForgeArena): MapDef {
  const { fieldLimit, worldHalf, shortest } = fieldSize(card as MapManifest)
  const half = shortest - 20
  // the hidden cores (no arena shows them but Last Stand's own) wait in the corners, out of everybody's way
  const camp = shortest - 2
  return {
    id: card.id,
    name: card.name,
    blurb: card.description ?? `${card.biome.name}, made in Map Forge.`,
    short: card.biome.name,
    worldHalf,
    fieldLimit,
    bases: { earth: { x: -camp, z: -camp }, fire: { x: camp, z: -camp }, air: { x: -camp, z: camp }, water: { x: camp, z: camp } },
    // never stood on: heights come from `forge.heightAt`
    terrain: { hills: [], seed: { x: 0, z: 0 }, plateauHeight: 0, plateauRadius: 0, plateauRamp: 1, rimHeight: 0, rimInset: 4, rimWidth: 20 },
    ridges: [],
    hazards: [],
    lagoon: null,
    centrePost: card.name,
    arena: { half, gate: Math.max(6, Math.min(14, half)) },
    plants: { trees: 0 },
    ground: { dry: 1 },
    modes: ['stand', 'duel', 'trial', 'trial2'],
    look: {
      land: each(() => ({ ground: [92, 112, 58] as Rgb, groundAlt: [124, 108, 74] as Rgb })),
      bomb: 0,
      triplanar: false,
      fields: each(() => [{ kind: 'green' as const, share: 0.5 }, { kind: 'gold' as const, share: 0.5 }]),
      fieldSize: 46,
      oldMeadow: true,
      // the built-in time nearest to the arena's own light picks the birdsong and the colour grade
      time: nearestTime(card.environment),
    },
    forge,
  }
}
