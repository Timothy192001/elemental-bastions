// AI opponents' bases (EB 2.11): what a siege finds when no other player's base is at hand.
// Pure and seeded: the same trophies, seed and faction always give the same base, as plain JSON.
//
// Everything that grows does so along one line, `aiStrength`. A seed fixes a base's character (name, faction, stance,
// where things go and in which order they are built), so the same seed at a higher rating is the same base, built further.
//
// Metres round the base's middle, as in the base layout (EB 1.6): the War Gate faces +z, the Citadel stands at -z.
// Yaw is the game's: 0 looks along +z, `atan2(x, z)`.
import { FACTION_IDS, clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'

export type DefenseStance = 'forward-sally' | 'lockdown-fort'
/** A lance shoots one target far off; a mortar hits an area close by. */
export type TurretKind = 'lance' | 'mortar'
/** A snare holds whoever steps on it; a blast hurts them. */
export type TrapKind = 'snare' | 'blast'
export type TrapPattern = 'flank-field' | 'gate-choke' | 'avenue-gauntlet' | 'citadel-ring'
/** The same ids as the army roster's roles and tiers (EB 2.6-2.7). */
export type GarrisonRole = 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'
export type GarrisonTier = 1 | 2 | 3
export type GarrisonPost = 'gate-front' | 'gate-yard' | 'plaza' | 'citadel'

export const STANCE_NAMES: Readonly<Record<DefenseStance, string>> = {
  'forward-sally': 'Forward Sally',
  'lockdown-fort': 'Lockdown Fort',
}

export const TURRET_NAMES: Readonly<Record<FactionId, Readonly<Record<TurretKind, string>>>> = {
  stone: { lance: 'Flint Spitter', mortar: 'Rubble Sling' },
  tide: { lance: 'Icicle Rack', mortar: 'Brine Well' },
  flame: { lance: 'Cinder Spike', mortar: 'Coal Lobber' },
  gale: { lance: 'Reed Lance', mortar: 'Squall Horn' },
}

export const TRAP_NAMES: Readonly<Record<FactionId, Readonly<Record<TrapKind, string>>>> = {
  stone: { snare: 'Gripstone', blast: 'Gravel Burst' },
  tide: { snare: 'Frost Latch', blast: 'Geyser Plate' },
  flame: { snare: 'Tar Latch', blast: 'Spark Plate' },
  gale: { snare: 'Wind Loop', blast: 'Clap Plate' },
}

export interface Placed {
  id: string
  x: number
  z: number
}

export interface AiTurret extends Placed {
  kind: TurretKind
  yaw: number
}

export interface AiTrap extends Placed {
  kind: TrapKind
}

export interface GarrisonStack {
  role: GarrisonRole
  tier: GarrisonTier
  count: number
}

export interface AiSquad {
  id: string
  post: GarrisonPost
  /** `sally` goes out to meet the attackers; `hold` stays at its post. */
  order: 'sally' | 'hold'
  troops: GarrisonStack[]
}

export interface AiBase {
  id: string
  /** The made-up player who owns it; passes the game's own rules for account names. */
  name: string
  faction: FactionId
  trophies: number
  stance: DefenseStance
  /** 1-10, as for the player's own walls and turrets. */
  wallLevel: number
  turretLevel: number
  turrets: AiTurret[]
  traps: { pattern: TrapPattern; placed: AiTrap[] }
  garrison: AiSquad[]
}

interface StanceStyle {
  /** Shares of the usual turrets, traps and soldiers. The two stances are worth the same (`aiBasePower`). */
  turrets: number
  traps: number
  troops: number
  roles: Readonly<Record<GarrisonRole, number>>
  patterns: readonly TrapPattern[]
  /** Share of the squads that sally, and where the squads stand, taken in turn. */
  sally: number
  holdPosts: readonly GarrisonPost[]
}

/** Every tuning number. */
export const AI_BASE = {
  /** An opponent is at most this many trophies from the attacker. */
  spread: 150,
  /** Bases stop growing here. */
  topTrophies: 4000,
  /** From no trophies to the top. */
  level: { min: 1, max: 10 },
  turrets: { from: 2, to: 10 },
  traps: { from: 2, to: 11 },
  troops: { from: 8, to: 40 },
  squadSize: 6,
  /** Most opponents `generateAiBases` makes at once. */
  mostChoices: 20,
  /** The share of soldiers of tier 2 or better, and of tier 3: 0 until strength `from`, `most` at full strength. */
  tier2: { from: 0.08, most: 0.95 },
  tier3: { from: 0.4, most: 0.45 },
  /** How often each faction picks the Forward Sally. */
  sallyChance: { stone: 0.25, tide: 0.4, flame: 0.75, gale: 0.6 } as Readonly<Record<FactionId, number>>,
  /** Each faction's liking for its favourite role. */
  favourite: { stone: 'shieldbearer', tide: 'ranged', flame: 'breacher', gale: 'vanguard' } as Readonly<Record<FactionId, GarrisonRole>>,
  favouriteK: 1.4,
  /** Traps are this wide (radius) and stand up to `trapJitter` off their marks each way. */
  trapRadius: 1.2,
  trapJitter: 0.5,
  /** For `aiBasePower`. Soldier tiers are worth the same as in the army roster. */
  power: { wall: 25, turret: 12, turretLevel: 4, trap: 12, tier: { 1: 10, 2: 15, 3: 22 } as Readonly<Record<GarrisonTier, number>> },
} as const

export const STANCES: Readonly<Record<DefenseStance, Readonly<StanceStyle>>> = {
  'forward-sally': {
    turrets: 0.8, traps: 0.7, troops: 1.2,
    roles: { vanguard: 4, ranged: 2, shieldbearer: 1, breacher: 3 },
    patterns: ['flank-field', 'avenue-gauntlet'],
    sally: 0.6,
    holdPosts: ['gate-yard', 'citadel'],
  },
  'lockdown-fort': {
    turrets: 1.2, traps: 1.25, troops: 0.8,
    roles: { vanguard: 2, ranged: 4, shieldbearer: 4, breacher: 1 },
    patterns: ['gate-choke', 'avenue-gauntlet', 'citadel-ring'],
    sally: 0,
    holdPosts: ['gate-yard', 'citadel', 'plaza'],
  },
}

export const GARRISON_POSTS: Readonly<Record<GarrisonPost, { x: number; z: number }>> = {
  'gate-front': { x: 0, z: 50 },
  'gate-yard': { x: 0, z: 29 },
  plaza: { x: 0, z: 2 },
  citadel: { x: 0, z: -24 },
}

/** Pairs of turret stands, one each side: on the walls' tops, or on the ground by the gate yard and the Citadel. */
interface TurretStand {
  id: string
  x: number
  z: number
  /** The way the right-hand one looks; the left one is its mirror image. */
  yaw: number
  kind: TurretKind
  /** Lower is built sooner. */
  sally: number
  lockdown: number
}

const TURRET_STANDS: readonly TurretStand[] = [
  { id: 'gate', x: 11, z: 41.5, yaw: 0, kind: 'mortar', sally: 0, lockdown: 0 },
  { id: 'front', x: 24, z: 41.5, yaw: 0, kind: 'lance', sally: 2, lockdown: 3 },
  { id: 'corner', x: 38.5, z: 41.5, yaw: Math.PI / 4, kind: 'lance', sally: 3, lockdown: 5 },
  { id: 'yard', x: 13, z: 29, yaw: 0, kind: 'mortar', sally: 6, lockdown: 2 },
  { id: 'side', x: 38.5, z: 10, yaw: Math.PI / 2, kind: 'lance', sally: 5, lockdown: 6 },
  { id: 'citadel', x: 13, z: -34, yaw: 0, kind: 'mortar', sally: 7, lockdown: 3 },
]

/** The marks of each trap pattern, all more than two trap widths apart. */
export const TRAP_MARKS: Readonly<Record<TrapPattern, readonly { x: number; z: number }[]>> = {
  // Outside, both sides of the road; the road itself stays clear for the garrison's own charge.
  'flank-field': grid([-19, -14, -9, 9, 14, 19], [48, 53, 58]),
  // Just outside the gate and just inside it.
  'gate-choke': grid([-5, 0, 5], [51, 46.5, 30, 25.5, 21]),
  // Left and right in turn, all the way from the gate to the Citadel's steps.
  'avenue-gauntlet': Array.from({ length: 14 }, (_, i) => ({ x: i % 2 ? 1.6 : -1.6, z: 30 - i * 3.7 })),
  // Two arcs before the Citadel's door.
  'citadel-ring': [...arc(8, 6), ...arc(12, 8)],
}

function grid(xs: readonly number[], zs: readonly number[]): { x: number; z: number }[] {
  return zs.flatMap((z) => xs.map((x) => ({ x, z })))
}

function arc(radius: number, count: number): { x: number; z: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const a = ((i / (count - 1)) * 2 - 1) * 1.4
    return { x: Math.sin(a) * radius, z: -28 + Math.cos(a) * radius }
  })
}

