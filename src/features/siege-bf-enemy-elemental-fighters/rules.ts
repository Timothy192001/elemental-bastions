// Enemy elemental fighters among the defenders of an attack siege (pure: no page, no Three). Every number, the arts each
// element casts, where the fighters stand, which wave brings their elite, and the shapes of ground each art marks.
//
// World as in the siege (stage3/ground.ts): the base's middle at 0, the wall's outer face at `FACE` (z = -43), the attackers
// coming from -z. A fighter is a person of a soldier's height (scale 1): no part of this feature makes anybody larger.
import type { BossZone } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LAYOUT } from '../../bases/layout/index.ts'

/** Where a fighter stands. `line`: with a squad of the garrison before the wall; `wall`, `gatehouse`: on the wall walk. */
export type PostKind = 'wall' | 'gatehouse' | 'line' | 'trench' | 'elite'

export type ArtShape = 'disc' | 'lane' | 'cone'

/** One art: what it marks, how long it is told first, what it does to whoever stands in the marked ground when it fills. */
export interface Art {
  id: string
  name: string
  shape: ArtShape
  /** `target`: the mark lies where the foe stood when it began; `self`: it starts at the caster's feet. */
  from: 'target' | 'self'
  /** Begun at a foe this far away (m), from ... to. */
  reach: readonly [number, number]
  /** s of warning before it is let go; m/s it then flies (0: it strikes the ground at once). */
  windup: number
  travel: number
  /** disc: radius; lane: half its width; cone: half its angle (rad). */
  size: number
  /** lane, cone: how long (m). */
  length: number
  /** On each soldier in it, and on the player's hero (the siege takes its own share of that: `HERO` in stage3.ts). */
  damage: number
  hero: number
  knock: number
  stun: number
  /** Soldiers struck at most. */
  most: number
  /** s before the caster's next art, and s it stands after letting go. */
  cool: number
  recover: number
  /** 2: an elite's, once it is below half its health. */
  phase: 1 | 2
}

const deg = Math.PI / 180

/**
 * The fighters' arts by element: one for far, one for whoever comes close. Flame and Tide throw fire and ice onto a marked
 * disc; Stone breaks the ground under its foe; Tide's lash, Gale's blade and gust run from the caster's hands. Each mark is as
 * large as what lands in it.
 */
export const ARTS: Readonly<Record<FactionId, readonly Art[]>> = {
  flame: [
    { id: 'flame-lance', name: 'Ember Lance', shape: 'disc', from: 'target', reach: [5, 23], windup: 1.05, travel: 19, size: 1.9, length: 0, damage: 19, hero: 26, knock: 3, stun: 0, most: 3, cool: 4.6, recover: 0.7, phase: 1 },
    { id: 'flame-fan', name: 'Flame Fan', shape: 'cone', from: 'self', reach: [0, 5], windup: 0.8, travel: 0, size: 38 * deg, length: 6, damage: 16, hero: 22, knock: 4, stun: 0, most: 3, cool: 3.8, recover: 0.6, phase: 1 },
  ],
  tide: [
    { id: 'tide-shard', name: 'Frost Shard', shape: 'disc', from: 'target', reach: [7, 23], windup: 0.95, travel: 23, size: 1.6, length: 0, damage: 15, hero: 22, knock: 2, stun: 0.45, most: 3, cool: 4.4, recover: 0.6, phase: 1 },
    { id: 'tide-lash', name: 'Tide Lash', shape: 'lane', from: 'self', reach: [0, 7], windup: 0.9, travel: 0, size: 0.95, length: 9, damage: 15, hero: 22, knock: 6, stun: 0, most: 4, cool: 4.2, recover: 0.7, phase: 1 },
  ],
  stone: [
    { id: 'stone-spike', name: 'Stone Spike', shape: 'disc', from: 'target', reach: [4, 21], windup: 1.3, travel: 0, size: 2, length: 0, damage: 22, hero: 30, knock: 5, stun: 0.6, most: 3, cool: 5.2, recover: 0.8, phase: 1 },
    { id: 'stone-stomp', name: 'Quake Step', shape: 'disc', from: 'self', reach: [0, 3.4], windup: 0.95, travel: 0, size: 3.2, length: 0, damage: 16, hero: 22, knock: 8, stun: 0.3, most: 4, cool: 4.6, recover: 0.8, phase: 1 },
  ],
  gale: [
    { id: 'gale-blade', name: 'Wind Blade', shape: 'lane', from: 'self', reach: [4, 20], windup: 0.85, travel: 0, size: 0.7, length: 21, damage: 13, hero: 20, knock: 4, stun: 0, most: 3, cool: 3.6, recover: 0.5, phase: 1 },
    { id: 'gale-gust', name: 'Gale Gust', shape: 'cone', from: 'self', reach: [0, 8], windup: 0.8, travel: 0, size: 26 * deg, length: 10, damage: 11, hero: 18, knock: 10, stun: 0, most: 4, cool: 4.2, recover: 0.6, phase: 1 },
  ],
}

