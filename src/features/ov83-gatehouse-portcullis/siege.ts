// The portcullis of one War Gate siege, Attack or Defend (no picture, so node plays it too). While it is down it takes a good
// part of every blow meant for the gate, and a squad from the wall holds the gateway behind it with pikes. The computer's
// defenders have a watch at the winch; a player who defends gives the word, and the watch sees to it when they do not.
//
// It is laid over the match from outside, on this one match only: `strikeWall` (the one door for whatever hurts the gate),
// `stances.step` (where the defenders' squads are told their places), `heroTargets` / `strikeAt` (the winch).
import type { FactionId } from '../../bases/core/index.ts'
import { FACE, PART_OF } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroTarget } from '../../bases/integration/stage3/types.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import { squadOf } from '../../bases/siege/defense/lanes/index.ts'
import { wallPart, type WallPart } from '../../bases/siege/walls/index.ts'
import { HOLD, IRON, WATCH, WINCH, low, makeIron, release, shut, stepIron, takeBlow, thrust, wind, wish, type Beat, type Iron, type Sight } from './rules.ts'

/** The winch among what a hero can strike: past the match's own numbers and the other features'. */
export const WINCH_ID = 830_000
const GATE = 'war-gate'
/** Half the gate's opening (m), and how far in from the wall's face the gateway goes. */
const HALF = 5
const DEEP = 3.8
/** Where the shut doors stand (m in from the face). */
const DOORS = 0.9

/** What is laid over the match, by its own names (`strikeWall` is private there: an instance may still have its own). */
interface Doors {
  strikeWall(section: string, damage: number, element?: FactionId | null): number
  heroTargets: SiegeMatch['heroTargets']
  strikeAt: SiegeMatch['strikeAt']
}

export interface Pike { x: number; z: number; /** 0..1 */ out: number }
export type Heard = (beat: Beat | 'thrust', x: number, z: number) => void

export class Portcullis implements Followers {
  readonly match: SiegeMatch
  /** nobody new marches */
  readonly figures: readonly Figure[] = []
  readonly iron: Iron
  readonly gate: WallPart
  /** the pikes in the gateway now: the first `pikesN` of them */
  readonly pikes: readonly Pike[] = Array.from({ length: HOLD.pikes }, () => ({ x: 0, z: 0, out: 0 }))
  pikesN = 0
  /** the gate has fallen, and the iron with it */
  fallen = false
  /** what is heard and seen of it */
  onBeat: Heard = () => {}
  /** for the record */
  readonly made = { drops: 0, held: 0, crushed: 0, thrusts: 0, struck: 0, answered: 0 }

  private readonly m: Doors
  private readonly own: Doors
  private readonly laid: Doors
  private readonly stanceStep: SiegeMatch['stances']['step']
  private readonly laidStep: SiegeMatch['stances']['step']
  private readonly winch: HeroTarget = { id: WINCH_ID, x: WINCH.x, z: FACE + WINCH.behind, r: WINCH.r, tall: WINCH.tall, thing: true }
  private readonly blow = { through: 0, beat: null as Beat | null }
  private readonly sight: Sight = { sealed: false, out: false, foe: 99, told: null }
  private toldFor = 0
  private look = 0
  private crowd = 0
  /** the squad that holds the gateway, and how long it stays without anybody before it */
  private holder: string | null = null
  private stay = 0
  /** the place on the wall over the gate it was called from by the computer, to go back to; null: it was in reserve */
  private from: { x: number; z: number } | null = null
  /** seconds to each pike's next thrust, and into the one it is at (past `HOLD.back`: none), and how many it has made */
  private readonly wait = new Float32Array(HOLD.pikes)
  private readonly t = new Float32Array(HOLD.pikes).fill(9)
  private readonly n = new Uint16Array(HOLD.pikes)
  private readonly ids = new Int32Array(IRON.crush.most)
  /** the squad of the one `before` found */
  private met: ReturnType<SiegeMatch['bands']['get']>
  private wasLow = false
  private gone = false

