// The engines of one War Gate siege, Attack or Defend (pure: whoever draws them reads `engines` and `shots`). The attackers'
// rams roll up the gate road and batter the gate; the trebuchets are the player's enemy's: brought up behind the assault when
// the player defends, standing before the wall when the player attacks. The match has no rules for them, so on this one match
// `heroTargets` and `strikeAt` are laid over: fists and moves find an engine as they find a soldier. What the engines do goes
// through the match's own doors. The base's turrets fire on what comes near, and squads break what they reach.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroTarget, SiegeSide } from '../../bases/integration/stage3/types.ts'
import { isOpen, laneAt } from '../../bases/siege/field/index.ts'
import { wallPart } from '../../bases/siege/walls/index.ts'
import { EMBERS, RAM, SHOTS, ShotField, TREBUCHET, WRECK, batter, inShot, makeEngine, radiusOf, roll, stands, type Engine, type EngineKind, type Point, type Shot } from './rules.ts'

export const TRAIN = {
  /** Waves of a siege, which counts none itself: seconds into the fight, or the share of attackers fallen. */
  waves: [{ after: 4, lost: 0 }, { after: 35, lost: 0.15 }, { after: 70, lost: 0.34 }],
  /** What comes with each. The defenders' trebuchets stand from the start and begin with these waves. */
  rams: [1, 0, 1],
  trebuchets: [1, 0, 1],
  standing: [1, 2],
  /** m before the wall: the attackers' trebuchets, the defenders' */
  stand: { attacker: 34, defender: 9 },
  /** The base's turrets: seconds between two shots at an engine, how far, damage of each, and against a standing trebuchet. */
  guns: { every: 2, reach: 40, damage: 11 },
  /** Soldiers at an engine: seconds between two counts, how near, damage a second each, and how many find room. */
  crews: { every: 0.5, reach: 5, far: 13, near: 5.5, thrown: 1.4, most: 6 },
  /** A hero's blow on timber counts this much; a shot's on a hero before the siege's own measure, and on a soldier. */
  timber: 1.5,
  hero: 3,
  guard: 1.1,
  /** soldiers one shot fells or wounds at most */
  most: 3,
} as const

/** Their numbers among what a hero can strike: past the match's own (`AT` in match.ts) and the champion's. */
export const ENGINE_ID = 340_000
/** Their crews among the followers' keys (`FOLLOWER_KEYS`), past any army's. */
const CREW_KEY = 940_000
const CREW: Readonly<Record<EngineKind, readonly (readonly [number, number])[]>> = {
  ram: [[-1.75, 1.1], [1.75, 1.1], [-1.75, -1.1], [1.75, -1.1]],
  trebuchet: [[-1.9, -1.6], [1.9, -1.6]],
}
/** What the siege already draws, sounds and shakes for each element: a trap's burst. */
const LIKE: Readonly<Record<FactionId, string>> = { flame: 'lava-pit', tide: 'frost-snare', stone: 'stone-spikes', gale: 'wind-mine' }
/** The front wall's stretches among the match's targets are this tall; turrets are not. */
const WALL_TALL = 7

interface Placed {
  e: Engine
  side: SiegeSide
  target: HeroTarget
  crew: Figure[]
}

type Doors = Pick<SiegeMatch, 'heroTargets' | 'strikeAt'>

export class SiegeTrain implements Followers {
  readonly match: SiegeMatch
  /** the player's side */
  readonly player: SiegeSide
  readonly foe: SiegeSide
  /** whose shots they are */
  readonly faction: FactionId
  readonly figures: Figure[] = []
  readonly engines: Engine[] = []
  readonly shots: ShotField
  /** engines beaten, and what the rams took from the gate (0..1) */
  readonly beaten: Record<EngineKind, number> = { ram: 0, trebuchet: 0 }
  gate = 0
  wave = 0
  private readonly placed: Placed[] = []
  private readonly own: Doors
  private readonly laid: Doors
  private readonly ids: number[] = []
  private gunsIn = 0
  private crewsIn = 0
  private over = false
  private gone = false

