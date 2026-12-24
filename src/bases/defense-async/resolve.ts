// An attack fought out against a saved defense while its owner is away. Pure, and without chance beyond the attack's
// id: the same attack on the same defense always ends the same, on every device.
//
// Three roads are fought at once (traps, fire from the callers, guards in front of or on the wall, the wall itself).
// Attackers who break a wall go on to the Citadel, where the reserve and everybody with nothing left to do meets them.
import { FACTION_IDS, clamp, makeRng, toElement, type FactionId } from '../core/index.ts'
import { FACTION_MULTIPLIERS } from '../factions/stats/index.ts'
import { affinity, affinityDamage } from '../../game/affinity.ts'
import {
  LANE_IDS, TRAPS, TRAP_SPOTS, readLanes, record, reserveOf, total, type DefenseSnapshot, type LaneId, type TrapKind,
  type Troops,
} from './plan.ts'

/** One attack on this base. Plain JSON: whoever delivers attacks (a server, a friend's code) hands these over. */
export interface Attack {
  /** Never the same for two attacks; an id already resolved is skipped. */
  id: string
  /** When it happened (ms). */
  at: number
  attacker: string
  /** 'raiders' are the computer's. */
  by: 'player' | 'raiders'
  faction: FactionId
  lanes: Readonly<Record<LaneId, Readonly<Troops>>>
}

export type LaneResult = 'quiet' | 'held' | 'broken'

export type EventKind = 'trap' | 'clash' | 'lane-held' | 'wall-down' | 'citadel' | 'held' | 'fell'

export interface DefenseEvent {
  /** Seconds into the attack. */
  t: number
  kind: EventKind
  lane?: LaneId
  trap?: TrapKind
}

export interface DefenseReport {
  /** The attack's id. */
  id: string
  at: number
  attacker: string
  by: Attack['by']
  /** The attacker's, and the defender's. */
  faction: FactionId
  own: FactionId
  level: number
  held: boolean
  seconds: number
  /** How much of the base was brought down, 0-100. */
  destructionPct: number
  /** Defenders knocked out (they are back on their feet afterwards), and how many there were. */
  hurt: Troops
  garrison: Troops
  /** Attackers beaten, and how many came. */
  beaten: number
  attackers: number
  lanes: Readonly<Record<LaneId, LaneResult>>
  events: readonly DefenseEvent[]
  seen: boolean
}

/** Every tuning number. Metres and seconds. */
export const FIGHT = {
  tick: 0.25,
  /** The attackers go home after this long. */
  limit: 240,
  guard: { health: 120, damage: 7 },
  caller: { health: 70, damage: 8 },
  speed: 3.2,
  road: { left: 95, center: 80, right: 110 } as Readonly<Record<LaneId, number>>,
  /** Share of the road still ahead of the attackers where each trap lies. */
  trapAt: { far: 0.7, middle: 0.45, near: 0.2 },
  range: 26,
  wall: { health: 700, perLevel: 160 },
  /** Sally: guards meet the attackers `out` metres before the wall and hit harder; the wall is spared meanwhile. */
  sally: { out: 14, damage: 1.65 },
  /** Lockdown: callers see further from the wall, guards drop stones, and the parapet stops most of what comes back. */
  lockdown: { range: 32, stones: 0.5, taken: 0.55 },
  /** The Citadel's defenders know every stair. */
  citadel: { walk: 5, damage: 1.15, capture: 12 },
  /** Every level of the base above the first makes its defenders this much better. */
  perLevel: 0.02,
  /** One attack goes up to this much better or worse for the defenders than planned. */
  luck: 0.08,
  /** Shares of the destruction: the three walls together, somebody inside, and the Citadel taken. */
  ruin: { walls: 50, inside: 15, taken: 35 },
} as const

export function normalizeAttack(value: unknown): Attack | null {
  const v = record(value)
  const faction = FACTION_IDS.find((f) => f === v.faction)
  if (!faction || typeof v.id !== 'string' || !/^[\w:-]{1,64}$/.test(v.id)) return null
  if (typeof v.at !== 'number' || !Number.isFinite(v.at)) return null
  const lanes = readLanes(v.lanes)
  if (!LANE_IDS.some((l) => total(lanes[l]) > 0)) return null
  const name = typeof v.attacker === 'string' ? v.attacker.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 24) : ''
  return { id: v.id, at: v.at, attacker: name || 'Unknown rival', by: v.by === 'raiders' ? 'raiders' : 'player', faction, lanes }
}

