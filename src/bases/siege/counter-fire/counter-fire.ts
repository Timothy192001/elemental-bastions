// The attackers' answer to a base's turrets: ranged soldiers shoot back, the hero's elemental blasts hit them, and
// the Focus Turrets command turns everyone on one of them. Pure rules: no DOM, no Three, no random numbers.
//
// Each tick: `stepCounterFire`, then `drainEvents` for looks and sounds. The turrets belong to someone else: this
// only reads them and hands every blow to `field.damage`, whose owner stops a destroyed turret firing.
// Metres, seconds, y up.
import { toElement, type FactionId } from '../../core/index.ts'
import { affinity, affinityDamage } from '../../../game/affinity.ts'

export const COUNTER_FIRE = {
  soldier: {
    /** Over the ground. Within reach of every turret, so shooting back is never free. */
    range: 22,
    /** One soldier's hit, and the seconds between a squad's volleys. */
    damage: 8,
    period: 1.6,
    speed: 28,
    /** Where a shot leaves from, above the ground. */
    hand: 1.4,
  },
  hero: {
    range: 34,
    damage: 60,
    speed: 32,
    splash: 3,
    /** A blast finds the turret closest to where the hero aims, up to this far off (radians). */
    aimCone: 0.22,
    /** Share of the damage left at the rim of a blast. */
    edge: 0.4,
  },
  /** What a hit on the turret chosen with Focus Turrets is multiplied by, a soldier's or the hero's. */
  focusDamage: 1.5,
  /** Before a squad's first volley, and how much later each further squad begins. */
  reaction: 0.35,
  stagger: 0.17,
  /** A squad with nothing to shoot at looks again this often: the sight checks' budget. */
  lookAgain: 0.25,
} as const

/** A turret as this module sees it; the siege turrets' own `Turret` fits as it is. */
export interface CounterTurret {
  readonly id: string
  readonly kind: FactionId
  readonly x: number
  /** Height of the muzzle. */
  readonly y: number
  readonly z: number
  readonly hp: number
  /** 'destroyed' takes it out of the fight. */
  readonly phase: string
  /** The squad it is aiming at. */
  readonly target: string | null
}

export interface CounterSquad {
  readonly id: string
  readonly faction: FactionId
  readonly x: number
  /** Height of the ground it stands on. */
  readonly y: number
  readonly z: number
  readonly hp: number
  /** Ranged soldiers still standing in it. 0: it never shoots. */
  readonly ranged: number
  /** Multiplier for tier, training and gear; 1 when left out. */
  readonly power?: number
}

/** True when nothing stands between the shooter (a) and the turret's muzzle (b). */
export type Sight = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean

export interface CounterField {
  readonly turrets: readonly CounterTurret[]
  /** Takes the damage off the turret. */
  readonly damage: (turret: string, amount: number) => unknown
  readonly sees: Sight
}

export type ShotSource = 'soldiers' | 'hero'

/** A volley or a blast on its way. Objects are used again: do not keep one. */
export interface CounterShot {
  source: ShotSource
  /** The squad's id, or 'hero'. */
  by: string
  faction: FactionId
  turret: string
  /** Bolts in the volley. */
  count: number
  damage: number
  splash: number
  fromX: number
  fromY: number
  fromZ: number
  toX: number
  toY: number
  toZ: number
  /** Whole flight and what is left of it, in seconds. */
  time: number
  left: number
}

export type CounterEvent =
  | { type: 'fired'; source: ShotSource; by: string; faction: FactionId; turret: string; count: number }
  /** `dealt` is 0 when the turret fell before the shot arrived. */
  | { type: 'hit'; source: ShotSource; faction: FactionId; turret: string; dealt: number; focused: boolean }
  | { type: 'turret-down'; turret: string; source: ShotSource; by: string; wasFocus: boolean }

interface Shooter {
  wait: number
  /** The turret that last aimed at this squad. */
  foe: string | null
}

export interface CounterFire {
  /** The turret chosen with Focus Turrets. */
  focus: string | null
  readonly shots: CounterShot[]
  readonly spare: CounterShot[]
  readonly shooters: Map<string, Shooter>
  readonly events: CounterEvent[]
}

export function makeCounterFire(): CounterFire {
  return { focus: null, shots: [], spare: [], shooters: new Map(), events: [] }
}

const stands = (t: CounterTurret): boolean => t.phase !== 'destroyed' && t.hp > 0

