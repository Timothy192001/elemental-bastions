// The enemy's supply wagons in one War Gate siege, Attack or Defend (pure: whoever draws them reads `convoy`). When the player
// defends they follow the assault up the two flank roads and stop short of the wall; when the player attacks they come in
// along the wall's foot with stores for the garrison. The match has no rules for them, so `heroTargets` and `strikeAt` are
// laid over on this one match: the hero's blows and moves find a wagon as they find a soldier, and the player's squads
// break what they stand at. A wagon lost slows the enemy's squads on their way.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroTarget, SiegeSide } from '../../bases/integration/stage3/types.ts'
import { SHORT, WAGON, Convoy, stands, type Drop, type Point, type Wagon } from './rules.ts'

export const TRAIL = {
  /** A siege counts no waves: seconds into the fight, or the share of its attackers fallen. Each some way behind a wave. */
  waves: [{ after: 14, lost: 0 }, { after: 48, lost: 0.2 }, { after: 90, lost: 0.42 }],
  /** m before the wall: the attackers' stop, the garrison's road along the wall (clear on every field) */
  stop: { attacker: 26, defender: 14 },
  /** the garrison's: m from the middle where it comes into sight, where it stands, and how much further out the next */
  from: 57,
  stand: 13,
  next: 7,
  /** m of the flank road behind an attackers' wagon when it comes into sight */
  ahead: 12,
  /** the player's soldiers at one: seconds between two counts, how near, damage of each a second, how many find room */
  crew: { every: 0.5, reach: 4.5, damage: 3.5, most: 6 },
  /** a hero's blow on timber counts this much */
  timber: 1.5,
  /** an attacking squad this near the wall marches no more */
  arrived: 12,
} as const

/** Their numbers among what a hero can strike: past the champions' (330 000) and the siege engines' (340 000). */
export const WAGON_ID = 350_000
/** Their drovers among the followers' keys, past the engines' crews. */
const DROVER_KEY = 960_000
/** Where the two drovers walk: at the shafts. */
const SHAFTS = [-0.75, 0.75] as const
/** What the siege draws and sounds already when something of an element breaks. */
const LIKE: Readonly<Record<FactionId, string>> = { flame: 'lava-pit', tide: 'frost-snare', stone: 'stone-spikes', gale: 'wind-mine' }

type Doors = Pick<SiegeMatch, 'heroTargets' | 'strikeAt'>
interface Placed { w: Wagon; target: HeroTarget; drovers: Figure[] }

export interface SiegeWords {
  /** the supplies are taken: pays, and says what went in */
  pay(): string
  /** the announcer's line */
  say(text: string): void
}

export class SiegeWagons implements Followers {
  readonly match: SiegeMatch
  readonly player: SiegeSide
  readonly foe: SiegeSide
  readonly faction: FactionId
  readonly figures: Figure[] = []
  readonly convoy: Convoy
  wave = 0
  private readonly placed: Placed[] = []
  private readonly own: Doors
  private readonly laid: Doors
  private readonly unslow: () => void
  private crewIn = 0
  private slowed = false
  private over = false
  private gone = false

  constructor(m: SiegeMatch, player: SiegeSide, words: SiegeWords) {
    this.match = m
    this.player = player
    this.foe = player === 'attacker' ? 'defender' : 'attacker'
    this.faction = m.o[this.foe]
    this.convoy = new Convoy({
      down: (w) => {
        this.tell(w)
        this.match.solidsKey++
        words.say('Supply wagon destroyed! Their next push is slowed.')
      },
      take: (_: Drop) => words.pay(),
    })
    this.own = { heroTargets: m.heroTargets, strikeAt: m.strikeAt }
    this.laid = {
      heroTargets: (side) => {
        const list = this.own.heroTargets.call(m, side) as HeroTarget[]
        if (!this.gone && side === this.player) for (const p of this.placed) if (stands(p.w)) list.push(p.target)
        return list
      },
      strikeAt: (side, id, damage, ...rest) => {
        const p = this.placed[id - WAGON_ID]
        if (!p) return this.own.strikeAt.call(m, side, id, damage, ...rest)
        return !this.gone && side === this.player && this.convoy.hurt(p.w, damage * TRAIL.timber, SHORT.siege)
      },
    }
    m.heroTargets = this.laid.heroTargets
    m.strikeAt = this.laid.strikeAt
    this.unslow = this.foe === 'defender' ? this.holdBack() : () => undefined
  }

