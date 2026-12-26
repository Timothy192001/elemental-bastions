// One siege's champion, from the count of the waves to its fall (pure: whoever draws it is handed in). The siege has no door
// for a second hero, so on this one match `heroTargets` and `strikeAt` are laid over: the player's fists and moves find the
// champion there as they find a soldier. What it does itself goes through the match's own: `strikeAt`, `onHero`, `events`.
import type { BossEvent, BossSetup, BossTarget } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { FACE, turned } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroTarget, SiegeSide } from '../../bases/integration/stage3/types.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { zoneState } from '../../bases/siege/inner/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { CHAMPIONS, SIEGE_CHAMPION, radiusOf, waveOf, type ChampionFight } from './rules.ts'

/** The champion on the field: its rules, and what shows them (body.ts; in the tests nothing). */
export interface Actor {
  readonly fight: ChampionFight
  update(dt: number, targets: readonly BossTarget[]): readonly BossEvent[]
  hurt(damage: number): number
}
/** Null: not there yet, asked again in the next tick. */
export type Cast = (setup: BossSetup) => Actor | null

/** Its number among what a hero can strike: past all of the match's own (`AT` in match.ts). */
export const CHAMPION_ID = 330_000

/** The siege's own happenings that sound, burst and shake like each element: a trap's, which the siege already plays. */
const LIKE: Readonly<Record<FactionId, string>> = { flame: 'lava-pit', tide: 'frost-snare', stone: 'stone-spikes', gale: 'wind-mine' }

/** s between two counts of the waves */
const COUNT = 0.1

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

export class Encounter implements Followers {
  /** (its body is its own, not one of the crowd) */
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly faction: FactionId
  /** The side it fights for: never the player's. */
  readonly side: SiegeSide
  readonly foes: SiegeSide
  wave: 1 | 2 | 3 = 1
  actor: Actor | null = null
  /** what became of it */
  felled = false
  private readonly cast: Cast
  private readonly airborne: () => boolean
  private readonly body: HeroTarget
  private readonly own: { targets: SiegeMatch['heroTargets']; strike: SiegeMatch['strikeAt'] }
  private readonly laid: { targets: SiegeMatch['heroTargets']; strike: SiegeMatch['strikeAt'] }
  private readonly goal = { x: 0, z: 0 }
  private readonly hero: BossTarget = { id: 'hero', kind: 'hero', x: 0, z: 0, r: 0.45, airborne: false }
  private readonly pool: BossTarget[] = []
  private readonly near: BossTarget[] = []
  private readonly nobody: BossTarget[] = []
  private readonly bar: { hp: number; maxHp: number; el: ElementId; name: string }
  private readonly names: { enters: string; stands: string }
  private countIn = 0
  private lookIn = 0
  private planIn = 0
  private nibbleIn = 0
  private inside = false
  private landed = false
  private gone = false
  /** soldiers struck by the blow that is landing */
  private struck = 0

  /** `foes`: whom it fights, the player's side. */
  constructor(m: SiegeMatch, foes: SiegeSide, cast: Cast, airborne: () => boolean = () => false) {
    this.match = m
    this.foes = foes
    this.side = foes === 'attacker' ? 'defender' : 'attacker'
    this.faction = m.o[this.side]
    this.cast = cast
    this.airborne = airborne
    const { name, scale } = CHAMPIONS[this.faction]
    this.names = { enters: `Wave ${SIEGE_CHAMPION.wave} \u00b7 ${name}`, stands: name }
    this.bar = { hp: 1, maxHp: 1, el: toElement(this.faction), name }
    this.body = { id: CHAMPION_ID, x: 0, z: 0, r: radiusOf(this.faction), tall: SIEGE_BOSSES[this.faction].height * scale, thing: false }
    this.own = { targets: m.heroTargets, strike: m.strikeAt }
    this.laid = {
      targets: (side) => {
        const list = this.own.targets.call(m, side) as HeroTarget[]
        if (side === this.foes && this.stands) list.push(this.body)
        return list
      },
      strike: (side, id, damage, knock, x, z, stun) => {
        if (id !== CHAMPION_ID) return this.own.strike.call(m, side, id, damage, knock, x, z, stun)
        return side === this.foes && this.stands && this.actor!.hurt(damage) > 0
      },
    }
    m.heroTargets = this.laid.targets
    m.strikeAt = this.laid.strike
  }

  /** It is out there and can be struck. */
  get stands(): boolean {
    const f = this.actor?.fight
    return !this.gone && !!f && f.alive && f.state !== 'enter'
  }

