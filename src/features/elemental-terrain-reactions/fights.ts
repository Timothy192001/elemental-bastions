// The three fights that are watched, each on its own clock: the Duel, a base siege (Attack and Defend at the War Gate) and
// the raid on the walkable city ("Defend"). Each notes where elements land and lie, slows whoever stands in mud and licks
// whoever stands in fanned fire, both by the fight's own rules. Nothing else of a fight is touched.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { Field } from '../charged-techniques/seam.ts'
import { EVERY, noteThings } from './moves.ts'
import { FAN, MUD, Reactions, burstPower, burstWidth, inFan, type Side, type Zone } from './rules.ts'

/** What is used here of a fighter (`interface Fighter` in game.ts). */
export interface Body {
  readonly id: number
  readonly role: string
  readonly faction: ElementId
  readonly x: number
  readonly z: number
  readonly alive: boolean
  slowT: number
  readonly mv: { readonly y: number }
}
/** The game's own door for blows and for who is on the field (`KitHost`). */
export interface Door {
  units(): readonly Body[]
  foe(a: ElementId, b: ElementId): boolean
  hit(victim: Body, caster: Body, damage: number, o: { knock: number; from: { x: number; z: number } }): void
}

/** Higher over the ground than this an element has not met it (m). */
const HIGH = 2.6
/** The game's own slow is kept up by this much at a time (s), as its other slowing ground does. */
const TOUCH = 0.2

/** The game's fighters in mud: they walk by the slow the game has for them. */
export function slowBodies(units: readonly Body[], to: Reactions): void {
  if (!to.muddy) return
  for (const b of units) if (b.alive && b.mv.y < MUD.high && to.mudAt(b.x, b.z)) b.slowT = Math.max(b.slowT, TOUCH)
}

export class DuelFight {
  readonly reactions = new Reactions()
  private readonly door: Door
  private readonly field: () => Field | null
  private readonly from = { x: 0, z: 0 }
  private wait = 0

  constructor(door: Door, field: () => Field | null) {
    this.door = door
    this.field = field
    this.reactions.onFan = (z) => this.lick(z)
  }

  private one(side: Side): Body | null {
    const units = this.door.units()
    const me = units.find((b) => b.role === 'player')
    if (side === 0 && me?.alive) return me
    return (me && units.find((b) => b.alive && b.role !== 'player' && (this.door.foe(b.faction, me.faction) ? 1 : 0) === side)) ?? null
  }

  /** An element's burst. (The foes' element is theirs; any other is the player's side's.) */
  burst(el: ElementId, x: number, y: number, z: number, size: number, fist: boolean, ground: number): void {
    if (y - ground > HIGH) return
    const side: Side = this.one(1)?.faction === el ? 1 : 0
    const by = this.one(side)
    this.reactions.note(toFaction(el), side, x, z, burstWidth(size), burstPower(size, fist), by ? x - by.x : 0, by ? z - by.z : 0)
  }

  /** A tick of the match. */
  step(dt: number): void {
    const { reactions } = this
    if ((this.wait -= dt) <= 0) {
      this.wait = EVERY
      const things = this.field()?.things
      if (things?.length) noteThings(things, this.sideOf, reactions)
    }
    reactions.step(dt)
    slowBodies(this.door.units(), reactions)
  }

  private readonly sideOf = (by: number): Side => {
    for (const b of this.door.units()) if (b.role === 'player') return b.id === by ? 0 : 1
    return 0
  }

  private lick(z: Zone): void {
    const by = this.one(z.side)
    if (!by) return
    this.from.x = z.x - z.dx
    this.from.z = z.z - z.dz
    let n = 0
    for (const b of [...this.door.units()]) {
      if (n >= FAN.most || !b.alive || b.mv.y > HIGH || !this.door.foe(b.faction, by.faction) || !inFan(z, b.x, b.z, 0.5)) continue
      n++
      this.door.hit(b, by, FAN.damage, { knock: FAN.knock, from: this.from })
    }
  }
}

/** In a siege nobody is one of ten: a lick on a soldier counts for more than on a hero, or it would only be a scratch. */
export const SIEGE = { damage: 12, thrown: 0.22, wide: 0.75, trap: 0.6, turret: 0.55 } as const

const SIDES = [0, 1] as const
interface Place { x: number; z: number; tick: number }

export class SiegeFight implements Followers {
  readonly figures: readonly Figure[] = []
  readonly reactions = new Reactions()
  readonly match: SiegeMatch
  private readonly field: () => Field | null
  private readonly ground: (x: number, z: number) => number
  /** where everybody was a tick ago, kept while there is mud */
  private readonly was = new Map<number, Place>()
  private tick = 0
  private wait = 0

  constructor(match: SiegeMatch, field: () => Field | null, ground: (x: number, z: number) => number) {
    this.match = match
    this.field = field
    this.ground = ground
    this.reactions.onFan = (z) => this.lick(z)
  }