  constructor(m: SiegeMatch) {
    this.match = m
    this.m = m as unknown as Doors
    this.gate = wallPart(m.walls, GATE)!
    this.iron = makeIron(this.gate.maxHp * IRON.hp)
    this.own = { strikeWall: this.m.strikeWall, heroTargets: m.heroTargets, strikeAt: m.strikeAt }
    this.laid = {
      strikeWall: (section, damage, element) => {
        let through = damage
        if (!this.gone && !this.fallen && (PART_OF[section] ?? section) === GATE && this.gate.hp > 0) {
          const { blow } = this
          takeBlow(this.iron, damage, blow)
          through = blow.through
          this.made.held += damage - through
          if (this.pikesN >= HOLD.least) through *= 1 - HOLD.brace
          if (blow.beat) this.tell(blow.beat)
        }
        return element === undefined ? this.own.strikeWall.call(m, section, through) : this.own.strikeWall.call(m, section, through, element)
      },
      heroTargets: (side) => {
        const list = this.own.heroTargets.call(m, side) as HeroTarget[]
        if (side === 'defender' && this.atWinch()) list.push(this.winch)
        return list
      },
      strikeAt: (side, id, ...rest) => {
        if (id !== WINCH_ID) return this.own.strikeAt.call(m, side, id, ...rest)
        // (a blow on the winch hurts nobody: no number, no hit to count)
        if (side === 'defender' && this.atWinch() && this.iron.t > WINCH.pause) this.order()
        return false
      },
    }
    Object.assign(m, this.laid)
    const { stances } = m
    this.stanceStep = stances.step
    this.laidStep = (scene, dt) => {
      this.stanceStep.call(stances, scene, dt)
      if (!this.gone) this.post()
    }
    stances.step = this.laidStep
    m.solidsKey++
  }

  // ---- the word ----

  /** It is of use still: the siege is fought before the wall, and the gate stands. */
  get live(): boolean {
    return !this.gone && !this.fallen && this.match.stage === 'outer' && !this.match.result
  }

  private atWinch(): boolean {
    const h = this.match.hero
    return this.live && this.match.o.player === 'defender' && !!h?.up && (h.x - WINCH.x) ** 2 + (h.z - this.winch.z) ** 2 < WINCH.near ** 2
  }

  /** Drops it, or has it wound up. Null: done; else why not. */
  order(): string | null {
    const { iron } = this
    if (this.match.stage !== 'outer') return this.match.stage === 'inner' ? 'The fight is inside the walls now.' : 'Not yet.'
    if (this.fallen) return 'The gate has fallen.'
    if (iron.phase === 'broken') return 'It is broken.'
    if (iron.phase === 'falling') return 'It is falling.'
    const drop = iron.phase !== 'down'
    if (drop) {
      this.see()
      if (this.sight.out) return 'Your own people are in the way.'
      if (!this.sight.sealed) return 'The gate is open for your squads.'
    }
    this.sight.told = drop ? 'down' : 'up'
    this.toldFor = WATCH.word
    this.act(this.sight.told)
    return null
  }

  private act(to: 'down' | 'up' | null): void {
    const { iron } = this
    if (to === 'down' && release(iron)) {
      this.made.drops++
      this.tell('released')
    } else if (to === 'up' && wind(iron)) this.tell('released')
  }

  private tell(beat: Beat | 'thrust', x = 0, z = FACE): void {
    this.onBeat(beat, x, z)
  }

  // ---- a tick ----

  step(dt: number): void {
    const { match: m, iron } = this
    this.pikesN = 0
    if (this.gone || !(dt > 0) || m.phase === 'intro_cutscene') return
    if (!this.fallen && this.gate.hp <= 0) {
      this.fallen = true
      this.dismiss()
      m.solidsKey++
    }
    if (!this.live) return
    if (this.toldFor > 0 && (this.toldFor -= dt) <= 0) this.sight.told = null
    this.waitBehind(dt)
    if (low(iron)) this.keepOut()
    if ((this.look -= dt) <= 0) {
      this.look = WATCH.look
      this.see()
      this.act(wish(iron, this.sight))
    }
    const beat = stepIron(iron, dt, this.sight.out)
    if (beat === 'slam') this.crush()
    if (beat) this.tell(beat)
    if (low(iron) !== this.wasLow) {
      this.wasLow = !this.wasLow
      m.solidsKey++
    }
    this.muster(dt)
    this.fight(dt)
  }

