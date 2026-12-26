// The champions over one raid ("Defend" in the walkable city). `CityDefense` has no door for them and is not changed: its
// `update` is laid over on this one object, so they go by the raid's own clock. The raid only knows raiders, so a champion
// has a stand-in among them: cannons, throws, traps, fists and the garrison find it there, and what they take off its
// health is the champion's. Taken off again in `dispose`.
import { FACTION_IDS } from '../../bases/core/index.ts'
import type { BossSetup, BossTarget } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { RAID, RAIDERS, type CityDefense, type DefenseSound, type Raid, type Raider } from '../../bases/integration/city-defense/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { Champion } from './champion.ts'
import { CoinBurst } from './coins.ts'
import type { ChampionFight } from './fight.ts'
import { payBounty } from './ledger.ts'
import { Plate } from './plate.ts'
import { CHAMPIONS, rankOf, thin, type Rank } from './rules.ts'

type Drawn = { raiders: Raider[]; pots: Raid['pots'] }
type Draw = (raid: Drawn, ...rest: unknown[]) => void

/** What is reached of the raid by name; a part that is gone one day is simply not used. */
interface Inside {
  o?: { quality?: 'low' | 'medium' | 'high'; seed?: number; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
  hero?: { x: number; y: number; z: number } | null
  time?: number
  manStruck?: (id: number, damage: number) => void
  gateStruck?: (damage: number, ram: boolean, at: Raider) => void
  looks?: { update: Draw }
}

/** The raid's own number for the hero. */
const HERO = 0
/** The orders' bar knows a champion by health no ram has (`siege-commander-orders`). */
const MOST = 1e6
/** s into the wave */
const THINNED = 0.25
const IMPACT = { flame: 'boom', tide: 'shatter', stone: 'quake', gale: 'thump' } as const satisfies Record<(typeof FACTION_IDS)[number], Cue>
const WINDUP = { flame: 'ignite', tide: 'crack', stone: 'groan', gale: 'blade' } as const satisfies Record<(typeof FACTION_IDS)[number], Cue>

/** A raider whose place and health are the champion's own. It never walks, strikes or is drawn. */
export function standIn(f: ChampionFight, marked: () => boolean = () => true): Raider {
  const nothing = (): void => undefined
  const own = (get: () => number, set: (v: number) => void = nothing): PropertyDescriptor => ({ get, set, enumerable: true })
  return Object.defineProperties({
    id: CHAMPIONS.id + f.rank, kind: 'ram', role: 'guard', post: null, r: f.radius, most: MOST,
    slow: 0, drag: 0, burn: 0, wait: 9, since: 9, dead: 0, stride: 0, lane: 0, arrived: false,
  }, {
    x: own(() => f.x), y: own(() => f.y), z: own(() => f.z), yaw: own(() => f.yaw), vx: own(() => 0), vy: own(() => 0), vz: own(() => 0),
    // (the raid leaves a stunned raider standing)
    stun: own(() => 9),
    // (gunners who are not told to go for it shoot at whoever is nearest: else the rest would have the gate to themselves)
    breacher: { get: marked, set: nothing, enumerable: true },
    hp: own(() => f.hp, (hp) => void f.hurt(f.hp - hp)),
  }) as unknown as Raider
}

export class SiegeChampions {
  readonly defense: CityDefense
  readonly champion: Champion
  readonly plate: Plate
  readonly coins = new CoinBurst()
  /** who is out there now */
  proxy: Raider | null = null
  /** felled in this raid, and the Coins they paid */
  felled = 0
  earned = 0
  private readonly inside: Inside
  private readonly still: () => boolean
  private readonly own: CityDefense['update']
  private readonly wrapped: CityDefense['update']
  private readonly undraw: () => void
  /** whom it sees: the list and what is in it are the same each frame */
  private readonly targets: BossTarget[] = []
  private readonly gate: BossTarget
  private readonly man: BossTarget = { id: HERO, kind: 'hero', x: 0, z: 0, r: 0.45, airborne: false }
  private readonly guards: BossTarget[] = []
  private compiled = false
  private gone = false
  private clock: number
  private wave = 0
  /** s of this wave */
  private t = 0

