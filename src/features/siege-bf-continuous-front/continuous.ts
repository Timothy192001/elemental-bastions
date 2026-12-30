// One continuous front in an attack on a base at the War Gate (the player is the attacker; Defend and the city's raids are
// left as they are). It comes in by `joinSieges` before the walk-up and lays its hand on what paces the fight in batches:
//
// - the siege's own: the reserve inside the walls in fours every 15 s and the garrison's relief in twos every 25 s become
//   the same men one at a time, as often as that adds up to (`FLOW`); the reserve is seen coming in through the breach;
//   the fight stands still for 2 s while the wall falls instead of 4; the status card's "Reserves" countdown goes;
// - the other features' (found by path, `siblings.ts`): no "Wave n of 3" banner, no "Wave n cleared", no "All 3 waves won",
//   no "Waves cleared" on the end card; the relief that came in bursts at each "wave" comes as a steady stream; the
//   champion is one of the garrison from the first moment, as tall as a man, instead of dropping in with the third wave;
//   the supply wagons and the engines come by the clock alone, not when enough of the attackers have fallen.
//
// Every hand it lays on is taken off again when the siege is left, and anything that is not there is left out.
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { HudView } from '../../bases/integration/stage3/hud-view.ts'
import { Stage3, joinSieges, type Figure, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { Followers } from '../../bases/integration/stage3/followers.ts'
import { SiegeMatch as Match } from '../../bases/integration/stage3/match.ts'
import { TROOPS, type Company } from '../../bases/integration/stage3/troops.ts'
import { INNER, zoneState } from '../../bases/siege/inner/index.ts'
import { FLOW, SAID, attackVerdict, groundTaken, takenTitle, type Said } from './flow.ts'
import { FRONT, FrontLine, type FrontView } from './front.ts'
import { siblings, type Found, type Siblings } from './siblings.ts'

/** What is used of the match that is private there (the test says so if it changes). */
interface Inner {
  t: number
  join(side: 'attacker', company: Company, x: number, z: number, yaw: number): { q: { members: { x: number; z: number; tx: number; tz: number }[] } }
  tell(from: 'siege', event: { type: 'reserve'; squad: string; x: number; z: number }): void
  enter(): void
  inside(dt: number): void
  pause(dt: number): void
  innerBodies: Map<string, { bodies: { x: number; z: number; yaw: number; fig: Figure }[] }>
}
type Private = Pick<SiegeMatch, 'inner' | 'opening' | 'phase' | 'result'> & Inner
const NOBODY: readonly Figure[] = []
const SAMPLE = FRONT.every
type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never

/** How far an attack came. */
export interface Reached { won: boolean; breached: boolean; plaza: boolean }

export function reached(m: SiegeMatch): Reached {
  const plaza = !!m.inner && zoneState(m.inner, 'plaza').taken
  return { won: m.result?.winner === 'attacker', breached: !!m.opening || !!m.inner, plaza }
}

/** One attack's front: counted after every step of the siege, the same seconds. */
export class ContinuousFront implements Followers {
  readonly figures = NOBODY
  readonly match: SiegeMatch
  readonly front: FrontLine
  /** The announcer (the siege's stage hands it over as its walk-up begins). */
  say: ((text: string) => void) | null = null
  readonly said: Said[] = []
  /** reserves inside that have been led in through the breach */
  readonly walkedIn = new Set<string>()
  private wait = 0
  // Stage 3 appends companies and keeps the same member lists as soldiers fall.
  private readonly bands: Band[] = []
  private nextCompany = 0
  private reliefAdded = false
  private lastObjective = 0
  private inside = false
  active = true

  objective(m: SiegeMatch) {
    const n = m.result?.winner === 'attacker' ? 3 : m.inner && zoneState(m.inner, 'plaza').taken ? 2 : m.opening ? 1 : 0
    if (n <= this.lastObjective || (m.result && n < 3)) return null
    this.lastObjective = n
    return { kind: 'clear', title: takenTitle(n), text: '' }
  }

  constructor(m: SiegeMatch) {
    this.match = m
    const f = m.ground.field
    this.front = new FrontLine(f.lanes, f.camp.maxZ, f.wall.faceZ)
  }

  private roster(): Band[] {
    const bands = this.bands
    const source = this.match.bands
    if (bands.length !== source.size) {
      let i = 0
      for (const b of source.values()) bands[i++] = b
      bands.length = i
    }
    return bands
  }

  // Leave squads intact for the Orders drawer. If several places open at once,
  // send one column at a time, with the last soldier still inside the camp.
  march(): void {
    const m = this.match
    if (m.stage !== 'outer') return
    let up = 0
    const bands = this.roster()
    for (let i = 0; i < bands.length; i++) {
      const q = bands[i].q
      if (q.side === 'attack' && q.members.length) up++
    }
    if (up >= TROOPS.squads || (up && m.stage1Time < this.nextCompany)) return
    const c = m.waiting.shift()!
    const x = (up - (TROOPS.squads - 1) / 2) * 9
    const z = m.ground.field.camp.maxZ + 2
    const host = m as unknown as Inner
    const men = host.join('attacker', c, x, z, 0).q.members
    for (let i = 0; i < men.length; i++) {
      const man = men[i]
      man.x = man.tx = x
      man.z = man.tz = z - i * FLOW.walkIn.rank
    }
    this.nextCompany = m.stage1Time + FLOW.walkIn.gap
    host.tell('siege', { type: 'reserve', squad: c.id, x, z })
  }

  // The tactic still needs captured zones for routing. Its entire surplus
  // joins the barracks pool once, on the same clock as all other relief.
  objectives(taken: Set<string>, extra: number): void {
    const s = this.match.inner
    if (!s) return
    if (!this.reliefAdded) {
      this.reliefAdded = true
      s.relief += extra
    }
    for (let i = 0; i < s.zones.length; i++) if (s.zones[i].taken) taken.add(s.zones[i].id)
  }

  step(dt: number): void {
    const m = this.match
    if (!this.active || !(dt > 0) || m.phase === 'intro_cutscene') return
    const ev = m.events
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i]
      if (e.e.type !== 'reserve') continue
      if (e.from === 'siege') this.once('march')
      else if (e.from === 'inner') this.once('breach')
    }
    if (m.stage === 'inner' && m.inner) {
      if (!this.inside) {
        this.inside = true
        const s = m.inner
        s.reserveWait = Math.min(s.reserveWait, FLOW.reserve.first)
        s.reliefWait = Math.min(s.reliefWait, FLOW.relief.first)
      }
      this.walkIn()
    }
    this.wait += dt
    if (this.front.time && this.wait < SAMPLE && m.stage === this.front.stage) return
    this.count(this.wait)
    this.wait = 0
  }

  /** Who stands where on the three roads. */
  private count(dt: number): void {
    const m = this.match
    const { front } = this
    if (m.result && !m.opening) {
      front.stage = 'closed'
      return
    }
    front.begin()
    if (m.stage === 'outer') {
      const bands = this.roster()
      for (let k = 0; k < bands.length; k++) {
        const b = bands[k]
        const men = b.q.members
        const att = b.q.side === 'attack'
        for (let i = 0; i < men.length; i++) front.track(att, men[i])
      }
      const h = m.hero
      if (h?.up) front.track(true, h)
    }
    front.end(dt, m.stage)
  }

  /** A reserve that has just come in through the breach is seen behind it first, and walks in. */
  private walkIn(): void {
    const m = this.match as unknown as Private
    const s = m.inner!
    const at = m.opening
    if (!at) return
    const { back, rank } = FLOW.walkIn
    for (let i = 0; i < s.units.length; i++) {
      const u = s.units[i]
      if (u.side !== 'attacker' || !u.id.startsWith('reserve-') || this.walkedIn.has(u.id)) continue
      const g = m.innerBodies?.get(u.id)
      if (!g) continue
      this.walkedIn.add(u.id)
      for (let k = 0; k < g.bodies.length; k++) {
        const b = g.bodies[k]
        b.x = b.fig.x = at.x
        b.z = b.fig.z = FACE - back - k * rank
        b.yaw = b.fig.yaw = 0
      }
    }
  }

  private once(line: Said): void {
    if (this.said.includes(line)) return
    this.said.push(line)
    this.say?.(SAID[line])
  }

  info(): Record<string, unknown> {
    const { front } = this
    return {
      id: 'siege-bf-continuous-front', stage: front.stage, said: [...this.said], walkedIn: this.walkedIn.size,
      lanes: front.lanes.map((l) => ({ id: l.id, front: +l.front.toFixed(1), share: +l.share.toFixed(2), attackers: l.attackers, defenders: l.defenders, held: [...l.held].join('') })),
    }
  }
}

