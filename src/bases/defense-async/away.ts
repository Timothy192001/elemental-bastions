// What happened while the owner was away: which attacks came, their results, and the store that keeps the saved
// defense and the reports. The rules are pure; loadDefense / storeDefense are the only I/O (its own localStorage key).
import { FACTION_IDS, clamp, makeRng, type FactionId } from '../core/index.ts'
import {
  LANE_IDS, TRAP_KINDS, levelOf, readTroops, record, takeSnapshot, total, whole, type DefenseLayout,
  type DefenseSnapshot, type LaneId, type Troops,
} from './plan.ts'
import {
  normalizeAttack, resolveDefense, seedOf, type Attack, type DefenseEvent, type DefenseReport, type EventKind,
  type LaneResult,
} from './resolve.ts'

export const DEFENSE_KEY = 'elemental-bases-defense-v1'

export interface DefenseState {
  version: 1
  /** The saved defense of each faction played so far. */
  saved: Readonly<Partial<Record<FactionId, DefenseSnapshot>>>
  /** When the owner was last here (ms); null before the first visit. */
  lastSeen: number | null
  /** Newest first. */
  reports: readonly DefenseReport[]
  /** Ids of attacks already fought, newest first: one that is delivered twice counts once. */
  done: readonly string[]
  /** Makes this device's raids its own. */
  salt: number
}

export const AWAY = {
  /** Gone for less than this is not away. */
  least: 30 * 60_000,
  /** One raid at most in each stretch of this length, and only the last `mostRaids` of them. */
  raidEvery: 4 * 3_600_000,
  mostRaids: 3,
  /** Raiders next to the garrison they meet. */
  strength: { from: 0.7, to: 1.35 },
  keepReports: 20,
  keepDone: 200,
} as const

const RAIDERS = ['Rust Jackals', 'Hollow Lanterns', 'Saltback Crew', 'Thornhand Band', 'Dusk Magpies', 'Broken Oar Gang', 'Pale Antlers', 'Kettle Rogues']
/** How a raid shares itself over the roads (left, center, right). */
const SPLITS: readonly (readonly [number, number, number])[] = [
  [0.34, 0.33, 0.33], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.2, 0.6, 0.2], [0.5, 0, 0.5], [0.7, 0.3, 0], [0, 0.3, 0.7],
]

export const newDefenseState = (salt = 1): DefenseState => ({ version: 1, saved: {}, lastSeen: null, reports: [], done: [], salt })

/** The raids that came between `since` and `now`, oldest first. The same times always give the same raids. */
export function raidsWhileAway(since: number, now: number, base: DefenseSnapshot, salt: number): Attack[] {
  if (!(now - since >= AWAY.least)) return []
  const last = Math.floor(now / AWAY.raidEvery)
  const first = Math.max(Math.floor(since / AWAY.raidEvery) + 1, last - AWAY.mostRaids + 1)
  const out: Attack[] = []
  for (let k = first; k <= last; k++) {
    const id = `raid-${salt}-${k}`
    const rng = makeRng(seedOf(id))
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
    const { from, to } = AWAY.strength
    const size = Math.max(3, Math.round(total(base.garrison) * (from + (to - from) * rng())))
    const callers = Math.round(size * (0.2 + 0.25 * rng()))
    const split = pick(SPLITS)
    const lanes = {} as Record<LaneId, Troops>
    LANE_IDS.forEach((l, i) => { lanes[l] = { guards: Math.round((size - callers) * split[i]), callers: Math.round(callers * split[i]) } })
    out.push({ id, at: k * AWAY.raidEvery, attacker: pick(RAIDERS), by: 'raiders', faction: pick(FACTION_IDS), lanes })
  }
  return out
}

/** Fight every attack not fought yet against the saved defense and keep the results. `attacks` may be anything received. */
export function resolveAttacks(
  s: DefenseState, base: DefenseSnapshot, attacks: readonly unknown[], now: number,
): { state: DefenseState; fresh: DefenseReport[] } {
  const done = new Set(s.done)
  const fresh: DefenseReport[] = []
  for (const value of attacks) {
    const a = normalizeAttack(value)
    if (!a || done.has(a.id)) continue
    done.add(a.id)
    fresh.push(resolveDefense(base, { ...a, at: Math.min(a.at, now) }))
  }
  if (!fresh.length) return { state: s, fresh }
  fresh.sort((a, b) => b.at - a.at)
  const reports = [...fresh, ...s.reports].sort((a, b) => b.at - a.at).slice(0, AWAY.keepReports)
  return { state: { ...s, reports, done: [...fresh.map((r) => r.id), ...s.done].slice(0, AWAY.keepDone) }, fresh }
}

/** The owner is back: raids since `lastSeen` and every attack delivered are fought, and the clock starts again. */
export function comeBack(
  s: DefenseState, base: DefenseSnapshot, now: number, delivered: readonly unknown[] = [], raids = true,
): { state: DefenseState; fresh: DefenseReport[] } {
  const own = raids && s.lastSeen !== null ? raidsWhileAway(s.lastSeen, now, base, s.salt) : []
  const out = resolveAttacks(s, base, [...delivered, ...own], now)
  return { state: { ...out.state, lastSeen: now }, fresh: out.fresh }
}