  constructor(m: SiegeMatch, player: SiegeSide) {
    this.match = m
    this.player = player
    this.foe = player === 'attacker' ? 'defender' : 'attacker'
    this.faction = m.o[this.foe]
    this.shots = new ShotField(this.faction, {
      aim: (e, s) => this.aim(e, s),
      ground: m.o.groundAt ?? (() => 0),
      release: (e) => this.tell('triggered', e.x, e.z),
      land: (s) => this.land(s),
      burn: (s) => {
        const h = m.hero
        if (h?.up && inShot(s, h.x, h.z)) m.onHero(EMBERS.damage * TRAIN.hero, s.x, s.z, 0)
      },
    })
    this.own = { heroTargets: m.heroTargets, strikeAt: m.strikeAt }
    this.laid = {
      heroTargets: (side) => {
        const list = this.own.heroTargets.call(m, side) as HeroTarget[]
        if (!this.gone) for (const p of this.placed) if (p.side !== side && stands(p.e)) list.push(p.target)
        return list
      },
      strikeAt: (side, id, damage, ...rest) => {
        const p = this.placed[id - ENGINE_ID]
        if (!p) return this.own.strikeAt.call(m, side, id, damage, ...rest)
        return !this.gone && p.side !== side && this.hurt(p, damage * TRAIN.timber)
      },
    }
    m.heroTargets = this.laid.heroTargets
    m.strikeAt = this.laid.strikeAt
    if (this.foe === 'defender') for (const x of [21, -21]) this.stand(this.free(x, FACE - TRAIN.stand.defender))
  }

  // ---- who comes ----

  step(dt: number): void {
    const { match: m } = this
    if (this.gone || !(dt > 0)) return
    if (m.phase === 'intro_cutscene') return
    if (!this.over && (m.result || m.stage !== 'outer')) this.end()
    if (!this.over) this.muster()
    for (const p of this.placed) this.work(p, dt)
    this.shots.step(dt)
    if (!this.over) {
      if ((this.gunsIn -= dt) <= 0) this.guns()
      if ((this.crewsIn -= dt) <= 0) this.melee()
    }
    this.crews(dt)
  }

  private muster(): void {
    const { match: m } = this
    const next = TRAIN.waves[this.wave]
    if (!next) return
    const { left, total } = m.own('attacker')
    if (m.stage1Time < next.after && (!next.lost || !total || 1 - left / total < next.lost)) return
    const i = this.wave++
    for (let n = 0; n < TRAIN.rams[i]; n++) this.ram()
    if (this.foe === 'attacker') for (let n = 0; n < TRAIN.trebuchets[i]; n++) this.bring()
  }

  private ram(): void {
    const side = this.engines.filter((e) => e.kind === 'ram').length % 2 ? 1 : -1
    const road = this.match.ground.field.lanes.center.line
    const way = road.slice(0, -1).map((p) => ({ x: p.x + side * RAM.aside, z: p.z }))
    way.push({ x: side * RAM.aside, z: FACE - RAM.stop })
    const e = this.add(makeEngine(this.engines.length, 'ram', way, 0), 'attacker')
    e.rolled = RAM.ahead
    roll(e, 1e-6)
  }

  /** The attackers' trebuchet: up the gate road with everybody else, then off it to a place of its own. */
  private bring(): void {
    const at = this.free(this.engines.filter((e) => e.kind === 'trebuchet').length % 2 ? -13 : 13, FACE - TRAIN.stand.attacker)
    const road = this.match.ground.field.lanes.center.line
    const way: Point[] = road.filter((p) => p.z < at.z - 8).map((p) => ({ x: p.x, z: p.z }))
    way.push(at)
    const e = this.add(makeEngine(this.engines.length, 'trebuchet', way, 0), 'attacker')
    e.rolled = RAM.ahead
    roll(e, 1e-6)
  }

  private stand(at: Point): void {
    const n = this.engines.length
    this.add(makeEngine(n, 'trebuchet', [at], Math.PI, TRAIN.waves[TRAIN.standing[n] - 1].after + 4), 'defender')
    this.match.solidsKey++
  }

  /** The nearest free ground off the roads. */
  private free(x: number, z: number): Point {
    const { field } = this.match.ground
    for (let d = 0; d < 12; d++) for (const s of d ? [1, -1] : [1]) for (const back of [0, -3, 3]) {
      const p = { x: x + d * s * Math.sign(x), z: z + back }
      if (isOpen(field, p.x, p.z, TREBUCHET.radius + 0.6) && !laneAt(field, p.x, p.z)) return p
    }
    return { x, z }
  }

  private add(e: Engine, side: SiegeSide): Engine {
    this.engines.push(e)
    const crew = CREW[e.kind].map((_, i): Figure => ({
      key: CREW_KEY + e.index * 10 + i, side, squad: `engine-${e.index}`, role: 'breacher', tier: 1, x: e.x, z: e.z, lift: 0, yaw: e.yaw, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null,
    }))
    const target: HeroTarget = { id: ENGINE_ID + e.index, x: e.x, z: e.z, r: radiusOf(e), tall: e.kind === 'ram' ? 3 : 4, thing: true }
    this.placed.push({ e, side, target, crew })
    this.figures.push(...crew)
    return e
  }

