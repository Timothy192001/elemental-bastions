// Stage 2 of a siege: the soldiers who came through the breach fight up the base's streets and take the Citadel.
// Pure (no DOM, no Three) and without chance. `stepInner` changes the state it is given and runs in whole ticks, so the
// same orders at the same time give the same fight at any frame rate. Metres round the base's middle, as in the layout.
import { affinity, affinityDamage } from '../../../game/affinity.ts'
import { clamp, toElement, type FactionId } from '../../core/index.ts'
import { inPolygon, zoneOf, type BaseLayout, type Point, type Polygon, type ZoneId } from '../../layout/index.ts'
import { GARRISON, INNER, INNER_ZONE_IDS, INNER_ZONE_NAMES, type InnerZoneId } from './config.ts'
import { isClear, isOpen, makeField, makeNav, nearestOpen, wayOn, type Field, type InnerNav } from './nav.ts'

export type InnerSide = 'attacker' | 'defender'

/** A squad as Stage 1 leaves it; `Squad` of EB 3.1 fits. */
export interface Survivors {
  id: string
  soldiers: number
  /** The squad's health together; full when left out. */
  health?: number
  /** Multipliers on a soldier's damage and health. */
  power?: number
  toughness?: number
  /** The army's when left out. */
  faction?: FactionId
}

export interface InnerSetup {
  layout: BaseLayout
  /** The attacking army's faction. The defenders' is the base's. */
  attacker: FactionId
  survivors: readonly Survivors[]
  /** Soldiers who stayed outside and can still be called in (at most `INNER.reserve.max`). */
  reserve?: number
  /** Where the wall fell; the gate when left out. */
  breach?: Readonly<Point>
  garrison?: Partial<Record<InnerZoneId, number>>
  /** The defenders' reserve. */
  relief?: number
  /** Multipliers on the defenders' health and damage, guards and turrets alike. */
  strength?: number
  /** False: the turrets only stand here, and other rules (EB 3.4) fire them. */
  turretFire?: boolean
}

/** Where a squad is sent. 'auto' takes the Plaza, then the Citadel. */
export type InnerOrder = 'auto' | 'core' | InnerZoneId

export type UnitDoing = 'march' | 'fight' | 'hold'

/**
 * One squad, attackers or guards. `hp` is the truth and `soldiers` follows from it, so rules outside (the turrets of
 * EB 3.4, whose `SiegeSquad` this fits) may take from `hp` directly.
 */
export interface InnerUnit {
  id: string
  side: InnerSide
  faction: FactionId
  x: number
  y: number
  z: number
  vx: number
  vz: number
  yaw: number
  radius: number
  hp: number
  shield: number
  soldiers: number
  /** How many it came in with. */
  entered: number
  /** One soldier's health, and damage a second. */
  each: number
  damage: number
  speed: number
  order: InnerOrder
  /** Where a guard belongs. */
  post: InnerZoneId | null
  doing: UnitDoing
  /** What it is striking now: a unit's or turret's id, or 'core'. */
  target: string | null
  /** Damage waiting for the end of the tick. */
  due: number
}

export interface InnerTurret {
  id: string
  x: number
  y: number
  z: number
  hp: number
  maxHp: number
  /** Seconds until it can fire. */
  wait: number
}

export interface InnerZone {
  id: InnerZoneId
  name: string
  area: Polygon
  /** Where squads gather in it. */
  x: number
  z: number
  /** 0-1. */
  progress: number
  taken: boolean
  contested: boolean
  /** The Citadel opens once the Plaza is taken. */
  open: boolean
}

/** A hero of either side: counts in the places they stand in. Their blows come in through `strike`. */
export interface InnerHero {
  side: InnerSide
  x: number
  z: number
  alive: boolean
}

export type InnerEndReason = 'citadel-captured' | 'core-destroyed' | 'troops-lost' | 'time-up' | 'retreat'