  /**
   * The computer's champion goes for whoever is nearest, and would stand in the gateway against the shut doors for as long as
   * anybody is before them: right under the iron. He waits behind it.
   */
  private waitBehind(dt: number): void {
    const { match: m, sight } = this
    const c = m.leader('defender')
    if (!c?.up || c === m.hero || !sight.sealed || sight.foe > WATCH.near || !inWay(c.x, c.z) || c.z < FACE + 0.3) return
    c.z = Math.min(FACE + DEEP + 0.05, c.z + WATCH.back * dt)
  }

  /**
   * Who is where. Their own in the gateway, or near it on their way in or out, keep it up; a squad posted out on a road does
   * not: it is wound up again for them when they come home.
   */
  private see(): void {
    const { match: m, sight } = this
    sight.sealed = m.stances.phase === 'sealed'
    let out = m.stances.gate === 'guarded'
    let foe = 99
    this.crowd = 0
    const h = m.leader('defender')
    if (h?.up && (inWay(h.x, h.z) || (h.z < FACE && toGate(h.x, h.z) < (h === m.hero ? WATCH.hero : WATCH.champion)))) out = true
    const lead = m.leader('attacker')
    if (lead?.up) foe = toGate(lead.x, lead.z)
    for (const b of m.bands.values()) {
      const { side, members } = b.q
      if (side === 'defend') {
        if (b.onWall || b.id === this.holder) continue
        if (b.goal && members.length && b.goal.z > FACE !== b.proxy.z > FACE && toGate(b.proxy.x, b.proxy.z) < WATCH.squad) out = true
        const from = posted(b) ? DOORS : -0.6
        for (let i = 0; i < members.length; i++) if (inWay(members[i].x, members[i].z) && members[i].z > FACE + from) out = true
        continue
      }
      for (let i = 0; i < members.length; i++) {
        const d = toGate(members[i].x, members[i].z)
        if (d < foe) foe = d
        if (d < HOLD.near) this.crowd++
      }
    }
    sight.out = out
    sight.foe = foe
  }