/** Something laid over another's and how to take it off again. */
type Undo = () => void

/** Puts `mine` in the place of `of[name]` (made from what was there); the function it returns puts the old one back, unless
 *  somebody has laid theirs over ours since. */
function lay<T extends object>(of: T, name: string, make: (own: (...a: never[]) => unknown) => (...a: never[]) => unknown): Undo | null {
  const at = of as unknown as Record<string, unknown>
  const own = at[name]
  if (typeof own !== 'function') return null
  const mine = make(own as (...a: never[]) => unknown)
  at[name] = mine
  return () => {
    if (at[name] === mine) at[name] = own
  }
}

/** A number of somebody else's object set for one siege; put back as it was unless somebody has changed it since. */
function setFor(o: Record<string, number>, key: string, value: number, undo: Undo[]): void {
  const was = o[key]
  if (was === value) return
  o[key] = value
  undo.push(() => {
    if (o[key] === value) o[key] = was
  })
}

/** The attack being fought, and what it changed elsewhere for its time. */
interface Session { front: ContinuousFront; undo: Undo[] }

export class Continuity {
  private readonly kin: Siblings
  private readonly fronts = new WeakMap<SiegeMatch, ContinuousFront>()
  private session: Session | null = null
  /** How far the last attack came, for its end card (which comes up after it). */
  last: Reached | null = null
  private readonly undo: Undo[] = []
  private readonly pages = new WeakSet<object>()

