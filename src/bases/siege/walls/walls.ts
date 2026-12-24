// A base's outer walls and its war gate under siege: health part by part, what each element does to them, and the
// breaches that let the attackers in. Pure: no DOM, no Three.
// Metres round the base's middle; the War Gate faces +z, "left" is -x.
import { clamp, type FactionId } from '../../core/index.ts'

export type WallKind = 'wall' | 'gate'

/** What a part looks like now. One at a time: `breached`, then fire or frost, then the damage. */
export type WallState = 'intact' | 'cracked' | 'burning' | 'frozen' | 'breached'

/** An attack's element; null for plain weapons. */
export type SiegeElement = FactionId | null

/** 1 = outside the walls, 2 = the way in is open. */
export type SiegeStage = 1 | 2

export const WALLS = {
  /** The clear ground inside, the wall's thickness and half the gate's width: the starter base's own measures. */
  halfWidth: 37,
  halfDepth: 40,
  thickness: 3,
  gateHalf: 5,
  /** Parts along each stretch of wall. */
  parts: { back: 6, side: 6, front: 3 },
  /** Health of one wall part when no walls level is given, and the gate's as a multiple of a wall part's. */
  hp: 2000,
  gateHp: 1.5,
  /** At this share of its health or below, a part shows cracks. */
  crackedAt: 0.6,
  /** A fallen wall part leaves a gap this share of its length, never wider than `gapMax`; a fallen gate opens whole. */
  gap: 0.6,
  gapMax: 7,
} as const

export const SIEGE_DAMAGE = {
  /** The attacker's element against the defenders' faction. These four average 1. */
  weak: 1.35,
  even: 1.1,
  strong: 0.85,
  own: 0.7,
  /** Flame on the gate's timber, Stone on the walls' masonry. */
  flameOnGate: 1.4,
  stoneOnWall: 1.3,
  /** Plain weapons and Stone on frozen parts. */
  brittle: 1.25,
} as const

export const SIEGE_STATUS = {
  /** A hit must take this share of a part's full health to set it alight or freeze it. */
  minHit: 0.005,
  burnTime: 5,
  /** Share of full health burnt away each second, before the element and breach resistance. */
  burn: { wall: 0.006, gate: 0.015 },
  freezeTime: 6,
} as const

/** The element each faction's walls stand up to worst (the same circle as the game's element advantage). */
export const WEAK_TO: Readonly<Record<FactionId, FactionId>> = {
  flame: 'tide',
  gale: 'flame',
  stone: 'gale',
  tide: 'stone',
}

/** A box on the ground. */
export interface WallBox {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface WallPart {
  readonly id: string
  readonly kind: WallKind
  readonly box: Readonly<WallBox>
  /** Which way is out of the base. */
  readonly outX: number
  readonly outZ: number
  readonly maxHp: number
  hp: number
  /** Seconds of fire and frost left; never both. */
  burnLeft: number
  frozenLeft: number
  state: WallState
}

/** A way through the wall. */
export interface BreachOpening {
  id: string
  kind: WallKind
  /** Its middle, its clear width, and which way is out. */
  x: number
  z: number
  width: number
  outX: number
  outZ: number
  area: WallBox
}

export type WallEvent =
  | { type: 'state'; id: string; from: WallState; to: WallState }
  | { type: 'breach'; id: string; opening: BreachOpening }
  /** The first breach: Stage 2 begins. Comes once a siege. */
  | { type: 'stage2'; id: string }

export interface SiegeWalls {
  readonly faction: FactionId
  readonly breachResistance: number
  readonly parts: WallPart[]
  /** The ways in, in the order they fell. */
  readonly openings: BreachOpening[]
  /** Everything that still stands in the way: whole parts, the stubs beside a gap, the corners. */
  solids: readonly WallBox[]
  stage: SiegeStage
}

export interface WallOptions {
  /** One wall part's health, and the share of damage the walls shrug off (0-1): both from the Outer Walls level. */
  hp?: number
  breachResistance?: number
}

export interface WallHit {
  /** Damage really taken. */
  dealt: number
  events: WallEvent[]
}

const amount = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0)

function corners(): WallBox[] {
  const { halfWidth: w, halfDepth: d, thickness: t } = WALLS
  const out: WallBox[] = []
  for (const x of [-w - t, w]) for (const z of [-d - t, d]) out.push({ minX: x, maxX: x + t, minZ: z, maxZ: z + t })
  return out
}