  /** It comes down on whoever pushes at the doors. */
  private crush(): void {
    const { match: m, ids } = this
    const C = IRON.crush
    const under = (x: number, z: number): boolean => Math.abs(x) < HALF + 0.3 && z > FACE - C.reach
    // (whoever is felled leaves the list: so first who, then the blows)
    let n = 0
    for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) if (n < ids.length && under(s.x, s.z)) ids[n++] = s.id
    for (let i = 0; i < n; i++) if (this.own.strikeAt.call(m, 'defender', ids[i], C.damage, C.knock, 0, FACE + 2)) this.made.crushed++
    const h = m.hero
    if (m.o.player === 'attacker' && h?.up && under(h.x, h.z)) m.onHero(C.damage, h.x, FACE + 2, C.knock)
  }

  /** Who fights before the gate, out on their road, is shoved against the doors at times: with the iron down, against that. */
  private keepOut(): void {
    for (const b of this.match.bands.values()) {
      if (b.q.side !== 'defend' || b.onWall || !posted(b)) continue
      for (const s of b.q.members) if (s.z > FACE - 0.2 && s.z < FACE + DOORS && Math.abs(s.x) < HALF) s.z = FACE - 0.2
    }
  }

  // ---- the gateway ----

  /** Which squad holds the gateway: the nearest that stands on the wall and has nothing else to do. */
  private muster(dt: number): void {
    const { match: m } = this
    if (this.crowd >= HOLD.from) this.stay = HOLD.stay
    else this.stay -= dt
    const wanted = this.stay > 0 && this.sight.sealed && !m.opening
    if (this.holder) {
      const b = m.bands.get(this.holder)
      if (wanted && b && b.q.members.length >= HOLD.least && (this.from ? !this.aloof && squadOf(m.lanes, this.holder)?.phase === 'reserve' : this.free(this.holder))) return
      this.dismiss()
    }
    if (!wanted || this.crowd < HOLD.from) return
    let best = 99
    let id: string | null = null
    for (const b of m.bands.values()) {
      if (b.q.side !== 'defend' || !b.onWall || b.q.members.length < HOLD.least || !(this.free(b.id) || (shut(this.iron) && !this.aloof && this.overGate(b.id)))) continue
      const d = Math.abs(b.proxy.x)
      if (d < best) {
        best = d
        id = b.id
      }
    }
    if (id) this.call(id)
  }

  /** Tide and Gale open their breaches from where no pike reaches: a squad over the gate is worth more up there, throwing. */
  private get aloof(): boolean {
    const { attacker } = this.match.o
    return (attacker === 'tide' || attacker === 'gale')
  }

  /** The computer posts a squad on the wall over the gate: it may be called down too. A player's posts are the player's. */
  private overGate(id: string): boolean {
    const { match: m } = this
    if (m.o.player === 'defender') return false
    const q = squadOf(m.lanes, id)
    return q?.phase === 'holding' && q.post?.line === 'wall' && q.post.lane === 'center'
  }

  private call(id: string): void {
    const { match: m } = this
    const b = m.bands.get(id)!
    this.holder = id
    this.from = null
    if (!this.overGate(id)) return
    // (lent to the reserve, whose places the stances give: so it walks, climbs and strikes as those do. It keeps its post)
    this.from = b.goal ? { x: b.goal.x, z: b.goal.z } : { x: b.proxy.x, z: b.proxy.z }
    squadOf(m.lanes, id)!.phase = 'reserve'
  }

  /** Back to where the holder was, unless it has been sent somewhere else since. */
  private dismiss(): void {
    const { match: m, holder: id, from } = this
    this.holder = this.from = null
    if (!id || !from) return
    const b = m.bands.get(id)
    const q = squadOf(m.lanes, id)
    if (q?.phase !== 'reserve' || !q.post) return
    q.phase = 'holding'
    if (!b?.q.members.length) return
    b.goal = from
    b.chasing = false
    m.army.holdAt(b.q, from.x, from.z, { yaw: Math.PI, shape: 'line' })
  }

  /** Not sent down a road by the player, and not mending anything. */
  private free(id: string): boolean {
    const o = this.match.stances.orders.get(id)
    return !!o && o.task !== 'repair' && squadOf(this.match.lanes, id)?.phase === 'reserve'
  }

  /** After the stances have told everybody their place: the holder's is behind the iron. Along the wall, then down. */
  private post(): void {
    const { holder, match: m } = this
    const o = holder ? m.stances.orders.get(holder) : undefined
    const b = holder ? m.bands.get(holder) : undefined
    if (!o || !b) return
    const above = b.onWall && Math.abs(b.proxy.x) > 2.4
    o.task = 'plug'
    o.x = 0
    o.z = above ? FACE + 1.5 : FACE + HOLD.behind
    o.pace = HOLD.pace
    o.yaw = Math.PI
    o.onWall = above
    o.there = false
    o.target = null
  }

  private fight(dt: number): void {
    const { match: m } = this
    const b = this.holder ? m.bands.get(this.holder) : undefined
    if (!b || b.onWall) return
    const { members } = b.q
    for (let i = 0; i < members.length && this.pikesN < HOLD.pikes; i++) {
      const s = members[i]
      if (Math.abs(s.x) > HALF - 0.6 || Math.abs(s.z - FACE - HOLD.behind) > 1.7 || (b.bodies.get(s.id)?.lift ?? 0) > 0.6) continue
      const k = this.pikesN++
      const p = this.pikes[k]
      p.x = s.x
      p.z = s.z
      const was = this.t[k]
      this.t[k] = Math.min(9, was + dt)
      this.wait[k] -= dt
      if (was < HOLD.lands && this.t[k] >= HOLD.lands) this.land(k, s.id, s.x, s.z, TROOPS.power[b.bodies.get(s.id)?.tier ?? 1])
      else if (this.wait[k] <= 0 && was >= HOLD.back && this.before(s.x)) {
        this.t[k] = 0
        // (one after another, never all at once)
        this.wait[k] = HOLD.every * (0.9 + 0.05 * k)
        const body = b.bodies.get(s.id)
        if (body) {
          body.swing = 0
          body.cool = Math.max(body.cool, TROOPS.every)
        }
      }
      p.out = thrust(this.t[k])
    }
  }

  /** The attacker before the pike at `x`: nearest the doors. The player's own hero, if they storm, is -1; 0: nobody. */
  private before(x: number): number {
    const { match: m } = this
    let id = 0
    let best: number = FACE - HOLD.reach
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack') continue
      const { members } = b.q
      for (let i = 0; i < members.length; i++) {
        const s = members[i]
        if (s.z <= best || Math.abs(s.x - x) > HOLD.aside) continue
        best = s.z
        id = s.id
        this.met = b
      }
    }
    const h = m.hero
    if (m.o.player === 'attacker' && h?.up && h.z > best && Math.abs(h.x - x) < HOLD.aside) id = -1
    return id
  }

  private land(k: number, own: number, x: number, z: number, power: number): void {
    const { match: m } = this
    const id = this.before(x)
    if (!id) return
    this.made.thrusts++
    this.tell('thrust', x, FACE - 1)
    const damage = TROOPS.blow * HOLD.blow * power
    if (id < 0) m.onHero(HOLD.hero * power, x, z, 2)
    else if (this.own.strikeAt.call(m, 'defender', id, damage, 2, x, z)) {
      this.made.struck++
      const met = this.met?.bodies.get(id)
      if (met) met.cool = Math.max(met.cool, HOLD.balk)
    }
    // with no iron before them the timber is not enough: they are reached through it too
    if (shut(this.iron) || ++this.n[k] % HOLD.answer || id < 0) return
    if (this.own.strikeAt.call(m, 'attacker', own, TROOPS.blow, 1, x, FACE - 1)) this.made.answered++
  }

  // ---- the rest ----

  /** What the player's fighter cannot walk through: the winch, and the iron while it hangs low before somebody outside. */
  solids(out: { x: number; z: number; r: number }[]): void {
    if (!this.live) return
    out.push({ x: WINCH.x, z: this.winch.z, r: WINCH.solid })
    const h = this.match.hero
    if (this.match.o.player !== 'defender' || !low(this.iron) || !h || h.z > FACE - 0.4) return
    for (let x = -4.5; x <= 4.5; x += 1) out.push({ x, z: FACE + 0.5, r: 0.7 })
  }

  info(): Record<string, unknown> {
    const { iron, made } = this
    return {
      id: 'ov83-gatehouse-portcullis', phase: iron.phase, down: +iron.down.toFixed(3), hp: Math.round(iron.hp), max: Math.round(iron.max), fallen: this.fallen,
      holder: this.holder, pikes: this.pikesN, foe: +this.sight.foe.toFixed(1), out: this.sight.out, told: this.sight.told, made: { ...made, held: Math.round(made.held) },
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.dismiss()
    this.pikesN = 0
    this.onBeat = () => {}
    // (back to the class's own, unless somebody has laid theirs over ours since: ours then only passes on)
    const m = this.match as unknown as Partial<Doors>
    for (const k of ['strikeWall', 'heroTargets', 'strikeAt'] as const) {
      if (m[k] !== this.laid[k]) continue
      if (this.own[k] === (Object.getPrototypeOf(this.match) as Doors)[k]) delete m[k]
      else Object.assign(m, { [k]: this.own[k] })
    }
    const stances = this.match.stances as Partial<SiegeMatch['stances']>
    if (stances.step === this.laidStep) {
      if (this.stanceStep === Object.getPrototypeOf(this.match.stances).step) delete stances.step
      else stances.step = this.stanceStep
    }
    this.match.solidsKey++
  }
}

/** A squad with its place outside, and out there. */
const posted = (b: { goal: { z: number } | null; proxy: { z: number } }): boolean => !!b.goal && b.goal.z < FACE && b.proxy.z < FACE - 1
/** In the gateway itself, under one of the two leaves or between them. */
const inWay = (x: number, z: number): boolean => Math.abs(x) < HALF && z > FACE - 0.6 && z < FACE + DEEP
/** Metres to the gate's opening. */
const toGate = (x: number, z: number): number => Math.max(0, Math.abs(x) - HALF) + Math.abs(FACE - z)
