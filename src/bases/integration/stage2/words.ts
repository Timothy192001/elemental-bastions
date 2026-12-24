// What the base screen says, from the numbers. Pure.
import { recipeById, type CraftBlock, type LoadoutPlace } from '../../blacksmith/crafting/index.ts'
import type { Resources, StatBlock, StatId } from '../../core/index.ts'
import { BUILDING_NAMES, getBuildingStats, type BuildingId, type UpgradeBlock } from '../../economy/upgrades/index.ts'
import { BONUS_CAPS, getSkill, type BonusId, type SkillNode, type UnlockBlock } from '../../progression/skills/index.ts'

const n = (v: number): string => Math.round(v).toLocaleString('en-US')
const times = (v: number): string => `\u00d7${v.toFixed(2)}`

export const costText = (c: Readonly<Resources>): string =>
  [c.gold ? `${n(c.gold)} gold` : '', c.essence ? `${n(c.essence)} essence` : ''].filter(Boolean).join(', ') || 'Free'

export function buildingText(id: BuildingId, level: number): string {
  switch (id) {
    case 'outer-walls': {
      const s = getBuildingStats(id, level)
      return `${n(s.hp)} health, shrugs off ${n(s.breachResistance * 100)}% of breaching`
    }
    case 'elemental-turrets': {
      const s = getBuildingStats(id, level)
      return `${n(s.damage)} damage, ${s.fireRate.toFixed(2)} shots a second, ${n(s.range)} m`
    }
    case 'blacksmith':
      return `forges up to tier ${Math.min(5, getBuildingStats(id, level).gearTier)}`
    case 'training-ground': {
      const s = getBuildingStats(id, level)
      return `room for ${n(s.troopCapacity)}, training pace ${times(s.trainSpeed)}`
    }
    case 'citadel-vault': {
      const s = getBuildingStats(id, level)
      return `holds ${n(s.goldCap)} gold, ${n(s.essenceCap)} essence`
    }
  }
}

export function upgradeBlockText(b: UpgradeBlock): string {
  if (b.reason === 'max-level') return 'As high as it goes.'
  if (b.reason === 'prerequisite') return `Needs ${BUILDING_NAMES[b.building]} level ${b.level}.`
  return `Missing ${costText(b.missing)}.`
}

export function craftBlockText(b: CraftBlock): string {
  if (b.reason === 'forge-tier') return `Needs a Blacksmith that forges tier ${b.needs}.`
  if (b.reason === 'resources') return `Missing ${costText(b.missing)}.`
  return b.reason === 'max-tier' ? 'As good as it gets.' : ''
}

export function unlockBlockText(b: UnlockBlock, node: SkillNode, unlocked: readonly string[]): string {
  if (b === 'needs-points') return 'Not enough Skill Points.'
  if (b !== 'needs-skill') return ''
  return `Needs ${node.requires.filter((r) => !unlocked.includes(r)).map((r) => getSkill(r)?.name).join(' and ')}.`
}

const BONUS_TEXT: Readonly<Record<BonusId, string>> = {
  heroDamage: 'hero damage', heroHealth: 'hero health', cooldownCut: 'shorter cool-downs', stamina: 'stamina', healing: 'healing',
  squadDefense: 'squad defense', squadSpeed: 'squad speed', squadDamage: 'squad damage', siegeDamage: 'siege damage',
  baseDefense: 'base defense', income: 'gold and essence from sieges',
}

/** The bonuses today's fights use (rules.ts `heroEdge`, and a siege's pay). The rest is ready for the base sieges. */
export const LIVE_BONUSES: readonly BonusId[] = ['heroDamage', 'heroHealth', 'healing', 'income']

/** What a skill adds, and whether that waits for the base sieges. */
export function bonusText(node: SkillNode): string {
  const ids = (Object.keys(BONUS_CAPS) as BonusId[]).filter((id) => node.bonuses?.[id])
  const text = ids.map((id) => `+${node.bonuses![id]}% ${BONUS_TEXT[id]}`)
  const waits = !ids.some((id) => LIVE_BONUSES.includes(id))
  if (node.tactic) text.unshift('A squad order')
  return text.length ? `${text.join(', ')}${waits ? ', from the first base sieges on' : ''}.` : ''
}

export const effectText = (e: Readonly<StatBlock>): string =>
  (Object.keys(e) as StatId[]).filter((s) => e[s]).map((s) => `${e[s] > 0 ? '+' : '\u2212'}${Math.abs(e[s])}% ${s}`).join(', ') || 'Nothing yet'

export const PLACE_NAMES: Readonly<Record<LoadoutPlace, string>> = { weapon: 'Weapon', gadget1: 'Gadget 1', gadget2: 'Gadget 2', armor: 'Army armor' }
export const pieceName = (id: string | null): string => (id && recipeById(id)?.name) || 'Empty'