export interface InnerResult {
  winner: InnerSide
  reason: InnerEndReason
  time: number
  /** Soldiers who came through the breach, those called in later, and who of them all still stand. */
  carried: number
  called: number
  survivors: number
  reserveLeft: number
  squads: { id: string; entered: number; survivors: number }[]
  guardsFelled: number
  turretsDestroyed: number
  zonesTaken: InnerZoneId[]
  captured: number
}

/** What happened, for pictures and sound. */
export type InnerEvent =
  | { type: 'soldiers-fell'; unit: string; side: InnerSide; count: number; x: number; z: number }
  | { type: 'turret-fired'; turret: string; target: string }
  | { type: 'turret-down'; turret: string }
  | { type: 'reserve'; unit: string; soldiers: number }
  | { type: 'relief'; unit: string; soldiers: number }
  | { type: 'zone-taken'; zone: InnerZoneId }
  | { type: 'citadel-open' }
  | { type: 'end'; result: InnerResult }

export interface InnerState {
  attacker: FactionId
  defender: FactionId
  strength: number
  turretFire: boolean
  time: number
  carry: number
  units: InnerUnit[]
  turrets: InnerTurret[]
  zones: InnerZone[]
  core: { x: number; z: number; hp: number; maxHp: number }
  entry: Point
  carried: number
  reserve: number
  reserveWait: number
  called: number
  relief: number
  reliefWait: number
  waves: number
  events: InnerEvent[]
  result: InnerResult | null
  nav: InnerNav
  fields: Record<InnerZoneId | 'core', Field>
}

const NOTHING = 1e-6
/** Events nobody fetches are not kept for ever. */
const MOST_EVENTS = 256

const amount = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0)
const whole = (n: number): number => Math.floor(amount(n))
const radiusOf = (soldiers: number): number => 0.5 + 0.3 * Math.sqrt(soldiers)

const LAYOUT_ZONE: Readonly<Record<InnerZoneId, ZoneId>> = {
  'gate-court': 'war-gate',
  plaza: 'spawn-plaza',
  barracks: 'training-ground',
  forge: 'workshop',
  citadel: 'citadel',
}

/** Turret stands: two over the Plaza, two before the Citadel, clear of the streets. */
const STANDS: readonly { id: string; x: number; z: number }[] = [
  { id: 'plaza-left', x: -6, z: -3 },
  { id: 'plaza-right', x: 6, z: -3 },
  { id: 'citadel-left', x: -8, z: -23 },
  { id: 'citadel-right', x: 8, z: -23 },
]
const STAND_HALF = 0.8

/** Where squads gather in a place: before the keep in the Citadel, at the street's end in the side places. */
function gatherAt(layout: BaseLayout, id: InnerZoneId): Point {
  const zone = zoneOf(layout, LAYOUT_ZONE[id])
  if (id === 'citadel') return { x: 0, z: zone.bounds.maxZ - 3.5 }
  if (id === 'gate-court') return { x: 0, z: zone.bounds.minZ + 4 }
  const street = layout.paths.find((p) => p.to === zone.id)
  return street ? { x: street.end.x + Math.sign(street.end.x) * 1.5, z: street.end.z } : zone.centre
}

function say(s: InnerState, e: InnerEvent): void {
  if (s.events.length >= MOST_EVENTS) s.events.shift()
  s.events.push(e)
}

function addUnit(
  s: InnerState, id: string, side: InnerSide, at: Readonly<Point>, soldiers: number,
  o: { faction: FactionId; power?: number; toughness?: number; health?: number; post?: InnerZoneId },
): InnerUnit {
  const base = side === 'attacker' ? INNER.soldier : INNER.guard
  const each = base.health * (amount(o.toughness ?? 1) || 1)
  const full = soldiers * each
  // side by side, not all on one spot
  const n = s.units.reduce((k, u) => k + (u.side === side && Math.hypot(u.x - at.x, u.z - at.z) < 4 ? 1 : 0), 0)
  const spot = nearestOpen(s.nav, at.x + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.6, at.z)
  const u: InnerUnit = {
    id, side, faction: o.faction, x: spot.x, y: 0, z: spot.z, vx: 0, vz: 0, yaw: side === 'attacker' ? Math.PI : 0,
    radius: radiusOf(soldiers), hp: Math.min(full, amount(o.health ?? full)), shield: 0, soldiers, entered: soldiers, each,
    damage: base.damage * amount(o.power ?? 1), speed: base.speed, order: 'auto', post: o.post ?? null,
    doing: 'hold', target: null, due: 0,
  }
  s.units.push(u)
  return u
}