/** A whole-number seed from an id (FNV-1a). */
export function seedOf(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** One group on one side: its health by role. */
interface Force {
  g: number
  c: number
}

const force = (t: Readonly<Troops>, k: number): Force => ({ g: t.guards * FIGHT.guard.health * k, c: t.callers * FIGHT.caller.health * k })
const alive = (f: Force): boolean => f.g > 0 || f.c > 0
const heads = (f: Force, k: number): Troops => ({
  guards: Math.ceil(f.g / (FIGHT.guard.health * k) - 1e-6), callers: Math.ceil(f.c / (FIGHT.caller.health * k) - 1e-6),
})

/** Damage falls on the guards first, then on the callers behind them. */
function wound(f: Force, damage: number): void {
  const front = Math.min(f.g, damage)
  f.g -= front
  f.c = Math.max(0, f.c - (damage - front))
}

function join(into: Force, from: Force): void {
  into.g += from.g
  into.c += from.c
  from.g = from.c = 0
}

export function resolveDefense(base: DefenseSnapshot, attack: Attack): DefenseReport {
  const { layout } = base
  const sally = layout.stance === 'sally'
  const own = FACTION_MULTIPLIERS[base.faction]
  const foe = FACTION_MULTIPLIERS[attack.faction]
  const luck = 1 + (makeRng(seedOf(attack.id))() * 2 - 1) * FIGHT.luck
  const edge = (a: FactionId, b: FactionId): number => affinityDamage(affinity(toElement(a), toElement(b)))
  const ownK = own.damage * foe.damageTaken * edge(base.faction, attack.faction) * luck * (1 + FIGHT.perLevel * (base.level - 1))
  const foeK = foe.damage * own.damageTaken * edge(attack.faction, base.faction)
  // a group's damage in one tick, counted by heads: a wounded soldier strikes like a fresh one
  const power = (f: Force, hp: number, k: number): Troops => {
    const n = heads(f, hp)
    return { guards: n.guards * FIGHT.guard.damage * k * FIGHT.tick, callers: n.callers * FIGHT.caller.damage * k * FIGHT.tick }
  }

  const fullWall = FIGHT.wall.health + FIGHT.wall.perLevel * (base.level - 1)
  const roads = LANE_IDS.map((id) => {
    const came = attack.lanes[id]
    return {
      id,
      foes: force(came, foe.maxHp),
      own: force(layout.lanes[id], own.maxHp),
      left: FIGHT.road[id],
      hold: 0,
      wall: fullWall,
      clashed: false,
      traps: TRAP_SPOTS.flatMap((s) => {
        const kind = layout.traps[`${id}-${s}`]
        return kind ? [{ kind, at: FIGHT.trapAt[s] * FIGHT.road[id] }] : []
      }),
      result: (total(came) > 0 ? 'fighting' : 'quiet') as LaneResult | 'fighting',
    }
  })
  const citadel: Force = force(reserveOf(layout, base.garrison), own.maxHp)
  const inside: Force = { g: 0, c: 0 }
  /** Broken through and on the way to the Citadel. */
  const coming: { force: Force; at: number }[] = []
  let reached = false
  let captured = 0
  let fell = false
  const events: DefenseEvent[] = []

  let t = 0
  while (t < FIGHT.limit) {
    t += FIGHT.tick
    for (const r of roads) {
      if (r.result !== 'fighting') continue
      const meet = sally && r.own.g > 0 ? FIGHT.sally.out : 0
      if (r.hold > 0) r.hold -= FIGHT.tick
      else r.left = Math.max(Math.min(r.left, meet), r.left - FIGHT.speed * foe.moveSpeed * FIGHT.tick)
      while (r.traps.length && r.left <= r.traps[0].at) {
        const { kind } = r.traps.shift()!
        const trap = TRAPS[kind]
        wound(r.foes, trap.damage * total(heads(r.foes, foe.maxHp)) * luck)
        r.hold = Math.max(r.hold, trap.hold)
        events.push({ t, kind: 'trap', lane: r.id, trap: kind })
      }
      const touch = r.left <= meet
      if (touch && meet > 0 && !r.clashed) {
        r.clashed = true
        events.push({ t, kind: 'clash', lane: r.id })
      }
      // both sides strike at once
      const ours = power(r.own, own.maxHp, ownK * (sally ? FIGHT.sally.damage : 1))
      // (caught in a trap, nobody has a hand free)
      const theirs = power(r.foes, foe.maxHp, r.hold > 0 ? 0 : foeK)
      const range = sally ? FIGHT.range : FIGHT.lockdown.range
      let hitFoes = r.left <= range ? ours.callers : 0
      let hitOwn = r.left <= FIGHT.range && alive(r.own) ? theirs.callers : 0
      let hitWall = r.left <= FIGHT.range && !alive(r.own) ? theirs.callers : 0
      if (touch) {
        if (meet > 0) {
          hitFoes += ours.guards
          hitOwn += theirs.guards
        } else {
          hitFoes += ours.guards * FIGHT.lockdown.stones
          hitWall += theirs.guards
        }
      }
      wound(r.foes, hitFoes)
      wound(r.own, hitOwn * (sally ? 1 : FIGHT.lockdown.taken))
      r.wall = Math.max(0, r.wall - hitWall)

      if (!alive(r.foes)) {
        r.result = 'held'
        events.push({ t, kind: 'lane-held', lane: r.id })
      } else if (r.wall === 0) {
        r.result = 'broken'
        events.push({ t, kind: 'wall-down', lane: r.id })
        const through: Force = { g: 0, c: 0 }
        join(through, r.foes)
        coming.push({ force: through, at: t + FIGHT.citadel.walk })
        join(citadel, r.own)
      }
    }

    for (const c of coming) if (t >= c.at && alive(c.force)) {
      join(inside, c.force)
      if (!reached) events.push({ t, kind: 'citadel' })
      reached = true
    }
    if (alive(inside)) {
      // whoever has nothing left to do on their road runs to the Citadel
      for (const r of roads) if (r.result !== 'fighting') join(citadel, r.own)
      if (alive(citadel)) {
        const ours = power(citadel, own.maxHp, ownK * FIGHT.citadel.damage)
        const theirs = power(inside, foe.maxHp, foeK)
        wound(inside, total(ours))
        wound(citadel, total(theirs))
      } else {
        captured += FIGHT.tick
        if (captured >= FIGHT.citadel.capture) {
          fell = true
          break
        }
      }
    }
    if (!alive(inside) && !coming.some((c) => alive(c.force)) && roads.every((r) => r.result !== 'fighting')) break
  }
  events.push({ t, kind: fell ? 'fell' : 'held' })

  const left = { guards: 0, callers: 0 }
  const foesLeft = { guards: 0, callers: 0 }
  const add = (to: Troops, f: Force, k: number): void => {
    const n = heads(f, k)
    to.guards += n.guards
    to.callers += n.callers
  }
  for (const r of roads) {
    add(left, r.own, own.maxHp)
    add(foesLeft, r.foes, foe.maxHp)
  }
  add(left, citadel, own.maxHp)
  add(foesLeft, inside, foe.maxHp)
  for (const c of coming) add(foesLeft, c.force, foe.maxHp)

  const attackers = LANE_IDS.reduce((n, l) => n + total(attack.lanes[l]), 0)
  const wallsLost = roads.reduce((n, r) => n + (1 - r.wall / fullWall), 0) / roads.length
  const { ruin } = FIGHT
  return {
    id: attack.id,
    at: attack.at,
    attacker: attack.attacker,
    by: attack.by,
    faction: attack.faction,
    own: base.faction,
    level: base.level,
    held: !fell,
    seconds: Math.round(t),
    destructionPct: Math.round(ruin.walls * wallsLost + (reached ? ruin.inside : 0) + (fell ? ruin.taken : 0)),
    hurt: {
      guards: clamp(base.garrison.guards - left.guards, 0, base.garrison.guards),
      callers: clamp(base.garrison.callers - left.callers, 0, base.garrison.callers),
    },
    garrison: { ...base.garrison },
    beaten: clamp(attackers - total(foesLeft), 0, attackers),
    attackers,
    // out of time with the road still fought over: it held
    lanes: { left: resultOf(roads[0].result), center: resultOf(roads[1].result), right: resultOf(roads[2].result) },
    events,
    seen: false,
  }
}

const resultOf = (r: LaneResult | 'fighting'): LaneResult => (r === 'fighting' ? 'held' : r)

/** A finished defense in the words of the siege payouts (EB 2.9). */
export function siegeResultOf(r: DefenseReport): { winner: 'attacker' | 'defender'; defenderLevel: number; destructionPct: number } {
  return { winner: r.held ? 'defender' : 'attacker', defenderLevel: r.level, destructionPct: r.destructionPct }
}