export function makeSiegeWalls(faction: FactionId, options: WallOptions = {}): SiegeWalls {
  const { halfWidth: w, halfDepth: d, thickness: t, gateHalf: g, parts: n } = WALLS
  const given = amount(options.hp ?? WALLS.hp)
  const hp = given > 0 ? given : WALLS.hp
  const parts: WallPart[] = []
  const add = (id: string, kind: WallKind, box: WallBox, outX: number, outZ: number): void => {
    const maxHp = kind === 'gate' ? hp * WALLS.gateHp : hp
    parts.push({ id, kind, box, outX, outZ, maxHp, hp: maxHp, burnLeft: 0, frozenLeft: 0, state: 'intact' })
  }
  /** `count` equal parts from `a` to `b`, numbered from `a`. */
  const run = (id: string, count: number, a: number, b: number, at: number, outX: number, outZ: number): void => {
    const edge = (i: number): number => a + ((b - a) * i) / count
    for (let i = 0; i < count; i++) {
      const box = outZ
        ? { minX: edge(i), maxX: edge(i + 1), minZ: at, maxZ: at + t }
        : { minX: at, maxX: at + t, minZ: edge(i), maxZ: edge(i + 1) }
      add(`${id}-${i + 1}`, 'wall', box, outX, outZ)
    }
  }
  add('war-gate', 'gate', { minX: -g, maxX: g, minZ: d, maxZ: d + t }, 0, 1)
  run('front-left', n.front, -w, -g, d, 0, 1)
  run('front-right', n.front, g, w, d, 0, 1)
  run('left', n.side, -d, d, -w - t, -1, 0)
  run('right', n.side, -d, d, w, 1, 0)
  run('back', n.back, -w, w, -d - t, 0, -1)
  const breachResistance = clamp(amount(options.breachResistance ?? 0), 0, 1)
  const walls: SiegeWalls = { faction, breachResistance, parts, openings: [], solids: [], stage: 1 }
  walls.solids = solidsOf(walls)
  return walls
}

export const wallPart = (walls: SiegeWalls, id: string): WallPart | undefined => walls.parts.find((p) => p.id === id)

/** What an attack's damage is multiplied by on this part, before breach resistance. */
export function siegeMultiplier(walls: SiegeWalls, part: WallPart, element: SiegeElement): number {
  const brittle = part.frozenLeft > 0 && (element === null || element === 'stone') ? SIEGE_DAMAGE.brittle : 1
  if (element === null) return brittle
  const own = walls.faction
  const m =
    element === own
      ? SIEGE_DAMAGE.own
      : element === WEAK_TO[own]
        ? SIEGE_DAMAGE.weak
        : own === WEAK_TO[element]
          ? SIEGE_DAMAGE.strong
          : SIEGE_DAMAGE.even
  const material =
    part.kind === 'gate' && element === 'flame'
      ? SIEGE_DAMAGE.flameOnGate
      : part.kind === 'wall' && element === 'stone'
        ? SIEGE_DAMAGE.stoneOnWall
        : 1
  return m * material * brittle
}

function openingOf(p: WallPart): BreachOpening {
  const { minX, maxX, minZ, maxZ } = p.box
  const alongX = p.outZ !== 0
  const length = alongX ? maxX - minX : maxZ - minZ
  const width = p.kind === 'gate' ? length : Math.min(WALLS.gapMax, length * WALLS.gap)
  const x = (minX + maxX) / 2
  const z = (minZ + maxZ) / 2
  const area = alongX
    ? { minX: x - width / 2, maxX: x + width / 2, minZ, maxZ }
    : { minX, maxX, minZ: z - width / 2, maxZ: z + width / 2 }
  return { id: p.id, kind: p.kind, x, z, width, outX: p.outX, outZ: p.outZ, area }
}

function solidsOf(walls: SiegeWalls): WallBox[] {
  const out = corners()
  for (const p of walls.parts) {
    const gap = walls.openings.find((o) => o.id === p.id)?.area
    if (!gap) out.push({ ...p.box })
    else if (p.kind === 'wall') {
      if (p.outZ) out.push({ ...p.box, maxX: gap.minX }, { ...p.box, minX: gap.maxX })
      else out.push({ ...p.box, maxZ: gap.minZ }, { ...p.box, minZ: gap.maxZ })
    }
  }
  return out
}

function stateOf(p: WallPart): WallState {
  if (p.hp <= 0) return 'breached'
  if (p.burnLeft > 0) return 'burning'
  if (p.frozenLeft > 0) return 'frozen'
  return p.hp <= p.maxHp * WALLS.crackedAt ? 'cracked' : 'intact'
}