// Player-style names: ordinary words, put together in the ways people write their handles.
const FIRST_WORDS = [
  'Quiet', 'Copper', 'Lucky', 'Sleepy', 'Crooked', 'Merry', 'Brisk', 'Humble', 'Dapper', 'Patient', 'Odd', 'Tin',
] as const
const FACTION_WORDS: Readonly<Record<FactionId, readonly string[]>> = {
  stone: ['Mossy', 'Flint', 'Slate', 'Gravel', 'Quarry', 'Loam', 'Pebble', 'Chalk'],
  tide: ['Briny', 'Ripple', 'Foggy', 'Kelp', 'Drizzle', 'Eddy', 'Puddle', 'Marsh'],
  flame: ['Cinder', 'Sooty', 'Kindle', 'Smoky', 'Toasty', 'Ashen', 'Ember', 'Candle'],
  gale: ['Breezy', 'Kite', 'Feather', 'Drift', 'Thistle', 'Whistle', 'Gusty', 'Reed'],
}
const LAST_WORDS = [
  'Badger', 'Kettle', 'Lantern', 'Otter', 'Mason', 'Pepper', 'Heron', 'Cobbler', 'Turnip', 'Magpie', 'Walnut',
  'Button', 'Ferryman', 'Tinker', 'Marmot', 'Pilgrim', 'Biscuit', 'Thimble', 'Porter', 'Gander',
] as const
const NAME_MAX = 16