function turretOf(field: CounterField, id: string): CounterTurret | null {
  for (const t of field.turrets) if (t.id === id) return t
  return null
}

/**
 * The Focus Turrets command: everyone who can hit this turret does, and harder. It holds until the turret falls;
 * null calls it off. False (and nothing changes) for a turret that is not standing.
 */
export function focusTurret(s: CounterFire, field: CounterField, id: string | null): boolean {
  if (id !== null) {
    const t = turretOf(field, id)
    if (!t || !stands(t)) return false
  }
  s.focus = id
  return true
}

/** What `amount` comes to on this turret: the element advantage and the focus. */
export function damageTo(s: CounterFire, t: CounterTurret, faction: FactionId, amount: number): number {
  const element = affinityDamage(affinity(toElement(faction), toElement(t.kind)))
  return amount * element * (t.id === s.focus ? COUNTER_FIRE.focusDamage : 1)
}

/**
 * Whom a squad shoots at, of the turrets it can reach and see: the focused one, else the one that is shooting at it,
 * else the closest. A focused turret it cannot hit does not keep it from fighting the others.
 */
export function pickTurret(s: CounterFire, field: CounterField, q: CounterSquad): CounterTurret | null {
  const { range, hand } = COUNTER_FIRE.soldier
  const foe = s.shooters.get(q.id)?.foe
  let best: CounterTurret | null = null
  let bestScore = Infinity
  for (const t of field.turrets) {
    if (!stands(t)) continue
    const d = Math.hypot(t.x - q.x, t.z - q.z)
    if (d > range) continue
    const score = t.id === s.focus ? -2 : t.id === foe ? -1 : d
    // The ray comes last: only for a turret that would be chosen.
    if (score >= bestScore || !field.sees(q.x, q.y + hand, q.z, t.x, t.y, t.z)) continue
    best = t
    bestScore = score
  }
  return best
}

function launch(
  s: CounterFire, source: ShotSource, by: string, faction: FactionId, t: CounterTurret,
  x: number, y: number, z: number, count: number, damage: number, splash: number, late: number,
): void {
  const shot = s.spare.pop() ?? ({} as CounterShot)
  shot.source = source
  shot.by = by
  shot.faction = faction
  shot.turret = t.id
  shot.count = count
  shot.damage = damage
  shot.splash = splash
  shot.fromX = x
  shot.fromY = y
  shot.fromZ = z
  shot.toX = t.x
  shot.toY = t.y
  shot.toZ = t.z
  shot.time = Math.max(0.05, Math.hypot(t.x - x, t.y - y, t.z - z) / COUNTER_FIRE[source === 'hero' ? 'hero' : 'soldier'].speed)
  shot.left = shot.time - late
  s.shots.push(shot)
  s.events.push({ type: 'fired', source, by, faction, turret: t.id, count })
}

function strike(
  s: CounterFire, field: CounterField, t: CounterTurret, source: ShotSource, by: string, faction: FactionId, amount: number,
): void {
  const focused = t.id === s.focus
  const dealt = stands(t) ? Math.min(t.hp, damageTo(s, t, faction, amount)) : 0
  if (dealt > 0) field.damage(t.id, dealt)
  s.events.push({ type: 'hit', source, faction, turret: t.id, dealt, focused })
  if (!(dealt > 0) || stands(t)) return
  if (focused) s.focus = null
  s.events.push({ type: 'turret-down', turret: t.id, source, by, wasFocus: focused })
}

/**
 * A blast that bursts at a point hurts every turret within `radius`. Also the way in for the game's own moves, which
 * fly and land by themselves.
 */
export function blastTurrets(
  s: CounterFire, field: CounterField, faction: FactionId, x: number, y: number, z: number,
  damage: number = COUNTER_FIRE.hero.damage, radius: number = COUNTER_FIRE.hero.splash,
): void {
  for (const t of field.turrets) {
    if (!stands(t)) continue
    const d = Math.hypot(t.x - x, t.y - y, t.z - z)
    if (d > radius) continue
    const share = radius > 0 ? 1 - (1 - COUNTER_FIRE.hero.edge) * (d / radius) : 1
    strike(s, field, t, 'hero', 'hero', faction, damage * share)
  }
}

export interface HeroBlast {
  faction: FactionId
  /** The hero's hands. */
  x: number
  y: number
  z: number
  /** Where the hero aims; any length but 0. */
  dirX: number
  dirY: number
  dirZ: number
  /** Defaults to `COUNTER_FIRE.hero.damage`. */
  damage?: number
}

