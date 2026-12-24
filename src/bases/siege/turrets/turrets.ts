// The defenders' four elemental turrets in a base siege. Pure rules: no DOM, no Three, no random numbers.
//
// Each tick the siege moves its squads (`squadMotion` says how much slower they walk and how far a boulder shoves
// them), then calls `stepTurrets`, which fires, flies the shots and takes health and shields off the squads it hits.
// It returns what happened, for looks and sounds. Attackers hurt a turret with `damageTurret`.
// Metres, seconds, y up. A squad is one body with pooled health and one shared shield.
import type { FactionId } from '../../core/index.ts'

/** What the turrets need to know of an attacking squad. `hp` and `shield` are changed when it is hit. */
export interface SiegeSquad {
  id: string
  x: number
  /** Height of the ground it stands on. */
  y: number
  z: number
  /** How it is moving now, in metres a second: turrets aim ahead of it. */
  vx: number
  vz: number
  /** How wide the squad stands. */
  radius: number
  hp: number
  /** 0 = unshielded. */
  shield: number
}

export interface TurretSpec {
  name: string
  hp: number
  /** Damage of one shot, before splash falloff and shields. */
  damage: number
  /** Shots a second: wind-up and reload together. */
  fireRate: number
  /** The part of that cycle between choosing a target and the shot leaving. */
  windup: number
  range: number
  /** Arcing shots cannot come down closer than this. */
  minRange: number
  /** 'lob' comes down on a spot, over everything between; 'bolt' flies straight and stops at the first squad. */
  path: 'lob' | 'bolt'
  /** Metres a second: over the ground for a lob, along its line for a bolt. */
  speed: number
  /** Radius of a lob's blast. 0 for a bolt. */
  splash: number
  /** How much harder it hits a shield than flesh. */
  shieldCrush: number
  /** Metres a hit shoves a squad. */
  knock: number
  burn: { dps: number; time: number } | null
  /** `slow` is the share of its speed a chilled squad loses. */
  chill: { slow: number; time: number } | null
}

/** Before any upgrades. All of them deal about 9-11 damage a second to one squad, burning aside. */
export const TURRETS: Readonly<Record<FactionId, Readonly<TurretSpec>>> = {
  flame: {
    name: 'Cinder Mortar', hp: 650, damage: 18, fireRate: 0.5, windup: 0.5, range: 24, minRange: 5,
    path: 'lob', speed: 13, splash: 3.5, shieldCrush: 1, knock: 0, burn: { dps: 4, time: 4 }, chill: null,
  },
  stone: {
    name: 'Boulder Sling', hp: 900, damage: 34, fireRate: 0.28, windup: 0.9, range: 22, minRange: 7,
    path: 'lob', speed: 12, splash: 1.8, shieldCrush: 2.5, knock: 3, burn: null, chill: null,
  },
  gale: {
    name: 'Skypiercer', hp: 500, damage: 7, fireRate: 1.5, windup: 0.15, range: 30, minRange: 0,
    path: 'bolt', speed: 380, splash: 0, shieldCrush: 1, knock: 0, burn: null, chill: null,
  },
  tide: {
    name: 'Frost Launcher', hp: 750, damage: 23, fireRate: 0.4, windup: 0.6, range: 24, minRange: 4,
    path: 'lob', speed: 16, splash: 2.4, shieldCrush: 1, knock: 0, burn: null, chill: { slow: 0.45, time: 3 },
  },
}

export const TURRET_RULES = {
  /** Pull on a lobbed shot. */
  gravity: 20,
  /** A blast is whole out to this share of its radius, then falls to `edge` at the rim. */
  core: 0.4,
  edge: 0.4,
  /** A squad whose shield holds is shoved only this share of the way. */
  braced: 0.5,
  /** How fast a shove dies away, per second. */
  shoveDrag: 6,
  /** A squad's height, for bolts. */
  tall: 2,
  /** A bolt flies this far past its turret's range before it is gone. */
  overshoot: 6,
} as const