  // ---- what they do ----

  private work(p: Placed, dt: number): void {
    const { e } = p
    if (e.state === 'gone') return
    e.t += dt
    if (e.state === 'down') {
      if (e.t > WRECK.gone) e.state = 'gone'
      return
    }
    if (this.over) return
    if (e.state === 'rolling') {
      if (roll(e, dt)) this.match.solidsKey++
    } else if (e.kind === 'trebuchet') this.shots.work(e, dt)
    else if (batter(e, dt)) this.blow(e)
    p.target.x = e.x
    p.target.z = e.z
  }

  private blow(e: Engine): void {
    const { match: m } = this
    const part = wallPart(m.walls, 'war-gate')
    if (!part || part.hp <= 0) return
    let at: HeroTarget | null = null
    for (const t of this.own.heroTargets.call(m, 'attacker')) if (t.thing && t.tall === WALL_TALL && (!at || Math.abs(t.x) < Math.abs(at.x))) at = t
    if (!at) return
    const was = part.hp
    // (2.2: what the match makes of a hero's blow on stone, `MATCH.siege`)
    this.own.strikeAt.call(m, 'attacker', at.id, (part.maxHp * RAM.blow) / 2.2, 0, e.x, e.z)
    this.gate += (was - part.hp) / part.maxHp
    // (Stone's own word for a blow that shakes a wall: heard, and felt nearby)
    m.events.push({ from: 'stone', e: { type: 'slam', x: e.x, y: 1.6, z: FACE } })
  }

  /** The hero, and every third time a squad; the squad too while the hero is out of reach. */
  private aim(e: Engine, out: Shot): boolean {
    const { match: m } = this
    const h = m.hero
    const far = (q: Point): number => Math.hypot(q.x - e.x, q.z - e.z)
    const fits = (q: Point): boolean => far(q) > TREBUCHET.near && far(q) < TREBUCHET.far
    let at: Point | null = h?.up && fits(h) ? h : null
    if (!at || e.thrown % 3 === 2) {
      const want = this.player === 'attacker' ? 'attack' : 'defend'
      let best: Point | null = null
      for (const b of m.bands.values()) if (b.q.side === want && b.q.members.length && !b.onWall && fits(b.proxy) && (!best || far(b.proxy) < far(best))) best = b.proxy
      at = best ?? at
    }
    if (!at) return false
    out.x = at.x
    out.z = at.z
    out.y = 0
    return true
  }

  private land(s: Shot): void {
    const { match: m, ids } = this
    const { damage, knock } = SHOTS[this.faction]
    this.tell('burst', s.x, s.z)
    if (this.over) return
    const h = m.hero
    if (h?.up && inShot(s, h.x, h.z, 0.3)) m.onHero(damage * TRAIN.hero, s.x, s.z, knock)
    // (whoever is felled leaves the list: so first who, then the blows)
    ids.length = 0
    const want = this.player === 'attacker' ? 'attack' : 'defend'
    for (const b of m.bands.values()) if (b.q.side === want && !b.onWall) for (const q of b.q.members) if (ids.length < TRAIN.most && inShot(s, q.x, q.z)) ids.push(q.id)
    for (const id of ids) this.own.strikeAt.call(m, this.foe, id, damage * TRAIN.guard, knock * 0.6, s.x, s.z)
  }

  // ---- what is done to them ----

  /** The turrets on the wall: each at the nearest of the attackers' engines in reach. */
  private guns(): void {
    this.gunsIn = TRAIN.guns.every
    const { match: m } = this
    for (const t of m.turrets.turrets) {
      if (t.hp <= 0) continue
      let at: Placed | null = null
      let best: number = TRAIN.guns.reach
      for (const p of this.placed) {
        if (p.side !== 'attacker' || !stands(p.e)) continue
        const d = Math.hypot(p.e.x - t.x, p.e.z - t.z)
        if (d < best) [best, at] = [d, p]
      }
      if (!at) continue
      m.events.push({ from: 'siege', e: { type: 'thrown', x: t.x, y: t.y, z: t.z, tx: at.e.x, ty: 1.5, tz: at.e.z, faction: m.o.defender } as never })
      this.hurt(at, TRAIN.guns.damage)
    }
  }

