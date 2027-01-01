// One siege's ladders (pure, on the siege's own clock through `joinSieges`). The squad nearest the wall carries two of them to
// gaps in the battlements, raises them and climbs; up there its blades reach the garrison, whom no blade reaches from below,
// and then the works of the turrets beside them. While they do, they batter no wall. Nobody of theirs on top: the guards push
// the ladders over. What a soldier is to the siege (health, blows, orders) stays the siege's; README.md.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import { PROBLEM_TEXT } from '../../bases/siege/commands/index.ts'
import { SQUADS, isFit } from '../../bases/siege/squads/index.ts'
import { wallPart } from '../../bases/siege/walls/index.ts'
import { FOOT_Z, LADDER, SAY, SILL, TOP, WALK, carry, depthOn, heightOn, stretchAt, turnTo, type Ladder, type State, type Stretch } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Soldier = Band['q']['members'][number]
type Body = Band['bodies'] extends Map<number, infer K> ? K : never

/** What is used of the match that is private there (the test says so if it changes). */
interface Inside {
  held(b: Band): boolean
  takePlaces(b: Band, dt: number): void
  breach(dt: number): void
  shoot(dt: number): void
  wound(b: Band, s: Soldier, damage: number, knock: number, x: number, z: number, faction: FactionId | null, shake?: boolean): boolean
  hurtTurret(id: string, amount: number): void
}

export const WALKS = 0
export const CLIMBS = 1
export const OVER = 2
export const ON_TOP = 3
export const FALLS = 4

interface Man {
  s: Soldier
  k: Body
  /** Which ladder; null: an archer, who stays at the foot. */
  ladder: Ladder | null
  /** His place at it, and beside which end of it he carries. */
  i: number
  at: typeof WALKS | typeof CLIMBS | typeof OVER | typeof ON_TOP | typeof FALLS
  /** Metres along the ladder, or seconds over the battlements. */
  up: number
  /** Where he is seen. */
  x: number
  y: number
  z: number
  vy: number
  yaw: number
  pace: number
  dead: boolean
}
interface Guard { b: Band; s: Soldier; x: number; z: number }

const LOOK = 0.2

