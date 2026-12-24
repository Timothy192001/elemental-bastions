// Gale's way through a base's walls: a squad close enough and large enough gathers, spins up one great tornado and
// lets it go. It rips the nearest wall part (and, with more troops, the ones beside it) out of the ground, and
// throws aside every enemy shot that flies into it. Pure: no DOM, no Three, no chance.
//
// Metres and seconds. The rules run in whole ticks, so a breach takes the same time at any frame rate.
import { clamp, type FactionId } from '../../../core/index.ts'

export const GALE_BREACH = {
  /** How close the squad's middle must be to a wall part, from outside. */
  range: 18,
  /** Soldiers needed. A full squad is 6, so it may lose one on the way. */
  minTroops: 5,
  /** Soldiers needed for the tornado to go on to a second and a third part. */
  moreParts: [10, 16],
  /** The squad takes its places, then spins the tornado up; it must hold still and stay large enough for both. */
  gatherTime: 1.2,
  spinTime: 1.6,
  /** How fast it runs to the wall, and from one part to the next. */
  speed: 11,
  /**
   * What it tears off a part each second, as a share of that part's full health, before the walls' own rules (element,
   * breach resistance). `perTroop` is added for each soldier over `minTroops`, up to `most`.
   */
  rip: { share: 0.3, perTroop: 0.02, most: 0.5, every: 0.25 },
  /** Parts this near the tornado's middle, other than the one it is on, take this share of it. */
  spill: { reach: 4.5, share: 0.3 },
  /** The next part must be this near. */
  chain: 6,
  /** It lets go of a part that has not fallen after this long. */
  gripTime: 14,
  fadeTime: 1.2,
  /** Until the next one: after a tornado, and after one that was broken off before it was let go. */
  recharge: 35,
  brokenRecharge: 8,
  /** The column that throws shots aside, at full strength. */
  shelter: { radius: 7, height: 12 },
  /** A shot leaves at this speed over the ground or its own, whichever is more. */
  throwSpeed: 14,
  /** Rings the squad stands in while it gathers. */
  ring: { first: 2.6, step: 1.4, count: 8 },
} as const

/** Seconds in one tick; a power of two, so ticks add up without rounding. */
export const GALE_TICK = 1 / 32