  /** Squads sent out against them, and whoever throws from the wall. */
  private melee(): void {
    const C = TRAIN.crews
    this.crewsIn = C.every
    for (const p of this.placed) {
      if (!stands(p.e)) continue
      const want = p.side === 'attacker' ? 'defend' : 'attack'
      let power = 0
      let n = 0
      for (const b of this.match.bands.values()) {
        if (b.q.side !== want || b.q.broken) continue
        for (const s of b.q.members) {
          // (squared: this is asked of every soldier)
          const d = (s.x - p.e.x) ** 2 + (s.z - p.e.z) ** 2
          if (n >= C.most || d > C.far ** 2) continue
          if (d <= C.reach ** 2 && !b.onWall) power += C.near
          else if (b.onWall || b.bodies.get(s.id)?.role === 'ranged') power += C.thrown
          else continue
          n++
        }
      }
      if (n) this.hurt(p, power * C.every)
    }
  }

  private hurt(p: Placed, damage: number): boolean {
    const { e } = p
    if (!stands(e) || !(damage > 0)) return false
    e.hp -= damage
    if (e.hp > 0) return true
    this.beaten[e.kind]++
    this.wreck(p)
    this.tell('burst', e.x, e.z)
    return true
  }

  private wreck(p: Placed): void {
    this.shots.drop(p.e)
    p.e.hp = 0
    p.e.state = 'down'
    p.e.t = 0
    this.match.solidsKey++
  }

  /** The wall is open, or the siege decided: nobody serves them any more. */
  private end(): void {
    this.over = true
    for (const p of this.placed) if (stands(p.e)) this.wreck(p)
    this.shots.clear()
  }

  private crews(dt: number): void {
    for (const p of this.placed) {
      const { e, crew } = p
      if (!crew.length) continue
      if (e.state === 'gone') {
        for (const f of crew) this.figures.splice(this.figures.indexOf(f), 1)
        crew.length = 0
        continue
      }
      const sin = Math.sin(e.yaw)
      const cos = Math.cos(e.yaw)
      for (let i = 0; i < crew.length; i++) {
        const f = crew[i]
        if (!stands(e)) {
          f.alive = false
          f.deadT += dt
          f.pace = 0
          continue
        }
        const [ax, az] = CREW[e.kind][i]
        f.x = e.x + ax * cos + az * sin
        f.z = e.z + az * cos - ax * sin
        f.yaw = e.yaw
        f.pace = e.state !== 'rolling' ? 0 : e.kind === 'ram' ? RAM.speed : TREBUCHET.speed
        // (all together at the ropes, once a blow or a throw)
        const pull = e.kind === 'ram' ? e.log.phase === 'fall' ? e.log.t : -1 : e.shot ? e.clock - TREBUCHET.wind - TREBUCHET.tell : -1
        f.swing = e.state === 'working' && pull >= 0 && pull < 0.6 ? pull : -1
      }
    }
  }

  /** What the player's fighter cannot walk through: every engine that stands still. */
  solids(out: { x: number; z: number; r: number }[]): void {
    if (this.gone) return
    for (const { e } of this.placed) {
      if (e.state !== 'working') continue
      const sin = Math.sin(e.yaw)
      const cos = Math.cos(e.yaw)
      for (const a of [-1.1, 1.1]) out.push({ x: e.x + sin * a, z: e.z + cos * a, r: 1.25 })
    }
  }

  private tell(type: 'triggered' | 'burst', x: number, z: number): void {
    this.match.events.push({ from: 'traps', e: { type, kind: LIKE[this.faction], x, y: 0.6, z } })
  }

  info(): Record<string, unknown> {
    return {
      id: 'siege-ram-catapult', element: toElement(this.faction), wave: this.wave, gate: +this.gate.toFixed(3), beaten: { ...this.beaten },
      engines: this.engines.map((e) => ({ kind: e.kind, side: this.placed[e.index].side, state: e.state, hp: Math.round(e.hp), x: +e.x.toFixed(1), z: +e.z.toFixed(1), blows: e.blows, thrown: e.thrown })),
      shots: this.shots.list.filter((s) => s.state !== 'idle').map((s) => ({ state: s.state, x: +s.x.toFixed(1), z: +s.z.toFixed(1), told: +s.told.toFixed(2) })),
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.shots.clear()
    this.figures.length = 0
    const m = this.match as Partial<SiegeMatch>
    // (back to the class's own, unless somebody has laid theirs over ours since: ours then only passes on)
    for (const k of ['heroTargets', 'strikeAt'] as const) {
      if (m[k] !== this.laid[k]) continue
      if (this.own[k] === Object.getPrototypeOf(this.match)[k]) delete m[k]
      else Object.assign(m, { [k]: this.own[k] })
    }
  }
}