/** Its own numbers for each part of a base, so that more of one thing never changes another. */
function stream(seed: number, part: number): Rng {
  return makeRng(Math.imul(seed >>> 0, 0x9e3779b1) + Math.imul(part, 0x85ebca6b))
}

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k
const cm = (v: number): number => Math.round(v * 100) / 100

/** Rounds `v` down or up by the base's own `roll` (0..1), so that the average over many bases is `v` itself. */
const roundBy = (v: number, roll: number): number => Math.floor(v + roll)

function wholeTrophies(trophies: number): number {
  return Number.isFinite(trophies) ? Math.max(0, Math.round(trophies)) : 0
}

/** How far a base with this many trophies is built, 0..1. */
export function aiStrength(trophies: number): number {
  return clamp(wholeTrophies(trophies) / AI_BASE.topTrophies, 0, 1)
}

function makeName(rng: Rng, faction: FactionId): string {
  const first = pick(rng, rng() < 0.6 ? FACTION_WORDS[faction] : FIRST_WORDS)
  const last = pick(rng, LAST_WORDS)
  const style = rng()
  const number = rng() < 0.4 ? String(2 + Math.floor(rng() * 58)) : ''
  const name = style < 0.4 ? first + last : style < 0.75 ? `${first} ${last}` : `${first}_${last}`.toLowerCase()
  return name.length + number.length <= NAME_MAX ? name + number : name
}

function makeTurrets(rng: Rng, stance: DefenseStance, count: number): AiTurret[] {
  const order = TURRET_STANDS
    .map((s) => ({ s, at: (stance === 'forward-sally' ? s.sally : s.lockdown) + rng() * 1.8, side: rng() < 0.5 ? -1 : 1 }))
    .sort((a, b) => a.at - b.at)
  return order
    .flatMap(({ s, side }) => [side, -side].map((k): AiTurret => ({
      id: `${s.id}-${k > 0 ? 'right' : 'left'}`, kind: s.kind, x: k * s.x, z: s.z, yaw: s.yaw && k * s.yaw,
    })))
    .slice(0, count)
}

function makeTraps(rng: Rng, pattern: TrapPattern, count: number): AiTrap[] {
  const jitter = (): number => (rng() * 2 - 1) * AI_BASE.trapJitter
  return TRAP_MARKS[pattern]
    .map((m) => ({
      at: rng(),
      x: cm(m.x + jitter()),
      z: cm(m.z + jitter()),
      kind: (rng() < 0.45 ? 'snare' : 'blast') as TrapKind,
    }))
    .sort((a, b) => a.at - b.at)
    .slice(0, count)
    .map(({ x, z, kind }, i) => ({ id: `trap-${i + 1}`, kind, x, z }))
}

/** From those who fight best in the open to those who hold a place best. */
const ROLES: readonly GarrisonRole[] = ['vanguard', 'breacher', 'ranged', 'shieldbearer']