/** Multipliers from upgrades; what is left out is 1. */
export interface TurretScale {
  hp?: number
  damage?: number
  fireRate?: number
  range?: number
}

export type TurretPhase = 'ready' | 'windup' | 'reload' | 'destroyed'

export interface Turret {
  id: string
  kind: FactionId
  x: number
  /** Height of the muzzle. */
  y: number
  z: number
  /** Facing, `atan2(x, z)` as everywhere in the game. */
  yaw: number
  hp: number
  maxHp: number
  damage: number
  fireRate: number
  range: number
  phase: TurretPhase
  /** Seconds left of the wind-up or the reload. */
  timer: number
  /** The squad it is winding up at. */
  target: string | null
}

export interface TurretShot {
  id: number
  turret: string
  kind: FactionId
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Seconds until a lob lands or a bolt is spent. */
  left: number
  damage: number
  /** Upgrades make a burn hotter too. */
  power: number
}

interface SquadStatus {
  burnDps: number
  burnLeft: number
  slow: number
  chillLeft: number
  /** Shove still to come, as a speed. */
  vx: number
  vz: number
  /** Shove of the last tick, in metres. */
  dx: number
  dz: number
}

export interface TurretField {
  turrets: Turret[]
  shots: TurretShot[]
  /** By squad id. Dead and departed squads are forgotten. */
  status: Map<string, SquadStatus>
  nextShot: number
}

export type TurretEvent =
  | { type: 'fired'; turret: string; kind: FactionId; shot: number; target: string }
  /** A lob came down (whether or not it met anyone), or a bolt struck. */
  | { type: 'impact'; kind: FactionId; shot: number; x: number; y: number; z: number; radius: number }
  | { type: 'hit'; kind: FactionId; squad: string; hpLost: number; shieldLost: number; shieldBroken: boolean }
  /** `by` is 'flame' for a squad that burns to death as well. */
  | { type: 'squad-down'; squad: string; by: FactionId }

export function makeTurret(
  id: string,
  kind: FactionId,
  at: { x: number; y: number; z: number },
  scale: TurretScale = {},
): Turret {
  const spec = TURRETS[kind]
  const hp = spec.hp * (scale.hp ?? 1)
  return {
    id, kind, x: at.x, y: at.y, z: at.z, yaw: 0, hp, maxHp: hp,
    damage: spec.damage * (scale.damage ?? 1),
    fireRate: spec.fireRate * (scale.fireRate ?? 1),
    range: spec.range * (scale.range ?? 1),
    phase: 'ready', timer: 0, target: null,
  }
}

export function makeTurretField(turrets: Turret[] = []): TurretField {
  return { turrets, shots: [], status: new Map(), nextShot: 1 }
}

const flatDist = (t: Turret, s: SiegeSquad): number => Math.hypot(s.x - t.x, s.z - t.z)

export function inReach(t: Turret, s: SiegeSquad): boolean {
  const d = flatDist(t, s)
  return s.hp > 0 && d <= t.range && d >= TURRETS[t.kind].minRange
}

/** Whom a turret shoots at: an unshielded squad before any shielded one, then the closest. */
export function pickTarget(t: Turret, squads: readonly SiegeSquad[]): SiegeSquad | null {
  let best: SiegeSquad | null = null
  for (const s of squads) {
    if (!inReach(t, s)) continue
    if (!best) {
      best = s
      continue
    }
    const open = s.shield <= 0
    const bestOpen = best.shield <= 0
    if (open === bestOpen ? flatDist(t, s) < flatDist(t, best) : open) best = s
  }
  return best
}

/** Seconds until a shot at `speed` meets a squad that keeps walking as it does now. */
export function leadTime(t: Turret, s: SiegeSquad, speed: number): number {
  const x = s.x - t.x
  const z = s.z - t.z
  const direct = Math.hypot(x, z) / speed
  // |p + v t| = speed t
  const a = s.vx * s.vx + s.vz * s.vz - speed * speed
  const b = x * s.vx + z * s.vz
  const disc = b * b - a * (x * x + z * z)
  // A squad as fast as the shot may never be caught: then aim at where it is.
  if (a >= 0 || disc < 0) return direct
  return (-b - Math.sqrt(disc)) / a
}