  constructor(defense: CityDefense, still: () => boolean = () => false) {
    this.defense = defense
    this.still = still
    const inside = (this.inside = defense as unknown as Inside)
    this.clock = inside.time ?? 0
    this.gate = { id: 'gate', kind: 'wall', x: 0, z: defense.walls.space.plan.gate.maxZ, r: 4 }
    this.champion = new Champion(defense.group, inside.o?.quality === 'high' ? 'medium' : 'low', this.setup(1))
    this.plate = new Plate(RAIDERS[defense.walls.faction])
    defense.group.add(this.plate.mesh, this.coins.mesh)
    this.undraw = this.hideStandIn()
    this.own = defense.update
    this.wrapped = (dt, f) => {
      this.own.call(defense, dt, f)
      // (somebody's wrapping may have outlived ours; and a raid held up stands still, whoever holds it)
      if (this.gone || inside.time === undefined) return
      const step = Math.min(0.1, Math.max(0, inside.time - this.clock))
      this.clock = inside.time
      if (step > 0) this.step(step)
    }
    defense.update = this.wrapped
  }

  /** The raid would draw it as a ram. */
  private hideStandIn(): () => void {
    const { looks } = this.inside
    const was = looks?.update
    if (!looks || !was) return () => undefined
    const own = Object.hasOwn(looks, 'update')
    // (what the raid draws from is read and let go within the call: one list does for every frame)
    const seen: Drawn = { raiders: [], pots: [] }
    const mine: Draw = (raid, ...rest) => {
      const { proxy } = this
      if (!proxy) return was.call(looks, raid, ...rest)
      seen.pots = raid.pots
      seen.raiders.length = 0
      for (const r of raid.raiders) if (r !== proxy) seen.raiders.push(r)
      was.call(looks, seen, ...rest)
    }
    looks.update = mine
    return () => {
      if (looks.update !== mine) return
      if (own) looks.update = was
      else delete (looks as Partial<typeof looks>).update
    }
  }

  private setup(rank: Rank): BossSetup {
    const { from, side, stop } = CHAMPIONS
    const x = rank % 2 ? side : -side
    return {
      faction: RAIDERS[this.defense.walls.faction], seed: (this.inside.o?.seed ?? 1) * 31 + rank, x, z: from, yaw: Math.PI, goal: { x: x * 0.8, z: stop },
      collide: (p) => {
        p.x = Math.max(-36, Math.min(36, p.x))
        p.z = Math.max(stop - 0.6, Math.min(RAID.from + 6, p.z))
      },
      onDefeat: () => this.beaten(rank),
    }
  }

  private step(dt: number): void {
    const { raid } = this.defense
    this.compile()
    this.coins.update(dt)
    if (raid.wave !== this.wave) {
      this.wave = raid.wave
      this.t = 0
    }
    const rank = rankOf(raid.wave)
    if (raid.phase === 'wave') {
      const { owed } = raid as unknown as { owed?: string[] }
      // (not in its first moment: `combat-siege` chooses the wave's men then)
      if (this.t < THINNED && this.t + dt >= THINNED && Array.isArray(owed)) {
        thin(owed, rank ? CHAMPIONS.ranks[rank].instead : raid.wave === RAID.waves ? this.felled * CHAMPIONS.cowed : 0)
      }
      this.t += dt
    }
    if (!this.proxy && raid.phase === 'wave' && rank && this.t - dt < CHAMPIONS.joins && this.t >= CHAMPIONS.joins) this.enter(rank)
    if (!this.proxy) return
    const { champion, plate } = this
    const { fight } = champion
    // (the gate is down: it has done what it came for, and the raid's last page has the word)
    if (raid.phase === 'lost' && fight.alive) return plate.hide()
    for (const e of champion.update(dt, this.look())) {
      if (e.type === 'telegraph') this.sound(WINDUP[fight.faction], 0.9)
      else if (e.type === 'impact') this.sound(IMPACT[fight.faction], e.first ? 1.1 : 0.6)
      else if (e.type === 'footfall') this.sound('thump', 0.45)
      else if (e.type === 'enraged') this.sound('groan', 1.1)
      else if (e.type === 'broken') this.sound('crumble', 1)
      else if (e.type === 'hit') this.deal(e.target, e.damage)
    }
    plate.update(dt, fight, champion.top, this.still())
    if (champion.gone) this.leave()
  }

