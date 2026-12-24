// What each wave of a siege is made of: the units, the order the waves come in, and how big they grow. Pure: the same
// options and the same seed give the same waves. How a battle goes changes numbers and pace, never health or damage.
import { RIVALS, rivalFullName } from '../../../game/rival.ts'
import { ROSTER, type TroopRole, type TroopTier } from '../../army/roster/index.ts'
import { clamp, toElement, type FactionId, type Rng } from '../../core/index.ts'
import { LANE_IDS, type LaneId } from '../../siege/field/index.ts'

export type WaveUnit = 'vanguard' | 'shieldbearer' | 'elementalist' | 'breacher' | 'ram' | 'catapult' | 'champion'

export interface UnitDef {
  name: string
  plural: string
  /** The army's own role (`army/roster`); null for engines and the champion. */
  role: TroopRole | null
  /** What one is worth at tier 1: waves are measured by the sum. */
  threat: number
  /** Where it goes: 'any' of the wave's roads, the 'gate', or the 'flank' roads. */
  road: 'any' | 'gate' | 'flank'
  shape: 'wedge' | 'line' | 'column'
}

export const WAVE_UNITS: Readonly<Record<WaveUnit, UnitDef>> = {
  vanguard: { name: 'Vanguard', plural: 'Vanguard', role: 'vanguard', threat: 1, road: 'any', shape: 'wedge' },
  shieldbearer: { name: 'Shieldbearer', plural: 'Shieldbearers', role: 'shieldbearer', threat: 1.3, road: 'any', shape: 'line' },
  elementalist: { name: 'Elementalist', plural: 'Elementalists', role: 'ranged', threat: 1.4, road: 'any', shape: 'line' },
  breacher: { name: 'Breacher', plural: 'Breachers', role: 'breacher', threat: 1.3, road: 'any', shape: 'column' },
  ram: { name: 'Battering ram', plural: 'Battering rams', role: null, threat: 5, road: 'gate', shape: 'column' },
  catapult: { name: 'Catapult', plural: 'Catapults', role: null, threat: 5, road: 'flank', shape: 'column' },
  champion: { name: 'Siege Champion', plural: 'Siege Champion', role: null, threat: 12, road: 'gate', shape: 'column' },
}

export type WaveKind = 'vanguard' | 'elementalists' | 'rams' | 'catapults' | 'all-arms' | 'champion'

export interface WaveTemplate {
  title: string
  /** What the defender can do about it, in one line. */
  hint: string
  /** Shares of the soldiers. */
  mix: Readonly<Partial<Record<WaveUnit, number>>>
  /** Which engines come with it. */
  engines: readonly ('ram' | 'catapult')[]
  /** Roads it comes by. */
  roads: 1 | 2 | 3
}

export const WAVE_TEMPLATES: Readonly<Record<WaveKind, WaveTemplate>> = {
  vanguard: { title: 'The Vanguard', hint: 'Foot soldiers on one road. Meet them there.', mix: { vanguard: 3, shieldbearer: 1 }, engines: [], roads: 1 },
  elementalists: { title: 'Elementalists', hint: 'They throw from afar. Take the upper walls and strike first.', mix: { elementalist: 3, shieldbearer: 1, vanguard: 1 }, engines: [], roads: 2 },
  rams: { title: 'Rams at the Gate', hint: 'Rams make for the War Gate. Break them on the road.', mix: { vanguard: 2, shieldbearer: 2, breacher: 1 }, engines: ['ram'], roads: 2 },
  catapults: { title: 'Catapults', hint: 'Catapults stand off on the flanks. Turn your cannons on them.', mix: { elementalist: 2, vanguard: 2, shieldbearer: 1 }, engines: ['catapult'], roads: 3 },
  'all-arms': { title: 'The Whole Host', hint: 'Every road at once. Keep somebody back for the gate.', mix: { vanguard: 2, elementalist: 2, shieldbearer: 1, breacher: 1 }, engines: ['ram', 'catapult'], roads: 3 },
  champion: { title: 'The Siege Champion', hint: 'Their champion leads. Fell them and the host breaks.', mix: { vanguard: 2, shieldbearer: 1, elementalist: 2 }, engines: ['ram'], roads: 3 },
}

/** Every number of the waves' size. */
export const WAVES = {
  /** Threat of the first wave at base level 1, and more a level. */
  first: { base: 9, perLevel: 1.5 },
  /** Each wave aims for this many times the one before, and never comes with less than `least` times. */
  grow: 1.24,
  least: 1.08,
  /** Trophies: the host's size at none, and at `top`. */
  trophies: { low: 0.85, high: 1.2, top: 4000 },
  /** A second ram or catapult from this base level. */
  secondEngine: 6,
  /** Most soldiers in one squad. */
  squad: ROSTER.squadSize,
  /** The champion calls for help at these shares of health, each time a squad this big. */
  calls: { at: [0.6, 0.3], size: 4 },
} as const

/** The waves in order. Small bases meet four, large ones six; the champion is always the last. */
export function waveOrder(level: number): WaveKind[] {
  if (level <= 2) return ['vanguard', 'elementalists', 'rams', 'champion']
  if (level <= 6) return ['vanguard', 'elementalists', 'rams', 'catapults', 'champion']
  return ['vanguard', 'elementalists', 'rams', 'catapults', 'all-arms', 'champion']
}

export interface WaveGroup {
  unit: WaveUnit
  count: number
  tier: TroopTier
}

/** One squad, engine or champion of a wave. */
export interface WaveSquad extends WaveGroup {
  lane: LaneId
}