  constructor(found?: Found) {
    this.kin = siblings(found)
    this.undo.push(joinSieges((m) => this.take(m)))
    this.layCore()
    this.laySiblings()
  }

  /** The attack on now, or null. */
  get now(): ContinuousFront | null {
    return this.session?.front ?? null
  }

  /** The front of the attack on now. */
  get front(): FrontView | null {
    return this.session?.front.front.view ?? null
  }

  /** Which features were found to be laid a hand on. */
  get found(): string[] {
    return Object.keys(this.kin).filter((k) => this.kin[k as keyof Siblings])
  }

  isFront(m: unknown): boolean {
    return !!m && this.fronts.has(m as SiegeMatch)
  }

  /** A siege is about to begin (`joinSieges`; the lab calls it itself). */
  take(m: SiegeMatch): ContinuousFront | null {
    this.close()
    if (m.o.player !== 'attacker') return null
    const front = new ContinuousFront(m)
    this.fronts.set(m, front)
    const undo: Undo[] = []
    this.session = { front, undo }
    this.forSiege(m, undo)
    return front
  }

  /** The other features' numbers, for this attack: before their own musters, which come after this one's. */
  private forSiege(m: SiegeMatch, undo: Undo[]): void {
    const { champions, champion, wagons, engines } = this.kin
    const def = champions?.[m.o.defender]
    const boss = (SIEGE_BOSSES as Record<string, { height: number } | undefined>)[m.o.defender]
    if (def && boss && boss.height > 0) {
      const scale = FLOW.champion.tall / boss.height
      const ground = def.scale > 0 ? (def.ground * scale) / def.scale : def.ground
      setFor(def as unknown as Record<string, number>, 'ground', ground, undo)
      setFor(def as unknown as Record<string, number>, 'hp', Math.round(def.hp * FLOW.champion.hp), undo)
      if (typeof def.damage === 'number') setFor(def as unknown as Record<string, number>, 'damage', def.damage * FLOW.champion.damage, undo)
      setFor(def as unknown as Record<string, number>, 'scale', scale, undo)
    }
    if (champion) setFor(champion as unknown as Record<string, number>, 'drop', 0, undo)
    for (const list of [wagons, engines]) if (list) for (const t of list) setFor(t as unknown as Record<string, number>, 'lost', 0, undo)
  }