/** The turret a blast would go for: the one closest to the aim, in reach and in sight. */
export function heroTarget(field: CounterField, b: HeroBlast): CounterTurret | null {
  const { range, aimCone } = COUNTER_FIRE.hero
  const len = Math.hypot(b.dirX, b.dirY, b.dirZ)
  if (!(len > 0)) return null
  let best: CounterTurret | null = null
  let bestCos = Math.cos(aimCone)
  for (const t of field.turrets) {
    if (!stands(t)) continue
    const dx = t.x - b.x
    const dy = t.y - b.y
    const dz = t.z - b.z
    if (Math.hypot(dx, dz) > range) continue
    const cos = (dx * b.dirX + dy * b.dirY + dz * b.dirZ) / (len * Math.max(1e-6, Math.hypot(dx, dy, dz)))
    if (cos < bestCos || !field.sees(b.x, b.y, b.z, t.x, t.y, t.z)) continue
    best = t
    bestCos = cos
  }
  return best
}

/**
 * The hero sends an elemental blast at a turret. Returns the turret's id, or null when there is none to hit (nothing
 * is fired). Cool-downs and stamina are the caller's.
 */
export function heroBlast(s: CounterFire, field: CounterField, b: HeroBlast): string | null {
  const t = heroTarget(field, b)
  if (!t) return null
  const { damage, splash } = COUNTER_FIRE.hero
  launch(s, 'hero', 'hero', b.faction, t, b.x, b.y, b.z, 1, b.damage ?? damage, splash, 0)
  return t.id
}

function stepSquad(s: CounterFire, field: CounterField, q: CounterSquad, dt: number): void {
  const { period, damage, hand } = COUNTER_FIRE.soldier
  let me = s.shooters.get(q.id)
  if (!me) {
    me = { wait: COUNTER_FIRE.reaction + ((s.shooters.size * COUNTER_FIRE.stagger) % period), foe: null }
    s.shooters.set(q.id, me)
  }
  for (const t of field.turrets) if (t.target === q.id) me.foe = t.id
  me.wait -= dt
  // Time left over runs on into the next volley, so the rate holds at any frame rate.
  while (me.wait <= 0) {
    const t = pickTurret(s, field, q)
    if (!t) {
      me.wait = COUNTER_FIRE.lookAgain
      return
    }
    launch(s, 'soldiers', q.id, q.faction, t, q.x, q.y + hand, q.z, q.ranged, q.ranged * damage * (q.power ?? 1), 0, -me.wait)
    me.wait += period
  }
}

/** One tick: squads shoot, shots fly and land. */
export function stepCounterFire(s: CounterFire, field: CounterField, squads: readonly CounterSquad[], dt: number): void {
  if (!(dt > 0)) return
  // Whoever else destroyed it, a fallen turret is no longer anyone's order.
  if (s.focus !== null) {
    const t = turretOf(field, s.focus)
    if (!t || !stands(t)) s.focus = null
  }
  for (const shot of s.shots) shot.left -= dt
  for (const q of squads) if (q.hp > 0 && q.ranged > 0) stepSquad(s, field, q, dt)
  let kept = 0
  for (const shot of s.shots) {
    if (shot.left > 0) {
      s.shots[kept++] = shot
      continue
    }
    if (shot.splash > 0) blastTurrets(s, field, shot.faction, shot.toX, shot.toY, shot.toZ, shot.damage, shot.splash)
    else {
      const t = turretOf(field, shot.turret)
      if (t) strike(s, field, t, shot.source, shot.by, shot.faction, shot.damage)
    }
    s.spare.push(shot)
  }
  s.shots.length = kept
}

/** Where a shot is now, for drawing; writes into `out`. */
export function shotAt(shot: CounterShot, out: { x: number; y: number; z: number }): void {
  const u = Math.min(1, Math.max(0, 1 - shot.left / shot.time))
  out.x = shot.fromX + (shot.toX - shot.fromX) * u
  out.y = shot.fromY + (shot.toY - shot.fromY) * u
  out.z = shot.fromZ + (shot.toZ - shot.fromZ) * u
}

/** Hands over everything that happened since the last call, in order. */
export function drainEvents(s: CounterFire, visit: (e: CounterEvent) => void): void {
  for (const e of s.events) visit(e)
  s.events.length = 0
}
