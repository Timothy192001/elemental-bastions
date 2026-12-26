// What the Orders drawer's squad row, the ground rings and the gate warnings say (pure: no page, no Three). Reads a raid on
// the walkable base (`CityDefense`) or a base siege (`SiegeMatch`), and changes nothing in either.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CommandId } from '../../bases/siege/commands/index.ts'
import { postPlace, squadOf } from '../../bases/siege/defense/lanes/index.ts'

export const VIEW = {
  /** squads in the row, and rings on the ground, at most */
  squads: 6,
  rings: 6,
  /** squads sent to places this near each other share a ring (m) */
  share: 7,
  /** a ring round one squad's place, and the widest (m) */
  ring: 2.6,
  widest: 6.5,
  /** of a raid's garrison, the share in place that counts as all */
  most: 0.75,
  /** a wall warns as it falls through these, and again only once it was mended by `mended` */
  warnAt: [0.6, 0.3],
  mended: 0.12,
  /** a ram this near the city's middle (z) is at the gate */
  ram: 50,
  /** seconds a warning stands, and between two */
  stands: 4.5,
  gap: 1.5,
} as const

export type Doing = 'there' | 'moving' | 'fighting' | 'back'
export const DOING: Readonly<Record<Doing, string>> = { there: 'in place', moving: 'on the way', fighting: 'fighting', back: 'falling back' }
export type RingKind = 'hold' | 'push' | 'flank'
export const RING_KINDS: readonly RingKind[] = ['hold', 'push', 'flank']

export interface SquadMark {
  id: string
  name: string
  men: number
  of: number
  place: string
  doing: Doing
}

/** Where a squad was ordered to. */
export interface Goal {
  kind: RingKind
  x: number
  z: number
  /** the way the order looks */
  yaw: number
  there: boolean
}

export interface Ring extends Goal {
  r: number
}

export interface Reading {
  squads: SquadMark[]
  goals: Goal[]
}

type Spot = { x: number; z: number }
const far = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z)
const towards = (from: Spot, to: Spot): number => Math.atan2(to.x - from.x, to.z - from.z)

/** One ring for all who are sent to the same place. */
export function ringsOf(goals: readonly Goal[]): Ring[] {
  const groups: Goal[][] = []
  for (const g of goals) {
    const near = groups.find((o) => o[0].kind === g.kind && o.some((p) => far(p, g) <= VIEW.share))
    if (near) near.push(g)
    else groups.push([g])
  }
  return groups.slice(0, VIEW.rings).map((o) => {
    const x = o.reduce((n, g) => n + g.x, 0) / o.length
    const z = o.reduce((n, g) => n + g.z, 0) / o.length
    return {
      kind: o[0].kind, x, z, yaw: o[0].yaw, there: o.every((g) => g.there),
      r: Math.min(VIEW.widest, Math.max(...o.map((g) => Math.hypot(g.x - x, g.z - z))) + VIEW.ring),
    }
  })
}

// ---- a base siege ----

/** The ring of a command; null: it is no place to go (they follow the hero). */
export function ringOfCommand(c: CommandId): RingKind | null {
  if (c === 'follow-hero') return null
  return c === 'regroup' ? 'hold' : c === 'flank-left' || c === 'flank-right' ? 'flank' : 'push'
}

const LANES = { left: 'Left', center: 'Center', right: 'Right' } as const
const SECTIONS: Readonly<Record<string, string>> = { gate: 'Gate', 'weak-left': 'Left wall', 'weak-right': 'Right wall' }
const ZONES: Readonly<Record<string, string>> = { 'gate-court': 'Gate court', plaza: 'Plaza', barracks: 'Barracks', forge: 'Forge', citadel: 'Citadel' }

/** Reads one siege; squads have the numbers the siege's own cards give them. */
export class SiegeReader {
  private readonly m: SiegeMatch
  private readonly names = new Map<string, string>()
  /** squads that gathered and wait there: the siege forgets the order once it is carried out */
  private readonly holds = new Set<string>()

  constructor(m: SiegeMatch) {
    this.m = m
  }

  private name(id: string): string {
    let n = this.names.get(id)
    if (!n) this.names.set(id, (n = `Squad ${this.names.size + 1}`))
    return n
  }