  private get mine(): Side {
    return this.match.o.player === 'defender' ? 1 : 0
  }

  burst(el: ElementId, x: number, y: number, z: number, size: number, fist: boolean, ground: number): void {
    if (y - ground > HIGH) return
    const faction = toFaction(el)
    const { attacker, defender } = this.match.o
    const side = faction === attacker ? 0 : faction === defender ? 1 : this.mine
    const hero = side === this.mine ? this.match.hero : null
    this.reactions.note(faction, side, x, z, burstWidth(size), burstPower(size, fist), hero ? x - hero.x : 0, hero ? z - hero.z : 0)
  }

  /** After the siege's own tick, before what it tells is thrown away. */
  step(dt: number): void {
    const { match, reactions } = this
    for (const h of match.events) this.hear(h.from, h.e as Told)
    if ((this.wait -= dt) <= 0) {
      this.wait = EVERY
      const things = this.field()?.things
      if (things?.length) noteThings(things, this.sideOf, reactions)
      this.meet()
    }
    reactions.step(dt)
    this.slow()
  }

  private readonly sideOf = (): Side => this.mine

  private hear(from: string, e: Told): void {
    const { reactions, match } = this
    if (from === 'siege' && e.type === 'thrown' && e.faction && e.tx !== undefined && e.tz !== undefined) {
      // (thrown up at the wall's defenders it lands on the wall)
      if ((e.ty ?? 0) < 1) reactions.note(e.faction, e.faction === match.o.attacker ? 0 : 1, e.tx, e.tz, SIEGE.wide, SIEGE.thrown, e.tx - e.x!, e.tz - e.z!)
    } else if (from === 'turrets' && e.type === 'impact' && e.x !== undefined && e.z !== undefined) {
      if ((e.y ?? 0) - this.ground(e.x, e.z) < HIGH) reactions.note(match.o.defender, 1, e.x, e.z, Math.max(1, e.radius ?? 0), SIEGE.turret, 0, -1)
    } else if (from === 'traps' && e.type === 'hit' && e.faction && e.x !== undefined && e.z !== undefined) reactions.note(e.faction, 1, e.x, e.z, 1.6, SIEGE.trap)
  }

  /** Soldiers are of an element too: who stands in a strong one of the other side's meets it. One at a time is enough. */
  private meet(): void {
    const { match, reactions } = this
    for (const side of SIDES) {
      if (reactions.resting || !reactions.strong(side)) continue
      for (const t of match.heroTargets(side === 0 ? 'attacker' : 'defender')) {
        const m = t.thing ? null : reactions.over(side, t.x, t.z, t.r)
        if (!m) continue
        reactions.note(side === 0 ? match.o.defender : match.o.attacker, side === 0 ? 1 : 0, t.x, t.z, 1, 0.45, t.x - m.x, t.z - m.z)
        break
      }
    }
  }

  /** Soldiers and the computer's champions cover less of their way in mud. (The player's hero has the game's own slow.) */
  private slow(): void {
    const { match, reactions, was } = this
    if (!reactions.muddy || match.stage !== 'outer') {
      if (was.size) was.clear()
      return
    }
    this.tick++
    for (const b of match.bands.values()) if (!b.onWall) for (const s of b.q.members) this.drag(s.id, s)
    for (const c of match.champions) if (c.up) this.drag(c.side === 'attacker' ? -1 : -2, c)
  }

  private drag(id: number, s: { x: number; z: number }): void {
    const { was, tick } = this
    let p = was.get(id)
    if (!p) was.set(id, (p = { x: s.x, z: s.z, tick }))
    else if (p.tick === tick - 1 && this.reactions.mudAt(s.x, s.z)) {
      const dx = s.x - p.x
      const dz = s.z - p.z
      // (somebody who was put elsewhere has not walked there)
      if (Math.abs(dx) + Math.abs(dz) < 1.5) {
        s.x -= dx * MUD.slow
        s.z -= dz * MUD.slow
      }
    }
    p.x = s.x
    p.z = s.z
    p.tick = tick
  }

  private lick(z: Zone): void {
    const { match } = this
    const side = z.side === 0 ? 'attacker' : 'defender'
    let n = 0
    for (const t of [...match.heroTargets(side)]) {
      if (n >= FAN.most) break
      if (t.thing || !inFan(z, t.x, t.z, t.r)) continue
      if (match.strikeAt(side, t.id, SIEGE.damage, FAN.knock, z.x, z.z)) n++
    }
    const { hero, o } = match
    if (o.player && o.player !== side && hero?.up && inFan(z, hero.x, hero.z, 0.5)) match.onHero(FAN.damage, z.x, z.z, FAN.knock)
  }
}