  /** The attack is over and left: everything as it was. */
  close(m?: SiegeMatch): void {
    const s = this.session
    if (!s || (m && s.front.match !== m)) return
    this.last = reached(s.front.match)
    s.front.active = false
    s.front.say = null
    this.fronts.delete(s.front.match)
    this.session = null
    for (let i = s.undo.length - 1; i >= 0; i--) s.undo[i]()
  }

  /** Every hand off. */
  dispose(): void {
    this.close()
    for (let i = this.undo.length - 1; i >= 0; i--) this.undo[i]()
    this.undo.length = 0
  }

  private keep(u: Undo | null): void {
    if (u) this.undo.push(u)
  }

  // ---- the siege's own ----

  private layCore(): void {
    const self = this
    const stage = Stage3.prototype as unknown as Record<string, unknown>
    // the announcer is the stage's (private there), there from its start
    this.keep(lay(stage, 'init', (own) => function (this: Stage3) {
      own.call(this)
      const f = self.fronts.get(this.match)
      const h = (this as unknown as { h?: { announce?(text: string): void } }).h
      if (f && typeof h?.announce === 'function') f.say = (text) => h.announce!(text)
    }))
    this.keep(lay(stage, 'dispose', (own) => function (this: Stage3) {
      self.close(this.match)
      own.call(this)
    }))
    const match = Match.prototype as unknown as Record<string, unknown>
    this.keep(lay(match, 'muster', (own) => function (this: SiegeMatch) {
      const f = self.fronts.get(this)
      if (!f || !this.waiting.length) return own.call(this)
      f.march()
    }))
    // inside: the same men a second, in smaller numbers more often
    this.keep(lay(match, 'inside', (own) => function (this: Private, dt: number) {
      if (!self.isFront(this)) return own.call(this, dt as never)
      const r = INNER.reserve as unknown as Record<string, number>
      const q = INNER.relief as unknown as Record<string, number>
      const rw = r.wave, re = r.every, qw = q.wave, qe = q.every
      r.wave = FLOW.reserve.each
      r.every = FLOW.reserve.every
      q.wave = FLOW.relief.each
      q.every = FLOW.relief.every
      try {
        return own.call(this, dt as never)
      } finally {
        r.wave = rw
        r.every = re
        q.wave = qw
        q.every = qe
      }
    }))
    // the wall falls: a moment to see it, then on
    this.keep(lay(match, 'pause', (own) => function (this: Private, dt: number) {
      own.call(this, dt as never)
      if (self.isFront(this) && this.phase === 'breach_transition' && !this.result && this.t >= FLOW.breach) this.enter()
    }))
    // no countdown to the next batch: they walk in as they are needed
    this.keep(lay(HudView.prototype, 'update', (own) => function (this: HudView, m: SiegeMatch) {
      const v = own.call(this, m as never) as { timer: { label: string } | null }
      if (v?.timer?.label === 'Reserves' && self.fronts.has(m)) v.timer = null
      return v
    }))
  }

  // ---- the other features' ----