export class Escalade implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  /** The announcer. */
  say: (text: string) => void = () => {}
  /** Those that stand or are on their way; they stay after the men are down, until somebody pushes them over. */
  readonly ladders: Ladder[] = []
  /** Ladders raised, men who got up, guards and turrets they took, since the siege began. */
  readonly told = { raised: 0, up: 0, guards: 0, turrets: 0, pushed: 0 }
  private band: Band | null = null
  private stretch: Stretch | null = null
  private side: 1 | -1 = 1
  private down = false
  private life = 0
  private wait = 0
  private look = 0
  /** Only while the turrets shoot. */
  private firing = false
  private readonly men: Man[] = []
  private readonly byKey = new Map<number, Man>()
  private readonly guards: Guard[] = []
  private nGuards = 0
  private readonly rng: () => number
  private readonly inside: Inside
  private readonly undo: () => void

  constructor(m: SiegeMatch) {
    this.match = m
    this.rng = makeRng(m.o.seed * 31 + 5)
    const inside = (this.inside = m as unknown as Inside)
    if ([inside.held, inside.takePlaces, inside.breach, inside.shoot, inside.wound, inside.hurtTurret].some((f) => typeof f !== 'function')) throw new Error('siege-scaling-ladders: nobody can be sent up')
    const { held, takePlaces, breach, shoot, wound } = inside
    const { figures, command } = m
    // (a squad that is held stands where it is put, and neither strikes nor chases)
    const mine = {
      held: (b: Band): boolean => b === this.band || held.call(m, b),
      takePlaces: (b: Band, dt: number): void => (b === this.band ? this.move(dt) : takePlaces.call(m, b, dt)),
      breach: (dt: number): void => {
        const { band } = this
        const was = band?.channel ?? null
        if (band) band.channel = null
        try {
          breach.call(m, dt)
        } finally {
          if (band) band.channel = was
        }
      },
      // (no turret fires on its own wall, and whoever is on a ladder has his shield over his head)
      shoot: (dt: number): void => {
        this.firing = true
        try {
          shoot.call(m, dt)
        } finally {
          this.firing = false
        }
      },
      wound: (b: Band, s: Soldier, damage: number, knock: number, x: number, z: number, faction: FactionId | null, shake?: boolean): boolean => {
        const q = b === this.band ? this.byKey.get(s.id) : undefined
        if (q && this.firing && (q.at === ON_TOP || q.at === OVER)) return false
        return wound.call(m, b, s, q?.at === CLIMBS ? damage * LADDER.shield : damage, knock, x, z, faction, shake)
      },
    }
    Object.assign(inside, mine)
    const seen: SiegeMatch['figures'] = () => {
      const all = figures.call(m)
      if (this.byKey.size) for (let i = 0; i < all.length; i++) this.show(all[i])
      return all
    }
    m.figures = seen
    // a new order calls them down; the one they are carrying out does not
    const told: SiegeMatch['command'] = (r) => {
      const res = command.call(m, r)
      if (res.ok && this.band && r.command !== 'attack-wall' && res.squads.includes(this.band.id)) this.comeDown()
      return res
    }
    m.command = told
    this.undo = () => {
      if (inside.held === mine.held) inside.held = held
      if (inside.takePlaces === mine.takePlaces) inside.takePlaces = takePlaces
      if (inside.breach === mine.breach) inside.breach = breach
      if (inside.shoot === mine.shoot) inside.shoot = shoot
      if (inside.wound === mine.wound) inside.wound = wound
      if (m.figures === seen) m.figures = figures
      if (m.command === told) m.command = command
    }
  }

  dispose(): void {
    this.release()
    this.byKey.clear()
    this.ladders.length = 0
    this.undo()
  }

  get state(): State {
    return this.band ? 'on' : this.wait > 0 ? 'wait' : 'ready'
  }

  get left(): number {
    return Math.max(0, this.wait)
  }

  /** How many stand on the wall. */
  get up(): number {
    let n = 0
    for (const q of this.men) if (!q.dead && q.at === ON_TOP) n++
    return n
  }

  private stands(x: number): boolean {
    for (const p of this.match.walls.parts) if (p.outZ === -1 && x > p.box.minX && x < p.box.maxX) return (wallPart(this.match.walls, p.id)?.hp ?? 0) > 0
    return false
  }

  /** Null: they are on their way; else why not. */
  give(): string | null {
    const { match: m } = this
    if (m.stage === 'inner') return 'Only before the walls.'
    if (m.stage !== 'outer') return PROBLEM_TEXT['not-now']
    if (this.band) return 'They are on the ladders.'
    if (this.wait > 0) return `Ready in ${Math.ceil(this.wait)} s.`
    let best: Band | null = null
    let any = false
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length) continue
      any = true
      if (b.proxy.z < FACE - LADDER.reach || b.q.broken || b.march.up || this.blades(b) < LADDER.least) continue
      if (!best || b.proxy.z > best.proxy.z) best = b
    }
    if (!any) return PROBLEM_TEXT['no-squads']
    if (!best) return 'No squad with blades at the wall.'
    const { x, z } = best.proxy
    const side = x < 0 ? -1 : 1
    const stretch = stretchAt(x)
    if (!stretch.gaps.some((g) => this.stands(g * side))) return 'That wall is down already.'
    this.stretch = stretch
    this.side = side
    this.watch()
    if (!this.nGuards && !this.works(side * stretch.gaps[0])) return 'Nobody is left on that wall.'
    if (this.beset(best, LADDER.beset + 4)) return 'Foes are in the way.'
    this.band = best
    this.down = false
    this.life = 0
    // one that still stands there is used again; others are left to fall
    const two: Ladder[] = []
    for (const l of this.ladders) if (l.phase === 'set' && stretch.gaps.some((g) => g * side === l.x)) two.push(l)
      else if (l.phase !== 'fall') this.topple(l)
    for (const g of stretch.gaps) {
      if (two.some((l) => l.x === g * side) || !this.stands(g * side)) continue
      const l: Ladder = { x: g * side, atX: x + (two.length ? 0.7 : -0.7), atZ: z, lies: Math.atan2(x - g * side, z - FOOT_Z), phase: 'carry', t: 0, shove: 0 }
      this.ladders.push(l)
      two.push(l)
    }
    let blades = 0
    let bows = 0
    for (const s of best.q.members) {
      const k = best.bodies.get(s.id)!
      const bow = k.role === 'ranged'
      const q: Man = {
        s, k, ladder: bow ? null : two[blades % two.length], i: bow ? bows++ : Math.floor(blades++ / two.length),
        at: WALKS, up: 0, x: s.x, y: 0, z: s.z, vy: 0, yaw: s.yaw, pace: s.pace, dead: false,
      }
      this.men.push(q)
      this.byKey.set(s.id, q)
    }
    this.say(SAY.go)
    return null
  }

  private blades(b: Band): number {
    let n = 0
    for (const s of b.q.members) if (b.bodies.get(s.id)!.role !== 'ranged' && isFit(s)) n++
    return n
  }

  private comeDown(): void {
    this.down = true
  }

  /** The squad is the siege's again. */
  private release(): void {
    const { band } = this
    if (!band) return
    for (const q of this.men) {
      if (q.dead) continue
      q.k.lift = 0
      this.byKey.delete(q.s.id)
    }
    this.men.length = 0
    band.goal = null
    this.band = this.stretch = null
    // (called off before anybody was up: they may try again soon)
    this.wait = this.life > 0 ? LADDER.again : LADDER.soon
  }

  private topple(l: Ladder): void {
    l.phase = 'fall'
    l.t = 0
    for (const q of this.men) if (q.ladder === l && !q.dead && (q.at === CLIMBS || q.at === OVER)) this.throwOff(q)
  }

  private throwOff(q: Man): void {
    q.at = FALLS
    q.vy = 0
  }

  /** Where the garrison of that stretch is seen just now. */
  private watch(): void {
    this.nGuards = 0
    const { side, stretch } = this
    if (!stretch) return
    for (const f of this.match.figures() as readonly Figure[]) {
      if (f.side !== 'defender' || !f.alive || !f.soldier || f.lift < 5 || f.z > FACE + 4) continue
      const u = f.x * side
      if (u < stretch.from - 1 || u > stretch.to + 1) continue
      const b = this.match.bands.get(f.squad)
      if (!b?.onWall) continue
      const g = (this.guards[this.nGuards] ??= { b, s: f.soldier, x: 0, z: 0 })
      g.b = b
      g.s = f.soldier
      g.x = f.x
      g.z = f.z
      this.nGuards++
    }
  }

  /** The nearest turret that still shoots, of the towers at either end of their stretch. */
  private works(x: number): { id: string; x: number } | null {
    let best: { id: string; x: number } | null = null
    for (const t of this.match.turrets.turrets) {
      if (t.hp <= 0 || t.x * this.side < 0 || !this.stretch!.towers.includes(Math.abs(t.x))) continue
      if (!best || Math.abs(t.x - x) < Math.abs(best.x - x)) best = t
    }
    return best
  }

  // ---- their way ----

  /** In place of the squad's own steps: each to the ladder, up, and along the wall (within the siege's tick). */
  private move(dt: number): void {
    for (const q of this.men) {
      if (q.dead || !q.s.alive) continue
      const { s } = q
      q.pace = 0
      if (q.at === FALLS) this.fall(q, dt)
      else if (q.at === WALKS) this.walk(q, dt)
      else if (isFit(s)) {
        if (q.at === CLIMBS) this.climb(q, dt)
        else if (q.at === OVER) this.over(q, dt)
        else this.fight(q, dt)
      }
      // (the siege reckons with him at the foot of the wall below: near enough for its stones, and never inside it)
      s.x = q.x
      s.z = Math.min(q.z, FACE - 0.9)
      s.vx = s.vz = s.kx = s.kz = 0
      s.yaw = q.yaw
      s.pace = q.pace
      q.k.lift = q.y
    }
    this.elbows()
  }

  private go(q: Man, x: number, z: number, pace: number, dt: number, facing?: number): boolean {
    const dx = x - q.x
    const dz = z - q.z
    const d = Math.sqrt(dx * dx + dz * dz)
    const step = Math.min(d, pace * dt)
    if (d > 1e-4) {
      q.x += (dx / d) * step
      q.z += (dz / d) * step
    }
    q.pace = step / dt
    q.yaw = turnTo(q.yaw, d > 0.3 ? Math.atan2(dx, dz) : facing ?? q.yaw, 8 * dt)
    return d - step < 1e-3
  }

  private walk(q: Man, dt: number): void {
    const l = q.ladder
    if (!l) {
      // archers keep the foot, and shoot from there
      const g = this.stretch!.gaps
      this.go(q, this.side * ((g[0] + g[1]) / 2 + (q.i - 1) * 1.3), FOOT_Z - 2.6, 5, dt, 0)
    } else if (l.phase === 'carry') {
      // two a side, along it
      const along = 1.3 + (q.i >> 1) * 2.9
      const beside = q.i % 2 ? 0.42 : -0.42
      const ux = Math.sin(l.lies)
      const uz = Math.cos(l.lies)
      this.go(q, l.atX + ux * along + uz * beside, l.atZ + uz * along - ux * beside, LADDER.carry + 1.6, dt, l.lies + Math.PI)
    } else if (this.down || l.phase === 'fall') this.go(q, q.x, FOOT_Z - 1.6, 4, dt, 0)
    else {
      // in a line at the foot, the next one goes up as soon as there is room
      let ahead = 0
      let last = Infinity
      for (const o of this.men) {
        if (o === q || o.dead || o.ladder !== l) continue
        if (o.at === WALKS && o.i < q.i) ahead++
        if (o.at === CLIMBS) last = Math.min(last, o.up)
      }
      const there = this.go(q, l.x + (ahead ? 0.5 * (ahead % 2 ? 1 : -1) : 0), FOOT_Z - 0.35 - ahead * 0.9, 4.4, dt, 0)
      if (there && !ahead && l.phase === 'set' && last > LADDER.gap && isFit(q.s)) {
        q.at = CLIMBS
        q.up = 0
      }
    }
    if (q.at === WALKS) {
      // (round the rocks; the wall is never in the way)
      this.match.collide(q, q.s.radius, true)
      q.y = 0
    }
  }

  private climb(q: Man, dt: number): void {
    const l = q.ladder!
    const was = q.up
    let room: number = SILL
    for (const o of this.men) if (o !== q && !o.dead && o.ladder === l && o.at === CLIMBS) {
      if (!this.down && o.up > q.up) room = Math.min(room, o.up - LADDER.gap)
      if (this.down && o.up < q.up) room = Math.min(room, q.up - o.up - LADDER.gap)
    }
    if (this.down) q.up = Math.max(0, q.up - Math.max(0, Math.min(room, LADDER.descend * dt)))
    else q.up = Math.max(q.up, Math.min(room, q.up + LADDER.climb * dt))
    q.x = l.x
    q.y = heightOn(q.up)
    q.z = depthOn(q.up)
    q.yaw = turnTo(q.yaw, 0, 8 * dt)
    // (legs that move: the crowd's own stride goes by it)
    q.pace = Math.abs(q.up - was) / dt * 1.2
    if (this.down && q.up <= 0) {
      q.at = WALKS
      q.y = 0
    } else if (!this.down && q.up >= SILL - 0.01) {
      q.at = OVER
      q.up = 0
    }
  }

  private over(q: Man, dt: number): void {
    // (down again the same way, backwards)
    q.up = Math.max(0, Math.min(1, q.up + ((this.down ? -1 : 1) * dt) / LADDER.over))
    const from = depthOn(SILL)
    q.z = from + (WALK.front - from) * q.up
    q.y = TOP + 0.45 * Math.sin(Math.PI * q.up)
    q.yaw = turnTo(q.yaw, 0, 8 * dt)
    q.pace = 1.6
    if (this.down && q.up <= 0) {
      q.at = CLIMBS
      q.up = SILL
    } else if (!this.down && q.up >= 1) {
      q.at = ON_TOP
      q.y = TOP
      this.told.up++
    }
  }

  /** The ladder he would go down by: his own, or the other one. */
  private way(q: Man): Ladder | null {
    if (q.ladder!.phase === 'set') return q.ladder
    for (const l of this.ladders) if (l.phase === 'set' && Math.abs(l.x - q.x) < 9) return l
    return null
  }

  private fight(q: Man, dt: number): void {
    const { k } = q
    if (!this.stands(q.x)) return this.throwOff(q)
    if (this.down) {
      const l = this.way(q)
      // (no way down is left: he drops from the edge)
      if (!l) {
        if (this.go(q, q.x, WALK.front - 1, LADDER.run, dt)) this.throwOff(q)
        return
      }
      q.ladder = l
      // one after another, whoever is nearest first
      let before = 0
      const mine = Math.abs(q.x - l.x)
      for (const o of this.men) {
        if (o === q || o.dead || o.ladder !== l) continue
        if (o.at === OVER || (o.at === CLIMBS && o.up > SILL - LADDER.gap)) before++
        else if (o.at === ON_TOP && (Math.abs(o.x - l.x) < mine || (Math.abs(o.x - l.x) === mine && o.i < q.i))) before++
      }
      const away = (q.x < l.x ? -1 : 1) * before * 0.9
      if (this.go(q, l.x + away, WALK.front + (before ? 0.7 : 0), LADDER.run, dt) && !before) {
        q.at = OVER
        q.up = 1
      }
      return
    }
    let foe: Guard | null = null
    let best = Infinity
    for (let i = 0; i < this.nGuards; i++) {
      const g = this.guards[i]
      if (!g.s.alive) continue
      const d = (g.x - q.x) ** 2 + (g.z - q.z) ** 2
      if (d < best) {
        best = d
        foe = g
      }
    }
    if (foe) {
      const d = Math.sqrt(best)
      const { x, z } = foe
      // (in reach he keeps his place, or two would push each other for the same one)
      if (d > LADDER.blade - 0.15) this.go(q, x + ((q.x - x) / d) * LADDER.close, clampZ(z), LADDER.run, dt)
      q.yaw = turnTo(q.yaw, Math.atan2(x - q.x, z - q.z), 10 * dt)
      if (d > LADDER.blade || !this.swing(k)) return
      const taken = this.match.stances.squadEffect(foe.b.id).taken
      if (this.inside.wound(foe.b, foe.s, TROOPS.blow * TROOPS.power[k.tier] * LADDER.edge * Math.min(1, taken), 2, q.x, q.z, this.match.o.attacker)) this.told.guards++
      return
    }
    const t = this.works(q.x)
    if (!t) return
    const { from, to } = this.stretch!
    const u = Math.abs(t.x) < from ? from : to
    // (two abreast at the tower's door, the others behind)
    const there = this.go(q, this.side * (u + (u === from ? 1 : -1) * (q.i * 0.9)), q.ladder === this.ladders[0] ? WALK.front + 0.2 : WALK.back - 0.2, LADDER.run, dt, Math.atan2(t.x - q.x, 0))
    if (!there && Math.abs(q.x - this.side * u) > 2.4) return
    if (!this.swing(k)) return
    this.inside.hurtTurret(t.id, TROOPS.blow * TROOPS.power[k.tier] * LADDER.works)
    for (const w of this.match.turrets.turrets) if (w.id === t.id && w.hp <= 0) this.told.turrets++
  }

  private swing(k: Body): boolean {
    if (k.cool > 0) return false
    k.cool = TROOPS.every * (0.9 + 0.2 * this.rng())
    k.swing = 0
    return true
  }

  private fall(q: Man, dt: number): void {
    const from = q.y
    q.vy += 14 * dt
    q.y = Math.max(0, q.y - q.vy * dt)
    // (outward, clear of the wall; who stood on a part that fell goes down with it)
    if (q.z < FACE + 0.5) q.z = Math.max(FACE - 1.6, Math.min(q.z, FACE - 0.6) - 0.9 * dt)
    if (q.y > 0) return
    q.at = WALKS
    const high = (q.vy * q.vy) / 28
    q.vy = 0
    if (from <= 0 || high < 1) return
    if (!this.inside.wound(this.band!, q.s, high * LADDER.hurt, 6, q.x, q.z + 1, null)) q.s.stunT = Math.max(q.s.stunT, LADDER.stun)
  }

  /** Nobody up there stands in anybody else: they make room along the walk and across it, so two rows fight where one would queue. */
  private elbows(): void {
    if (this.down) return
    const { men } = this
    const { from, to } = this.stretch!
    for (let turn = 0; turn < 2; turn++) for (let i = 0; i < men.length; i++) {
      const a = men[i]
      if (a.dead || a.at !== ON_TOP) continue
      for (let j = i + 1; j < men.length; j++) {
        const b = men[j]
        if (b.dead || b.at !== ON_TOP) continue
        const dx = b.x - a.x
        // (side by side on one line: one goes to the back of the walk, the other to its front)
        const dz = b.z - a.z || (i % 2 ? 0.1 : -0.1)
        const d = Math.sqrt(dx * dx + dz * dz)
        if (d >= LADDER.elbow) continue
        // (a little every tick: who comes up after another steps out where he did)
        const push = Math.min(0.06, (LADDER.elbow - d) / 2) / d
        a.x -= dx * push
        b.x += dx * push
        a.z = clampZ(a.z - dz * push)
        b.z = clampZ(b.z + dz * push)
      }
    }
    for (const q of men) if (!q.dead && q.at === ON_TOP) {
      const u = q.x * this.side
      q.x = this.side * (u < from ? from : u > to ? to : u)
    }
  }

  // ---- after the siege's own step ----

  step(dt: number): void {
    const { match: m } = this
    if (this.wait > 0) this.wait -= dt
    if (m.stage === 'inner') {
      this.release()
      this.byKey.clear()
      for (const l of this.ladders) if (l.phase !== 'fall' && !this.stands(l.x)) this.topple(l)
    }
    for (let i = this.ladders.length - 1; i >= 0; i--) this.stepLadder(this.ladders[i], i, dt)
    this.stepDead(dt)
    if (!this.band) return
    // (whoever goes up a ladder has made up his mind: the squad's nerve holds until they are down)
    const { q } = this.band
    q.morale = Math.max(q.morale, SQUADS.morale.breaks + 0.05)
    if (m.stage !== 'outer') {
      // (the wall has just fallen: who stood on that part comes down with it, the others wait where they are)
      for (const o of this.men) if (!o.dead && o.y > 0 && !this.stands(o.x)) o.k.lift = o.y = Math.max(0, o.y - 9 * dt)
      return
    }
    if ((this.look -= dt) <= 0) {
      this.look = LOOK
      this.watch()
      this.judge()
    }
    if (this.band) this.struckBack()
  }

  private stepLadder(l: Ladder, i: number, dt: number): void {
    if (l.phase === 'carry') {
      // (nobody is left to carry it: it is dropped)
      let hands = 0
      for (const q of this.men) if (!q.dead && q.ladder === l) hands++
      if (!hands || this.down) this.ladders.splice(i, 1)
      else if (carry(l, dt)) {
        l.phase = 'raise'
        l.t = 0
      }
      return
    }
    l.t += dt
    if (l.phase === 'raise' && l.t >= LADDER.raise) {
      l.phase = 'set'
      this.told.raised++
    } else if (l.phase === 'fall' && l.t > LADDER.fall + 6) this.ladders.splice(i, 1)
    else if (l.phase === 'set') {
      if (!this.stands(l.x)) return this.topple(l)
      if (!this.stretch) return
      let pushed = false
      if (!this.held()) for (let j = 0; j < this.nGuards; j++) {
        const g = this.guards[j]
        if (g.s.alive && Math.abs(g.x - l.x) < LADDER.hands) pushed = true
      }
      l.shove = pushed ? l.shove + dt : Math.max(0, l.shove - dt)
      if (l.shove < LADDER.shove) return
      this.told.pushed++
      this.topple(l)
    }
  }

  /** Is anybody of theirs up there, or stepping over? */
  private held(): boolean {
    for (const q of this.men) if (!q.dead && (q.at === ON_TOP || q.at === OVER)) return true
    return false
  }

  /** Is it over? */
  private judge(): void {
    const { band } = this
    let blades = 0
    let high = 0
    let under = false
    for (const q of this.men) {
      if (q.dead) continue
      if (q.at !== WALKS) high++
      if (!q.ladder) continue
      blades++
      if (q.at === WALKS && !q.s.stunT) under = true
    }
    if (!band!.q.members.length) return this.release()
    if (this.down) {
      if (!high) this.release()
      return
    }
    const up = this.held()
    if (up) this.life += LOOK
    let way = false
    for (const l of this.ladders) if (l.phase !== 'fall') way = true
    if (!blades || (!way && !up)) {
      this.say(blades ? SAY.lost : SAY.beaten)
      return this.comeDown()
    }
    if (up && !this.nGuards && !this.works(this.side * this.stretch!.gaps[0])) {
      this.say(SAY.won)
      return this.comeDown()
    }
    if (this.life > LADDER.life) return this.comeDown()
    // foes among those below: they have to let go and fight
    if (under && !up && this.beset(band!, LADDER.beset)) this.comeDown()
  }

  private beset(mine: Band, near: number): boolean {
    for (const b of this.match.bands.values()) {
      if (b.q.side !== 'defend' || b.onWall || !b.q.members.length || b.proxy.z > FACE) continue
      if (Math.hypot(b.proxy.x - mine.proxy.x, b.proxy.z - mine.proxy.z) < near) return true
    }
    return false
  }

  /** A guard who strikes somebody in front of him does it with his blade: the siege has only counted a stone from above. */
  private struckBack(): void {
    for (let i = 0; i < this.nGuards; i++) {
      const g = this.guards[i]
      const k = g.s.alive ? g.b.bodies.get(g.s.id) : undefined
      if (!k || k.swing !== 0) continue
      let near: Man | null = null
      let best: number = LADDER.blade ** 2
      for (const q of this.men) {
        if (q.dead || (q.at !== ON_TOP && q.at !== OVER)) continue
        const d = (q.x - g.x) ** 2 + (q.z - g.z) ** 2
        if (d < best) {
          best = d
          near = q
        }
      }
      if (near) this.inside.wound(this.band!, near.s, TROOPS.blow * TROOPS.power[k.tier] * (k.role === 'ranged' ? LADDER.bow : 1 - TROOPS.thrown), 2, g.x, g.z, this.match.o.defender)
    }
  }

  /** Who fell on the ladder drops to its foot; who fell on the walk lies there. */
  private stepDead(dt: number): void {
    for (const [id, q] of this.byKey) {
      if (q.s.alive) continue
      if (!q.dead) {
        q.dead = true
        q.vy = 0
      }
      if (q.at === ON_TOP && this.stands(q.x)) q.y = TOP
      else if (q.y > 0) {
        q.vy += 14 * dt
        q.y = Math.max(0, q.y - q.vy * dt)
        q.z = Math.min(q.z, FACE - 0.7)
      }
      if (q.s.deadT > 9) this.byKey.delete(id)
    }
    for (let i = this.men.length - 1; i >= 0; i--) if (this.men[i].dead) this.men.splice(i, 1)
  }

  private show(f: Figure): void {
    const q = f.soldier && this.byKey.get(f.key)
    if (!q) return
    f.x = q.x
    f.z = q.z
    f.lift = q.y
    if (!f.alive) return
    f.yaw = q.yaw
    f.pace = q.pace
    if (q.at !== ON_TOP) f.swing = -1
  }

  info(): Record<string, unknown> {
    const n = [0, 0, 0, 0, 0]
    for (const q of this.men) n[q.at]++
    return { id: 'siege-scaling-ladders', state: this.state, squad: this.band?.id ?? null, ladders: this.ladders.map((l) => l.phase), walk: n[WALKS], climb: n[CLIMBS] + n[OVER], top: n[ON_TOP], facing: this.nGuards, left: +this.left.toFixed(1), ...this.told }
  }
}

const clampZ = (z: number): number => (z < WALK.front ? WALK.front : z > WALK.back ? WALK.back : z)
