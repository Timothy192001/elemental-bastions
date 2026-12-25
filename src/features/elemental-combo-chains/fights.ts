// Which of the player's blows landed, and where: a one-on-one match read through the game's hooks, or the raid on the
// walkable city ("Defend") read from its public state. Neither is written to or wrapped.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { CHAIN } from './rules.ts'

/** What a fight tells. `size`: how much bigger it has to be drawn to be seen from there. */
export interface Told {
  link(x: number, y: number, z: number, size: number): void
  /** something of the player's landed that is too small for a link */
  keep(): void
  /** the chain is broken: the player was struck, or the round is over */
  broken(): void
}

export interface Fight {
  readonly faction: FactionId
  readonly raid: CityDefense | null
  /** seconds a chain waits here */
  readonly window: number
  /** False: this fight is over, or another one has begun. */
  update(dt: number, to: Told): boolean
}

export const SEEN = {
  match: {
    /** less health than this lost at once is a burn, not a blow */
    blow: 1.5,
    /** the game has counted a blow this lately (s): it was the player's (no ally's), and no guard took it. Shorter than
     *  `CHAIN.gap`, so one count is never two links */
    counted: 0.13,
    /** seconds between two looks at who is on the field: the Arena's teams have more rivals than the duel's one foe */
    roll: 0.5,
    /** seconds between two looks */
    every: 1 / 30,
  },
  raid: {
    /** arrows, spears and staffs of the garrison take 24 at most, a blow of the hero's more than this */
    blow: 28,
    /** the hero struck it, if they stand this near it out in the field (m) */
    near: 6.5,
    /** a throw this light is part of a stream: it keeps a chain going and adds nothing to it */
    light: 12,
    /** a shell is the player's when it comes down along their barrel: within this (radians) */
    barrel: 0.22,
    size: 1.7,
  },
} as const

interface Side { id: number; x: number; z: number; hp: number }
interface Unit { id: number; x: number; y: number; z: number; hp: number }
interface DuelInfo { active: boolean; phase?: string; round?: number; player?: Side; foe?: Side }

const MATCHES: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
const PHASES: ReadonlySet<string> = new Set(['intro', 'play', 'ending'])
const matchOn = (ctx: FeatureContext): boolean => MATCHES.has(ctx.mode) && PHASES.has(ctx.phase)

export class MatchFight implements Fight {
  readonly raid = null
  readonly window = CHAIN.match
  readonly faction: FactionId
  private readonly ctx: FeatureContext
  private readonly foe: number
  private round: number | undefined
  private myHp: number
  /** the health of every rival when last looked at, by their id */
  private readonly rivals = new Map<number, number>()
  private wait = 0
  private roll = 0

  private constructor(ctx: FeatureContext, d: DuelInfo, me: Side, foe: Side) {
    this.ctx = ctx
    this.faction = toFaction(ctx.element)
    this.foe = foe.id
    this.round = d.round
    this.myHp = me.hp
    this.rivals.set(foe.id, foe.hp)
  }

  /** The match that is on, or null while it is still being set up. */
  static find(ctx: FeatureContext): MatchFight | null {
    if (!matchOn(ctx)) return null
    const d = ctx.hook<DuelInfo>('duelInfo')
    return d.active && d.player && d.foe ? new MatchFight(ctx, d, d.player, d.foe) : null
  }

  update(dt: number, to: Told): boolean {
    const { ctx } = this
    const S = SEEN.match
    if (!matchOn(ctx)) return false
    if (ctx.paused || (this.wait -= dt) > 0) return true
    const gone = S.every - this.wait
    this.wait = S.every
    const d = ctx.hook<DuelInfo>('duelInfo')
    const { player: me, foe } = d
    if (!d.active || !me || foe?.id !== this.foe) return false
    const hurt = this.look(me, foe, gone)
    const taken = this.myHp - me.hp
    this.myHp = me.hp
    if (d.round !== this.round) {
      this.round = d.round
      to.broken()
      return true
    }
    if (taken >= (ctx.player()?.maxHp ?? Infinity) * CHAIN.breaks) to.broken()
    // (the game's count leaves out what a guard took. It is only asked for once health was lost: its hook measures the page)
    if (hurt && ctx.hook<{ count: { since: number } }>('punchInfo').count.since < S.counted) to.link(hurt.x, surfaceAt(hurt.x, hurt.z) + hurt.y, hurt.z, 1)
    return true
  }