  private laySiblings(): void {
    const self = this
    const { story, pace, page, words, tactic, encounter } = this.kin
    // siege-pacing-summary: no "Wave n of 3"; what was "Wave n cleared" says what was taken
    if (story) this.keep(lay(story.prototype, 'look', (own) => function (this: { side: string; done?: number }, m: SiegeMatch, dt: number) {
      const f = self.fronts.get(m)
      if (f && this.side === 'attack') return f.objective(m)
      return own.call(this, m as never, dt as never)
    }))
    // its tempo inside: the garrison's relief was hurried on at the start of each "wave"
    if (pace) this.keep(lay(pace.prototype, 'step', (own) => function (this: { m?: SiegeMatch }, dt: number) {
      const m = this.m
      if (m && m.stage !== 'outer' && self.fronts.has(m)) return
      return own.call(this, dt as never)
    }))
    // its end card: the ground taken, not the waves cleared
    if (page) this.keep(lay(page.prototype, 'update', (own) => function (this: { facts?: { label: string; value: string }[]; strip?: HTMLElement }) {
      if (!self.pages.has(this)) {
        self.pages.add(this)
        self.endCard(this)
      }
      return own.call(this)
    }))
    // war-gate-tactics: its wave word, and its last word
    if (words) {
      this.keep(lay(words.prototype, 'wave', (own) => function (this: unknown, n: number, side: string) {
        if (side === 'attack' && self.session) return
        return own.call(this, n as never, side as never)
      }))
      this.keep(lay(words.prototype, 'over', (own) => function (this: { show?: (w: string, s: string, b: string, f: boolean) => void }, v: string, side: string, wave: number) {
        const m = self.session?.front.match
        if (side !== 'attack' || !m || typeof this.show !== 'function') return own.call(this, v as never, side as never, wave as never)
        const r = reached(m)
        this.show(v, attackVerdict(v === 'victory', r.breached, r.plaza), v === 'victory' ? 'Victory' : 'Defeat', true)
      }))
    }
    if (tactic) this.keep(lay(tactic.prototype, 'count', (own) => function (this: { m: SiegeMatch; taken: Set<string> }) {
      const f = self.fronts.get(this.m)
      if (!f || !this.taken) return own.call(this)
      f.objectives(this.taken, self.kin.extra ?? 0)
    }))
    // siege-champions: one of the garrison from the first moment, not the third wave's boss
    if (encounter) this.keep(lay(encounter.prototype, 'step', (own) => function (this: {
      match: SiegeMatch; actor: unknown; felled: boolean; gone: boolean; landed: boolean; countIn: number
      enter(): void; names?: { enters: string; stands: string }
    }, dt: number) {
      const m = this.match
      if (!self.fronts.has(m) || this.actor) return own.call(this, dt as never)
      if (this.felled || this.gone || m.result || m.stage === 'closed' || !(dt > 0)) return
      // Retry while the optional model loads, independent of elapsed battle time and losses.
      if ((this.countIn -= dt) > 0) return
      this.countIn = 0.1
      if (this.names) {
        const faction = m.o.defender
        this.names.enters = this.names.stands = faction[0].toUpperCase() + faction.slice(1) + ' elemental fighter'
      }
      const n = m.events.length
      this.enter()
      if (!this.actor) return
      // Only discard the arrival effect. Preserve any combat events from the first step.
      m.events.length = n
      this.landed = true
      const fight = (this.actor as { fight: { state: string } }).fight
      if (fight.state === 'enter') fight.state = 'walk'
      return own.call(this, dt as never)
    }))
  }

  /** The end card of an attack: its second number is how far it came. */
  private endCard(p: { facts?: { label: string; value: string }[]; strip?: HTMLElement }): void {
    const r = this.session ? reached(this.session.front.match) : this.last
    const facts = p.facts
    if (!r || !facts) return
    for (let i = 0; i < facts.length; i++) {
      if (facts[i].label !== 'Waves cleared') continue
      const g = groundTaken(r.won, r.breached, r.plaza)
      const li = p.strip?.children[i]
      const b = li?.querySelector('b')
      if (li && b) {
        b.textContent = g.value
        if (b.nextSibling) b.nextSibling.textContent = g.label
        else li.append(g.label)
      }
      facts[i] = g
    }
  }
}
