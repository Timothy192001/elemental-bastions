// The match as the siege HUD (src/bases/siege/hud) shows it. Pure: one view, changed in place.
import { FACTION_NAMES } from '../../core/index.ts'
import { zoneState } from '../../siege/inner/index.ts'
import { squadOf } from '../../siege/defense/lanes/index.ts'
import { LANE_IDS } from '../../siege/field/index.ts'
import type { LaneView, SiegeView, SquadView } from '../../siege/hud/rules.ts'
import { FACE, turned } from './ground.ts'
import type { SiegeMatch } from './match.ts'

export const LANE_NAMES = { left: 'Left', center: 'Center', right: 'Right' } as const

/** (short: they stand on the squad cards) */
const POSTS = { 'gate-court': 'Gate', plaza: 'Plaza', barracks: 'Barracks', forge: 'Forge', citadel: 'Citadel' } as const

const TASKS: Readonly<Record<string, string>> = {
  hold: 'Holding', gather: 'Gathering', march: 'Shield March', advance: 'Advancing', attack: 'Attacking', follow: 'With you',
  muster: 'Mustering', fight: 'Fighting', shoot: 'Shooting', withdraw: 'Falling back', 'man-wall': 'On the wall', repair: 'Repairing', plug: 'In the breach',
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] }

export class HudView {
  readonly view: Mutable<SiegeView>
  private readonly lanes: Mutable<LaneView>[]
  private readonly names = new Map<string, string>()

  constructor(m: SiegeMatch) {
    const f = m.ground.field
    const side = m.o.player === 'defender' ? 'defend' : 'attack'
    this.lanes = LANE_IDS.map((id) => ({ id, name: LANE_NAMES[id], line: f.lanes[id].line, section: f.lanes[id].goal, wall: 1 }))
    this.view = {
      side, stage: 'closed', timeLeft: 0, troops: { left: 0, total: 0 }, squads: [], foes: [], lanes: this.lanes, turrets: [], traps: [],
      hero: null, bounds: { ...f.bounds, maxZ: FACE + 6 }, captured: 0, timer: null,
    }
  }

  private name(id: string): string {
    let n = this.names.get(id)
    if (!n) this.names.set(id, (n = `Squad ${this.names.size + 1}`))
    return n
  }

