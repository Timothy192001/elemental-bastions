// The raid on the walkable city ("Defend") with trebuchets behind its ranks. The raid already has battering rams of its own,
// so only the trebuchets are added. `CityDefense` has no door for them: its `update` is laid over on that one object, and each
// engine has a stand-in among the raiders, so wall cannons, throws, archers, sorties and the hero find it like anybody else.
import { FACTION_IDS } from '../../bases/core/index.ts'
import { RAID, RAIDERS, type CityDefense, type DefenseSound, type Raid, type Raider } from '../../bases/integration/city-defense/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { EMBERS, SHOTS, ShotField, TREBUCHET, WRECK, inShot, makeEngine, roll, stands, type Engine, type Shot } from './rules.ts'

export const RAID_TRAIN = {
  /** trebuchets in the first wave, in the last, and in those between; seconds into it */
  first: 0,
  last: 2,
  more: 1,
  joins: 3,
  /** blades of the wave who stay behind to serve it: they do not come to the gate, so the raid weighs what it did */
  crew: 4,
  /** where they come from and stand, m before the city's middle and to a side */
  from: 108,
  stand: 70,
  aside: 17,
  hp: 240,
  /** past any number the raid gives out, and any champion's */
  id: 910_000,
  /** with nobody else left to fight for, its crew goes home after so many seconds: no wave hangs on it */
  alone: 10,
  /** a shot on a defender against one on the hero, and how many it finds */
  guard: 0.5,
  most: 2,
} as const

/** (how many waves a raid has is another feature's to change: read as it goes) */
export const raidTrebuchets = (wave: number, waves: number = RAID.waves): number => (wave >= waves ? RAID_TRAIN.last : wave > 1 ? RAID_TRAIN.more : RAID_TRAIN.first)

/** The raid's features know a stand-in by health no raider of its own has. */
const STAND_IN = 1e6
const HERO = 0
const LANDS = { flame: 'boom', tide: 'shatter', stone: 'quake', gale: 'thump' } as const satisfies Record<(typeof FACTION_IDS)[number], Cue>

type Draw = (raid: { raiders: Raider[]; pots: Raid['pots'] }, ...rest: unknown[]) => void
/** What is reached of the raid by name; a part that is gone one day is simply not used. */
interface Inside {
  o?: { onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
  hero?: { x: number; y: number; z: number } | null
  time?: number
  manStruck?: (id: number, damage: number) => void
  looks?: { update: Draw }
}

export class RaidTrain {
  readonly defense: CityDefense
  readonly engines: Engine[] = []
  readonly shots: ShotField
  /** for whoever draws them: a shot has come down */
  onLand: (s: Shot) => void = () => undefined
  beaten = 0
  private readonly proxies = new Map<Engine, Raider>()
  private readonly unseen = new Set<Raider>()
  private readonly inside: Inside
  private readonly own: CityDefense['update']
  private readonly wrapped: CityDefense['update']
  private readonly undraw: () => void
  private clock: number
  private wave = 0
  private t = 0
  private alone = 0
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    const inside = (this.inside = defense as unknown as Inside)
    this.clock = inside.time ?? 0
    this.shots = new ShotField(RAIDERS[defense.walls.faction], {
      aim: (e, s) => this.aim(e, s),
      ground: defense.walls.space.ground,
      release: (e) => this.sound({ by: 'siege', cue: 'creak', size: 1.2 }, e),
      land: (s) => this.land(s),
      burn: (s) => {
        const h = inside.hero
        if (h && this.hits(s, h)) inside.manStruck?.call(defense, HERO, EMBERS.damage)
      },
    })
    this.undraw = this.hide()
    this.own = defense.update
    this.wrapped = (dt, f) => {
      this.own.call(defense, dt, f)
      if (this.gone || inside.time === undefined) return
      // (the raid's own clock: held up, it stands still for everybody)
      const step = Math.min(0.1, Math.max(0, inside.time - this.clock))
      this.clock = inside.time
      if (step > 0) this.step(step)
    }
    defense.update = this.wrapped
  }

  /** The raid would draw a stand-in as a ram. */
  private hide(): () => void {
    const { looks } = this.inside
    const was = looks?.update
    if (!looks || !was) return () => undefined
    const own = Object.hasOwn(looks, 'update')
    const mine: Draw = (raid, ...rest) => {
      was.call(looks, this.unseen.size ? { raiders: raid.raiders.filter((r) => !this.unseen.has(r)), pots: raid.pots } : raid, ...rest)
    }
    looks.update = mine
    return () => {
      if (looks.update !== mine) return
      if (own) looks.update = was
      else delete (looks as Partial<typeof looks>).update
    }
  }