/** The elite's: the same two, heavier, and a third once it is below half its health. */
export const ELITE_ARTS: Readonly<Record<FactionId, readonly Art[]>> = {
  flame: [
    { ...ARTS.flame[0], id: 'flame-lance-elite', damage: 26, hero: 32, size: 2.2, cool: 3.6 },
    { ...ARTS.flame[1], id: 'flame-fan-elite', damage: 22, hero: 28, length: 7, cool: 3.2 },
    { id: 'flame-pyre', name: 'Pyre Burst', shape: 'disc', from: 'target', reach: [3, 18], windup: 1.5, travel: 15, size: 3.2, length: 0, damage: 30, hero: 38, knock: 6, stun: 0, most: 5, cool: 7, recover: 1, phase: 2 },
  ],
  tide: [
    { ...ARTS.tide[0], id: 'tide-shard-elite', damage: 20, hero: 28, size: 1.9, cool: 3.4 },
    { ...ARTS.tide[1], id: 'tide-lash-elite', damage: 20, hero: 28, length: 11, cool: 3.4 },
    { id: 'tide-crash', name: 'Breaker', shape: 'lane', from: 'self', reach: [0, 15], windup: 1.45, travel: 0, size: 1.6, length: 16, damage: 28, hero: 36, knock: 9, stun: 0.6, most: 5, cool: 7, recover: 1, phase: 2 },
  ],
  stone: [
    { ...ARTS.stone[0], id: 'stone-spike-elite', damage: 30, hero: 38, size: 2.3, cool: 4.2 },
    { ...ARTS.stone[1], id: 'stone-stomp-elite', damage: 22, hero: 28, size: 3.6, cool: 3.8 },
    { id: 'stone-rift', name: 'Rift Line', shape: 'lane', from: 'self', reach: [0, 14], windup: 1.6, travel: 0, size: 1.4, length: 15, damage: 32, hero: 40, knock: 8, stun: 0.8, most: 5, cool: 7.5, recover: 1.1, phase: 2 },
  ],
  gale: [
    { ...ARTS.gale[0], id: 'gale-blade-elite', damage: 18, hero: 26, size: 0.9, length: 23, cool: 3 },
    { ...ARTS.gale[1], id: 'gale-gust-elite', damage: 16, hero: 24, length: 12, cool: 3.4 },
    { id: 'gale-squall', name: 'Squall', shape: 'cone', from: 'self', reach: [0, 13], windup: 1.4, travel: 0, size: 34 * deg, length: 14, damage: 24, hero: 32, knock: 13, stun: 0.4, most: 5, cool: 7, recover: 1, phase: 2 },
  ],
}

