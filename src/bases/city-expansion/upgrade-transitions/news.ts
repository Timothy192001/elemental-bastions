// What an upgrade says: the banner's words, from what was bought. Pure: no DOM.
import { BUILDING_NAMES, getBuildingStats, type BuildingId } from '../../economy/upgrades/index.ts'

export type UpgradeKind = 'building' | 'walls' | 'city'

/** One of the five structures of `economy/upgrades`; its gains are worked out from the levels. */
export interface BuildingNews {
  kind: 'building'
  id: BuildingId
  from: number
  to: number
}

/** The city wall going up a tier (1-5). */
export interface WallNews {
  kind: 'walls'
  tier: number
  /** What it brings: "Iron-Bound Gate". */
  unlocked?: readonly string[]
}

/** The whole city going up a level (1-5). */
export interface CityNews {
  kind: 'city'
  level: number
  /** New districts and places, the most exciting first. */
  unlocked?: readonly string[]
  /** How many more soldiers the city can hold. */
  soldiers?: number
}

export type UpgradeNews = BuildingNews | WallNews | CityNews

export interface BannerText {
  title: string
  /** What it brings; empty if there is nothing to tell. */
  detail: string
  /** Both in one line, for a screen reader and for a log. */
  line: string
  /** Shown while the work goes on. */
  working: string
}

/** Names told in full; the rest are counted. */
const NAMES_SHOWN = 2

const percent = (to: number, from: number): number => Math.round((to / from - 1) * 100)

/** "A", "A & B", "A, B & C". */
export function listed(parts: readonly string[]): string {
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} & ${parts[parts.length - 1]}`
}

/** What a structure gives at `to` that it did not at `from`, the two that matter most. */
export function buildingGains(id: BuildingId, from: number, to: number): string[] {
  const out: string[] = []
  const more = (n: number, what: string, unit = ''): void => {
    if (n > 0) out.push(`+${n.toLocaleString('en-US')}${unit} ${what}`)
  }
  switch (id) {
    case 'outer-walls': {
      const a = getBuildingStats(id, from), b = getBuildingStats(id, to)
      more(b.hp - a.hp, 'Wall Health')
      more(Math.round((b.breachResistance - a.breachResistance) * 100), 'Breach Resistance', '%')
      break
    }
    case 'elemental-turrets': {
      const a = getBuildingStats(id, from), b = getBuildingStats(id, to)
      more(percent(b.damage * b.fireRate, a.damage * a.fireRate), 'Turret Firepower', '%')
      more(Math.round((b.range - a.range) * 10) / 10, 'Range', ' m')
      break
    }
    case 'blacksmith': {
      const a = getBuildingStats(id, from), b = getBuildingStats(id, to)
      if (b.gearTier > a.gearTier) out.push(`Tier ${b.gearTier} Gear`)
      more(percent(b.forgeSpeed, a.forgeSpeed), 'Forging Speed', '%')
      break
    }
    case 'training-ground': {
      const a = getBuildingStats(id, from), b = getBuildingStats(id, to)
      more(b.troopCapacity - a.troopCapacity, 'Soldiers')
      more(percent(b.trainSpeed, a.trainSpeed), 'Training Speed', '%')
      break
    }
    case 'citadel-vault': {
      const a = getBuildingStats(id, from), b = getBuildingStats(id, to)
      more(b.goldCap - a.goldCap, 'Gold Storage')
      more(b.essenceCap - a.essenceCap, 'Essence Storage')
      break
    }
  }
  return out
}

function unlockedText(names: readonly string[] = [], soldiers = 0): string {
  const parts = names.slice(0, NAMES_SHOWN)
  // (one name over is told too: "1 More" says less in as many words)
  if (names.length === NAMES_SHOWN + 1) parts.push(names[NAMES_SHOWN])
  else if (names.length > NAMES_SHOWN) parts.push(`${names.length - NAMES_SHOWN} More`)
  if (soldiers > 0) parts.push(`+${Math.round(soldiers).toLocaleString('en-US')} Soldiers`)
  return parts.length ? `${listed(parts)} Unlocked` : ''
}

export function bannerText(news: UpgradeNews): BannerText {
  let title: string, detail: string, working: string
  switch (news.kind) {
    case 'building':
      title = `${BUILDING_NAMES[news.id]} Upgraded to Level ${news.to}`
      detail = listed(buildingGains(news.id, news.from, news.to))
      working = `Building: ${BUILDING_NAMES[news.id]}`
      break
    case 'walls':
      title = `City Walls Raised to Tier ${news.tier}`
      detail = unlockedText(news.unlocked)
      working = 'Raising the walls'
      break
    case 'city':
      title = `City Expanded to Level ${news.level}`
      detail = unlockedText(news.unlocked, news.soldiers)
      working = 'Expanding the city'
  }
  return { title, detail, line: detail ? `${title} — ${detail}` : title, working }
}

/** The part of a city's unlock delta (`computeUnlockDelta` of the growing city) that is read here. */
export interface UnlockDeltaLike {
  toTier: number
  unlocked: readonly { name: string; category?: string }[]
  stats?: { garrison?: { change: number } }
}

const TOLD_FIRST = ['landmark', 'district', 'building', 'ground', 'defence']

/** City news from such a delta: landmarks and districts first, walls last. */
export function cityNews(delta: UnlockDeltaLike): CityNews {
  const rank = (c = ''): number => (TOLD_FIRST.indexOf(c) + TOLD_FIRST.length + 1) % (TOLD_FIRST.length + 1)
  const names = delta.unlocked.map((u, i) => ({ ...u, i })).sort((a, b) => rank(a.category) - rank(b.category) || a.i - b.i)
  return { kind: 'city', level: delta.toTier, unlocked: names.map((u) => u.name), soldiers: delta.stats?.garrison?.change ?? 0 }
}