  /** Its shaders are asked for long before it comes. */
  private compile(): void {
    const { view } = this.plate
    if (this.compiled || !view) return
    this.compiled = true
    const { renderer, scene, camera } = view
    if (!this.proxy) this.plate.mesh.visible = false
    try {
      for (const o of [this.champion.model.root, this.champion.fx.root, this.coins.mesh]) renderer.compile(o, camera, scene)
    } catch (e) {
      console.warn('siege-champion-bosses: compiled when first drawn.', e)
    }
  }

  private enter(rank: Rank): void {
    this.champion.enter(rank, this.setup(rank))
    this.plate.name(rank)
    this.plate.mesh.visible = true
    this.proxy = standIn(this.champion.fight, () => this.defense.walls.garrison.breachersFirst)
    this.defense.raid.raiders.push(this.proxy)
    this.sound(WINDUP[this.champion.fight.faction], 1.4)
  }

  private look(): BossTarget[] {
    const { targets, gate, man, guards } = this
    const { space, garrison } = this.defense.walls
    const { hero } = this.inside
    targets.length = 0
    targets.push(gate)
    if (hero && hero.z > gate.z && !space.isUp(hero.y)) {
      man.x = hero.x
      man.z = hero.z
      man.airborne = hero.y > 0.5
      targets.push(man)
    }
    let n = 0
    for (const s of garrison.soldiers) {
      if (s.hp <= 0 || s.z <= gate.z || space.isUp(s.y)) continue
      const t = (guards[n++] ??= { id: 0, kind: 'guard', x: 0, z: 0, r: 0.45 })
      t.id = s.id
      t.x = s.x
      t.z = s.z
      targets.push(t)
    }
    return targets
  }

  private deal(t: BossTarget, damage: number): void {
    const { defense, inside } = this
    if (t.kind === 'wall') inside.gateStruck?.call(defense, damage * CHAMPIONS.gate, true, this.proxy!)
    else if (t.kind === 'hero') inside.manStruck?.call(defense, HERO, damage * CHAMPIONS.hero)
    else defense.walls.garrison.hurt(Number(t.id), damage)
  }

  private beaten(rank: Rank): void {
    const { fight } = this.champion
    const paid = payBounty(rank)
    this.felled++
    this.earned += paid
    this.plate.bounty(rank, paid)
    if (paid && !this.still()) this.coins.burst(fight.x, fight.z, 1.6, paid)
    this.sound('crumble', 1.3)
  }

  private sound(cue: Cue, size: number): void {
    const { x, z } = this.champion.fight
    this.inside.o?.onSound?.({ by: 'element', cue, size }, { x, z })
  }

  private leave(): void {
    const { raiders } = this.defense.raid
    const i = this.proxy ? raiders.indexOf(this.proxy) : -1
    if (i >= 0) raiders.splice(i, 1)
    this.proxy = null
    this.champion.show(false)
    this.plate.hide()
  }

  /** For scripts and tests. */
  info() {
    const { fight } = this.champion
    const f = this.proxy && fight
    return {
      now: f && { rank: f.rank, state: f.state, attack: f.attack?.name ?? null, charge: f.charge, hp: f.hp / f.maxHp, x: f.x, z: f.z },
      words: this.plate.words, felled: this.felled, earned: this.earned, compiled: this.compiled,
    }
  }

  dispose(): void {
    if (this.gone) return
    this.leave()
    this.gone = true
    // (back to what was there before, unless somebody has laid theirs over ours since)
    if (this.defense.update === this.wrapped) this.defense.update = this.own
    this.undraw()
    this.champion.dispose()
    this.plate.dispose()
    this.coins.dispose()
  }
}
