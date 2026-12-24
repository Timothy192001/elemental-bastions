// The traps round the War Gate. Those the game has come from its own catalogue; a new one is an entry in `NEW_TRAPS`.
// (The catalogue's own file, not the folder's index: that one brings the traps' drawing with it.)
import { DEFENSE_TRAPS, type DefenseTrapSpec, type TrapArea } from '../../bases/city-expansion/base-defense-traps/trapCatalog.ts'
import { price } from './buildings.ts'
import { factionId } from './factions.ts'
import { checkTable, flag, lookup, number, oneOf, orNull, positive, shape, slug, text } from './schema.ts'

export interface TrapEntry extends DefenseTrapSpec {
  readonly id: string
}

/** Traps the game does not have yet. Copy an entry's shape from its catalogue. */
export const NEW_TRAPS: readonly TrapEntry[] = []

export const TRAPS: readonly TrapEntry[] = [...Object.entries(DEFENSE_TRAPS).map(([id, spec]) => ({ id, ...spec })), ...NEW_TRAPS]

export const trapById = lookup(TRAPS)

const area = shape<TrapArea>({ hx: number(0, 12), hz: number(0, 12), r: number(0, 12) })
const trap = shape<TrapEntry>({
  id: slug,
  name: text(24),
  faction: factionId,
  about: text(),
  cost: price,
  footprint: area,
  trigger: area,
  reach: area,
  setup: number(0, 60),
  fuse: number(0, 10),
  active: positive,
  every: number(0),
  cooldown: positive,
  damage: number(0),
  slow: orNull(shape<NonNullable<DefenseTrapSpec['slow']>>({ share: number(0, 1), linger: number(0), always: flag })),
  launch: number(0),
  knock: number(0),
  shove: oneOf(['out', 'forward']),
  solid: flag,
  // (which sounds there are is the type's to say)
  sounds: shape<DefenseTrapSpec['sounds']>({ trigger: text(24), fire: text(24) }),
})

export function checkTraps(entries: readonly TrapEntry[]): string[] {
  return checkTable('trap', entries, trap, (t, path) => {
    const wrong: string[] = []
    const { trigger, reach } = t
    if (t.cost.gold + t.cost.essence <= 0) wrong.push(`${path}.cost: it costs nothing`)
    if (trigger.hx + trigger.hz + trigger.r <= 0) wrong.push(`${path}.trigger: nobody can step on it`)
    // (whoever sets it off has to be hit by it)
    if (trigger.hx + trigger.r > reach.hx + reach.r || trigger.hz + trigger.r > reach.hz + reach.r) wrong.push(`${path}.reach: smaller than its trigger`)
    if (t.every > t.active) wrong.push(`${path}.every: longer than it is on`)
    if (!t.slow && t.damage + t.launch + t.knock <= 0) wrong.push(`${path}: it does nothing to anybody`)
    return wrong
  })
}
