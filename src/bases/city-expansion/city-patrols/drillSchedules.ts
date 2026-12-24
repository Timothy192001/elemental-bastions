// When the watch changes, what the gate guards drill, and how many soldiers a city turns out. Pure: no DOM, no Three.
import { ROSTER, capacityFor } from '../../army/roster/index.ts'
import { clamp } from '../../core/index.ts'
import type { BeatKind } from './patrolPaths.ts'

export type PatrolQuality = 'low' | 'medium' | 'high'
export const PATROL_QUALITIES: readonly PatrolQuality[] = ['low', 'medium', 'high']

// ---- how many

export interface CityWatchState {
  /** 1 (small starter base) to 5 (giant city). */
  cityLevel: number
  /** Soldiers in the army (`troopTotal(roster.troops)`). Left out, the army counts as half full. */
  armySize?: number
}

/** Fewest and most, for an empty army and a full one. */
type Range = readonly [number, number]

interface LevelWatch {
  /** Patrols on each beat, and how many walk in each. */
  patrols: Readonly<Record<BeatKind, { squads: number; size: Range }>>
  /** Gate guards on each side of the way. */
  gate: Range
  /** Extra soldiers who march with a shift change, on each side. */
  escort: Range
}

const LEVELS: readonly LevelWatch[] = [
  { patrols: { rampart: { squads: 1, size: [2, 3] }, avenue: { squads: 1, size: [2, 3] }, market: { squads: 0, size: [0, 0] }, yard: { squads: 0, size: [0, 0] } }, gate: [2, 2], escort: [0, 0] },
  { patrols: { rampart: { squads: 2, size: [3, 4] }, avenue: { squads: 1, size: [3, 5] }, market: { squads: 1, size: [2, 3] }, yard: { squads: 0, size: [0, 0] } }, gate: [2, 3], escort: [0, 0] },
  { patrols: { rampart: { squads: 4, size: [4, 5] }, avenue: { squads: 2, size: [4, 6] }, market: { squads: 1, size: [3, 5] }, yard: { squads: 1, size: [2, 3] } }, gate: [3, 4], escort: [0, 2] },
  { patrols: { rampart: { squads: 6, size: [5, 7] }, avenue: { squads: 2, size: [5, 7] }, market: { squads: 1, size: [4, 6] }, yard: { squads: 1, size: [3, 5] } }, gate: [4, 5], escort: [2, 4] },
  { patrols: { rampart: { squads: 8, size: [6, 9] }, avenue: { squads: 3, size: [6, 8] }, market: { squads: 1, size: [6, 7] }, yard: { squads: 1, size: [5, 6] } }, gate: [5, 6], escort: [4, 6] },
]

export interface WatchPlan {
  level: number
  /** 0 an empty army, 1 a full one. */
  fill: number
  patrols: Record<BeatKind, { squads: number; size: number }>
  /** Per side. */
  gate: number
  escort: number
  /** Everybody on duty, and the most there are while the watch changes. */
  onDuty: number
  most: number
}

export function cityLevelOf(level: number): number {
  return Number.isFinite(level) ? clamp(Math.floor(level), 1, LEVELS.length) : 1
}

/** The barracks level that goes with a city level: 2, 4, 6, 8, 10. */
const armyRoom = (level: number): number => capacityFor((level * ROSTER.capacity.maxLevel) / LEVELS.length)

/** How many soldiers a city turns out. Never fewer for a higher level or a larger army. */
export function watchPlan(state: CityWatchState): WatchPlan {
  const level = cityLevelOf(state.cityLevel)
  const l = LEVELS[level - 1]
  const size = state.armySize
  const fill = size === undefined || Number.isNaN(size) ? 0.5 : clamp(size / armyRoom(level), 0, 1)
  const of = ([few, many]: Range): number => Math.round(few + (many - few) * fill)
  const beat = (k: BeatKind): { squads: number; size: number } => ({ squads: l.patrols[k].squads, size: of(l.patrols[k].size) })
  const patrols = { rampart: beat('rampart'), avenue: beat('avenue'), market: beat('market'), yard: beat('yard') }
  const gate = of(l.gate)
  const escort = Math.min(gate, of(l.escort))
  const onDuty = Object.values(patrols).reduce((n, p) => n + p.squads * p.size, 0) + gate * 2
  return { level, fill, patrols, gate, escort, onDuty, most: onDuty + gate * 2 + escort * 2 + 1 }
}