  /** The garrison's pace is set anew in every tick, just before its squads walk: so it is cut there. */
  private holdBack(): () => void {
    const { army, bands } = this.match
    const was = army.step
    const mine = (dt: number): void => {
      if (this.slowed && !this.gone) for (const b of bands.values()) if (b.q.side === 'defend' && !b.onWall && b.proxy.z < FACE) b.q.speed *= 1 - SHORT.slow
      was.call(army, dt)
    }
    const own = Object.hasOwn(army, 'step')
    army.step = mine
    return () => {
      if (army.step !== mine) return
      if (own) army.step = was
      else delete (army as Partial<typeof army>).step
    }
  }

  step(dt: number): void {
    const { match: m, convoy } = this
    if (this.gone || !(dt > 0) || m.phase === 'intro_cutscene') return
    if (!this.over && (m.result || m.stage !== 'outer')) {
      // (the wall is open: nobody brings anything any more)
      this.over = true
      this.slowed = false
      convoy.clear()
      m.solidsKey++
    }
    if (!this.over) {
      this.muster()
      if ((this.crewIn -= dt) <= 0) this.melee()
      this.starve(dt)
    }
    convoy.step(dt, m.hero?.up ? m.hero : null)
    for (const p of this.placed) this.follow(p, dt)
  }

  // ---- who comes ----

  private muster(): void {
    const { match: m } = this
    const next = TRAIL.waves[this.wave]
    if (!next) return
    if (m.stage1Time < next.after) {
      if (!next.lost) return
      const { left, total } = m.own('attacker')
      if (!total || 1 - left / total < next.lost) return
    }
    const i = this.wave++
    const side = i % 2 ? -1 : 1
    this.add(this.foe === 'attacker' ? this.flank(side) : this.alongWall(side, i), this.foe === 'attacker' ? TRAIL.ahead : 0)
  }

  /** Up the flank road behind the soldiers, as far as is out of the thick of it. */
  private flank(side: number): Point[] {
    const road = this.match.ground.field.lanes[side > 0 ? 'left' : 'right'].line
    const end = FACE - TRAIL.stop.attacker
    const way: Point[] = []
    for (let i = 0; i < road.length; i++) {
      const b = road[i]
      if (b.z < end) {
        way.push({ x: b.x, z: b.z })
        continue
      }
      const a = road[i - 1]
      way.push({ x: a.x + ((b.x - a.x) * (end - a.z)) / (b.z - a.z), z: end })
      break
    }
    return way
  }

  private alongWall(side: number, i: number): Point[] {
    const z = FACE - TRAIL.stop.defender
    return [{ x: side * TRAIL.from, z }, { x: side * (TRAIL.stand + TRAIL.next * Math.floor(i / 2)), z }]
  }

  private add(way: Point[], ahead: number): void {
    const w = this.convoy.send(way, WAGON.hp, ahead)
    const drovers = SHAFTS.map((_, i): Figure => ({
      key: DROVER_KEY + w.index * 10 + i, side: this.foe, squad: `wagon-${w.index}`, role: 'breacher', tier: 1, x: w.x, z: w.z, lift: 0, yaw: w.yaw, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null,
    }))
    this.placed.push({ w, target: { id: WAGON_ID + w.index, x: w.x, z: w.z, r: WAGON.radius, tall: WAGON.tall, thing: true }, drovers })
    this.figures.push(...drovers)
  }

  // ---- what is done to them, and what comes of it ----

