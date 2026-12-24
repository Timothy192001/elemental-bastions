// Four enemy fortresses for the two-stage siege. The plans and rules are pure; `buildEnemyFortress` draws one.
import type { FactionId } from '../../core/index.ts'
import { flameObsidianKeep } from './flameObsidianKeep.ts'
import { galeCliffMonastery } from './galeCliffMonastery.ts'
import { stoneTerracedBastion } from './stoneTerracedBastion.ts'
import { tideGlacierCitadel } from './tideGlacierCitadel.ts'
import type { EnemyFortress } from './types.ts'

export { flameObsidianKeep, galeCliffMonastery, stoneTerracedBastion, tideGlacierCitadel }
export { FORT, LANE_PARTS, assembleFortress } from './assemble.ts'
export * from './rules.ts'
export type * from './types.ts'
export { buildEnemyFortress, type FortressModel, type FortressModelOptions } from './model/index.ts'

export const ENEMY_FORTRESSES: Readonly<Record<FactionId, EnemyFortress>> = {
  stone: stoneTerracedBastion,
  flame: flameObsidianKeep,
  gale: galeCliffMonastery,
  tide: tideGlacierCitadel,
}

export const enemyFortress = (faction: FactionId): EnemyFortress => ENEMY_FORTRESSES[faction]