export interface WavePlan {
  /** From 1. */
  number: number
  of: number
  kind: WaveKind
  title: string
  hint: string
  /** What comes, engines and champion first: this is what the banner announces. */
  groups: WaveGroup[]
  /** The same, as squads, in the order they come. */
  squads: WaveSquad[]
  /** The roads it comes by, from the attackers' left. */
  lanes: LaneId[]
  threat: number
  /** The champion's name; null in other waves. */
  champion: string | null
}

export interface WaveOptions {
  attacker: FactionId
  /** The defended base, 1-10. */
  level: number
  /** The attacker's. */
  trophies: number
}

/** The attacker's champion: the faction's rival captain, by the name the game already knows. */
export function championName(faction: FactionId): { name: string; full: string } {
  const el = toElement(faction)
  return { name: RIVALS[el].name, full: rivalFullName(el) }
}

export function waveTier(level: number): TroopTier {
  return level >= 8 ? 3 : level >= 4 ? 2 : 1
}

export function threatOf(g: WaveGroup): number {
  const u = WAVE_UNITS[g.unit]
  return g.count * u.threat * (u.role ? ROSTER.tierPower[g.tier] / ROSTER.tierPower[1] : 1)
}

/** What wave `i` (from 0) should be worth when nothing has happened yet. */
export function threatGoal(o: WaveOptions, i: number): number {
  const T = WAVES.trophies
  const k = T.low + (T.high - T.low) * clamp((o.trophies || 0) / T.top, 0, 1)
  return (WAVES.first.base + WAVES.first.perLevel * (o.level - 1)) * k * WAVES.grow ** i
}

/**
 * Wave `i` (from 0). `ease` is how the battle goes (1 as planned, less after a hard wave); `before` is the threat of the
 * last wave: whatever `ease` says, a wave is never smaller than the one before it.
 */
export function buildWave(o: WaveOptions, i: number, rng: Rng, ease = 1, before = 0): WavePlan {
  const order = waveOrder(o.level)
  const kind = order[i]
  const t = WAVE_TEMPLATES[kind]
  const tier = waveTier(o.level)
  const goal = Math.max(threatGoal(o, i) * ease, before * WAVES.least)

  const heavy: WaveGroup[] = []
  if (kind === 'champion') heavy.push({ unit: 'champion', count: 1, tier })
  // (the champion brings a ram only where the base is big enough to have met two)
  if (kind !== 'champion' || o.level >= WAVES.secondEngine) {
    for (const unit of t.engines) heavy.push({ unit, count: o.level >= WAVES.secondEngine && t.engines.length === 1 && kind !== 'champion' ? 2 : 1, tier })
  }
  // soldiers make up the rest, always whoever is furthest behind their share
  const units = Object.keys(t.mix) as WaveUnit[]
  const men: WaveGroup[] = units.map((unit) => ({ unit, count: 0, tier }))
  let threat = heavy.reduce((n, g) => n + threatOf(g), 0)
  for (let least = WAVES.squad; threat < goal || least > 0; least--) {
    let next = men[0]
    for (const g of men) if ((g.count + 1) / t.mix[g.unit]! < (next.count + 1) / t.mix[next.unit]!) next = g
    next.count++
    threat += threatOf({ ...next, count: 1 })
  }

  const lanes = pickLanes(t, heavy, rng)
  const groups = [...heavy, ...men.filter((g) => g.count > 0)]
  return {
    number: i + 1, of: order.length, kind, title: t.title, hint: t.hint, groups, squads: toSquads(heavy, men, lanes, rng), lanes, threat,
    champion: kind === 'champion' ? championName(o.attacker).full : null,
  }
}

const FLANKS: readonly LaneId[] = ['left', 'right']
/** The road that ends at the gate. */
const GATE: LaneId = 'center'

function pickLanes(t: WaveTemplate, heavy: readonly WaveGroup[], rng: Rng): LaneId[] {
  const pool = [...LANE_IDS]
  const out: LaneId[] = []
  if (heavy.some((g) => WAVE_UNITS[g.unit].road === 'gate')) out.push(...pool.splice(pool.indexOf(GATE), 1))
  while (out.length < t.roads) out.push(...pool.splice(Math.floor(rng() * pool.length), 1))
  return LANE_IDS.filter((l) => out.includes(l))
}

function toSquads(heavy: readonly WaveGroup[], men: readonly WaveGroup[], lanes: readonly LaneId[], rng: Rng): WaveSquad[] {
  const squads: WaveSquad[] = []
  let road = Math.floor(rng() * lanes.length)
  // kinds take turns, so shields walk among the others and not all in front
  const parts = men.map((g) => {
    const n = Math.ceil(g.count / WAVES.squad)
    return Array.from({ length: n }, (_, k) => Math.floor(g.count / n) + (k < g.count % n ? 1 : 0))
  })
  for (let k = 0; parts.some((p) => k < p.length); k++) {
    men.forEach((g, j) => {
      if (k < parts[j].length && parts[j][k] > 0) squads.push({ unit: g.unit, tier: g.tier, count: parts[j][k], lane: lanes[road++ % lanes.length] })
    })
  }
  // engines come behind the first squad; the champion once about half of the escort is out
  let side = Math.floor(rng() * 2)
  const engines: WaveSquad[] = []
  let champion: WaveSquad | null = null
  for (const g of heavy) {
    if (g.unit === 'champion') champion = { ...g, lane: GATE }
    else for (let n = 0; n < g.count; n++) engines.push({ ...g, count: 1, lane: WAVE_UNITS[g.unit].road === 'gate' ? GATE : FLANKS[side++ % 2] })
  }
  engines.forEach((e, n) => squads.splice(Math.min(squads.length, 1 + n * 2), 0, e))
  if (champion) squads.splice(Math.ceil(squads.length / 2), 0, champion)
  return squads
}