function launch(f: TurretField, t: Turret, s: SiegeSquad): TurretShot {
  const spec = TURRETS[t.kind]
  const lead = Math.max(0.02, leadTime(t, s, spec.speed))
  const dx = s.x + s.vx * lead - t.x
  const dz = s.z + s.vz * lead - t.z
  t.yaw = Math.atan2(dx, dz)
  const shot: TurretShot = {
    id: f.nextShot++, turret: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z, vx: 0, vy: 0, vz: 0,
    left: lead, damage: t.damage, power: t.damage / spec.damage,
  }
  if (spec.path === 'lob') {
    shot.vx = dx / lead
    shot.vz = dz / lead
    shot.vy = (s.y - t.y) / lead + (TURRET_RULES.gravity * lead) / 2
  } else {
    const dy = s.y + TURRET_RULES.tall / 2 - t.y
    const k = spec.speed / Math.max(1e-6, Math.hypot(dx, dy, dz))
    shot.vx = dx * k
    shot.vy = dy * k
    shot.vz = dz * k
    // Range is measured over the ground, so a steep shot from a high wall flies further.
    const flat = Math.max(0.1, Math.hypot(shot.vx, shot.vz))
    shot.left = Math.min((t.range + TURRET_RULES.overshoot) / flat, 1)
  }
  f.shots.push(shot)
  return shot
}

/** One turret's tick. Time left over from one phase runs on into the next, so the rate holds at any frame rate. */
function stepTurret(
  f: TurretField, t: Turret, squads: readonly SiegeSquad[], dt: number, late: Map<TurretShot, number>, out: TurretEvent[],
): void {
  if (t.phase === 'destroyed') return
  const cycle = 1 / t.fireRate
  const windup = Math.min(TURRETS[t.kind].windup, cycle / 2)
  let left = dt
  while (left > 0) {
    if (t.phase === 'ready') {
      const s = pickTarget(t, squads)
      if (!s) return
      t.target = s.id
      t.phase = 'windup'
      t.timer = windup
    }
    if (t.phase === 'windup') {
      // Keep to the chosen squad while it can be hit; another takes its place without starting over.
      const kept = squads.find((s) => s.id === t.target)
      const s = kept && inReach(t, kept) ? kept : pickTarget(t, squads)
      if (!s) {
        t.phase = 'ready'
        t.timer = 0
        t.target = null
        return
      }
      t.target = s.id
      t.yaw = Math.atan2(s.x - t.x, s.z - t.z)
      if (t.timer > left) {
        t.timer -= left
        return
      }
      left -= t.timer
      const shot = launch(f, t, s)
      late.set(shot, left)
      out.push({ type: 'fired', turret: t.id, kind: t.kind, shot: shot.id, target: s.id })
      t.target = null
      t.phase = 'reload'
      t.timer = cycle - windup
    }
    if (t.timer > left) {
      t.timer -= left
      return
    }
    left -= t.timer
    t.timer = 0
    t.phase = 'ready'
  }
}

/** Takes damage off the shield first, and what the shield did not stop off health. */
function takeDamage(s: SiegeSquad, damage: number, crush: number): { hpLost: number; shieldLost: number } {
  const shieldLost = Math.min(Math.max(0, s.shield), damage * crush)
  const hpLost = Math.min(s.hp, damage - shieldLost / crush)
  s.shield -= shieldLost
  s.hp -= hpLost
  return { hpLost, shieldLost }
}

function statusOf(f: TurretField, id: string): SquadStatus {
  let st = f.status.get(id)
  if (!st) {
    st = { burnDps: 0, burnLeft: 0, slow: 0, chillLeft: 0, vx: 0, vz: 0, dx: 0, dz: 0 }
    f.status.set(id, st)
  }
  return st
}