  /** For the bar across the top of the match; null: nobody. */
  get foe(): Encounter['bar'] | null {
    const f = this.actor?.fight
    if (this.gone || !f?.alive) return null
    this.bar.hp = f.hp
    this.bar.maxHp = f.maxHp
    this.bar.name = f.state === 'enter' ? this.names.enters : this.names.stands
    return this.bar
  }

  step(dt: number): void {
    const { match: m } = this
    if (this.gone || m.result || m.phase === 'intro_cutscene' || !(dt > 0)) return
    if (!this.actor) {
      // (it comes once; and the match counts its men anew each time it is asked)
      if (this.felled || (this.countIn -= dt) > 0) return
      this.countIn = COUNT
      const { left, total } = m.own('attacker')
      this.wave = Math.max(this.wave, waveOf(m.stage1Time, total ? 1 - left / total : 0, m.stage !== 'outer')) as 1 | 2 | 3
      if (this.wave < SIEGE_CHAMPION.wave || m.stage === 'closed') return
      this.enter()
      if (!this.actor) return
    }
    const { fight } = this.actor
    if (m.stage === 'inner' && !this.inside) this.follow(fight)
    // (between the two stages everybody stands still)
    const open = m.stage !== 'closed'
    fight.goal = open ? this.goal : null
    if (open) {
      if ((this.planIn -= dt) <= 0) this.plan(fight)
      if ((this.lookIn -= dt) <= 0) this.look(fight)
      if (m.hero) {
        this.hero.x = m.hero.x
        this.hero.z = m.hero.z
      }
      this.hero.airborne = fight.pending.length > 0 && this.airborne()
    }
    for (const e of this.actor.update(dt, open ? this.near : this.nobody)) this.happened(e)
    this.body.x = fight.x
    this.body.z = fight.z
    if (!this.landed && fight.y <= 0) {
      this.landed = true
      this.tell('burst', fight.x, fight.z)
    }
    if (open && (this.nibbleIn -= dt) <= 0) this.nibble(fight)
    if (fight.state === 'gone') this.actor = null
  }

  private setup(x: number, z: number): BossSetup {
    const { o } = this.match
    const r = radiusOf(this.faction)
    return {
      faction: this.faction, level: Math.round((o.wallLevel + o.turretLevel) / 2), seed: o.seed * 31 + 3, x, z,
      yaw: this.side === 'attacker' ? 0 : Math.PI, goal: this.goal,
      collide: (p) => {
        if (this.inside) {
          p.x = clamp(p.x, r - LAYOUT.halfWidth, LAYOUT.halfWidth - r)
          p.z = clamp(p.z, FACE + 4 + r, LAYOUT.halfDepth - r)
        }
        // (outside, the wall keeps both sides' champions before it)
        this.match.collide(p, r, !this.inside)
      },
    }
  }

  private enter(): void {
    const { match: m } = this
    this.inside = m.stage === 'inner'
    this.landed = false
    const at = this.inside ? this.home() : this.outside()
    this.goal.x = at.x
    this.goal.z = at.z
    const setup = this.setup(at.x, at.z)
    setup.collide!(setup, 0)
    this.actor = this.cast(setup)
    this.lookIn = this.planIn = 0
    if (this.actor) this.tell('triggered', setup.x, setup.z)
  }

  /** Where it comes down before the wall: the defenders' leaps off it, the attackers' over the heads of its own. */
  private outside(): { x: number; z: number } {
    const p = this.prey()
    return this.side === 'defender' ? { x: clamp(p.x, -40, 40), z: FACE - 7 } : { x: clamp(p.x * 0.5, -12, 12), z: FACE - 32 }
  }

  /** Its place inside: the attackers' at the breach, the defenders' at the Plaza. */
  private home(): { x: number; z: number } {
    if (this.side === 'attacker') return { x: clamp(this.match.opening?.x ?? 0, -30, 30), z: FACE + 9 }
    const z = zoneState(this.match.inner!, 'plaza')
    return { x: turned(z.x), z: turned(z.z) }
  }

  /** The fight goes on inside, and so does it. */
  private follow(f: ChampionFight): void {
    this.inside = true
    const at = this.home()
    f.x = at.x
    f.z = at.z
    this.lookIn = this.planIn = 0
  }

  /** Whom it is after outside: the player's hero before the wall, else their foremost squad. */
  private prey(): { x: number; z: number } {
    const { hero, bands } = this.match
    if (hero?.up && hero.z < FACE && hero.z > FACE - 50) return hero
    const want = this.foes === 'attacker' ? 'attack' : 'defend'
    let best: { x: number; z: number } | null = null
    for (const b of bands.values()) if (b.q.side === want && b.q.members.length && !b.onWall && (!best || b.proxy.z > best.z)) best = b.proxy
    return best ?? { x: 0, z: FACE }
  }