  /** Who of the rivals was struck since the last look; of several, whoever is nearest to the player. */
  private look(me: Side, foe: Side, gone: number): Unit | null {
    const { ctx, rivals } = this
    if ((this.roll -= gone) <= 0) {
      this.roll = SEEN.match.roll
      // (a side of the Arena is all of one element)
      for (const f of ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots'))
        if (f.f !== ctx.element && !rivals.has(f.id)) rivals.set(f.id, ctx.hook<Unit | null>('unit', f.id)?.hp ?? 0)
    }
    let hurt: Unit | null = null
    let near = Infinity
    for (const [id, was] of rivals) {
      // (the duel's foe is in what was asked already)
      const hp = id === foe.id ? foe.hp : (ctx.hook<Unit | null>('unit', id)?.hp ?? 0)
      if (hp === was) continue
      rivals.set(id, hp)
      if (was - hp <= SEEN.match.blow) continue
      const u = ctx.hook<Unit | null>('unit', id)
      const far = u ? Math.hypot(u.x - me.x, u.z - me.z) : Infinity
      if (far >= near) continue
      near = far
      hurt = u
    }
    return hurt
  }
}

/** The raid that is being fought, or null. */
const raidOf = (ctx: FeatureContext): CityDefense | null => {
  const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

/** More raiders than this are never on the road at once (45 in the last wave, and the fallen). */
const SLOTS = 256
/** The hero's whole health out in the field. */
const WHOLE = 100

interface CityNow { faction: FactionId; defense?: { on: { x: number; y: number; z: number } } | null }

export class RaidFight implements Fight {
  readonly raid: CityDefense
  readonly window = CHAIN.raid
  readonly faction: FactionId
  private readonly ctx: FeatureContext
  /** by the raider's number: whose place it is, and their health a frame ago */
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly hp = new Float32Array(SLOTS)
  /** what came down and is counted (a held raid shows the same again) */
  private readonly told = new WeakSet<object>()
  private health: number

  constructor(ctx: FeatureContext, raid: CityDefense) {
    this.ctx = ctx
    this.raid = raid
    this.faction = ctx.hook<CityNow>('cityInfo').faction
    this.health = raid.health
  }

  static find(ctx: FeatureContext): RaidFight | null {
    const raid = raidOf(ctx)
    return raid && new RaidFight(ctx, raid)
  }

  update(_dt: number, to: Told): boolean {
    const { raid, ids, hp } = this
    const R = SEEN.raid
    if (raidOf(this.ctx) !== raid) return false
    const lost = this.health - raid.health
    this.health = raid.health
    // (a health made whole at once: they were struck down and carried inside)
    if (lost >= WHOLE * CHAIN.breaks || lost < -WHOLE / 2 || raid.raid.phase === 'lost') to.broken()
    this.thrown(to)

    let hero: { x: number; y: number; z: number } | null | undefined
    let most = 0
    let x = 0
    let y = 0
    let z = 0
    for (const r of raid.raid.raiders) {
      const i = r.id % SLOTS
      if (ids[i] !== r.id) {
        ids[i] = r.id
        hp[i] = r.hp
        continue
      }
      const took = hp[i] - r.hp
      hp[i] = r.hp
      if (took < R.blow || took <= most) continue
      // (only asked in a frame in which something landed)
      if (hero === undefined) hero = this.ctx.hook<CityNow | null>('cityInfo')?.defense?.on ?? null
      if (!hero || raid.walls.manning || raid.walls.space.isUp(hero.y) || Math.hypot(r.x - hero.x, r.z - hero.z) > R.near) continue
      most = took
      x = r.x
      y = r.y
      z = r.z
    }
    // (one blow is one link, however many it struck)
    if (most) to.link(x, y, z, 1)
    return true
  }

  /** The player's throws from the wall, and the shells of the cannon they serve. */
  private thrown(to: Told): void {
    const { walls } = this.raid
    for (const hit of walls.shots.impacts) {
      const { source, damage } = hit.spec
      if (!hit.hits || source === 'troop' || this.told.has(hit)) continue
      if (source === 'cannon') {
        const gun = walls.manning
        if (!gun) continue
        const off = Math.atan2(hit.x - gun.x, hit.z - gun.z) - gun.out - gun.yaw
        if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > SEEN.raid.barrel) continue
      }
      this.told.add(hit)
      if (damage < SEEN.raid.light) to.keep()
      else to.link(hit.x, walls.space.floorAt(hit.x, hit.z, 0), hit.z, SEEN.raid.size)
    }
  }
}