  read(): Reading {
    const { m } = this
    const out: Reading = { squads: [], goals: [] }
    if (!m.o.player || m.stage === 'closed') return out
    const attack = m.o.player === 'attacker'
    if (m.stage === 'inner') {
      for (const u of m.inner?.units ?? []) {
        if (u.side !== m.o.player || !u.soldiers) continue
        const place = u.post ? ZONES[u.post] ?? 'Inside' : 'Inside'
        out.squads.push({ id: u.id, name: this.name(u.id), men: u.soldiers, of: u.entered, place, doing: u.doing === 'fight' ? 'fighting' : u.doing === 'march' ? 'moving' : 'there' })
      }
      return out
    }
    for (const b of m.bands.values()) {
      if ((b.q.side === 'attack') !== attack) continue
      const name = this.name(b.id)
      if (!b.q.members.length) continue
      const { place, goal } = attack ? this.storming(b.id) : this.holding(b.id, b.onWall)
      const there = !goal || goal.there
      if (goal) {
        // (up on the wall there is no room for a ring: it lies at its foot, on the yard's side, below them)
        if (b.onWall) goal.z = m.ground.field.wall.faceZ + m.ground.field.wall.thickness + VIEW.ring + 0.5
        out.goals.push(goal)
      }
      out.squads.push({
        id: b.id, name, men: b.q.members.length, of: b.men.length, place,
        doing: b.q.broken ? 'back' : b.chasing || b.channel ? 'fighting' : there ? 'there' : 'moving',
      })
    }
    return out
  }

  private storming(id: string): { place: string; goal: Goal | null } {
    const p = this.m.commander.plans.get(id)
    if (!p) return { place: 'Camp', goal: null }
    const { command, target } = p.order
    if (command) command === 'regroup' ? this.holds.add(id) : this.holds.delete(id)
    const kind = command ? ringOfCommand(command) : this.holds.has(id) ? 'hold' : null
    const place = command === 'follow-hero' ? 'With you' : kind === 'hold' ? 'Rally' : target?.kind === 'turret' ? 'Turret' : target ? SECTIONS[target.id] ?? 'Wall' : 'Waiting'
    // (they look at the base, or at what they are to strike)
    return { place, goal: kind && { kind, x: p.end.x, z: p.end.z, yaw: p.target ? towards(p.end, p.target) : 0, there: p.arrived } }
  }

  private holding(id: string, onWall: boolean): { place: string; goal: Goal | null } {
    const { lanes, stances } = this.m
    const squad = squadOf(lanes, id)
    const post = squad?.post
    if (post) {
      const p = postPlace(lanes, post)
      const road = post.line === 'road'
      return { place: `${LANES[post.lane]} ${road ? 'road' : 'wall'}`, goal: { kind: road ? 'flank' : 'hold', x: p.x, z: p.z, yaw: p.yaw, there: squad.phase === 'holding' } }
    }
    const o = stances.orders.get(id)
    if (!o) return { place: 'Yard', goal: null }
    const sally = stances.stance === 'sally' && o.task !== 'withdraw' && o.task !== 'plug'
    const place = onWall ? 'Wall' : o.task === 'plug' ? 'Breach' : o.task === 'repair' ? 'Mending' : sally ? 'Sally' : 'Gate'
    return { place, goal: { kind: sally ? 'push' : 'hold', x: o.x, z: o.z, yaw: o.yaw, there: o.there } }
  }
}

// ---- the raid on the base ----

export type RaidSeen = {
  walls: { posts: CityDefense['walls']['posts']; order: SoldierOrder | null; garrison: Pick<CityDefense['walls']['garrison'], 'soldiers'> }
}

export const ringOfOrder = (o: SoldierOrder): RingKind => (o === 'forward-sally' ? 'push' : o === 'focus-breachers' ? 'flank' : 'hold')

const TROOPS = [['archer', 'Bows'], ['caster', 'Staffs'], ['guard', 'Spears']] as const

