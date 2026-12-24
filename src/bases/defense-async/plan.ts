// The saved defense: who stands on which road, which traps lie where, and the stance. Pure: no DOM, no Three, and
// nothing passed in is changed. Lane ids and trap kinds are those of the siege field (EB 3.3).
import { clamp, type FactionId } from '../core/index.ts'
import { soldiersOf, troopCount, type TrainingGround } from '../training/index.ts'
import { STANCE_IDS, type StanceId } from '../war-gate/index.ts'

export type LaneId = 'left' | 'center' | 'right'
/** Named from the attacker's side, as in the siege field: seen from the wall, `left` is on the right. */
export const LANE_IDS: readonly LaneId[] = ['left', 'center', 'right']

export const LANE_NAMES: Readonly<Record<LaneId, string>> = { left: 'High Road', center: 'Gate Road', right: 'Low Gully' }

export type TrapKind = 'sinkpit' | 'bramble-snare' | 'cinder-cache'
export const TRAP_KINDS: readonly TrapKind[] = ['sinkpit', 'bramble-snare', 'cinder-cache']

/** `damage` for every attacker on that road, `hold` in seconds: held attackers neither walk nor strike. */
export const TRAPS: Readonly<Record<TrapKind, { name: string; text: string; damage: number; hold: number }>> = {
  sinkpit: { name: 'Sinkpit', text: 'Harms and holds for 3 s', damage: 12, hold: 3 },
  'bramble-snare': { name: 'Bramble Snare', text: '9 s hold, best at the wall', damage: 3, hold: 9 },
  'cinder-cache': { name: 'Cinder Cache', text: 'Hard blast, holds nobody', damage: 17, hold: 0 },
}

/** Three places on every road, the first met by the attackers first. */
export type TrapSpot = 'far' | 'middle' | 'near'
export const TRAP_SPOTS: readonly TrapSpot[] = ['far', 'middle', 'near']
export type TrapSlot = `${LaneId}-${TrapSpot}`
export const TRAP_SLOTS: readonly TrapSlot[] = LANE_IDS.flatMap((l) => TRAP_SPOTS.map((s): TrapSlot => `${l}-${s}`))

/** Soldiers by role: the training camp's guards and callers. */
export interface Troops {
  guards: number
  callers: number
}
export type TroopRole = keyof Troops
export const ROLES: readonly TroopRole[] = ['guards', 'callers']

export interface DefenseLayout {
  stance: StanceId
  traps: Readonly<Partial<Record<TrapSlot, TrapKind>>>
  /** Everybody not on a road waits at the Citadel. */
  lanes: Readonly<Record<LaneId, Readonly<Troops>>>
}

export const PLAN = {
  /** The gate watch: these stand at every base, whatever the camp has trained. */
  watch: { guards: 6, callers: 3 },
  /** Traps that can lie at once at level 1, and one more every `trapEvery` levels. */
  traps: 3,
  trapEvery: 2,
  maxLevel: 10,
  /** No side is read as having more of one role than this on a road or in all. */
  most: 200,
} as const

export const total = (t: Readonly<Troops>): number => t.guards + t.callers

/** A whole number from 0 to `most`; anything that is not a number is 0. */
export const whole = (v: unknown, most: number = PLAN.most): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, most) : 0

export const levelOf = (v: unknown): number => Math.max(1, whole(v, PLAN.maxLevel))

export const trapLimit = (level: number): number => PLAN.traps + Math.floor((levelOf(level) - 1) / PLAN.trapEvery)

/** Everybody who can defend: the gate watch and what the camp has trained. */
export function garrisonOf(camp: TrainingGround | null): Troops {
  const { watch } = PLAN
  if (!camp) return { ...watch }
  const [guard, caller] = soldiersOf(camp.faction)
  return {
    guards: whole(watch.guards + troopCount(camp, guard.id)),
    callers: whole(watch.callers + troopCount(camp, caller.id)),
  }
}

export function posted(layout: DefenseLayout): Troops {
  const sum = { guards: 0, callers: 0 }
  for (const l of LANE_IDS) for (const r of ROLES) sum[r] += layout.lanes[l][r]
  return sum
}

