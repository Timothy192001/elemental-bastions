// Pure: the four factions, their stats and what the picker reads out of them. No DOM here, so node can test it.

export type Faction = 'stone' | 'tide' | 'flame' | 'gale'
export type StatKey = 'power' | 'defense' | 'agility' | 'health' | 'recovery' | 'endurance'
export type FactionStats = Record<StatKey, number>
/** What a host may pass in: any faction, any stat; the rest comes from DEFAULT_STATS. */
export type StatOverrides = Partial<Record<Faction, Partial<FactionStats>>>

export const FACTIONS: readonly Faction[] = ['stone', 'tide', 'flame', 'gale']

export const STATS: readonly { key: StatKey; label: string }[] = [
  { key: 'power', label: 'Power' },
  { key: 'defense', label: 'Defense' },
  { key: 'agility', label: 'Agility' },
  { key: 'health', label: 'Health' },
  { key: 'recovery', label: 'Recovery / Strategy' },
  { key: 'endurance', label: 'Endurance' },
]

/** Every faction spends the same number of points. */
export const STAT_TOTAL = 420

export const DEFAULT_STATS: Readonly<Record<Faction, Readonly<FactionStats>>> = {
  stone: { power: 85, defense: 95, agility: 45, health: 70, recovery: 60, endurance: 65 },
  tide: { power: 45, defense: 70, agility: 65, health: 95, recovery: 85, endurance: 60 },
  flame: { power: 95, defense: 65, agility: 70, health: 60, recovery: 45, endurance: 85 },
  gale: { power: 55, defense: 45, agility: 95, health: 50, recovery: 95, endurance: 80 },
}

export const PICKER = {
  /** A stat this high is listed under "Strong in", one this low under "Lower in". */
  strong: 80,
  lower: 60,
  /** Seconds a bar takes to fill, and how much later each bar starts than the one above it. */
  fill: 0.55,
  stagger: 0.05,
}

export const FACTION_INFO: Readonly<Record<Faction, { name: string; color: string; lore: string }>> = {
  stone: { name: 'Stone', color: '#7fc45a', lore: 'We do not chase the storm. We outlast it.' },
  tide: { name: 'Tide', color: '#4aa8f0', lore: 'Every wave falls back, and returns stronger.' },
  flame: { name: 'Flame', color: '#ff6a3c', lore: 'One spark, one breath, and the field is ours.' },
  gale: { name: 'Gale', color: '#d6e6f2', lore: 'You heard us arrive? Then we have already left.' },
}

/** The full table: defaults with the host's numbers over them, whole and within 0-100. Nonsense keeps the default. */
export function resolveStats(over: StatOverrides = {}): Record<Faction, FactionStats> {
  const out = {} as Record<Faction, FactionStats>
  for (const f of FACTIONS) {
    out[f] = { ...DEFAULT_STATS[f] }
    for (const { key } of STATS) {
      const v = over[f]?.[key]
      if (typeof v === 'number' && Number.isFinite(v)) out[f][key] = Math.round(Math.min(100, Math.max(0, v)))
    }
  }
  return out
}

export function statTotal(s: Readonly<FactionStats>): number {
  return STATS.reduce((sum, { key }) => sum + s[key], 0)
}

/** Labels of the strong stats, best first. */
export function strongIn(s: Readonly<FactionStats>): string[] {
  return STATS.filter(({ key }) => s[key] >= PICKER.strong).sort((a, b) => s[b.key] - s[a.key]).map((x) => x.label)
}

/** Labels of the low stats, lowest first. */
export function lowerIn(s: Readonly<FactionStats>): string[] {
  return STATS.filter(({ key }) => s[key] <= PICKER.lower).sort((a, b) => s[a.key] - s[b.key]).map((x) => x.label)
}

/** What bar `index` shows `t` seconds after its faction was picked, coming from `from`. */
export function barAt(from: number, to: number, t: number, index: number): number {
  const u = Math.min(1, Math.max(0, (t - index * PICKER.stagger) / PICKER.fill))
  return from + (to - from) * (1 - (1 - u) ** 3)
}

/** Seconds until every bar stands still. */
export const FILL_TIME = PICKER.fill + PICKER.stagger * (STATS.length - 1)

export type KeyAct = { select: Faction } | 'confirm' | 'cancel' | null

/** What a key does, given the selected faction. */
export function keyAct(key: string, selected: Faction, canCancel: boolean): KeyAct {
  const at = FACTIONS.indexOf(selected)
  const n = FACTIONS.length
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': return { select: FACTIONS[(at + 1) % n] }
    case 'ArrowLeft': case 'ArrowUp': return { select: FACTIONS[(at + n - 1) % n] }
    case 'Home': return { select: FACTIONS[0] }
    case 'End': return { select: FACTIONS[n - 1] }
    case '1': case '2': case '3': case '4': return { select: FACTIONS[Number(key) - 1] }
    case 'Enter': return 'confirm'
    case 'Escape': return canCancel ? 'cancel' : null
    default: return null
  }
}

/** One visit to the picker: what is selected, and a choice that can be made only once. */
export class PickSession {
  selected: Faction
  private done = false

  constructor(selected: Faction) {
    this.selected = selected
  }

  /** The faction chosen, the first time; null ever after. */
  confirm(): Faction | null {
    if (this.done) return null
    this.done = true
    return this.selected
  }
}