/** The fight inside as it begins: only soldiers who lived through Stage 1 come in, with the wounds they have. */
export function createInner(setup: InnerSetup): InnerState {
  const { layout } = setup
  const strength = amount(setup.strength ?? 1) || 1
  const nav = makeNav(layout, STANDS.map(({ x, z }) => [
    { x: x - STAND_HALF, z: z - STAND_HALF }, { x: x + STAND_HALF, z: z - STAND_HALF },
    { x: x + STAND_HALF, z: z + STAND_HALF }, { x: x - STAND_HALF, z: z + STAND_HALF },
  ]))
  const zones = INNER_ZONE_IDS.map((id): InnerZone => {
    const at = nearestOpen(nav, gatherAt(layout, id).x, gatherAt(layout, id).z)
    return {
      id, name: INNER_ZONE_NAMES[id], area: zoneOf(layout, LAYOUT_ZONE[id]).area, x: at.x, z: at.z,
      progress: 0, taken: false, contested: false, open: id !== 'citadel',
    }
  })
  const keep = layout.solids.find((k) => k.id === 'keep')
  const front = keep ? Math.max(...keep.area.map((p) => p.z)) : zoneOf(layout, 'citadel').centre.z
  const field = (id: InnerZoneId): Field => {
    const z = zones[INNER_ZONE_IDS.indexOf(id)]
    return makeField(nav, z.x, z.z)
  }
  // a few steps in from the breach, toward the middle along whichever wall it is in
  const { inner } = layout.walls
  const hole = setup.breach ?? { x: 0, z: inner.maxZ }
  const entry = nearestOpen(
    nav,
    clamp(hole.x, inner.minX + INNER.entry, inner.maxX - INNER.entry),
    clamp(hole.z, inner.minZ + INNER.entry, inner.maxZ - INNER.entry),
  )
  const hp = INNER.turret.health * strength
  const s: InnerState = {
    attacker: setup.attacker, defender: layout.faction, strength, turretFire: setup.turretFire ?? true,
    time: 0, carry: 0, units: [],
    turrets: STANDS.map(({ id, x, z }, i) => ({
      id, x, y: INNER.turret.y, z, hp, maxHp: hp, wait: (INNER.turret.period * i) / STANDS.length,
    })),
    zones,
    core: { x: 0, z: front, hp: INNER.core.health * strength, maxHp: INNER.core.health * strength },
    entry, carried: 0,
    reserve: Math.min(INNER.reserve.max, whole(setup.reserve ?? 0)), reserveWait: INNER.reserve.first, called: 0,
    relief: whole(setup.relief ?? INNER.relief.soldiers), reliefWait: INNER.relief.every, waves: 0,
    events: [], result: null, nav,
    fields: {
      'gate-court': field('gate-court'), plaza: field('plaza'), barracks: field('barracks'), forge: field('forge'),
      citadel: field('citadel'), core: makeField(nav, 0, front + 1),
    },
  }
  const ids = new Set<string>()
  for (const q of setup.survivors) {
    if (ids.has(q.id)) throw new Error('inner siege: two squads share an id')
    ids.add(q.id)
    // (a health of nothing is a squad that is gone, whatever its count says)
    const soldiers = whole(q.soldiers)
    if (soldiers === 0 || (q.health !== undefined && amount(q.health) <= NOTHING)) continue
    const u = addUnit(s, q.id, 'attacker', entry, soldiers, { ...q, faction: q.faction ?? setup.attacker })
    u.soldiers = u.entered = standing(u)
    s.carried += u.soldiers
  }
  for (const z of zones) {
    const guards = whole(setup.garrison?.[z.id] ?? GARRISON[z.id])
    if (guards > 0) {
      addUnit(s, `guard-${z.id}`, 'defender', z, guards, { faction: s.defender, power: strength, toughness: strength, post: z.id })
    }
  }
  judge(s)
  return s
}

