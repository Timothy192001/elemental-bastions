// The Siege Champions: who they are and what they do. The four the game has come from its own tables; a new one is an
// entry in `NEW_BOSSES`.
// (Those tables' own files, which need neither Three nor a page; the folder's index does.)
import { BOSS_ATTACKS, type BossAttack, type ZonePlan } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { BOSS, SIEGE_BOSSES, levelOf, type BossIdentity } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { factionId } from './factions.ts'
import { checkTable, color, flag, list, lookup, number, oneOf, optional, positive, shape, slug, span, text } from './schema.ts'

export interface BossEntry extends BossIdentity {
  readonly id: string
  readonly faction: FactionId
  readonly attacks: readonly BossAttack[]
}

/** Champions the game does not have yet. A faction may have more than one. */
export const NEW_BOSSES: readonly BossEntry[] = []

const idOf = (name: string): string => name.toLowerCase().replaceAll(' ', '-')

export const BOSSES: readonly BossEntry[] = [
  ...FACTION_IDS.map((faction) => ({ id: idOf(SIEGE_BOSSES[faction].name), faction, ...SIEGE_BOSSES[faction], attacks: BOSS_ATTACKS[faction] })),
  ...NEW_BOSSES,
]

export const bossById = lookup(BOSSES)

/** An entry's health at a level (1-10), by the rule the game's own champions follow. */
export const bossEntryHealth = (b: Pick<BossEntry, 'tough'>, level: number): number => Math.round(BOSS.hp * b.tough * (1 + BOSS.perLevel.hp * (levelOf(level) - 1)))

const zone = shape<ZonePlan>({
  shape: oneOf(['disc', 'ring', 'cone', 'lane']),
  ahead: optional(number()), side: optional(number()), turn: optional(number()),
  inner: optional(number(0)), outer: positive, half: optional(positive), delay: optional(number(0)),
})
const attack = shape<BossAttack>({
  id: slug, name: text(32),
  // (a blow with less warning than this cannot be answered)
  windup: number(0.5, 6), recover: number(0.2, 6), cool: positive,
  reach: span(0), phase: oneOf([1, 2]), damage: positive, knock: number(0),
  effect: oneOf(['slow', 'stagger', 'burn', 'launch']), effectTime: positive, leap: optional(flag), zones: list(zone, 1),
})
const boss = shape<BossEntry>({
  id: slug, faction: factionId, name: text(32), title: text(48),
  height: number(1.8, 12), speed: positive, turn: positive, stride: positive, radius: positive, tough: positive, glow: color,
  attacks: list(attack, 1),
})

export function checkBosses(entries: readonly BossEntry[]): string[] {
  return [
    ...checkTable('boss', entries, boss, (b, path) => {
      const wrong: string[] = []
      if (!b.attacks.some((a) => a.phase === 1)) wrong.push(`${path}.attacks: none it can use from the start (phase 1)`)
      for (const a of b.attacks) for (const z of a.zones) {
        const at = `${path} attack '${a.id}'`
        if ((z.inner ?? 0) >= z.outer) wrong.push(`${at}: a zone's inner ${z.inner} is not below its outer ${z.outer}`)
        if ((z.shape === 'cone' || z.shape === 'lane') && !z.half) wrong.push(`${at}: a ${z.shape} needs its half width`)
      }
      return wrong
    }),
    ...checkTable('attack', entries.flatMap((b) => (Array.isArray(b?.attacks) ? b.attacks : [])), () => []),
  ]
}