/** Brings a part's look up to date after a change, and opens the wall where it fell. */
function settle(walls: SiegeWalls, p: WallPart, events: WallEvent[]): void {
  const from = p.state
  const to = stateOf(p)
  if (from === to) return
  p.state = to
  events.push({ type: 'state', id: p.id, from, to })
  if (to !== 'breached') return
  p.hp = p.burnLeft = p.frozenLeft = 0
  const opening = openingOf(p)
  walls.openings.push(opening)
  walls.solids = solidsOf(walls)
  events.push({ type: 'breach', id: p.id, opening })
  if (walls.stage === 1) {
    walls.stage = 2
    events.push({ type: 'stage2', id: p.id })
  }
}

/** One blow on one part. Nothing happens to a part that has fallen or does not exist. */
export function hitWall(walls: SiegeWalls, id: string, damage: number, element: SiegeElement = null): WallHit {
  const p = wallPart(walls, id)
  const events: WallEvent[] = []
  if (!p || p.hp <= 0) return { dealt: 0, events }
  const dealt = Math.min(p.hp, amount(damage) * siegeMultiplier(walls, p, element) * (1 - walls.breachResistance))
  p.hp -= dealt
  if (p.hp > 0 && dealt >= p.maxHp * SIEGE_STATUS.minHit) {
    if (element === 'flame') {
      // Fire thaws a frozen part first; only the next one sets it alight. Flame's own walls do not burn.
      if (p.frozenLeft > 0) p.frozenLeft = 0
      else if (walls.faction !== 'flame') p.burnLeft = SIEGE_STATUS.burnTime
    } else if (element === 'tide') {
      // Water puts a fire out first; only the next one freezes. Tide's own walls do not freeze.
      if (p.burnLeft > 0) p.burnLeft = 0
      else if (walls.faction !== 'tide') p.frozenLeft = SIEGE_STATUS.freezeTime
    } else if (element === 'gale' && p.burnLeft > 0) {
      // Wind keeps a fire going.
      p.burnLeft = SIEGE_STATUS.burnTime
    }
  }
  settle(walls, p, events)
  return { dealt, events }
}

/** Fires burn on and frost melts, `dt` seconds' worth. */
export function stepWalls(walls: SiegeWalls, dt: number): WallEvent[] {
  const events: WallEvent[] = []
  const t = amount(dt)
  for (const p of walls.parts) {
    if (p.hp <= 0) continue
    if (p.burnLeft > 0) {
      const rate = SIEGE_STATUS.burn[p.kind] * siegeMultiplier(walls, p, 'flame') * (1 - walls.breachResistance)
      p.hp = Math.max(0, p.hp - p.maxHp * rate * Math.min(t, p.burnLeft))
      p.burnLeft = Math.max(0, p.burnLeft - t)
    }
    p.frozenLeft = Math.max(0, p.frozenLeft - t)
    settle(walls, p, events)
  }
  return events
}

/** Health left over all parts, 0-1 (a War Gate's wall readiness). */
export function wallsShare(walls: SiegeWalls): number {
  let hp = 0
  let max = 0
  for (const p of walls.parts) {
    hp += p.hp
    max += p.maxHp
  }
  return hp / max
}

/** Metres from a point to a box, 0 inside it. */
function distanceTo(b: Readonly<WallBox>, x: number, z: number): number {
  return Math.hypot(x - clamp(x, b.minX, b.maxX), z - clamp(z, b.minZ, b.maxZ))
}

/** The nearest part still standing within `reach` of a point: what a blow or shot there lands on. */
export function standingPartAt(walls: SiegeWalls, x: number, z: number, reach: number): WallPart | null {
  let best: WallPart | null = null
  let near = reach
  for (const p of walls.parts) {
    if (p.hp <= 0) continue
    const d = distanceTo(p.box, x, z)
    if (d < near || (d === near && !best)) {
      best = p
      near = d
    }
  }
  return best
}

/** Whether a body of this radius cannot stand here because of the walls. */
export function wallBlocks(walls: SiegeWalls, x: number, z: number, radius: number): boolean {
  return walls.solids.some((b) => {
    const d = distanceTo(b, x, z)
    return d < radius || d === 0
  })
}

/** Whether a point is on the clear ground inside the walls. */
export const insideWalls = (x: number, z: number): boolean => Math.abs(x) < WALLS.halfWidth && Math.abs(z) < WALLS.halfDepth

/** Stage 2 is entered: the walls are open and this attacker is through them. */
export const entersStage2 = (walls: SiegeWalls, x: number, z: number): boolean => walls.stage === 2 && insideWalls(x, z)

/** The nearest way in from a point, or null while every part stands. */
export function nearestOpening(walls: SiegeWalls, x: number, z: number): BreachOpening | null {
  let best: BreachOpening | null = null
  let near = Infinity
  for (const o of walls.openings) {
    const d = Math.hypot(o.x - x, o.z - z)
    if (d < near) {
      best = o
      near = d
    }
  }
  return best
}