const standing = (u: InnerUnit): number => (u.hp > NOTHING ? Math.min(u.soldiers, Math.ceil((u.hp - NOTHING) / u.each)) : 0)

/** Brings a unit's count in line with its health. */
function recount(s: InnerState, u: InnerUnit): void {
  const left = standing(u)
  if (left === u.soldiers) return
  say(s, { type: 'soldiers-fell', unit: u.id, side: u.side, count: u.soldiers - left, x: u.x, z: u.z })
  u.soldiers = left
  u.radius = radiusOf(left)
  if (left > 0) return
  u.hp = u.vx = u.vz = 0
  u.target = null
  u.doing = 'hold'
}

/** Soldiers of a side on their feet inside. */
export function troopsInside(s: InnerState, side: InnerSide): number {
  let n = 0
  for (const u of s.units) if (u.side === side) n += u.soldiers
  return n
}

export function zoneState(s: InnerState, id: InnerZoneId): InnerZone {
  return s.zones[INNER_ZONE_IDS.indexOf(id)]
}

const edge = (by: FactionId, on: FactionId): number => affinityDamage(affinity(toElement(by), toElement(on)))

// ---- orders and blows from outside ----

/** Sends a squad somewhere. False if there is no such squad any more. */
export function orderUnit(s: InnerState, id: string, order: InnerOrder): boolean {
  const u = s.units.find((x) => x.id === id && x.side === 'attacker' && x.soldiers > 0)
  if (!u || s.result) return false
  u.order = order
  return true
}

export function canCallReserve(s: InnerState): boolean {
  return !s.result && s.reserve > 0 && s.reserveWait <= 0 && troopsInside(s, 'attacker') < INNER.reserve.field
}

/** Calls the next wave of the reserve in through the breach. They come by themselves once soldiers have fallen. */
export function callReserve(s: InnerState): boolean {
  if (!canCallReserve(s)) return false
  const n = Math.min(s.reserve, INNER.reserve.wave, INNER.reserve.field - troopsInside(s, 'attacker'))
  const u = addUnit(s, `reserve-${++s.waves}`, 'attacker', s.entry, n, { faction: s.attacker })
  s.reserve -= n
  s.called += n
  s.reserveWait = INNER.reserve.every
  say(s, { type: 'reserve', unit: u.id, soldiers: n })
  return true
}

export type InnerTarget = { kind: 'unit'; id: string } | { kind: 'turret'; id: string } | { kind: 'core' }

/** A hero's blow, or anything else from outside these rules. Returns the damage really done. */
export function strike(s: InnerState, target: InnerTarget, damage: number, by?: FactionId): number {
  const blow = amount(damage)
  if (s.result || blow === 0) return 0
  let done = 0
  if (target.kind === 'unit') {
    const u = s.units.find((x) => x.id === target.id)
    if (!u || u.soldiers === 0) return 0
    done = Math.min(u.hp, blow * (by ? edge(by, u.faction) : 1))
    u.hp -= done
    recount(s, u)
  } else if (target.kind === 'turret') {
    const t = s.turrets.find((x) => x.id === target.id)
    if (t) done = hurtTurret(s, t, blow * (by ? edge(by, s.defender) : 1))
  } else done = hurtCore(s, blow * (by ? edge(by, s.defender) : 1))
  judge(s)
  return done
}

export function retreat(s: InnerState): void {
  if (!s.result) finish(s, 'retreat')
}

/** Hands over what happened since the last time, in order. */
export function takeEvents(s: InnerState, each: (e: InnerEvent) => void): void {
  for (const e of s.events) each(e)
  s.events.length = 0
}

