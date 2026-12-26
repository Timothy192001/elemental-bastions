// The two army orders as rules (pure): who goes where, what the army is doing now, and how its line moves in the field.
import {
  CANNON, gunnerSpot, type OrderPlan, type Post, type RampartPlan, type Soldier, type SoldierOrder, type WallCannon, type WallFoe,
} from '../../bases/city-expansion/wall-defense/index.ts'

export type Stance = 'charge' | 'hold'
/** Charge: rally behind the gate, sally through it, engage, hold the field while nobody is near.
 *  Hold: call back whoever is outside, crew the cannons, then ready or firing. */
export type Phase = 'rally' | 'sally' | 'engage' | 'field' | 'recall' | 'crew' | 'ready' | 'fire'

export const ARMY = {
  /** the spears' line in the field, m ahead of the gate: where it forms up, and how near and far it may go */
  form: 13,
  near: 8,
  far: 24,
  /** nobody of it stands nearer to the gate than this */
  clear: 2.5,
  /** it stops this far short of the nearest raider, and moves this fast (m/s; the men run at 4.6) */
  short: 5,
  pace: 2.5,
  /** how far it follows them to a side */
  aside: 6,
  /** a raider this near the line is a fight */
  fight: 16,
  /** share of the men that has to be out before the sally is over */
  out: 0.7,
  /** s the gate stands open for the men who are called back */
  recall: 20,
  /** a spear with less health than `hurt` falls back through the gate, mends there (health/s) and returns at `fit` */
  hurt: 38,
  mend: 5,
  fit: 85,
  /** crews at the cannons, and spears that stay behind the gate */
  crews: 6,
  keep: 2,
  /** the road the cannons have to reach, m ahead of the gate */
  road: [12, 46],
} as const

/** The wall's own orders that mean the same, so that either bar shows what the other one gave. */
export const ORDER_OF: Readonly<Record<Stance, SoldierOrder>> = { charge: 'forward-sally', hold: 'man-cannons' }
export const stanceOf = (o: SoldierOrder | null): Stance | null => (o === 'forward-sally' ? 'charge' : o === 'man-cannons' ? 'hold' : null)

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Can it swing onto the gate road? */
export function bears(c: WallCannon, gate: number): boolean {
  const [a, b] = ARMY.road
  for (let z = a; z <= b; z += 4) if (Math.abs(wrap(Math.atan2(-c.x, gate + z - c.z) - c.out)) <= CANNON.yaw) return true
  return false
}

const nearestOf = <T extends { x: number; z: number }>(list: readonly T[], x: number, z: number): T | null =>
  list.reduce<T | null>((best, o) => (!best || Math.hypot(o.x - x, o.z - z) < Math.hypot(best.x - x, best.z - z) ? o : best), null)

/** The cannon that is kept free for the player: the one nearest to them, of those that reach the road. */
export function keptCannon(cannons: readonly WallCannon[], gate: number, player: { x: number; z: number } | null): WallCannon | null {
  const mine = cannons.find((c) => c.gunner === 'player')
  return mine ?? nearestOf(cannons.filter((c) => bears(c, gate)), player?.x ?? 0, player?.z ?? gate)
}

export const gunnerPost = (soldier: number, c: WallCannon): Post => {
  const s = gunnerSpot(c)
  return { soldier, x: s.x, z: s.z, up: true, yaw: s.yaw, stance: 'gunner', cannon: c.id }
}

/** Hold & Fire: crews at the cannons that reach the road (all but the player's), bows and staffs along the wall over the
 *  gate, a few spears behind its doors. */