  /** The player's squads break what they stand at. */
  private melee(): void {
    const C = TRAIL.crew
    this.crewIn = C.every
    const want = this.player === 'attacker' ? 'attack' : 'defend'
    for (const { w } of this.placed) {
      if (!stands(w)) continue
      let n = 0
      for (const b of this.match.bands.values()) {
        if (b.q.side !== want || b.q.broken || b.onWall) continue
        for (const s of b.q.members) if (n < C.most && (s.x - w.x) ** 2 + (s.z - w.z) ** 2 < C.reach ** 2) n++
      }
      if (n) this.convoy.hurt(w, n * C.damage * C.every, SHORT.siege)
    }
  }

  /** Their next push: the seconds only count while a squad of theirs is on its way. */
  private starve(dt: number): void {
    const { match: m, convoy } = this
    this.slowed = false
    if (convoy.short <= 0) return
    let out = false
    for (const b of m.bands.values()) {
      if (!b.q.members.length) continue
      if (this.foe === 'defender') out ||= b.q.side === 'defend' && !b.onWall && b.proxy.z < FACE
      else if (b.q.side === 'attack' && b.proxy.z < FACE - TRAIL.arrived) {
        out = true
        // (what the siege has for a slowed squad, whether it walks or marches behind its shield: a turret's chill)
        const { status } = m.turrets
        let st = status.get(b.id)
        if (!st) status.set(b.id, (st = { burnDps: 0, burnLeft: 0, slow: 0, chillLeft: 0, vx: 0, vz: 0, dx: 0, dz: 0 }))
        st.slow = st.chillLeft > 0 ? Math.max(st.slow, SHORT.slow) : SHORT.slow
        st.chillLeft = Math.max(st.chillLeft, 0.3)
      }
    }
    if (out) this.slowed = convoy.march(dt)
  }

  private follow({ w, target, drovers }: Placed, dt: number): void {
    target.x = w.x
    target.z = w.z
    if (!drovers.length) return
    if (w.state === 'gone') {
      for (const f of drovers) this.figures.splice(this.figures.indexOf(f), 1)
      drovers.length = 0
      return
    }
    // (it has just come to a stand: solid from now on)
    if (w.state === 'standing' && w.t === 0) this.match.solidsKey++
    const sin = Math.sin(w.yaw)
    const cos = Math.cos(w.yaw)
    for (let i = 0; i < drovers.length; i++) {
      const f = drovers[i]
      if (!stands(w)) {
        f.alive = false
        f.deadT += dt
        f.pace = 0
        continue
      }
      f.x = w.x + SHAFTS[i] * cos + sin * 3
      f.z = w.z + cos * 3 - SHAFTS[i] * sin
      f.yaw = w.yaw
      f.pace = w.state === 'rolling' ? WAGON.speed : 0
    }
  }

  /** What the player's fighter cannot walk through: a wagon that stands. */
  solids(out: { x: number; z: number; r: number }[]): void {
    if (this.gone) return
    for (const { w } of this.placed) if (w.state === 'standing') for (const a of [-0.9, 0.9]) out.push({ x: w.x + Math.sin(w.yaw) * a, z: w.z + Math.cos(w.yaw) * a, r: 1.15 })
  }

  private tell(w: Wagon): void {
    this.match.events.push({ from: 'traps', e: { type: 'burst', kind: LIKE[this.faction], x: w.x, y: 0.6, z: w.z } })
  }

  info(): Record<string, unknown> {
    return { id: 'siege-supply-wagons', element: toElement(this.faction), side: this.foe, wave: this.wave, slowed: this.slowed, ...this.convoy.info() }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.convoy.clear()
    this.figures.length = 0
    this.unslow()
    const m = this.match as Partial<SiegeMatch>
    // (back to what was there, unless somebody has laid theirs over ours since: ours then only passes on)
    for (const k of ['heroTargets', 'strikeAt'] as const) {
      if (m[k] !== this.laid[k]) continue
      if (this.own[k] === Object.getPrototypeOf(this.match)[k]) delete m[k]
      else Object.assign(m, { [k]: this.own[k] })
    }
  }
}