function hurtTurret(s: InnerState, t: InnerTurret, damage: number): number {
  if (t.hp <= 0) return 0
  const done = Math.min(t.hp, damage)
  t.hp -= done
  if (t.hp > NOTHING) return done
  t.hp = 0
  say(s, { type: 'turret-down', turret: t.id })
  return done
}

/** The core cannot be hurt before the Citadel is open. */
function hurtCore(s: InnerState, damage: number): number {
  if (!zoneState(s, 'citadel').open) return 0
  const done = Math.min(s.core.hp, damage)
  s.core.hp -= done
  if (s.core.hp <= NOTHING) s.core.hp = 0
  return done
}

// ---- a tick ----

function finish(s: InnerState, reason: InnerEndReason): void {
  const mine = s.units.filter((u) => u.side === 'attacker')
  const result: InnerResult = {
    winner: reason === 'citadel-captured' || reason === 'core-destroyed' ? 'attacker' : 'defender',
    reason,
    time: s.time,
    carried: s.carried,
    called: s.called,
    survivors: troopsInside(s, 'attacker'),
    reserveLeft: s.reserve,
    squads: mine.map((u) => ({ id: u.id, entered: u.entered, survivors: u.soldiers })),
    guardsFelled: s.units.reduce((n, u) => n + (u.side === 'defender' ? u.entered - u.soldiers : 0), 0),
    turretsDestroyed: s.turrets.filter((t) => t.hp <= 0).length,
    zonesTaken: s.zones.filter((z) => z.taken).map((z) => z.id),
    captured: zoneState(s, 'citadel').progress,
  }
  s.result = result
  say(s, { type: 'end', result })
}

/** An army that is gone has lost either way; after that the goal counts before the clock. As in Stage 1. */
function judge(s: InnerState): void {
  if (s.result) return
  if (s.reserve === 0 && troopsInside(s, 'attacker') === 0) finish(s, 'troops-lost')
  else if (zoneState(s, 'citadel').taken) finish(s, 'citadel-captured')
  else if (s.core.hp <= 0) finish(s, 'core-destroyed')
  else if (s.time >= INNER.limit) finish(s, 'time-up')
}

/** Where a unit is going now. */
function goalOf(s: InnerState, u: InnerUnit): InnerZoneId | 'core' {
  if (u.post) return zoneState(s, u.post).taken ? 'citadel' : u.post
  if (u.order !== 'auto') return u.order
  return zoneState(s, 'plaza').taken ? 'citadel' : 'plaza'
}

/** The nearest foe a unit would turn on. */
function foeOf(s: InnerState, u: InnerUnit): InnerUnit | null {
  const home = u.post ? zoneState(s, goalOf(s, u) as InnerZoneId) : null
  let best: InnerUnit | null = null
  let bestD: number = home ? INNER.fight.guardNotice : INNER.fight.notice
  for (const f of s.units) {
    if (f.side === u.side || f.soldiers === 0) continue
    const d = Math.hypot(f.x - u.x, f.z - u.z)
    if (d >= bestD || (home && Math.hypot(f.x - home.x, f.z - home.z) > INNER.fight.leash)) continue
    if (!isClear(s.nav, u.x, u.z, f.x, f.z)) continue
    best = f
    bestD = d
  }
  return best
}

const way: Point = { x: 0, z: 0 }

/** Moves a unit, sliding along what is in the way. */
function shift(s: InnerState, u: InnerUnit, dx: number, dz: number): void {
  if (isOpen(s.nav, u.x + dx, u.z + dz)) {
    u.x += dx
    u.z += dz
  } else if (isOpen(s.nav, u.x + dx, u.z)) u.x += dx
  else if (isOpen(s.nav, u.x, u.z + dz)) u.z += dz
}

function walk(s: InnerState, u: InnerUnit, tx: number, tz: number, stop: number): void {
  const dx = tx - u.x
  const dz = tz - u.z
  const d = Math.hypot(dx, dz)
  if (d < 1e-6) return
  u.yaw = Math.atan2(dx, dz)
  const go = Math.min(u.speed * INNER.tick, d - stop)
  if (go > 0) shift(s, u, (dx / d) * go, (dz / d) * go)
}

