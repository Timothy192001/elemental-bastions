// Where and how hard a blow landed, read from the fight that is on: a one-on-one match through its hook, or the raid on the
// walkable city ("Defend") from its public state. Neither is written to or wrapped.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { RAIDERS, type CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import type { Ground } from './pool.ts'
import { HIT, SKID, hardness } from './rules.ts'

/** Told of a blow at (x, y, z), struck along (dx, dz), a unit vector, `hard` 0-1. */
export type Land = (by: FactionId, x: number, y: number, z: number, dx: number, dz: number, hard: number, size: number) => void

/** Told of somebody whom a blow drives over the ground at (x, y, z), going (dx, dz), a unit vector, at `speed` m/s. */
export type Scrape = (by: FactionId, x: number, y: number, z: number, dx: number, dz: number, speed: number) => void

export interface Fight {
  readonly ground: Ground
  /** False: this fight is over, or another one has begun. */
  update(dt: number, land: Land, scrape: Scrape): boolean
}

interface Stands { y: number; stunT: number; downT: number; grounded: boolean }

/** One fighter after a hard blow: are they driven back by it? */
class Skid {
  private left = 0
  private age = 0
  private count = 0
  private gone = 0
  private x = 0
  private z = 0
  private dx = 0
  private dz = 1
  private by: FactionId = 'stone'

  struck(by: FactionId, x: number, z: number, dx: number, dz: number): void {
    this.left = SKID.time
    this.age = this.count = this.gone = 0
    this.by = by
    this.x = x
    this.z = z
    this.dx = dx
    this.dz = dz
  }

  /** `dt` since the last look, and where they are now. */
  look(dt: number, ctx: FeatureContext, side: Side, scrape: Scrape): void {
    if (this.left <= 0) return
    this.left -= dt
    this.age += dt
    const mx = side.x - this.x
    const mz = side.z - this.z
    this.x = side.x
    this.z = side.z
    const along = mx * this.dx + mz * this.dz
    if (along < SKID.speed * dt || along > SKID.leap || this.count >= SKID.most) return
    const u = ctx.hook<Stands | null>('unit', side.id)
    if (!u?.grounded || (this.age > SKID.own && u.stunT <= 0 && u.downT < 0)) return
    this.gone += along
    if (this.count && this.gone < SKID.each) return
    this.gone = 0
    this.count++
    scrape(this.by, side.x, surfaceAt(side.x, side.z) + u.y, side.z, this.dx, this.dz, along / dt)
  }
}

interface Side { id: number; x: number; z: number; hp: number }
interface DuelInfo { active: boolean; player?: Side; foe?: Side & { maxHp: number } }

const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
const PHASES: ReadonlySet<string> = new Set(['intro', 'play', 'ending'])
/** Is there a match for us? (cheap: asked every frame) */
export const duelOn = (ctx: FeatureContext): boolean => DUELS.has(ctx.mode) && PHASES.has(ctx.phase)

export class DuelFight implements Fight {
  readonly ground: Ground = (x, z) => surfaceAt(x, z)
  private readonly ctx: FeatureContext
  private readonly me: number
  private readonly foe: number
  private readonly theirs: FactionId
  private myHp: number
  private foeHp: number
  private wait = 0
  private since = 0
  private readonly mySkid = new Skid()
  private readonly foeSkid = new Skid()

  private constructor(ctx: FeatureContext, me: Side, foe: Side) {
    this.ctx = ctx
    this.me = me.id
    this.foe = foe.id
    this.myHp = me.hp
    this.foeHp = foe.hp
    this.theirs = toFaction(ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((f) => f.id === foe.id)?.f ?? ctx.element)
  }

  /** The match that is on, or null while it is still being set up. */
  static find(ctx: FeatureContext): DuelFight | null {
    if (!duelOn(ctx)) return null
    const d = ctx.hook<DuelInfo>('duelInfo')
    return d.active && d.player && d.foe ? new DuelFight(ctx, d.player, d.foe) : null
  }

  update(dt: number, land: Land, scrape: Scrape): boolean {
    const { ctx } = this
    if (!duelOn(ctx)) return false
    if (ctx.paused) return true
    this.since += dt
    if ((this.wait -= dt) > 0) return true
    this.wait = HIT.every
    const passed = this.since
    this.since = 0
    const { active, player: me, foe } = ctx.hook<DuelInfo>('duelInfo')
    if (!active || me?.id !== this.me || foe?.id !== this.foe) return false
    const dealt = this.foeHp - foe.hp
    const taken = this.myHp - me.hp
    this.foeHp = foe.hp
    this.myHp = me.hp
    this.foeSkid.look(passed, ctx, foe, scrape)
    this.mySkid.look(passed, ctx, me, scrape)
    if (dealt > HIT.duel) this.land(land, toFaction(ctx.element), me, foe, hardness(dealt, foe.maxHp), this.foeSkid)
    if (taken > HIT.duel) this.land(land, this.theirs, foe, me, hardness(taken, ctx.player()?.maxHp ?? foe.maxHp), this.mySkid)
    return true
  }