// ---- what is drawn

export interface AnimationBudget {
  /** Most soldiers drawn with full detail, and with middling detail; the rest are drawn plain. */
  near: number
  mid: number
  /** Nobody further off than this is given either, in metres. */
  nearReach: number
  midReach: number
  /** Beyond this, soldiers are left out. */
  reach: number
  shadows: boolean
  /** Point lights that go with the torches nearest the player. Always in the scene: their number never changes. */
  lights: number
}

export const BUDGETS: Readonly<Record<PatrolQuality, Readonly<AnimationBudget>>> = {
  low: { near: 5, mid: 16, nearReach: 9, midReach: 24, reach: 90, shadows: false, lights: 0 },
  medium: { near: 10, mid: 32, nearReach: 14, midReach: 36, reach: 130, shadows: true, lights: 2 },
  high: { near: 18, mid: 60, nearReach: 20, midReach: 55, reach: 200, shadows: true, lights: 3 },
}

// ---- when

export interface Watch {
  id: 'first-light' | 'high-sun' | 'lamplighter' | 'deep-night'
  name: string
  /** The hour it takes over. */
  from: number
  /** Comes with torches. */
  night: boolean
}

export const WATCHES: readonly Watch[] = [
  { id: 'first-light', name: 'First Light Watch', from: 6, night: false },
  { id: 'high-sun', name: 'High Sun Watch', from: 12, night: false },
  { id: 'lamplighter', name: 'Lamplighter Watch', from: 18, night: true },
  { id: 'deep-night', name: 'Deep Night Watch', from: 0, night: true },
]

export const hourOf = (h: number): number => (Number.isFinite(h) ? ((h % 24) + 24) % 24 : 12)

export function watchAt(hour: number): Watch {
  const h = hourOf(hour)
  if (h < 6) return WATCHES[3]
  return WATCHES[Math.min(2, Math.floor(h / 6) - 1)]
}

/** How far torches are lit, 0-1: they catch between half past five and seven in the evening, and are out by seven in the morning. */
export function torchLight(hour: number): number {
  const h = hourOf(hour)
  if (h >= 12) return clamp((h - 17.5) / 1.3, 0, 1)
  return clamp((7 - h) / 1, 0, 1)
}

export const SCHEDULE = {
  /** Seconds a day lasts on the module's own clock, for a host that has none. */
  daySeconds: 1440,
  /** The watch changes at least this often, though the host's clock stands still. */
  longestWatch: 360,
  /** A drill at the gate every so often. */
  drillEvery: 34,
  /** Somebody saluted is not saluted again by the same squad before this many seconds. */
  saluteAgain: 14,
} as const

export type GuardAction = 'stand' | 'salute' | 'brace' | 'thrust'

/** The gate guards' arms drill, on the beat: what to do and for how many seconds. */
export const GATE_DRILL: readonly (readonly [GuardAction, number])[] = [
  ['salute', 1.5],
  ['brace', 1.4],
  ['thrust', 1.4],
  ['thrust', 1.4],
  ['thrust', 1.4],
  ['brace', 1.1],
  ['salute', 1.6],
]

export const DRILL_SECONDS = GATE_DRILL.reduce((n, [, s]) => n + s, 0)
/** Each pair moves this much after the pair nearer the gate, so the drill runs down the line. */
export const DRILL_RIPPLE = 0.11

/** What a guard does `t` seconds into the drill, and how far into that step it is; null before it starts and once it is over. */
export function drillAt(t: number, rank: number): { action: GuardAction; time: number; step: number } | null {
  let left = t - rank * DRILL_RIPPLE
  if (left < 0) return null
  for (let step = 0; step < GATE_DRILL.length; step++) {
    const [action, seconds] = GATE_DRILL[step]
    if (left < seconds) return { action, time: left, step }
    left -= seconds
  }
  return null
}