function act(s: InnerState, u: InnerUnit): void {
  const F = INNER.fight
  const blow = u.damage * u.soldiers * INNER.tick
  u.target = null
  const foe = foeOf(s, u)
  if (foe) {
    const reach = u.radius + foe.radius + F.reach
    u.doing = 'fight'
    walk(s, u, foe.x, foe.z, reach * 0.9)
    if (Math.hypot(foe.x - u.x, foe.z - u.z) <= reach) {
      u.target = foe.id
      foe.due += blow * edge(u.faction, foe.faction)
    }
    return
  }
  const goal = goalOf(s, u)
  if (u.side === 'attacker') {
    for (const t of s.turrets) {
      if (t.hp <= 0 || Math.hypot(t.x - u.x, t.z - u.z) > F.turret) continue
      u.doing = 'fight'
      u.target = t.id
      u.yaw = Math.atan2(t.x - u.x, t.z - u.z)
      hurtTurret(s, t, blow * edge(u.faction, s.defender))
      return
    }
    if (goal === 'core' && Math.hypot(s.core.x - u.x, s.core.z - u.z) <= F.core && zoneState(s, 'citadel').open) {
      u.doing = 'fight'
      u.target = 'core'
      u.yaw = Math.atan2(s.core.x - u.x, s.core.z - u.z)
      hurtCore(s, blow * edge(u.faction, s.defender))
      return
    }
  }
  const at = goal === 'core' ? s.core : zoneState(s, goal)
  // squads that share a goal stand round it
  let sharing = 0
  for (const o of s.units) if (o !== u && o.side === u.side && o.soldiers > 0 && goalOf(s, o) === goal) sharing++
  const near = Math.hypot(at.x - u.x, at.z - u.z) < 1.5 + sharing * 0.8
  if ((near && (goal === 'core' || inPolygon(zoneState(s, goal).area, u.x, u.z))) || !wayOn(s.nav, s.fields[goal], u.x, u.z, way)) {
    u.doing = 'hold'
    return
  }
  u.doing = 'march'
  walk(s, u, way.x, way.z, 0)
}

/** Squads of one side do not stand in each other. */
function spread(s: InnerState): void {
  for (let i = 0; i < s.units.length; i++) {
    const a = s.units[i]
    if (a.soldiers === 0) continue
    for (let j = i + 1; j < s.units.length; j++) {
      const b = s.units[j]
      if (b.side !== a.side || b.soldiers === 0) continue
      const dx = b.x - a.x
      const dz = b.z - a.z
      const d = Math.hypot(dx, dz)
      const over = (a.radius + b.radius) * 0.9 - d
      if (over <= 0.05) continue
      const push = Math.min(over / 2, 1.2 * INNER.tick)
      const nx = d > 1e-6 ? dx / d : 1
      const nz = d > 1e-6 ? dz / d : 0
      shift(s, a, -nx * push, -nz * push)
      shift(s, b, nx * push, nz * push)
    }
  }
}

function fireTurrets(s: InnerState): void {
  const T = INNER.turret
  const slow = zoneState(s, 'forge').taken ? INNER.unmanned : 1
  for (const t of s.turrets) {
    if (t.hp <= 0) continue
    t.wait = Math.max(0, t.wait - INNER.tick)
    if (t.wait > 0) continue
    let best: InnerUnit | null = null
    let bestD: number = T.range
    for (const u of s.units) {
      if (u.side !== 'attacker' || u.soldiers === 0) continue
      const d = Math.hypot(u.x - t.x, u.z - t.z)
      if (d > bestD) continue
      best = u
      bestD = d
    }
    if (!best) continue
    t.wait = T.period * slow
    best.due += T.damage * s.strength * edge(s.defender, best.faction)
    say(s, { type: 'turret-fired', turret: t.id, target: best.id })
  }
}

