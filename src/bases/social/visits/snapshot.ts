// What a visitor is shown of somebody else's base (pure): enough to draw it and walk in it, and nothing private, such
// as what the owner has in the purse. A snapshot is a frozen copy: nothing a visitor does can reach the owner's base.
import { nameProblem, tidyName } from '../../../game/account.ts'
import type { FactionId } from '../../core/index.ts'
import { normalizeBasesSave, type BasesSave } from '../../factions/save/index.ts'
import { starterBaseLayout, type BaseLayout } from '../../layout/index.ts'

export const SNAPSHOT_VERSION = 1

export interface BaseSnapshot {
  readonly version: number
  /** The base's public id: what `VisitSource.load` was asked for. */
  readonly id: string
  readonly owner: string
  readonly faction: FactionId
  /** The layout's seed: with the faction it gives the same base on every device. */
  readonly seed: number
  readonly level: number
  readonly hero: Readonly<BasesSave['hero']>
  /** The base is being fought over: no visitors. */
  readonly underSiege: boolean
}

/** A value and everything in it made read-only. Only for values nobody else holds. */
export function freezeDeep<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const v of Object.values(value)) freezeDeep(v)
  }
  return value
}

export const isBaseId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v)

/** The player's own base as others may see it; null while no faction is chosen. */
export function takeBaseSnapshot(save: BasesSave, who: { id: string; owner: string; seed: number; underSiege?: boolean }): BaseSnapshot | null {
  return readBaseSnapshot({
    version: SNAPSHOT_VERSION,
    ...who,
    faction: save.faction,
    level: save.base.level,
    hero: save.hero,
  })
}

/** Anything received made a safe snapshot of its own, sharing nothing with `value`; null if it is not a base. */
export function readBaseSnapshot(value: unknown): BaseSnapshot | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (v.version !== SNAPSHOT_VERSION || !isBaseId(v.id) || !Number.isSafeInteger(v.seed)) return null
  // (the save's own rules make the faction, the levels and the outfit safe)
  const safe = normalizeBasesSave({ faction: v.faction, hero: v.hero, base: { level: v.level } })
  if (!safe?.faction) return null
  return freezeDeep({
    version: SNAPSHOT_VERSION,
    id: v.id,
    owner: typeof v.owner === 'string' && nameProblem(v.owner) === null ? tidyName(v.owner) : 'Ronin',
    faction: safe.faction,
    seed: v.seed as number,
    level: safe.base.level,
    hero: safe.hero,
    underSiege: v.underSiege === true,
  })
}

/** The snapshot's base, built anew and frozen. */
export function snapshotLayout(base: BaseSnapshot): BaseLayout {
  // (a copy first: the layout holds its faction's theme, which every base shares)
  return freezeDeep(structuredClone(starterBaseLayout(base.faction, base.seed)))
}