function strike(f: TurretField, shot: TurretShot, s: SiegeSquad, share: number, out: TurretEvent[]): void {
  const spec = TURRETS[shot.kind]
  const shielded = s.shield > 0
  const { hpLost, shieldLost } = takeDamage(s, shot.damage * share, spec.shieldCrush)
  const shieldBroken = shielded && s.shield <= 0
  out.push({ type: 'hit', kind: shot.kind, squad: s.id, hpLost, shieldLost, shieldBroken })
  if (s.hp <= 0) {
    out.push({ type: 'squad-down', squad: s.id, by: shot.kind })
    return
  }
  if (!spec.burn && !spec.chill && !spec.knock) return
  const st = statusOf(f, s.id)
  if (spec.burn) {
    // A second fireball keeps the fire going; it does not double it.
    st.burnDps = Math.max(st.burnLeft > 0 ? st.burnDps : 0, spec.burn.dps * shot.power)
    st.burnLeft = spec.burn.time
  }
  if (spec.chill) {
    st.slow = spec.chill.slow
    st.chillLeft = spec.chill.time
  }
  if (spec.knock) {
    // Along the boulder's way, so a direct hit has a direction too. This speed dies away over `knock` metres.
    const flat = Math.hypot(shot.vx, shot.vz)
    if (flat > 1e-6) {
      const push = (spec.knock * share * (s.shield > 0 ? TURRET_RULES.braced : 1) * TURRET_RULES.shoveDrag) / flat
      st.vx += shot.vx * push
      st.vz += shot.vz * push
    }
  }
}

/** Share of a blast's damage at `d` metres from its middle; 0 outside. */
export function blastShare(d: number, radius: number): number {
  if (d > radius) return 0
  const { core, edge } = TURRET_RULES
  const u = Math.max(0, (d / radius - core) / (1 - core))
  return 1 - (1 - edge) * u
}

/** When, within `time`, a bolt enters a squad; null if it misses. The whole way is tested, so none is skipped over. */
function boltEnters(shot: TurretShot, s: SiegeSquad, time: number): number | null {
  const x = shot.x - s.x
  const z = shot.z - s.z
  const a = shot.vx * shot.vx + shot.vz * shot.vz
  const c = x * x + z * z - s.radius * s.radius
  let from = 0
  let to = time
  if (a > 1e-9) {
    const b = x * shot.vx + z * shot.vz
    const disc = b * b - a * c
    if (disc < 0) return null
    const root = Math.sqrt(disc)
    from = Math.max(0, (-b - root) / a)
    to = Math.min(time, (-b + root) / a)
  } else if (c > 0) return null
  // Now the stretch of it between the ground and the squad's heads.
  const top = s.y + TURRET_RULES.tall
  if (Math.abs(shot.vy) > 1e-9) {
    const t0 = (s.y - shot.y) / shot.vy
    const t1 = (top - shot.y) / shot.vy
    from = Math.max(from, Math.min(t0, t1))
    to = Math.min(to, Math.max(t0, t1))
  } else if (shot.y < s.y || shot.y > top) return null
  return from <= to ? from : null
}

function fly(shot: TurretShot, time: number, gravity: number): void {
  shot.x += shot.vx * time
  shot.z += shot.vz * time
  shot.y += shot.vy * time - (gravity * time * time) / 2
  shot.vy -= gravity * time
  shot.left -= time
}