function makeGarrison(rng: Rng, stance: DefenseStance, faction: FactionId, strength: number, count: number): AiSquad[] {
  const style = STANCES[stance]
  const weights = ROLES.map(
    (r) => style.roles[r] * (r === AI_BASE.favourite[faction] ? AI_BASE.favouriteK : 1) * lerp(0.8, 1.2, rng()),
  )
  const chance = (t: { from: number; most: number }): number => clamp((strength - t.from) / (1 - t.from), 0, 1) * t.most
  const tier2 = chance(AI_BASE.tier2)
  const tier3 = chance(AI_BASE.tier3)

  const squads = Math.ceil(count / AI_BASE.squadSize)
  const sallying = Math.round(squads * style.sally)
  const garrison = Array.from({ length: squads }, (_, i): AiSquad => {
    const out = i < sallying
    const post = out ? 'gate-front' : style.holdPosts[(i - sallying) % style.holdPosts.length]
    return { id: `squad-${i + 1}`, post, order: out ? 'sally' : 'hold', troops: [] }
  })

  // One soldier at a time, always of the role furthest behind its share.
  const have = ROLES.map(() => 0)
  const soldiers = Array.from({ length: count }, (): { role: number; tier: GarrisonTier } => {
    let role = 0
    for (let k = 1; k < ROLES.length; k++) if ((have[k] + 1) / weights[k] < (have[role] + 1) / weights[role]) role = k
    have[role]++
    const roll = rng()
    return { role, tier: roll < tier3 ? 3 : roll < tier2 ? 2 : 1 }
  }).sort((a, b) => a.role - b.role)

  // Those who fight best in the open go out, the rest stay; each group is dealt evenly round its own squads.
  const deal = (group: typeof soldiers, to: AiSquad[]): void => group.forEach(({ role, tier }, i) => {
    const { troops } = to[i % to.length]
    const stack = troops.find((s) => s.role === ROLES[role] && s.tier === tier)
    if (stack) stack.count++
    else troops.push({ role: ROLES[role], tier, count: 1 })
  })
  const leaving = Math.round((count * sallying) / squads)
  deal(soldiers.slice(0, leaving), garrison.slice(0, sallying))
  deal(soldiers.slice(leaving), garrison.slice(sallying))
  for (const s of garrison) s.troops.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || b.tier - a.tier)
  return garrison
}

/**
 * An opponent for an attacker with this many trophies. `seed` is a whole number; `faction` overrules the seed's own.
 * After losses in a row, pass the matchmaking band's `target` as the trophies.
 */
export function generateAiBase(attackerTrophies: number, seed: number, faction?: FactionId): AiBase {
  const attacker = wholeTrophies(attackerTrophies)
  const who = stream(seed, 1)
  const own = pick(who, FACTION_IDS)
  const side = faction ?? own
  const stance: DefenseStance = who() < AI_BASE.sallyChance[side] ? 'forward-sally' : 'lockdown-fort'
  const style = STANCES[stance]
  const pattern = pick(who, style.patterns)

  // Mostly close to the attacker, never below 0, and never fewer trophies for a stronger attacker.
  const lean = (who() + who()) / 2
  const trophies = Math.round(attacker + lerp(-Math.min(attacker, AI_BASE.spread), AI_BASE.spread, lean))
  const strength = aiStrength(trophies)

  const size = stream(seed, 2)
  const { level } = AI_BASE
  const grown = (r: { from: number; to: number }, share: number): number =>
    roundBy(lerp(r.from, r.to * share, strength), size())
  const levelNow = (): number => Math.min(level.max, roundBy(lerp(level.min, level.max, strength), size()))
  const wallLevel = levelNow()
  const turretLevel = levelNow()

  return {
    id: `ai-${attacker}-${seed >>> 0}-${side}`,
    name: makeName(stream(seed, 3), side),
    faction: side,
    trophies,
    stance,
    wallLevel,
    turretLevel,
    turrets: makeTurrets(stream(seed, 4), stance, grown(AI_BASE.turrets, style.turrets)),
    traps: { pattern, placed: makeTraps(stream(seed, 5), pattern, grown(AI_BASE.traps, style.traps)) },
    garrison: makeGarrison(stream(seed, 6), stance, side, strength, grown(AI_BASE.troops, style.troops)),
  }
}

/** Several opponents to choose from: no two share a name, and the factions take turns. */
export function generateAiBases(attackerTrophies: number, seed: number, count: number): AiBase[] {
  const rng = stream(seed, 7)
  const turn = Math.floor(rng() * FACTION_IDS.length)
  const out: AiBase[] = []
  while (out.length < Math.min(count, AI_BASE.mostChoices)) {
    const faction = FACTION_IDS[(turn + out.length) % FACTION_IDS.length]
    const base = generateAiBase(attackerTrophies, Math.floor(rng() * 4294967296), faction)
    if (!out.some((b) => b.name === base.name)) out.push(base)
  }
  return out
}

export function garrisonSize(base: Readonly<AiBase>): number {
  return base.garrison.reduce((n, s) => n + s.troops.reduce((m, t) => m + t.count, 0), 0)
}

/** One number for how hard a base is to take, for comparing bases with each other. */
export function aiBasePower(base: Readonly<AiBase>): number {
  const P = AI_BASE.power
  const troops = base.garrison.reduce((n, s) => n + s.troops.reduce((m, t) => m + t.count * P.tier[t.tier], 0), 0)
  return (
    base.wallLevel * P.wall +
    base.turrets.length * (P.turret + base.turretLevel * P.turretLevel) +
    base.traps.placed.length * P.trap +
    troops
  )
}