  private plan(f: ChampionFight): void {
    this.planIn = SIEGE_CHAMPION.plan
    const { match: m, goal } = this
    if (!this.inside) {
      const p = this.prey()
      // (a defender does not leave the wall behind; an attacker goes up to it)
      goal.x = clamp(p.x, -40, 40)
      goal.z = this.side === 'defender' ? clamp(p.z, FACE - 14, FACE - 5) : p.z < FACE - 4 ? p.z : FACE - 2
      return
    }
    const h = m.hero
    if (h?.up && (h.x - f.x) ** 2 + (h.z - f.z) ** 2 < 25 ** 2) {
      goal.x = h.x
      goal.z = h.z
      return
    }
    const plaza = zoneState(m.inner!, 'plaza')
    const at = plaza.taken ? zoneState(m.inner!, 'citadel') : plaza
    goal.x = turned(at.x)
    goal.z = turned(at.z)
  }

  /** Who is near it: the same objects each time. */
  private look(f: ChampionFight): void {
    this.lookIn = SIEGE_CHAMPION.look
    const { match: m, near, pool } = this
    near.length = 0
    // (nobody is struck through a standing wall)
    if (m.hero?.up && (this.inside || m.hero.z < FACE)) near.push(this.hero)
    let n = 0
    for (const t of this.own.targets.call(m, this.side)) {
      if ((t.x - f.x) ** 2 + (t.z - f.z) ** 2 > (SIEGE_CHAMPION.minds + t.r) ** 2 || (!t.thing && !this.inside && t.z > FACE)) continue
      const q = (pool[n++] ??= { id: 0, kind: 'guard', x: 0, z: 0, r: 0 })
      q.id = t.id
      q.kind = t.thing ? 'wall' : 'guard'
      q.x = t.x
      q.z = t.z
      q.r = t.r
      near.push(q)
    }
  }

  private nibble(f: ChampionFight): void {
    const { men, reach, every, damage } = SIEGE_CHAMPION.nibble
    this.nibbleIn = every
    const far = (f.radius + reach) ** 2
    let n = 0
    for (const t of this.near) if (t.kind === 'guard' && (t.x - f.x) ** 2 + (t.z - f.z) ** 2 < far) n++
    if (n) this.actor!.hurt(Math.min(men, n) * damage)
  }

  private happened(e: BossEvent): void {
    const { fight } = this.actor!
    if (e.type === 'telegraph') this.tell('triggered', fight.x, fight.z)
    else if (e.type === 'impact') {
      this.struck = 0
      const round = e.zone.shape === 'disc' || e.zone.shape === 'ring'
      if (e.first) this.tell('burst', round ? e.zone.x : fight.x, round ? e.zone.z : fight.z)
    } else if (e.type === 'defeated') {
      this.felled = true
      this.tell('burst', fight.x, fight.z)
    } else if (e.type === 'hit') {
      const { target: t, damage, knock, fromX, fromZ } = e
      if (t.kind === 'hero') this.match.onHero(damage, fromX, fromZ, knock)
      else {
        const wall = t.kind === 'wall'
        if (!wall && ++this.struck > SIEGE_CHAMPION.most) return
        this.own.strike.call(this.match, this.side, t.id as number, damage * (wall ? SIEGE_CHAMPION.wall : SIEGE_CHAMPION.guard), knock * SIEGE_CHAMPION.knock, fromX, fromZ)
      }
    }
  }

  private tell(type: 'triggered' | 'burst', x: number, z: number): void {
    this.match.events.push({ from: 'traps', e: { type, kind: LIKE[this.faction], x, y: 0.6, z } })
  }

  info(): Record<string, unknown> {
    const f = this.actor?.fight
    return {
      id: 'siege-champions', wave: this.wave, faction: this.faction, name: this.names.stands, felled: this.felled,
      now: f ? { state: f.state, hp: Math.round(f.hp), maxHp: f.maxHp, strike: f.attack?.name ?? null, charge: +f.charge.toFixed(2), x: +f.x.toFixed(1), z: +f.z.toFixed(1), inside: this.inside } : null,
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.actor = null
    const m = this.match as Partial<SiegeMatch>
    // (back to the class's own, unless somebody has laid theirs over ours since)
    if (m.heroTargets === this.laid.targets) m.heroTargets = this.own.targets
    if (m.strikeAt === this.laid.strike) m.strikeAt = this.own.strike
  }
}