  private step(dt: number): void {
    const { raid } = this.defense
    if (raid.wave !== this.wave) {
      this.wave = raid.wave
      this.t = this.alone = 0
    }
    if (raid.phase === 'wave') {
      const before = this.t
      this.t += dt
      if (before < RAID_TRAIN.joins && this.t >= RAID_TRAIN.joins) for (let i = 0; i < raidTrebuchets(raid.wave); i++) this.enter(i)
    }
    if (raid.phase === 'lost') return this.shots.clear()
    let standing = 0
    for (const e of this.engines) {
      this.work(e, dt)
      if (stands(e)) standing++
    }
    this.shots.step(dt)
    // (without a wave to belong to they go: whoever ended it, ended them)
    this.alone = standing && raid.remaining <= standing ? this.alone + dt : 0
    if (this.alone > RAID_TRAIN.alone || (standing && raid.phase !== 'wave')) for (const e of this.engines) if (stands(e)) this.proxies.get(e)!.hp = 0
  }

  private enter(i: number): void {
    const x = ((this.wave + i) % 2 ? 1 : -1) * RAID_TRAIN.aside
    const e = makeEngine(this.engines.length, 'trebuchet', [{ x: x * 0.55, z: RAID_TRAIN.from }, { x, z: RAID_TRAIN.stand }], Math.PI, 1)
    e.hp = RAID_TRAIN.hp
    const { garrison } = this.defense.walls
    const r = {
      id: RAID_TRAIN.id + e.index, kind: 'ram', role: 'guard', post: null, x: e.x, y: 0, z: e.z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, r: TREBUCHET.radius,
      // (gunners go for it before the men on the road only when told to: "Focus")
      get breacher() { return garrison.breachersFirst },
      set breacher(_: boolean) { /* not theirs to say */ },
      hp: RAID_TRAIN.hp, most: STAND_IN, slow: 0, drag: 0, stun: 9, burn: 0, wait: 9, since: 9, dead: 0, stride: 0, lane: x, arrived: false,
    } as Raider
    // (whoever is still on the road)
    const { owed } = this.defense.raid as unknown as { owed?: string[] }
    for (let n = RAID_TRAIN.crew, k = (owed?.length ?? 0) - 1; owed && n && k >= 0; k--) if (owed[k] === 'blade') {
      owed.splice(k, 1)
      n--
    }
    this.engines.push(e)
    this.proxies.set(e, r)
    this.unseen.add(r)
    this.defense.raid.raiders.push(r)
    this.sound({ by: 'siege', cue: 'creak', size: 1.4 }, e)
  }

  private work(e: Engine, dt: number): void {
    if (e.state === 'gone') return
    const r = this.proxies.get(e)!
    e.t += dt
    if (e.state === 'down') {
      if (e.t > WRECK.gone) {
        e.state = 'gone'
        this.release(r)
      }
      return
    }
    e.hp = r.hp
    if (r.hp <= 0) {
      this.shots.drop(e)
      e.state = 'down'
      e.t = 0
      this.beaten++
      return this.sound({ by: 'siege', cue: 'collapse', size: 0.8 }, e)
    }
    if (e.state === 'rolling') roll(e, dt)
    else this.shots.work(e, dt)
    // (the raid leaves a stunned raider where it is; no blow shoves an engine)
    r.stun = 9
    r.x = e.x
    r.z = e.z
    r.vx = r.vz = r.vy = r.y = 0
  }

  /** The hero wherever they stand, on the wall or before it; else the defender nearest to it. */
  private aim(e: Engine, out: Shot): boolean {
    const h = this.inside.hero
    let at: { x: number; y: number; z: number } | null = null
    let best: number = TREBUCHET.far
    const { garrison } = this.defense.walls
    if (h && h.z > 30 && e.thrown % 3 !== 2) at = h
    else for (const s of garrison.living) {
      const d = Math.hypot(s.x - e.x, s.z - e.z)
      if (d < best) [best, at] = [d, s]
    }
    if (!at || Math.hypot(at.x - e.x, at.z - e.z) < TREBUCHET.near) return false
    out.x = at.x
    out.y = at.y
    out.z = at.z
    return true
  }

  private hits(s: Shot, q: { x: number; y: number; z: number }): boolean {
    return inShot(s, q.x, q.z, 0.3) && Math.abs(q.y - s.y) < 2.2
  }

  private land(s: Shot): void {
    const { defense, inside } = this
    const { damage } = SHOTS[this.shots.faction]
    this.sound({ by: 'element', cue: LANDS[this.shots.faction], size: 1.2 }, s)
    if (inside.hero && this.hits(s, inside.hero)) inside.manStruck?.call(defense, HERO, damage)
    const { living } = defense.walls.garrison
    let n = 0
    for (const q of living) if (n < RAID_TRAIN.most && this.hits(s, q)) {
      n++
      defense.walls.garrison.hurt(q.id, damage * RAID_TRAIN.guard)
    }
    this.onLand(s)
  }

  private sound(s: DefenseSound, at: { x: number; z: number }): void {
    this.inside.o?.onSound?.(s, at)
  }

  private release(r: Raider): void {
    const { raiders } = this.defense.raid
    const i = raiders.indexOf(r)
    if (i >= 0) raiders.splice(i, 1)
    this.unseen.delete(r)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const r of this.proxies.values()) this.release(r)
    this.shots.clear()
    // (back to what was there before, unless somebody has laid theirs over ours since)
    if (this.defense.update === this.wrapped) this.defense.update = this.own
    this.undraw()
  }
}