export const saveSnapshot = (s: DefenseState, snap: DefenseSnapshot): DefenseState =>
  ({ ...s, saved: { ...s.saved, [snap.faction]: snap } })

/** The defense that stands now: the saved layout with today's level, and the soldiers of today when they are known. */
export function currentDefense(s: DefenseState, faction: FactionId, level: number, garrison: Readonly<Troops> | null, watch: Readonly<Troops>): DefenseSnapshot {
  const old = s.saved[faction]
  return takeSnapshot(faction, level, garrison ?? old?.garrison ?? watch, old?.layout)
}

export const unseen = (s: DefenseState): number => s.reports.filter((r) => !r.seen).length

export function markSeen(s: DefenseState, id?: string): DefenseState {
  if (!s.reports.some((r) => !r.seen && (id === undefined || r.id === id))) return s
  return { ...s, reports: s.reports.map((r) => (r.seen || (id !== undefined && r.id !== id) ? r : { ...r, seen: true })) }
}

/** "While you were away: 3 attacks, 2 held off." */
export function awayLine(fresh: readonly Pick<DefenseReport, 'held'>[]): string {
  const n = fresh.length
  const held = fresh.filter((r) => r.held).length
  if (n === 1) return `While you were away your base was attacked and ${held ? 'held' : 'fell'}.`
  const how = held === n ? 'all held off' : held === 0 ? 'none held off' : `${held} held off`
  return `While you were away: ${n} attacks, ${how}.`
}

export function agoText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`
}

// ---- the store ----

const LANE_RESULTS: readonly LaneResult[] = ['quiet', 'held', 'broken']
const EVENT_KINDS: readonly EventKind[] = ['trap', 'clash', 'lane-held', 'wall-down', 'citadel', 'held', 'fell']
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w:-]{1,64}$/.test(v)
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function readReport(value: unknown): DefenseReport | null {
  const v = record(value)
  const faction = FACTION_IDS.find((f) => f === v.faction)
  const own = FACTION_IDS.find((f) => f === v.own)
  if (!isId(v.id) || !finite(v.at) || !faction || !own || typeof v.attacker !== 'string') return null
  const lanes = record(v.lanes)
  const lane = (l: LaneId): LaneResult => LANE_RESULTS.find((r) => r === lanes[l]) ?? 'quiet'
  const events = (Array.isArray(v.events) ? v.events : []).flatMap((e): DefenseEvent[] => {
    const raw = record(e)
    const kind = EVENT_KINDS.find((k) => k === raw.kind)
    if (!kind || !finite(raw.t)) return []
    const on = LANE_IDS.find((l) => l === raw.lane)
    const trap = TRAP_KINDS.find((k) => k === raw.trap)
    return [{ t: raw.t, kind, ...(on && { lane: on }), ...(trap && { trap }) }]
  })
  return {
    id: v.id, at: v.at, attacker: v.attacker.slice(0, 24), by: v.by === 'raiders' ? 'raiders' : 'player', faction, own,
    level: levelOf(v.level), held: v.held === true, seconds: whole(v.seconds, 3600),
    destructionPct: whole(v.destructionPct, 100), hurt: readTroops(v.hurt), garrison: readTroops(v.garrison),
    beaten: whole(v.beaten, 2000), attackers: whole(v.attackers, 2000),
    lanes: { left: lane('left'), center: lane('center'), right: lane('right') }, events, seen: v.seen === true,
  }
}

/** A stored value made safe; anything unreadable is left out. */
export function readDefenseState(value: unknown, salt = 1): DefenseState {
  const v = record(value)
  const rawSaved = record(v.saved)
  const saved: Partial<Record<FactionId, DefenseSnapshot>> = {}
  for (const f of FACTION_IDS) {
    const r = record(rawSaved[f])
    if (r.layout) saved[f] = takeSnapshot(f, levelOf(r.level), readTroops(r.garrison), r.layout as DefenseLayout)
  }
  return {
    version: 1,
    saved,
    lastSeen: finite(v.lastSeen) ? v.lastSeen : null,
    reports: (Array.isArray(v.reports) ? v.reports : []).flatMap((r) => readReport(r) ?? []).slice(0, AWAY.keepReports),
    done: (Array.isArray(v.done) ? v.done : []).filter(isId).slice(0, AWAY.keepDone),
    salt: finite(v.salt) ? clamp(Math.floor(v.salt), 1, 1e9) : salt,
  }
}

/** The last state the device would not store: kept until the page closes. */
let unsaved: string | null = null

export function loadDefense(): DefenseState {
  const salt = 1 + Math.floor(Math.random() * 1e9)
  try {
    return readDefenseState(JSON.parse(unsaved ?? localStorage.getItem(DEFENSE_KEY) ?? 'null'), salt)
  } catch {
    return newDefenseState(salt)
  }
}

/** False if the device would not take it; it then lasts until the page closes. */
export function storeDefense(s: DefenseState): boolean {
  const text = JSON.stringify(s)
  try {
    localStorage.setItem(DEFENSE_KEY, text)
    unsaved = null
    return true
  } catch {
    unsaved = text
    return false
  }
}