/** Every number they share. */
export const FIGHTER = {
  /** Health, and what a level of the base adds to it (share). */
  hp: 230,
  perLevel: 0.06,
  radius: 0.45,
  /** m/s to their place, and how near it is there. */
  speed: 3.4,
  near: 0.5,
  /** s between two looks for a foe; the first art comes this long after the fight begins (spread over the fighters). */
  look: 0.25,
  first: [1.5, 4.5] as readonly [number, number],
  /** Soldiers beside a fighter strike it, and the attackers' bowmen shoot at it: how near, how often (s), for how much, how many. */
  melee: { reach: 2.3, every: 0.5, damage: 4.6, men: 4 },
  volley: { reach: 15, every: 1, damage: 3.2, men: 3 },
  /** A share of an art's damage that a soldier takes (the hero takes `hero` whole): the army is not the only answer to them. */
  soldiers: 0.7,
  /** At most so many fighters aim at the player's hero at once: the rest keep to the army. */
  onHero: 2,
  /** s dead before they are taken away (as soldiers: `MATCH.bodies`). */
  bodies: 5,
  /** m behind their squad (toward the wall) and to its side. */
  behind: 3,
  aside: 2.2,
  /** How tall they stand for a blow of the hero's (on the wall: and the wall under them). */
  tall: 1.8,
} as const

/** The elite fighter who leads the defenders from the third wave: a person, as tall as any of them. */
export const ELITE = {
  hp: 950,
  perLevel: 0.06,
  speed: 4.2,
  /** It stays before the wall, this far out at most and at least. */
  out: [3, 16] as readonly [number, number],
  /** s between two looks at where to go. */
  plan: 0.5,
  /** Within this of the hero (m) its health stands in the bar across the top. */
  bar: 24,
  names: { flame: 'Ashen Warlord', tide: 'Tide Warden', stone: 'Granite Warden', gale: 'Gale Captain' } as Readonly<Record<FactionId, string>>,
} as const

/**
 * The waves of a siege, counted as `siege-champions` counts them (the second after 35 s or 15% of the attackers fallen, the
 * third after 70 s or 34%; a breach is the third in any case), so that the elite comes when the champion came.
 */
export const WAVES = { second: 35, third: 70, losses: [0.15, 0.34] as readonly [number, number], elite: 3 } as const

export function waveOf(seconds: number, lost: number, breached: boolean): 1 | 2 | 3 {
  if (breached || seconds >= WAVES.third || lost >= WAVES.losses[1]) return 3
  return seconds >= WAVES.second || lost >= WAVES.losses[0] ? 2 : 1
}

export const healthOf = (elite: boolean, level: number): number => {
  const d = elite ? ELITE : FIGHTER
  return Math.round(d.hp * (1 + d.perLevel * (Math.max(1, Math.min(10, level)) - 1)))
}

/** The wall walk (siege-wall-stairs' places): the walk's height, the aisle between its two rows, and the towers (|x|). */
export const WALK = { lift: LAYOUT.wallHeight, z: FACE + 1.9, towers: [9, 24] as readonly number[] } as const

/** A place to stand: on the ground (`lift` 0) or on the wall walk. */
export interface Spot {
  kind: PostKind
  x: number
  z: number
  lift: number
}

/** How many fighters a base of this level keeps: on the wall, over the gate, and with its squads outside. */
export function rosterOf(level: number): { wall: number; gatehouse: number; line: number } {
  const l = Math.max(1, Math.min(10, Math.round(level)))
  return { wall: l >= 4 ? 2 : 1, gatehouse: 1, line: l >= 7 ? 4 : 3 }
}

/** Their places on the wall: over the gate, then between the towers either side, the side the seed picks first. */
export function wallSpots(roster: { wall: number; gatehouse: number }, seed: number): Spot[] {
  const out: Spot[] = []
  for (let i = 0; i < roster.gatehouse; i++) out.push({ kind: 'gatehouse', x: i % 2 ? 1.6 : -0.4, z: WALK.z, lift: WALK.lift })
  const first = seed % 2 ? 1 : -1
  for (let i = 0; i < roster.wall; i++) {
    const side = i % 2 ? -first : first
    // (between the towers at 9 and 24 m, and out past them for a third)
    const x = side * (i < 2 ? 16.6 : 30.5)
    out.push({ kind: 'wall', x, z: WALK.z, lift: WALK.lift })
  }
  return out
}