export function readRaid({ walls }: RaidSeen): Reading {
  const out: Reading = { squads: [], goals: [] }
  const { soldiers } = walls.garrison
  for (const [role, name] of TROOPS) {
    let of = 0
    let men = 0
    let placed = 0
    let up = 0
    let guns = 0
    for (const s of soldiers) {
      if (s.role !== role) continue
      of++
      if (s.hp <= 0) continue
      men++
      if (s.arrived) placed++
      if (s.post?.stance === 'gunner') guns++
      else if (s.post?.up) up++
    }
    if (!men) continue
    const ring = walls.order ? ringOfOrder(walls.order) : 'hold'
    const place = guns * 2 > men ? 'Cannons' : up * 2 > men ? 'Wall' : ring === 'push' ? 'Field' : ring === 'flank' ? 'Flanks' : 'Gate'
    out.squads.push({ id: role, name, men, of, place, doing: placed >= men * VIEW.most ? 'there' : 'moving' })
  }
  if (!walls.posts) return out
  // the spears on the ground, a ring for each way they face (a flank has two); the bows behind them need none
  const kind = ringOfOrder(walls.posts.order)
  const sides = new Map<string, { x: number; z: number; yaw: number; men: number; placed: number }>()
  for (const p of walls.posts.posts) {
    if (p.up || p.stance === 'shoot' || p.stance === 'gunner') continue
    const s = soldiers.find((o) => o.id === p.soldier)
    if (!s || s.hp <= 0) continue
    const key = p.yaw.toFixed(1)
    let g = sides.get(key)
    if (!g) sides.set(key, (g = { x: 0, z: 0, yaw: p.yaw, men: 0, placed: 0 }))
    g.x += p.x
    g.z += p.z
    g.men++
    if (s.arrived) g.placed++
  }
  for (const g of sides.values()) out.goals.push({ kind, x: g.x / g.men, z: g.z / g.men, yaw: g.yaw, there: g.placed >= g.men * VIEW.most })
  return out
}

// ---- warnings ----

export type WallId = 'gate' | 'left' | 'right'
export type Side = 'raid' | 'attack' | 'defend'
export interface Warning {
  title: string
  text: string
  /** 1: hurt, 2: about to fall */
  grade: 1 | 2
}

const WALLS: Readonly<Record<WallId, string>> = { gate: 'gate', left: 'left wall', right: 'right wall' }

/** What to say as a wall falls through a mark, and which of the drawer's orders answers it. */
export function warningOf(side: Side, wall: WallId, left: number, grade: 1 | 2): Warning {
  const pc = `${Math.max(1, Math.round(left * 100))}%`
  if (side === 'attack') return { grade, title: `Their ${WALLS[wall]}: ${pc}`, text: grade === 2 ? 'It is about to fall. Charge!' : 'It gives way. Keep at it.' }
  const title = `${wall === 'gate' ? 'Gate' : wall === 'left' ? 'Left wall' : 'Right wall'} at ${pc}`
  if (wall !== 'gate') return { grade, title, text: grade === 2 ? 'Breach close. Order Flank.' : 'Under attack. Order Flank.' }
  if (side === 'raid') return { grade, title, text: grade === 2 ? 'Breach close. Brace and mend.' : 'Under attack. Order Hold Line.' }
  return { grade, title, text: grade === 2 ? 'Breach close. Order Rally.' : 'Under attack. Order Hold Line.' }
}

export const RAM: Warning = { grade: 1, title: 'Ram at the gate', text: 'Order Flank to strike it.' }

/** Watches the walls of one battle, and gives one warning at a time, the worst first. */
export class BreachWatch {
  now: Warning | null = null
  private readonly side: Side
  /** each wall: the marks it has fallen through */
  private readonly fell = new Map<WallId, number>()
  private readonly rams = new Set<number>()
  private next: Warning | null = null
  private left = 0
  private rest = 0

  constructor(side: Side) {
    this.side = side
  }

  /** `share`: 0-1. A wall that has fallen is the battle's own to tell. */
  wall(id: WallId, share: number): void {
    const was = this.fell.get(id)
    let n = 0
    for (const at of VIEW.warnAt) if (share <= at) n++
    // (as it was found: a siege begun with a cracked wall is no news)
    if (was === undefined) return void this.fell.set(id, n)
    if (n > was) {
      this.fell.set(id, n)
      if (share > 0) this.tell(warningOf(this.side, id, share, n as 1 | 2))
    } else if (n < was && share > VIEW.warnAt[was - 1] + VIEW.mended) this.fell.set(id, n)
  }

  /** Once for each ram that comes up to the gate. */
  ram(id: number): void {
    if (this.rams.has(id)) return
    this.rams.add(id)
    this.tell(RAM)
  }

  private tell(w: Warning): void {
    if (this.now && w.grade > this.now.grade) {
      this.now = w
      this.left = VIEW.stands
    } else if (!this.next || w.grade >= this.next.grade) this.next = w
  }

  step(dt: number): void {
    if (this.now) {
      if ((this.left -= dt) > 0) return
      this.now = null
      this.rest = VIEW.gap
      return
    }
    if ((this.rest -= dt) > 0 || !this.next) return
    this.now = this.next
    this.next = null
    this.left = VIEW.stands
  }
}