function presence(s: InnerState, z: InnerZone, side: InnerSide, heroes: readonly InnerHero[]): number {
  let n = 0
  for (const u of s.units) if (u.side === side && u.soldiers > 0 && inPolygon(z.area, u.x, u.z)) n += u.soldiers
  for (const h of heroes) if (h.side === side && h.alive && inPolygon(z.area, h.x, h.z)) n += INNER.capture.hero
  return n
}

function capture(s: InnerState, heroes: readonly InnerHero[]): void {
  const C = INNER.capture
  for (const z of s.zones) {
    z.contested = false
    if (z.taken || !z.open) continue
    const crew = presence(s, z, 'attacker', heroes)
    const held = presence(s, z, 'defender', heroes) > 0
    if (crew > 0 && held) {
      z.contested = true
      continue
    }
    const rate = crew > 0 ? Math.min(1, crew / C.crew) / (z.id === 'citadel' ? C.citadel : C.zone) : -1 / C.drain
    z.progress = clamp(z.progress + rate * INNER.tick, 0, 1)
    if (z.progress < 1 - NOTHING) continue
    z.progress = 1
    z.taken = true
    say(s, { type: 'zone-taken', zone: z.id })
    if (z.id === 'plaza') {
      zoneState(s, 'citadel').open = true
      say(s, { type: 'citadel-open' })
    }
  }
}

function reinforce(s: InnerState): void {
  s.reserveWait = Math.max(0, s.reserveWait - INNER.tick)
  if (troopsInside(s, 'attacker') < s.carried) callReserve(s)
  if (s.relief === 0 || zoneState(s, 'barracks').taken) return
  s.reliefWait -= INNER.tick
  if (s.reliefWait > 0) return
  s.reliefWait = INNER.relief.every
  const n = Math.min(s.relief, INNER.relief.wave)
  s.relief -= n
  const post: InnerZoneId = zoneState(s, 'plaza').taken ? 'citadel' : 'plaza'
  const u = addUnit(s, `relief-${++s.waves}`, 'defender', zoneState(s, 'barracks'), n, {
    faction: s.defender, power: s.strength, toughness: s.strength, post,
  })
  say(s, { type: 'relief', unit: u.id, soldiers: n })
}

function tick(s: InnerState, heroes: readonly InnerHero[]): void {
  s.time += INNER.tick
  for (const u of s.units) if (u.soldiers > 0) recount(s, u)
  reinforce(s)
  for (const u of s.units) {
    if (u.soldiers === 0) continue
    // (kept here for a moment: where it was)
    u.vx = u.x
    u.vz = u.z
    act(s, u)
  }
  spread(s)
  if (s.turretFire) fireTurrets(s)
  // both sides strike at once, each with those who stood as the tick began
  for (const u of s.units) {
    if (u.soldiers === 0) continue
    u.vx = (u.x - u.vx) / INNER.tick
    u.vz = (u.z - u.vz) / INNER.tick
    u.hp -= u.due
    u.due = 0
    recount(s, u)
  }
  capture(s, heroes)
  judge(s)
}

const NOBODY: readonly InnerHero[] = []

/** Lets `dt` seconds pass. Does nothing once there is a result. */
export function stepInner(s: InnerState, dt: number, heroes: readonly InnerHero[] = NOBODY): void {
  if (s.result) return
  s.carry += amount(dt)
  while (s.carry >= INNER.tick - NOTHING && !s.result) {
    s.carry -= INNER.tick
    tick(s, heroes)
  }
  if (s.result) s.carry = 0
}

/** The line to show the attacker. */
export function objectiveLine(s: InnerState): string {
  if (s.result) return s.result.winner === 'attacker' ? 'The Citadel has fallen' : 'The Citadel holds'
  const z = zoneState(s, zoneState(s, 'plaza').taken ? 'citadel' : 'plaza')
  if (z.contested) return `Clear the ${z.name} of guards`
  return z.id === 'plaza' ? `Take the ${z.name} to open the Citadel` : 'Hold the Inner Citadel or destroy its core'
}

export const timeLeft = (s: InnerState): number => Math.max(0, INNER.limit - s.time)