export interface BreachBox {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** A part of the wall as the tornado sees it. `WallPart` of `siege/walls` fits as it is. */
export interface BreachSegment {
  readonly id: string
  readonly box: Readonly<BreachBox>
  /** Which way is out of the base. */
  readonly outX: number
  readonly outZ: number
  readonly maxHp: number
  /** Read again after every `rip`; 0 = fallen. */
  readonly hp: number
}

export interface BreachSquad {
  faction: FactionId
  /** Its middle. */
  x: number
  z: number
  /** Soldiers still standing. */
  troops: number
}

/** An enemy shot in flight; its velocity is turned in place. `TurretShot` of `siege/turrets` fits as it is. */
export interface BreachShot {
  readonly x: number
  readonly y: number
  readonly z: number
  vx: number
  readonly vy: number
  vz: number
}

export interface GaleBreachHost {
  readonly segments: readonly BreachSegment[]
  /** Enemy shots now in the air. */
  readonly shots: readonly BreachShot[]
  /** Damage a part with the Gale element (`hitWall(walls, id, damage, 'gale')`). `hp` must be up to date afterwards. */
  rip(id: string, damage: number): void
  /** Height of the ground, for the shots; 0 when left out. */
  groundAt?(x: number, z: number): number
}

export type GalePhase = 'ready' | 'gather' | 'spin' | 'travel' | 'rip' | 'fade' | 'recharge'

/** Why it cannot start. */
export type GaleDenial = 'not-gale' | 'busy' | 'recharging' | 'few-troops' | 'no-wall' | 'too-far'

export const GALE_DENIAL_TEXT: Readonly<Record<GaleDenial, string>> = {
  'not-gale': 'Only a Gale squad can raise the tornado',
  busy: 'The tornado is already up',
  recharging: 'The wind is still gathering',
  'few-troops': `Needs ${GALE_BREACH.minTroops} soldiers`,
  'no-wall': 'No wall to break here',
  'too-far': 'Move closer to the wall',
}

export interface GaleCheck {
  /** Null when it can start. */
  denial: GaleDenial | null
  /** The part it would go for, and how far away that is; null and Infinity with no wall. */
  segment: string | null
  distance: number
}

export type GaleBreachEvent =
  | { type: 'gather'; x: number; z: number; segment: string }
  | { type: 'spin'; x: number; z: number }
  /** Too few soldiers were left to finish it. */
  | { type: 'broken'; x: number; z: number }
  /** The tornado leaves the squad, which is free again. */
  | { type: 'release'; x: number; z: number; segment: string }
  | { type: 'rip'; x: number; z: number; segment: string }
  /** A part fell: the base is open here. */
  | { type: 'breach'; x: number; z: number; outX: number; outZ: number; segment: string }
  | { type: 'deflect'; x: number; y: number; z: number }
  /** It dies down, having opened this many parts. */
  | { type: 'fade'; x: number; z: number; breaches: number }
  | { type: 'ready' }

export interface GaleBreach {
  phase: GalePhase
  /** Seconds in this phase. */
  time: number
  /** Where the tornado stands (while it gathers: the middle of the squad). */
  x: number
  z: number
  /** 0-1: how strong it blows, for its shelter and its look. */
  strength: number
  /** The part it is going for or tearing at. */
  target: string | null
  /** Parts it may still open, and has opened. */
  partsLeft: number
  breaches: number
  /** Soldiers who raised it. */
  troops: number
  /** Seconds until the next one. */
  recharge: number
  /** Time not yet used up by a whole tick. */
  carry: number
  /** What the last step told; the same array every time. */
  readonly events: GaleBreachEvent[]
}

export function makeGaleBreach(): GaleBreach {
  return {
    phase: 'ready', time: 0, x: 0, z: 0, strength: 0, target: null, partsLeft: 0, breaches: 0, troops: 0, recharge: 0,
    carry: 0, events: [],
  }
}

function boxDistance(b: Readonly<BreachBox>, x: number, z: number): number {
  return Math.hypot(x - clamp(x, b.minX, b.maxX), z - clamp(z, b.minZ, b.maxZ))
}

/** Whether a point is on the outer side of a part. */
function outside(s: BreachSegment, x: number, z: number): boolean {
  const { minX, maxX, minZ, maxZ } = s.box
  return (x - (minX + maxX) / 2) * s.outX + (z - (minZ + maxZ) / 2) * s.outZ > 0
}

/** The nearest standing part; with `facing`, only one seen from outside. */
function nearestSegment(segments: readonly BreachSegment[], x: number, z: number, facing: boolean): BreachSegment | null {
  let best: BreachSegment | null = null
  let near = Infinity
  for (const s of segments) {
    if (!(s.hp > 0) || (facing && !outside(s, x, z))) continue
    const d = boxDistance(s.box, x, z)
    if (d < near) {
      best = s
      near = d
    }
  }
  return best
}

/** Whether this squad can raise the tornado now, and against which part. Pass `out` to reuse one object every frame. */
export function checkGaleBreach(
  b: GaleBreach,
  squad: Readonly<BreachSquad>,
  segments: readonly BreachSegment[],
  out: GaleCheck = { denial: null, segment: null, distance: Infinity },
): GaleCheck {
  const s = nearestSegment(segments, squad.x, squad.z, true)
  out.segment = s ? s.id : null
  out.distance = s ? boxDistance(s.box, squad.x, squad.z) : Infinity
  if (squad.faction !== 'gale') out.denial = 'not-gale'
  else if (b.phase === 'recharge') out.denial = 'recharging'
  else if (b.phase !== 'ready') out.denial = 'busy'
  else if (!(squad.troops >= GALE_BREACH.minTroops)) out.denial = 'few-troops'
  else if (!s) out.denial = 'no-wall'
  else out.denial = out.distance <= GALE_BREACH.range ? null : 'too-far'
  return out
}

/** How many parts a squad this large can open with one tornado. */
export function galeParts(troops: number): number {
  let n = troops >= GALE_BREACH.minTroops ? 1 : 0
  for (const need of GALE_BREACH.moreParts) if (troops >= need) n++
  return n
}

/** Share of a part's full health torn off each second, before the walls' own rules. */
export function galeRipShare(troops: number): number {
  const { share, perTroop, most } = GALE_BREACH.rip
  return clamp(share + (troops - GALE_BREACH.minTroops) * perTroop, share, most)
}

/** Starts it if the squad can. What stood in the way, if anything, is in the answer. */
export function startGaleBreach(b: GaleBreach, squad: Readonly<BreachSquad>, segments: readonly BreachSegment[]): GaleCheck {
  const check = checkGaleBreach(b, squad, segments)
  if (check.denial) return check
  b.phase = 'gather'
  b.time = b.carry = b.strength = 0
  b.x = squad.x
  b.z = squad.z
  b.target = check.segment
  b.breaches = 0
  b.troops = squad.troops
  b.partsLeft = galeParts(squad.troops)
  return check
}

/** While true the squad stands in its rings (`galeSpot`) and channels: it neither walks nor fights. */
export function galeHoldsSquad(b: GaleBreach): boolean {
  return b.phase === 'gather' || b.phase === 'spin'
}

/** Where soldier `i` stands while the squad channels, facing the middle. Rings of `ring.count`, each turned a little. */
export function galeSpot(b: GaleBreach, i: number, troops: number, out: { x: number; z: number; yaw: number }): void {
  const { first, step, count } = GALE_BREACH.ring
  const ring = Math.floor(i / count)
  const here = Math.max(1, Math.min(count, troops - ring * count))
  const a = ((i % count) / here) * Math.PI * 2 + ring * 0.4
  const r = first + ring * step
  out.x = b.x + Math.sin(a) * r
  out.z = b.z + Math.cos(a) * r
  out.yaw = Math.atan2(b.x - out.x, b.z - out.z)
}

function enter(b: GaleBreach, phase: GalePhase): void {
  b.phase = phase
  b.time = 0
}

function find(segments: readonly BreachSegment[], id: string | null): BreachSegment | null {
  for (const s of segments) if (s.id === id) return s.hp > 0 ? s : null
  return null
}

function fade(b: GaleBreach): void {
  enter(b, 'fade')
  b.target = null
  b.events.push({ type: 'fade', x: b.x, z: b.z, breaches: b.breaches })
}

/** On to the nearest part still standing beside it, or no further. */
function goOn(b: GaleBreach, segments: readonly BreachSegment[]): void {
  const next = b.partsLeft > 0 ? nearestSegment(segments, b.x, b.z, false) : null
  if (!next || boxDistance(next.box, b.x, b.z) > GALE_BREACH.chain) return fade(b)
  b.target = next.id
  enter(b, 'travel')
}

/** Tears at one part. True when this brought it down. */
function tear(b: GaleBreach, host: GaleBreachHost, s: BreachSegment, share: number): boolean {
  if (!(s.hp > 0)) return false
  const { minX, maxX, minZ, maxZ } = s.box
  const x = (minX + maxX) / 2
  const z = (minZ + maxZ) / 2
  host.rip(s.id, s.maxHp * share)
  b.events.push({ type: 'rip', x, z, segment: s.id })
  if (s.hp > 0) return false
  b.breaches++
  b.partsLeft--
  b.events.push({ type: 'breach', x, z, outX: s.outX, outZ: s.outZ, segment: s.id })
  return true
}

function tick(b: GaleBreach, squad: Readonly<BreachSquad>, host: GaleBreachHost): void {
  const g = GALE_BREACH
  b.time += GALE_TICK
  switch (b.phase) {
    case 'ready':
      return
    case 'recharge':
      b.recharge = Math.max(0, b.recharge - GALE_TICK)
      if (b.recharge > 0) return
      enter(b, 'ready')
      b.events.push({ type: 'ready' })
      return
    case 'gather':
    case 'spin':
      if (!(squad.troops >= g.minTroops)) {
        b.events.push({ type: 'broken', x: b.x, z: b.z })
        b.strength = 0
        b.target = null
        b.recharge = g.brokenRecharge
        enter(b, 'recharge')
        return
      }
      if (b.phase === 'gather') {
        if (b.time < g.gatherTime) return
        enter(b, 'spin')
        b.events.push({ type: 'spin', x: b.x, z: b.z })
        return
      }
      b.strength = Math.min(1, b.time / g.spinTime)
      if (b.strength < 1) return
      // Those who fell while it grew are not in it; those who joined late do not count either.
      b.troops = Math.min(b.troops, squad.troops)
      b.partsLeft = galeParts(b.troops)
      enter(b, 'travel')
      b.events.push({ type: 'release', x: b.x, z: b.z, segment: b.target ?? '' })
      return
    case 'travel': {
      const s = find(host.segments, b.target)
      if (!s) {
        // Somebody else brought it down first. From afar any part in reach will do.
        const other = nearestSegment(host.segments, b.x, b.z, b.breaches === 0)
        const reach = b.breaches === 0 ? g.range : g.chain
        if (!other || boxDistance(other.box, b.x, b.z) > reach) return fade(b)
        b.target = other.id
        return
      }
      const dx = (s.box.minX + s.box.maxX) / 2 - b.x
      const dz = (s.box.minZ + s.box.maxZ) / 2 - b.z
      const d = Math.hypot(dx, dz)
      const go = g.speed * GALE_TICK
      if (d > go) {
        b.x += (dx / d) * go
        b.z += (dz / d) * go
        return
      }
      b.x += dx
      b.z += dz
      enter(b, 'rip')
      return
    }
    case 'rip': {
      const s = find(host.segments, b.target)
      if (!s) return goOn(b, host.segments)
      if (b.time % g.rip.every !== 0) return
      const share = galeRipShare(b.troops) * g.rip.every
      const fell = tear(b, host, s, share)
      for (const n of host.segments) {
        if (b.partsLeft <= 0) break
        if (n.id !== s.id && boxDistance(n.box, b.x, b.z) <= g.spill.reach) tear(b, host, n, share * g.spill.share)
      }
      if (fell) goOn(b, host.segments)
      else if (b.time >= g.gripTime || b.partsLeft <= 0) fade(b)
      return
    }
    case 'fade':
      b.strength = Math.max(0, 1 - b.time / g.fadeTime)
      if (b.strength > 0) return
      b.recharge = g.recharge
      enter(b, 'recharge')
  }
}

/**
 * Turns aside every shot that will be inside the column within `dt`: round with the wind and outward, never back in.
 * Its climb and fall stay as they were, so a lobbed shot still comes down when it would have, only somewhere else.
 */
function deflect(b: GaleBreach, host: GaleBreachHost, dt: number): void {
  if (!(b.strength > 0) || !host.shots.length) return
  const { radius, height } = GALE_BREACH.shelter
  const r = radius * b.strength
  const floor = host.groundAt?.(b.x, b.z) ?? 0
  const top = floor + height * b.strength
  for (const s of host.shots) {
    const ox = s.x - b.x
    const oz = s.z - b.z
    const closing = ox * s.vx + oz * s.vz
    const v2 = s.vx * s.vx + s.vz * s.vz
    // On its way out already.
    if (closing > 0) continue
    const inside = ox * ox + oz * oz - r * r
    let t = 0
    if (inside > 0) {
      const disc = closing * closing - v2 * inside
      if (!(v2 > 0) || disc < 0) continue
      t = (-closing - Math.sqrt(disc)) / v2
      if (t > dt) continue
    }
    // Into the side of the column, or down through its top while over it.
    const leave = v2 > 0 ? Math.min(dt, (-closing + Math.sqrt(Math.max(0, closing * closing - v2 * inside))) / v2) : dt
    const y0 = s.y + s.vy * t
    const y1 = s.y + s.vy * leave
    if (Math.min(y0, y1) > top || Math.max(y0, y1) < floor) continue
    let nx = ox + s.vx * t
    let nz = oz + s.vz * t
    let d = Math.hypot(nx, nz)
    if (d < 1e-3) {
      // Straight down the middle: back where it came from, or out toward +z.
      nx = -s.vx
      nz = v2 > 0 ? -s.vz : 1
      d = Math.hypot(nx, nz)
    }
    nx /= d
    nz /= d
    // Round the column (the way its debris whirls) and out: 0.8 and 0.6 make a unit direction.
    const speed = Math.max(GALE_BREACH.throwSpeed, Math.sqrt(v2))
    s.vx = (nx * 0.6 + nz * 0.8) * speed
    s.vz = (nz * 0.6 - nx * 0.8) * speed
    b.events.push({ type: 'deflect', x: b.x + nx * r, y: y0, z: b.z + nz * r })
  }
}

/**
 * `dt` seconds on. Call it every frame, before the turrets' own step, so a fast shot is turned before it flies on.
 * The answer is `b.events`: read it before the next step.
 */
export function stepGaleBreach(
  b: GaleBreach, squad: Readonly<BreachSquad>, host: GaleBreachHost, dt: number,
): readonly GaleBreachEvent[] {
  b.events.length = 0
  if (!(dt > 0) || !Number.isFinite(dt)) return b.events
  b.carry += dt
  while (b.carry >= GALE_TICK) {
    b.carry -= GALE_TICK
    tick(b, squad, host)
  }
  deflect(b, host, dt)
  return b.events
}