  update(m: SiegeMatch): SiegeView {
    const v = this.view
    const own = m.o.player ?? 'attacker'
    v.stage = m.stage
    v.timeLeft = m.timeLeft
    v.troops = m.own(own)
    this.lanes.forEach((l) => (l.wall = m.sectionShare(l.section)))
    const squads: SquadView[] = []
    const foes: { x: number; z: number; soldiers: number }[] = []
    if (m.inner && m.stage !== 'outer') {
      const s = m.inner
      v.bounds = v.bounds.maxZ === 46 ? v.bounds : { minX: -46, maxX: 46, minZ: -50, maxZ: 46 }
      for (const u of s.units) {
        if (u.side !== own) {
          if (u.soldiers) foes.push({ x: turned(u.x), z: turned(u.z), soldiers: u.soldiers })
          continue
        }
        if (!u.soldiers) continue
        squads.push({
          id: u.id, name: u.post ? POSTS[u.post] : this.name(u.id), faction: own === 'attacker' ? m.o.attacker : m.o.defender,
          soldiers: u.soldiers, size: u.entered, health: u.soldiers ? u.hp / (u.each * u.entered) : 0, x: turned(u.x), z: turned(u.z), lane: null,
          task: u.doing === 'fight' ? 'Fighting' : u.doing === 'march' ? 'Advancing' : 'Holding',
        })
      }
      v.captured = zoneState(s, 'citadel').progress
      v.timer = own === 'attacker' && s.reserve > 0 && !s.zones.every((z) => z.taken) ? { label: 'Reserves', left: Math.max(0, s.reserveWait) } : null
      v.turrets = s.turrets.map((t) => ({ id: t.id, x: turned(t.x), z: turned(t.z), lane: null, up: t.hp > 0 }))
      v.traps = []
    } else {
      for (const b of m.bands.values()) {
        const side = b.q.side === 'attack' ? 'attacker' : 'defender'
        const n = b.q.members.length
        if (side !== own) {
          if (n) foes.push({ x: b.proxy.x, z: b.proxy.z, soldiers: n })
          continue
        }
        const o = m.commander.orders.get(b.id)
        const post = own === 'defender' ? squadOf(m.lanes, b.id) : undefined
        const task = own === 'attacker'
          ? b.q.broken ? 'Falling back' : b.channel && m.stage === 'outer' ? 'Breaching' : TASKS[o?.task ?? 'hold']
          : b.q.broken ? 'Falling back' : post?.post ? `${LANE_NAMES[post.post.lane]} ${post.post.line === 'road' ? 'road' : 'wall'}` : TASKS[m.stances.orders.get(b.id)?.task ?? 'hold']
        squads.push({
          id: b.id, name: this.name(b.id), faction: b.q.faction, soldiers: n, size: b.men.length,
          health: b.q.members.reduce((k, s) => k + s.hp / s.maxHp, 0) / Math.max(1, b.men.length), x: b.proxy.x, z: b.proxy.z,
          lane: post?.post?.lane ?? (own === 'attacker' ? laneAt(m, b.proxy) : null), task, shield: b.march.up, shaken: b.q.broken || b.q.morale < 0.4,
        })
      }
      v.turrets = m.turrets.turrets.map((t) => ({ id: t.id, x: t.x, z: t.z, lane: null, up: t.hp > 0 }))
      const armed = m.traps.traps.filter((t) => t.phase === 'armed' || t.phase === 'arming')
      v.traps = own === 'defender' ? armed : []
      v.timer = null
      if (own === 'defender') {
        v.trapStock = m.trapStock()
        v.stance = m.stances.stance
        if (m.stances.cooldown > 0) v.timer = { label: 'Stance', left: m.stances.cooldown }
      } else {
        const broken = [...m.bands.values()].find((b) => b.q.side === 'attack' && b.broken && b.q.members.length)
        if (broken) v.timer = { label: 'Shield', left: ((broken.poolMax * 0.6 - broken.pool) / Math.max(1, broken.poolMax)) * 20 }
      }
    }
    v.squads = squads
    v.foes = foes
    v.hero = m.hero
    return v
  }
}

function laneAt(m: SiegeMatch, p: { x: number; z: number }): string | null {
  const f = m.ground.field
  if (p.z < f.camp.maxZ + 4) return null
  let best: string | null = null
  let near = 14
  for (const id of LANE_IDS) for (let i = 1; i < f.lanes[id].line.length; i++) {
    const a = f.lanes[id].line[i - 1]
    const b = f.lanes[id].line[i]
    const u = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)))
    const d = Math.hypot(p.x - a.x - (b.x - a.x) * u, p.z - a.z - (b.z - a.z) * u)
    if (d < near) {
      near = d
      best = id
    }
  }
  return best
}

/** What the player should do now, in one line. */
export function objective(m: SiegeMatch): string {
  const defend = m.o.player === 'defender'
  const foe = FACTION_NAMES[defend ? m.o.attacker : m.o.defender]
  if (m.phase === 'breach_transition') return defend ? 'The wall is down! Fall back and hold the Citadel.' : 'The wall is down! Storm the base.'
  if (m.inner && m.stage === 'inner') {
    const plaza = zoneState(m.inner, 'plaza')
    if (defend) return plaza.taken ? 'Hold the Inner Citadel.' : 'Hold the Spawn Plaza; behind it lies the Citadel.'
    return plaza.taken ? 'Capture the Inner Citadel, or break its core.' : 'Take the Spawn Plaza to open the Citadel.'
  }
  return defend ? `Hold the outer wall against the ${foe} army.` : `Breach the outer wall of the ${foe} base.`
}
