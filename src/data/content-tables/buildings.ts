// What a base can be built from. The pieces the base builder has come from its own catalogue, so the two never differ;
// a new one is an entry in `NEW_BUILDINGS`.
// (The catalogue's own file, not the folder's index: that one brings the builder's drawing with it.)
import { CATEGORIES, PIECES, type PieceDef } from '../../bases/city-expansion/base-builder/catalog.ts'
import type { Resources } from '../../bases/core/index.ts'
import { checkTable, flag, lookup, oneOf, optional, positive, shape, slug, span, text, whole, type Check } from './schema.ts'

export interface BuildingEntry extends Omit<PieceDef, 'kind'> {
  readonly id: string
}

/** Buildings the base builder does not have yet. Copy an entry's shape from its catalogue. */
export const NEW_BUILDINGS: readonly BuildingEntry[] = []

export const BUILDINGS: readonly BuildingEntry[] = [
  ...Object.values(PIECES).map(({ kind, ...piece }) => ({ id: kind, ...piece })),
  ...NEW_BUILDINGS,
]

export const buildingById = lookup(BUILDINGS)

export const price: Check = shape<Resources>({ gold: whole(), essence: whole() })

const building = shape<BuildingEntry>({
  id: slug,
  category: oneOf(CATEGORIES.map((c) => c.id)),
  name: text(24),
  w: whole(1, 12),
  d: whole(1, 12),
  height: positive,
  cost: price,
  limit: whole(1),
  variants: whole(1),
  passage: optional(span(0)),
  runs: optional(flag),
})

export function checkBuildings(entries: readonly BuildingEntry[]): string[] {
  return checkTable('building', entries, building, (b, path) => [
    ...(b.cost.gold + b.cost.essence > 0 ? [] : [`${path}.cost: it costs nothing`]),
    ...(!b.passage || (b.passage.every(Number.isInteger) && b.passage[1] <= b.w) ? [] : [`${path}.passage: has to be whole cells within its ${b.w}`]),
  ])
}