interface Told { type: string; faction?: FactionId; x?: number; y?: number; z?: number; tx?: number; tz?: number; ty?: number; radius?: number }

export type Raided = Pick<CityDefense, 'raid'> & { walls: Pick<CityDefense['walls'], 'faction' | 'shots' | 'space'> }
type Pot = CityDefense['raid']['pots'][number]

export const RAID = {
  /** Whose raiders come to whose gate: `RAIDERS` of city-defense, which would bring the whole raid along (the test compares). */
  foes: { stone: 'flame', flame: 'tide', tide: 'gale', gale: 'stone' } as Readonly<Record<FactionId, FactionId>>,
  /** seconds a pot flies (`RAID.torch.flight` there), how wide it breaks, and how far before the wall */
  flight: 1.7, pot: 1.5, out: 1.2,
  /** seconds the one a shell has felled still counts as standing there */
  fresh: 0.3,
  /** a lick of fire on a raider (180 health), and seconds of burning */
  damage: 20, burn: 1.5,
} as const
/** A shot that is no element's burst. */
const PLAIN: ReadonlySet<string> = new Set(['arrow', 'shard'])

export class RaidFight {
  readonly reactions = new Reactions()
  readonly raid: Raided
  private readonly foes: FactionId
  private last: unknown = null
  private pots: Pot[] = []
  private before: Pot[] = []
  private wait = 0
  private readonly mire = { damage: 0, slow: TOUCH + 0.1, drag: MUD.slow }
  private readonly flame = { damage: RAID.damage, burn: RAID.burn, knock: FAN.knock, dirX: 0, dirZ: 1 }

  constructor(raid: Raided) {
    this.raid = raid
    this.foes = RAID.foes[raid.walls.faction]
    this.reactions.onFan = (z) => this.lick(z)
  }

  /** Once a frame. `dt`: seconds the raid itself has moved on (none while another screen is open). */
  step(dt: number): void {
    if (!(dt > 0)) return
    this.shells()
    this.fires()
    if ((this.wait -= dt) <= 0) {
      this.wait = EVERY
      // ground that goes on burning or freezing where a shell came down
      for (const q of this.raid.walls.shots.zones) this.reactions.note(q.spec.faction, 0, q.x, q.z, q.radius, 0.4, 0, 0, EVERY * 1.6)
    }
    this.reactions.step(dt)
    if (!this.reactions.muddy) return
    for (const r of this.raid.raid.raiders) if (r.hp > 0 && r.y < MUD.high && this.reactions.mudAt(r.x, r.z)) this.raid.raid.hurt(r.id, this.mire)
  }

  /** The list is the last step's, and stays as it is while the raid stands still. */
  private shells(): void {
    const { impacts } = this.raid.walls.shots
    if (!impacts.length || impacts[0] === this.last) return
    this.last = impacts[0]
    for (const i of impacts) {
      if (PLAIN.has(i.spec.look) || i.y - this.raid.walls.space.floorAt(i.x, i.z, 0) > HIGH) continue
      const r = Math.max(1, i.spec.radius * 0.6)
      this.reactions.note(i.spec.faction, 0, i.x, i.z, r, Math.min(1, i.spec.radius / 6), 0, 1)
      // whom it comes down on is of an element too, and whoever carries a torch brings fire: one of each is enough to answer
      let foe = false
      let torch = false
      for (const o of this.raid.raid.raiders) {
        if ((o.hp <= 0 && o.dead > RAID.fresh) || Math.hypot(o.x - i.x, o.z - i.z) > i.spec.radius) continue
        if (!torch && o.kind === 'torch') this.reactions.note('flame', 1, o.x, o.z, 1, 0.5, 0, 1)
        if (!foe) this.reactions.note(this.foes, 1, o.x, o.z, 1, 0.45)
        torch ||= o.kind === 'torch'
        foe = true
      }
    }
  }

  /** A pot that is gone from the air has broken where it was thrown: fire, whoever threw it. */
  private fires(): void {
    const { pots } = this.raid.raid
    const { before } = this
    for (const p of before) if (!pots.includes(p) && p.t >= RAID.flight && p.at.startsWith('front-')) this.reactions.note('flame', 1, p.toX, p.toZ + RAID.out, RAID.pot, 0.5)
    this.before = this.pots
    this.pots = before
    this.before.length = 0
    for (const p of pots) this.before.push(p)
  }

  /** The wind blows the fire back out over the road: it is the raiders who burn, whoever lit it. */
  private lick(z: Zone): void {
    let n = 0
    for (const r of this.raid.raid.raiders) {
      if (r.hp <= 0 || n >= FAN.most || !inFan(z, r.x, r.z, r.r)) continue
      n++
      this.flame.dirX = z.dx
      this.flame.dirZ = z.dz
      this.raid.raid.hurt(r.id, this.flame)
    }
  }
}