/** A trench bay of `siege-bf-trench-lines`, as far as it is read here. */
export interface Bay { ax: number; az: number; bx: number; bz: number; side: 'attacker' | 'defender'; kind: 'bay' | 'link'; line: number }

/** In the defenders' trench bays (when that feature has dug them): the middle of the bays nearest the three roads. */
export function trenchSpots(bays: readonly Bay[], want: number): Spot[] {
  const own = bays.filter((b) => b.side === 'defender' && b.kind === 'bay')
  if (!own.length || want <= 0) return []
  // the line nearest the wall first: it is the one held longest
  let deepest = -Infinity
  for (const b of own) deepest = Math.max(deepest, b.line)
  const line = own.filter((b) => b.line === deepest)
  const out: Spot[] = []
  const used = new Set<number>()
  for (const goal of [-24, 24, 0, -40, 40]) {
    if (out.length >= want) break
    let best = -1
    let d = Infinity
    line.forEach((b, i) => {
      const mx = (b.ax + b.bx) / 2
      const e = Math.abs(mx - goal)
      if (!used.has(i) && e < d) {
        d = e
        best = i
      }
    })
    if (best < 0) break
    used.add(best)
    const b = line[best]
    out.push({ kind: 'trench', x: (b.ax + b.bx) / 2, z: (b.az + b.bz) / 2, lift: 0 })
  }
  return out
}

/** Which art a caster uses on a foe `d` m away: the first of its own that reaches, phase 2 ones first once it may. -1: none. */
export function pickArt(arts: readonly Art[], d: number, enraged: boolean, cooling: ArrayLike<number>): number {
  for (let pass = enraged ? 0 : 1; pass < 2; pass++) {
    for (let i = 0; i < arts.length; i++) {
      const a = arts[i]
      if ((pass === 0) !== (a.phase === 2) || cooling[i] > 0) continue
      if (d >= a.reach[0] && d <= a.reach[1]) return i
    }
  }
  return -1
}

/** Lays the ground an art will hit into `out`: the caster at (cx, cz), its foe at (tx, tz). */
export function aim(a: Art, cx: number, cz: number, tx: number, tz: number, out: BossZone): BossZone {
  const dx = tx - cx
  const dz = tz - cz
  const yaw = dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : 0
  out.shape = a.shape
  out.yaw = yaw
  out.delay = 0
  if (a.shape === 'disc') {
    out.x = a.from === 'target' ? tx : cx
    out.z = a.from === 'target' ? tz : cz
    out.inner = 0
    out.outer = a.size
    out.half = 0
  } else {
    out.x = cx
    out.z = cz
    out.inner = a.shape === 'lane' ? 0.7 : 0
    out.outer = a.length
    out.half = a.size
  }
  return out
}

/** Seconds from letting go until it lands: its flight to the middle of the mark. */
export function flightOf(a: Art, fromX: number, fromZ: number, zone: BossZone): number {
  if (!(a.travel > 0)) return 0
  const dx = zone.x - fromX
  const dz = zone.z - fromZ
  return Math.sqrt(dx * dx + dz * dz) / a.travel
}

/** The siege's walk-up shows these words once the fight begins (the announcer's line, nothing more on the page). */
export const SAY = {
  begin: 'Elemental fighters hold their walls and lines. Leave the marked ground.',
  elite: (name: string): string => `Wave 3 · ${name} leads the defenders`,
  fell: (name: string): string => `${name} has fallen!`,
  /** s into the fight before the first line (the walk-up's own words come first) */
  after: 8,
} as const