/** Flies a shot for `dt`. False once it is spent. */
function stepShot(f: TurretField, shot: TurretShot, squads: readonly SiegeSquad[], dt: number, out: TurretEvent[]): boolean {
  const spec = TURRETS[shot.kind]
  const time = Math.min(dt, shot.left)
  if (spec.path === 'bolt') {
    let first: SiegeSquad | null = null
    let when = Infinity
    for (const s of squads) {
      if (s.hp <= 0) continue
      const t = boltEnters(shot, s, time)
      if (t !== null && t < when) {
        first = s
        when = t
      }
    }
    fly(shot, first ? when : time, 0)
    if (!first) return shot.left > 1e-9
    out.push({ type: 'impact', kind: shot.kind, shot: shot.id, x: shot.x, y: shot.y, z: shot.z, radius: 0 })
    strike(f, shot, first, 1, out)
    return false
  }
  fly(shot, time, TURRET_RULES.gravity)
  if (shot.left > 1e-9) return true
  out.push({ type: 'impact', kind: shot.kind, shot: shot.id, x: shot.x, y: shot.y, z: shot.z, radius: spec.splash })
  for (const s of squads) {
    if (s.hp <= 0) continue
    const d = Math.max(0, Math.hypot(s.x - shot.x, s.z - shot.z) - s.radius)
    const share = blastShare(d, spec.splash)
    if (share > 0) strike(f, shot, s, share, out)
  }
  return false
}

function stepStatus(f: TurretField, squads: readonly SiegeSquad[], dt: number, out: TurretEvent[]): void {
  if (!f.status.size) return
  const byId = new Map(squads.map((s) => [s.id, s]))
  for (const [id, st] of f.status) {
    const s = byId.get(id)
    if (s && s.hp > 0 && st.burnLeft > 0) {
      takeDamage(s, st.burnDps * Math.min(dt, st.burnLeft), 1)
      if (s.hp <= 0) out.push({ type: 'squad-down', squad: id, by: 'flame' })
    }
    if (!s || s.hp <= 0) {
      f.status.delete(id)
      continue
    }
    st.burnLeft = Math.max(0, st.burnLeft - dt)
    st.chillLeft = Math.max(0, st.chillLeft - dt)
    const keep = Math.exp(-TURRET_RULES.shoveDrag * dt)
    st.dx = (st.vx * (1 - keep)) / TURRET_RULES.shoveDrag
    st.dz = (st.vz * (1 - keep)) / TURRET_RULES.shoveDrag
    st.vx *= keep
    st.vz *= keep
  }
}

/** One tick: burns and shoves run on, turrets fire, shots fly and land. Changes the squads' `hp` and `shield`. */
export function stepTurrets(f: TurretField, squads: readonly SiegeSquad[], dt: number): TurretEvent[] {
  const out: TurretEvent[] = []
  if (!(dt > 0)) return out
  stepStatus(f, squads, dt, out)
  // A shot that leaves in the middle of the tick flies only for the rest of it.
  const late = new Map<TurretShot, number>()
  for (const t of f.turrets) stepTurret(f, t, squads, dt, late, out)
  f.shots = f.shots.filter((shot) => stepShot(f, shot, squads, late.get(shot) ?? dt, out))
  return out
}

export interface SquadMotion {
  /** Multiply the squad's walking speed by this. */
  speedK: number
  /** Metres to move it on top of its walking, for the last tick. */
  shoveX: number
  shoveZ: number
  burning: boolean
  chilled: boolean
}

/** What the turrets are doing to a squad's movement now. Read it once after each `stepTurrets`. */
export function squadMotion(f: TurretField, id: string): SquadMotion {
  const st = f.status.get(id)
  if (!st) return { speedK: 1, shoveX: 0, shoveZ: 0, burning: false, chilled: false }
  const chilled = st.chillLeft > 0
  return { speedK: chilled ? 1 - st.slow : 1, shoveX: st.dx, shoveZ: st.dz, burning: st.burnLeft > 0, chilled }
}

/** Hurts a turret. True when this blow destroys it: it never fires again, though its shots in the air still land. */
export function damageTurret(f: TurretField, id: string, amount: number): boolean {
  const t = f.turrets.find((x) => x.id === id)
  if (!t || t.phase === 'destroyed' || !(amount > 0)) return false
  t.hp = Math.max(0, t.hp - amount)
  if (t.hp > 0) return false
  t.phase = 'destroyed'
  t.timer = 0
  t.target = null
  return true
}

/** Turrets still standing. */
export const turretsLeft = (f: TurretField): number => f.turrets.filter((t) => t.phase !== 'destroyed').length