export function reserveOf(layout: DefenseLayout, garrison: Readonly<Troops>): Troops {
  const out = posted(layout)
  return { guards: Math.max(0, garrison.guards - out.guards), callers: Math.max(0, garrison.callers - out.callers) }
}

export const trapCount = (layout: DefenseLayout): number => TRAP_SLOTS.filter((s) => layout.traps[s]).length

/** What a base starts with: everybody spread evenly, the first traps nearest the wall. */
export function defaultLayout(garrison: Readonly<Troops>, level: number): DefenseLayout {
  const lanes = {} as Record<LaneId, Troops>
  const share = (n: number, i: number): number => Math.floor(n / 3) + (i < n % 3 ? 1 : 0)
  // (the gate gets the odd one first)
  const order: readonly LaneId[] = ['center', 'left', 'right']
  order.forEach((l, i) => { lanes[l] = { guards: share(garrison.guards, i), callers: share(garrison.callers, i) } })
  const traps: Partial<Record<TrapSlot, TrapKind>> = {}
  order.slice(0, trapLimit(level)).forEach((l, i) => { traps[`${l}-near`] = TRAP_KINDS[(i + 1) % 3] })
  return { stance: 'lockdown', traps, lanes }
}

/** Lay this trap here, or clear the place with null. The same layout back when the limit is reached. */
export function setTrap(layout: DefenseLayout, slot: TrapSlot, kind: TrapKind | null, level: number): DefenseLayout {
  if (kind && !layout.traps[slot] && trapCount(layout) >= trapLimit(level)) return layout
  const traps = { ...layout.traps }
  if (kind) traps[slot] = kind
  else delete traps[slot]
  return { ...layout, traps }
}

/** Send `by` more of a role to a road (or fewer), as far as the reserve and the road allow. */
export function moveTroops(
  layout: DefenseLayout, lane: LaneId, role: TroopRole, by: number, garrison: Readonly<Troops>,
): DefenseLayout {
  const have = layout.lanes[lane][role]
  const next = clamp(have + by, 0, have + reserveOf(layout, garrison)[role])
  if (next === have) return layout
  return { ...layout, lanes: { ...layout.lanes, [lane]: { ...layout.lanes[lane], [role]: next } } }
}

type Raw = Record<string, unknown>
export const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})

export function readTroops(v: unknown): Troops {
  const r = record(v)
  return { guards: whole(r.guards), callers: whole(r.callers) }
}

export function readLanes(v: unknown): Record<LaneId, Troops> {
  const r = record(v)
  return { left: readTroops(r.left), center: readTroops(r.center), right: readTroops(r.right) }
}

/** Any stored or received layout made to fit this garrison and level: too many traps or soldiers are left out. */
export function fitLayout(value: unknown, garrison: Readonly<Troops>, level: number): DefenseLayout {
  const raw = record(value)
  const rawTraps = record(raw.traps)
  const traps: Partial<Record<TrapSlot, TrapKind>> = {}
  let left = trapLimit(level)
  for (const s of TRAP_SLOTS) {
    const kind = TRAP_KINDS.find((k) => k === rawTraps[s])
    if (kind && left > 0) {
      traps[s] = kind
      left--
    }
  }
  const lanes = readLanes(raw.lanes)
  for (const role of ROLES) {
    let over = LANE_IDS.reduce((n, l) => n + lanes[l][role], 0) - garrison[role]
    // one at a time from the fullest road, so the shape of the plan stays
    for (; over > 0; over--) {
      const fullest = LANE_IDS.reduce((a, b) => (lanes[b][role] > lanes[a][role] ? b : a))
      lanes[fullest][role]--
    }
  }
  return { stance: STANCE_IDS.find((s) => s === raw.stance) ?? 'lockdown', traps, lanes }
}

/** The whole defense as it stands when its owner leaves: all an attack is fought against. Plain JSON. */
export interface DefenseSnapshot {
  faction: FactionId
  level: number
  garrison: Troops
  layout: DefenseLayout
}

export function takeSnapshot(
  faction: FactionId, level: number, garrison: Readonly<Troops>, layout?: DefenseLayout,
): DefenseSnapshot {
  const lv = levelOf(level)
  const have = readTroops(garrison)
  return { faction, level: lv, garrison: have, layout: layout ? fitLayout(layout, have, lv) : defaultLayout(have, lv) }
}