  private land(land: Land, by: FactionId, from: Side, on: Side, hard: number, skid: Skid): void {
    const far = Math.hypot(on.x - from.x, on.z - from.z) || 1
    const dx = (on.x - from.x) / far
    const dz = (on.z - from.z) / far
    const up = this.ctx.hook<{ y: number } | null>('unit', on.id)?.y ?? 0
    const x = on.x - dx * HIT.skin
    const z = on.z - dz * HIT.skin
    if (hard >= SKID.hard) skid.struck(by, on.x, on.z, dx, dz)
    land(by, x, surfaceAt(x, z) + up + HIT.chest, z, dx, dz, hard, 1)
  }
}

/** The raid that is being fought, or null. */
export const raidOf = (ctx: FeatureContext): CityDefense | null => {
  const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

/** More raiders than this are never on the road at once (45 in the last wave, and the fallen). */
const SLOTS = 256
/** the hero's whole health out in the field, and where the wall's shots come from when it was not the hero's blow */
const WHOLE = 100
const WALL = 40

/** `on`: the hero of the raid, on the ramparts or out in the field */
interface CityNow { faction: FactionId; defense?: { on: { x: number; y: number; z: number } } | null }

export class RaidFight implements Fight {
  readonly raid: CityDefense
  readonly ground: Ground
  private readonly ctx: FeatureContext
  private readonly mine: FactionId
  /** by the raider's number: whose place it is, their health a frame ago, and seconds until they are shown struck again */
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly hp = new Float32Array(SLOTS)
  private readonly wait = new Float32Array(SLOTS)
  private health: number

  constructor(ctx: FeatureContext, raid: CityDefense) {
    this.ctx = ctx
    this.raid = raid
    this.mine = ctx.hook<CityNow>('cityInfo').faction
    this.health = raid.health
    this.ground = (x, z, at) => raid.walls.space.floorAt(x, z, at)
  }

  update(dt: number, land: Land): boolean {
    const { raid, ids, hp, wait } = this
    if (raidOf(this.ctx) !== raid) return false
    const lost = this.health - raid.health
    this.health = raid.health
    let hero: { x: number; y: number; z: number } | null | undefined
    let shown = 0
    for (const r of raid.raid.raiders) {
      const i = r.id % SLOTS
      if (ids[i] !== r.id) {
        ids[i] = r.id
        hp[i] = r.hp
        wait[i] = 0
        continue
      }
      wait[i] -= dt
      const took = hp[i] - r.hp
      hp[i] = r.hp
      if (took < HIT.raid || wait[i] > 0 || shown >= HIT.most) continue
      // (only asked in a frame in which something landed)
      if (hero === undefined) hero = this.hero()
      const near = hero ? Math.hypot(r.x - hero.x, r.z - hero.z) : 0
      if (near > HIT.far) continue
      wait[i] = HIT.again
      shown++
      const own = hero && near < HIT.near && !raid.walls.space.isUp(hero.y)
      const fx = r.x - (own ? hero!.x : r.x * 0.5)
      const fz = r.z - (own ? hero!.z : WALL)
      const far = Math.hypot(fx, fz) || 1
      const skin = r.kind === 'ram' ? r.r : HIT.skin
      land(this.mine, r.x - (fx / far) * skin, r.y + HIT.chest, r.z - (fz / far) * skin, fx / far, fz / far, hardness(took, WHOLE), own ? 1 : HIT.size)
    }
    if (lost > HIT.raid) this.struck(lost, land)
    return true
  }

  private hero(): { x: number; y: number; z: number } | null {
    return this.ctx.hook<CityNow | null>('cityInfo')?.defense?.on ?? null
  }

  /** The hero is struck: by whichever blade is nearest. */
  private struck(lost: number, land: Land): void {
    const { raid, mine } = this
    const hero = this.hero()
    if (!hero) return
    let near = Infinity
    let dx = 0
    let dz = -1
    for (const r of raid.raid.raiders) {
      const d = Math.hypot(hero.x - r.x, hero.z - r.z)
      if (r.hp <= 0 || d >= near || d < 1e-3) continue
      near = d
      dx = (hero.x - r.x) / d
      dz = (hero.z - r.z) / d
    }
    const x = hero.x - dx * HIT.skin
    const z = hero.z - dz * HIT.skin
    land(RAIDERS[mine], x, hero.y + HIT.chest, z, dx, dz, hardness(lost, WHOLE), 1)
  }
}