export function holdPlan(men: readonly Soldier[], plan: RampartPlan, cannons: readonly WallCannon[], kept: string | null): OrderPlan {
  const gate = plan.gate.maxZ
  const posts: Post[] = []
  const guards = men.filter((s) => s.role === 'guard')
  const casters = men.filter((s) => s.role === 'caster')
  const guns = cannons.filter((c) => c.id !== kept && c.gunner !== 'player' && bears(c, gate))
    .sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, ARMY.crews)
  // spears first; staffs lend a hand once there are not spears enough for the doors as well
  const hands = [...guards.slice(0, Math.max(0, guards.length - ARMY.keep)), ...casters, ...guards.slice(Math.max(0, guards.length - ARMY.keep))]
  const crew = hands.slice(0, guns.length)
  const busy = new Set<number>()
  for (const c of guns) {
    const s = nearestOf(crew.filter((m) => !busy.has(m.id)), c.x, c.z)
    if (!s) break
    busy.add(s.id)
    posts.push(gunnerPost(s.id, c))
  }
  const gaps = plan.embrasures.filter((e) => e.side === 'front').sort((a, b) => Math.abs(a.x) - Math.abs(b.x))
  const places = [...gaps.filter((_, i) => i % 4 < 2), ...gaps.filter((_, i) => i % 4 >= 2)]
  const wall = men.filter((s) => s.role !== 'guard' && !busy.has(s.id))
  places.slice(0, wall.length).forEach((p) => {
    const s = nearestOf(wall.filter((m) => !busy.has(m.id)), p.x, p.z)!
    busy.add(s.id)
    posts.push({ soldier: s.id, x: p.x, z: p.z, up: true, yaw: p.yaw, stance: 'shoot' })
  })
  const rest = guards.filter((s) => !busy.has(s.id))
  rest.forEach((s, i) => posts.push({ soldier: s.id, x: (i - (rest.length - 1) / 2) * 1.3, z: plan.gate.minZ - 4.8, up: false, yaw: 0, stance: 'shield' }))
  return { order: 'man-cannons', posts, gate: 'shut', breachersFirst: false }
}

/** How far the line in the field moves on from where it forms up, and to a side. */
export interface Line {
  ahead: number
  aside: number
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const toward = (a: number, b: number, most: number): number => a + clamp(b - a, -most, most)

/** Onto the nearest raiders on their feet, never far from the gate; back to where it formed up when the road is clear. */
export function stepLine(l: Line, foes: readonly (Pick<WallFoe, 'x' | 'z'> & { hp?: number })[], gate: number, dt: number): void {
  let first: Pick<WallFoe, 'x' | 'z'> | null = null
  for (const f of foes) if (f.z > gate - 1 && !(f.hp !== undefined && f.hp <= 0) && (!first || f.z < first.z)) first = f
  const close = first && first.z < gate + ARMY.far + ARMY.fight ? first : null
  const ahead = close ? clamp(close.z - gate - ARMY.short, ARMY.near, ARMY.far) : ARMY.form
  l.ahead = toward(l.ahead, ahead, ARMY.pace * dt)
  l.aside = toward(l.aside, close ? clamp(close.x, -ARMY.aside, ARMY.aside) : 0, ARMY.pace * dt)
}

export interface Facts {
  /** the way out is free, or has been since the order */
  free: boolean
  men: number
  /** men out in the field, and those at their posts there */
  out: number
  /** m from the line to the nearest raider */
  nearest: number
  /** cannons to be crewed, and those with a crew */
  guns: number
  crewed: number
  foes: number
}

export function phaseOf(stance: Stance, was: Phase | null, f: Facts): Phase {
  if (stance === 'charge') {
    if (!f.free) return 'rally'
    if (f.nearest < ARMY.fight && f.out > 0) return 'engage'
    // (once out, they do not count again)
    const formed = was === 'engage' || was === 'field' || f.out >= Math.ceil(f.men * ARMY.out)
    return formed ? 'field' : 'sally'
  }
  if (f.out > 0) return 'recall'
  if (f.crewed < f.guns) return 'crew'
  return f.foes ? 'fire' : 'ready'
}

/** What the switch says under the order that stands. */
export function phaseText(p: Phase, f: Facts): string {
  switch (p) {
    case 'rally': return 'Gate opening'
    case 'sally': return `Out ${f.out}/${f.men}`
    case 'engage': return 'In the fight'
    case 'field': return 'Holds the road'
    case 'recall': return `Coming in ${f.out}`
    case 'crew': return `Crews ${f.crewed}/${f.guns}`
    case 'fire': return `${f.crewed} guns firing`
    case 'ready': return `${f.crewed} guns ready`
  }
}
