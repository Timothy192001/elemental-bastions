// One attack siege's enemy elemental fighters, from the walk-up to the end (pure: no page, no Three; whoever draws them reads
// the fighters and the events). They are not soldiers of the match: for this one match `heroTargets` and `strikeAt` are laid
// over, so that the player's fists and moves find them as they find a soldier, and what they cast goes through the match's
// own `strikeAt` and `onHero`. Everything is made at the start; a tick makes nothing new.
import { inZone, type BossZone } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Champion } from '../../bases/integration/stage3/champion.ts'
import { FACE, turned } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroTarget } from '../../bases/integration/stage3/types.ts'
import { zoneState } from '../../bases/siege/inner/index.ts'
import { ARTS, ELITE, ELITE_ARTS, FIGHTER, SAY, WAVES, aim, flightOf, healthOf, pickArt, rosterOf, trenchSpots, wallSpots, waveOf, type Art, type Bay, type PostKind } from './rules.ts'

/** Their numbers among what a hero can strike: past the match's own and the champion's (330 000). */
export const FIGHTER_ID = 340_000
/** Most fighters a siege has (the elite included). */
export const MOST = 9

export type FighterState = 'hold' | 'windup' | 'recover'

/** Something the picture shows: an art is told, let go, lands or comes to nothing; a fighter falls; the elite comes. */
export type CadreEventType = 'warn' | 'release' | 'impact' | 'cancel' | 'fell' | 'enter'

export interface CadreEvent { type: CadreEventType; f: Fighter }

export interface Shot {
  on: boolean
  /** s since it left the hands, and s it flies */
  t: number
  dur: number
  x0: number
  y0: number
  z0: number
  x1: number
  z1: number
}

export interface Fighter {
  readonly i: number
  readonly id: number
  readonly elite: boolean
  kind: PostKind
  /** where they stand now, and where they want to be */
  x: number
  z: number
  lift: number
  yaw: number
  goalX: number
  goalZ: number
  goalLift: number
  /** the squad they keep with (`line`) */
  band: string | null
  side: number
  hp: number
  maxHp: number
  up: boolean
  /** s dead; s since a blow; s of stun left; m/s really walked */
  deadT: number
  hitT: number
  stun: number
  pace: number
  /** has the fight seen them yet (the elite: not before its wave) */
  present: boolean
  state: FighterState
  /** s in this state; the art under way and its index; 0..1 of its wind-up */
  t: number
  art: Art | null
  artIndex: number
  charge: number
  /** s until each art can be used again; s until the next look for a foe */
  cooling: Float64Array
  lookIn: number
  /** aims at the player's hero */
  atHero: boolean
  /** where the art under way lands, and when (s after it began) */
  readonly zone: BossZone
  readonly zones: BossZone[]
  landsAt: number
  readonly shot: Shot
  /** the ground fx's slot that shows its mark (the picture's to set; -1 none) */
  slot: number
  /** what a fighter's body reads, in the words of the siege's champion (`siege-enemy-hero`'s Acting) */
  readonly puppet: Champion
  /** stable 0..1 for the looks */
  readonly seed: number
  /** the target object handed to the hero's blows */
  readonly target: HeroTarget
}

type Targets = SiegeMatch['heroTargets']
type Strike = SiegeMatch['strikeAt']

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

/** The places inside the walls, in the order fighters are given them. */
const INNER = ['plaza', 'gate-court', 'citadel', 'barracks', 'forge'] as const

export interface CadreOptions {
  /** The hero is in the air: marked ground does not reach them. */
  airborne?: () => boolean
  /** The defenders' trench bays, once the siege's other features have dug them (asked at the first tick). */
  bays?: (m: SiegeMatch) => readonly Bay[]
  /** A line for the announcer. */
  say?: (text: string) => void
}

export class Cadre implements Followers {
  /** (drawn by this feature itself, not by the crowd of the match) */
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly faction: FactionId
  readonly fighters: Fighter[] = []
  readonly elite: Fighter
  readonly name: string
  /** waves counted as the champion's were */
  wave: 1 | 2 | 3 = 1
  /** what came of it, for the checks */
  readonly tally = { casts: 0, landed: 0, soldiersHit: 0, heroHits: 0, felled: 0, cancelled: 0 }
  private readonly events: CadreEvent[] = []
  private head = 0
  private tail = 0
  private readonly o: CadreOptions
  private readonly own: { targets: Targets; strike: Strike }
  private readonly laid: { targets: Targets; strike: Strike }
  private gone = false
  private posted = false
  private inside = false
  private said = false
  private countIn = 0
  private meleeIn = 0
  private volleyIn = 0
  private planIn = 0
  /** s since the elite came */
  eliteT = 0
  private readonly bar = { hp: 1, maxHp: 1, name: '' }

  constructor(m: SiegeMatch, o: CadreOptions = {}) {
    this.match = m
    this.o = o
    this.faction = m.o.defender
    this.name = ELITE.names[this.faction]
    const level = (m.o.wallLevel + m.o.turretLevel) / 2
    const roster = rosterOf(level)
    for (let i = 0; i < 48; i++) this.events.push({ type: 'warn', f: null as unknown as Fighter })
    const spots = wallSpots(roster, m.o.seed)
    for (const s of spots) {
      const f = this.make(false, level)
      f.kind = s.kind
      this.place(f, s.x, s.z, s.lift)
    }
    // the squads before the wall, from the farthest out: each of the first ones has a fighter with it
    const bands = this.groundBands()
    for (let i = 0; i < roster.line; i++) {
      const f = this.make(false, level)
      f.kind = 'line'
      f.side = i % 2 ? 1 : -1
      const b = bands.length ? bands[Math.floor((i * bands.length) / roster.line) % bands.length] : null
      f.band = b?.id ?? null
      this.follow(f)
      this.place(f, f.goalX, f.goalZ, 0)
    }
    this.elite = this.make(true, level)
    this.elite.kind = 'elite'
    this.elite.present = false
    this.place(this.elite, 0, FACE - 2.5, 0)
    this.bar.name = this.name
    this.own = { targets: m.heroTargets, strike: m.strikeAt }
    this.laid = {
      targets: (side) => {
        const list = this.own.targets.call(m, side) as HeroTarget[]
        if (side === 'attacker') for (const f of this.fighters) if (f.up && f.present) {
          f.target.x = f.x
          f.target.z = f.z
          list.push(f.target)
        }
        return list
      },
      strike: (side, id, damage, knock, x, z, stun) => {
        const i = id - FIGHTER_ID
        if (i < 0 || i >= MOST) return this.own.strike.call(m, side, id, damage, knock, x, z, stun)
        const f = this.fighters[i]
        return side === 'attacker' && !!f && f.up && f.present && this.hurt(f, damage, stun ?? 0)
      },
    }
    m.heroTargets = this.laid.targets
    m.strikeAt = this.laid.strike
  }

  // ---- who they are ----

  private make(elite: boolean, level: number): Fighter {
    const i = this.fighters.length
    const hp = healthOf(elite, level)
    const zone: BossZone = { shape: 'disc', x: 0, z: 0, yaw: 0, inner: 0, outer: 1, half: 0, delay: 0 }
    const f: Fighter = {
      i, id: FIGHTER_ID + i, elite, kind: 'line', x: 0, z: 0, lift: 0, yaw: Math.PI, goalX: 0, goalZ: 0, goalLift: 0, band: null, side: 1,
      hp, maxHp: hp, up: true, deadT: 0, hitT: 9, stun: 0, pace: 0, present: true,
      state: 'hold', t: 0, art: null, artIndex: -1, charge: 0, cooling: new Float64Array(3), lookIn: 0, atHero: false,
      zone, zones: [zone], landsAt: 0, shot: { on: false, t: 0, dur: 0, x0: 0, y0: 0, z0: 0, x1: 0, z1: 0 }, slot: -1,
      puppet: { side: 'defender', x: 0, z: 0, yaw: Math.PI, hp, maxHp: hp, power: 1, up: true, deadT: 0, hitT: 9, swing: -1, cool: 0, struck: false, stun: 0, pace: 0, kx: 0, kz: 0, left: 0 },
      seed: ((i + 1) * 0.6180339) % 1,
      target: { id: FIGHTER_ID + i, x: 0, z: 0, r: FIGHTER.radius, tall: FIGHTER.tall, thing: false },
    }
    // (the first art comes a few seconds into the fight, not from all of them at once)
    f.cooling[0] = f.cooling[1] = FIGHTER.first[0] + (FIGHTER.first[1] - FIGHTER.first[0]) * f.seed
    this.fighters.push(f)
    return f
  }

  private place(f: Fighter, x: number, z: number, lift: number): void {
    f.x = f.goalX = x
    f.z = f.goalZ = z
    f.lift = f.goalLift = lift
    f.target.tall = FIGHTER.tall + lift
    this.sync(f, 0)
  }

  arts(f: Fighter): readonly Art[] {
    return f.elite ? ELITE_ARTS[this.faction] : ARTS[this.faction]
  }

  /** The defenders' squads on the ground before the wall, the farthest out first. */
  private groundBands(): { id: string; z: number }[] {
    const out: { id: string; z: number }[] = []
    for (const b of this.match.bands.values()) if (b.q.side === 'defend' && b.q.members.length && !b.onWall) out.push({ id: b.id, z: b.proxy.z })
    return out.sort((a, b) => a.z - b.z)
  }

  /** Where a line fighter stands: a little behind its squad, at its side. Without a squad, before the gate. */
  private follow(f: Fighter): void {
    const m = this.match
    let b = f.band ? m.bands.get(f.band) : undefined
    if (!b || !b.q.members.length || b.onWall) {
      // (another squad on the ground, else before the gate)
      b = undefined
      for (const q of m.bands.values()) if (q.q.side === 'defend' && q.q.members.length && !q.onWall && (!b || Math.abs(q.proxy.x - f.x) + Math.abs(q.proxy.z - f.z) < Math.abs(b.proxy.x - f.x) + Math.abs(b.proxy.z - f.z))) b = q
      f.band = b?.id ?? null
    }
    if (!b) {
      f.goalX = f.side * (7 + f.i * 0.7)
      f.goalZ = FACE - 4
    } else {
      // (two with one squad stand at either side of it, a third further out)
      let k = 0
      for (const q of this.fighters) if (q.i < f.i && q.band === f.band && q.up && q.kind === 'line') k++
      const side = k % 2 ? -f.side : f.side
      f.goalX = b.proxy.x + side * (FIGHTER.aside + Math.floor(k / 2) * 1.7)
      f.goalZ = Math.min(b.proxy.z + FIGHTER.behind + Math.floor(k / 2) * 1.2, FACE - 1.4)
    }
    f.goalLift = 0
  }

  // ---- the fight ----

  /** It is out there and can be struck. */
  stands(f: Fighter): boolean {
    return f.up && f.present
  }

  /** For the bar across the top: the elite, while it stands; null: nobody. */
  get foe(): { hp: number; maxHp: number; name: string } | null {
    const e = this.elite
    if (this.gone || !e.present || !e.up) return null
    this.bar.hp = e.hp
    this.bar.maxHp = e.maxHp
    return this.bar
  }

  step(dt: number): void {
    const m = this.match
    if (this.gone || !(dt > 0)) return
    if (!this.posted) this.post()
    for (const f of this.fighters) this.age(f, dt)
    if (m.result || m.phase === 'intro_cutscene') return
    if (m.stage === 'closed') {
      // (between the two stages everybody stands still)
      for (const f of this.fighters) if (f.state === 'windup') this.cancel(f)
      return
    }
    if (m.stage === 'inner' && !this.inside) this.goInside()
    if (!this.said && m.stage === 'outer' && m.stage1Time > SAY.after) {
      this.said = true
      this.o.say?.(SAY.begin)
    }
    if (this.elite.present) this.eliteT += dt
    else if ((this.countIn -= dt) <= 0) this.count()
    if ((this.planIn -= dt) <= 0) this.plan()
    for (const f of this.fighters) if (this.stands(f)) this.act(f, dt)
    if ((this.meleeIn -= dt) <= 0) this.melee()
    if ((this.volleyIn -= dt) <= 0) this.volley()
  }

  /** The trench bays are known once every feature has joined the siege: the trench fighters take their places then. */
  private post(): void {
    this.posted = true
    const bays = this.o.bays?.(this.match) ?? []
    const line = this.fighters.filter((f) => f.kind === 'line')
    // (a third of the line fighters keep to the trenches, where there are any)
    const spots = trenchSpots(bays, Math.min(2, Math.max(0, line.length - 1)))
    for (let k = 0; k < spots.length; k++) {
      const f = line[line.length - 1 - k]
      f.kind = 'trench'
      f.band = null
      this.place(f, spots[k].x, spots[k].z, 0)
    }
  }

  /** Clocks that run whether they fight or not; the puppet follows. */
  private age(f: Fighter, dt: number): void {
    f.hitT += dt
    f.stun = Math.max(0, f.stun - dt)
    if (!f.up) f.deadT += dt
    for (let k = 0; k < f.cooling.length; k++) f.cooling[k] -= dt
    const s = f.shot
    if (s.on && (s.t += dt) >= s.dur) {
      s.on = false
      this.land(f)
    }
    this.sync(f, dt)
  }

  private sync(f: Fighter, dt: number): void {
    const p = f.puppet
    p.x = f.x
    p.z = f.z
    p.yaw = f.yaw
    p.hp = f.hp
    p.maxHp = f.maxHp
    p.up = f.up
    p.deadT = f.deadT
    p.hitT = f.hitT
    p.stun = f.stun
    p.pace = f.pace
    // a blow of their element in the body's words: drawn back through the wind-up, let go with the art, done 0.25 s after
    if (f.state === 'windup') p.swing = 0.33 * f.charge
    else if (f.state === 'recover' && f.t < 0.25) p.swing = 0.35 + f.t
    else p.swing = -1
    if (dt > 0) p.cool = 0
  }

  /** The waves, as the champion counted them: the elite comes with the third. */
  private count(): void {
    const m = this.match
    this.countIn = 0.1
    const { left, total } = m.own('attacker')
    this.wave = Math.max(this.wave, waveOf(m.stage1Time, total ? 1 - left / total : 0, m.stage !== 'outer')) as 1 | 2 | 3
    if (this.wave < WAVES.elite) return
    const e = this.elite
    e.present = true
    e.hitT = 9
    if (m.stage === 'inner') {
      const at = this.innerSpot(e, 'plaza')
      this.place(e, at.x, at.z, 0)
    } else this.place(e, clamp(m.hero?.x ?? 0, -3, 3), FACE - 2.5, 0)
    e.yaw = Math.PI
    e.cooling[0] = e.cooling[1] = 1.2
    e.cooling[2] = 4
    this.push('enter', e)
    this.o.say?.(SAY.elite(this.name))
  }

  /** Where everybody wants to be: line fighters with their squads, the elite after its prey. */
  private plan(): void {
    this.planIn = ELITE.plan
    for (const f of this.fighters) {
      if (!this.stands(f)) continue
      if (this.inside) {
        if (f.elite) this.huntInside(f)
        else this.holdInside(f)
      } else if (f.elite) this.hunt(f)
      else if (f.kind === 'line') this.follow(f)
    }
  }

  private hunt(f: Fighter): void {
    const m = this.match
    const h = m.hero
    let px = 0
    let pz = FACE - 20
    if (h?.up && h.z < FACE && h.z > FACE - 50) {
      px = h.x
      pz = h.z
    } else {
      let best = -Infinity
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > best) {
        best = b.proxy.z
        px = b.proxy.x
        pz = b.proxy.z
      }
    }
    // (it keeps before the wall, a few steps short of its prey: its arts reach)
    f.goalX = clamp(px, -38, 38)
    f.goalZ = clamp(pz + 7, FACE - ELITE.out[1], FACE - ELITE.out[0])
  }

  private huntInside(f: Fighter): void {
    const m = this.match
    const h = m.hero
    if (h?.up) {
      const dx = h.x - f.x
      const dz = h.z - f.z
      if (dx * dx + dz * dz < 25 * 25) {
        f.goalX = h.x - dx * 0.25
        f.goalZ = h.z - dz * 0.25
        return
      }
    }
    this.holdInside(f)
  }

  /** Inside, each holds a place of the base; when it is taken, the next that is not. */
  private holdInside(f: Fighter): void {
    const m = this.match
    if (!m.inner) return
    let id: (typeof INNER)[number] = INNER[f.i % INNER.length]
    if (zoneState(m.inner, id).taken) id = zoneState(m.inner, 'plaza').taken ? 'citadel' : 'plaza'
    const at = this.innerSpot(f, id)
    f.goalX = at.x
    f.goalZ = at.z
  }

  private readonly spot = { x: 0, z: 0 }

  private innerSpot(f: Fighter, id: (typeof INNER)[number]): { x: number; z: number } {
    const z = zoneState(this.match.inner!, id)
    const a = f.seed * Math.PI * 2
    this.spot.x = turned(z.x) + Math.sin(a) * 3.2
    this.spot.z = turned(z.z) + Math.cos(a) * 3.2
    return this.spot
  }

  /** Through the wall: whoever still stands goes in with the garrison. */
  private goInside(): void {
    this.inside = true
    for (const f of this.fighters) {
      if (!f.present) continue
      if (f.state === 'windup') this.cancel(f)
      if (!f.up) continue
      f.kind = f.elite ? 'elite' : 'line'
      f.band = null
      this.holdInside(f)
      this.place(f, f.goalX, f.goalZ, 0)
      f.lookIn = 0.5 + f.seed
    }
  }

  private act(f: Fighter, dt: number): void {
    f.t += dt
    if (f.state === 'windup') {
      if (f.stun > 0.3) return this.cancel(f)
      f.charge = Math.min(1, f.t / f.art!.windup)
      if (f.t >= f.art!.windup) this.release(f)
      return
    }
    if (f.state === 'recover' && f.t >= f.art!.recover) {
      f.state = 'hold'
      f.t = 0
      f.art = null
    }
    this.walk(f, dt)
    if (f.state === 'hold' && f.stun <= 0 && (f.lookIn -= dt) <= 0) this.look(f)
  }

  private walk(f: Fighter, dt: number): void {
    const m = this.match
    f.pace = 0
    if (f.state !== 'hold' || f.stun > 0 || f.lift > 0) return
    let gx = f.goalX
    let gz = f.goalZ
    // (the wall is crossed at the gate)
    if (!this.inside && (gz > FACE) !== (f.z > FACE) && Math.abs(f.x) > 3.5) {
      gx = clamp(f.x, -3, 3)
      gz = f.z > FACE ? FACE + 4 : FACE - 2
    }
    const dx = gx - f.x
    const dz = gz - f.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d < FIGHTER.near) return
    const v = Math.min((f.elite ? ELITE.speed : FIGHTER.speed) * dt, d)
    const x0 = f.x
    const z0 = f.z
    f.x += (dx / d) * v
    f.z += (dz / d) * v
    m.collide(f, FIGHTER.radius, false)
    const mx = f.x - x0
    const mz = f.z - z0
    f.pace = Math.sqrt(mx * mx + mz * mz) / dt
    if (f.pace > 0.3) f.yaw = turn(f.yaw, Math.atan2(mx, mz), Math.min(1, 9 * dt))
  }

  /** Whom it casts at: the nearest of the army in reach of an art, or the player's hero, if not too many aim there already. */
  private look(f: Fighter): void {
    f.lookIn = FIGHTER.look
    const m = this.match
    const arts = this.arts(f)
    let far = 0
    for (const a of arts) far = Math.max(far, a.reach[1])
    let tx = 0
    let tz = 0
    let best = far * far
    let found = false
    const list = this.own.targets.call(m, 'defender')
    for (let k = 0; k < list.length; k++) {
      const t = list[k]
      if (t.thing) continue
      // (from the wall they see over it; on the ground nobody is reached through it)
      if (!this.inside && f.lift <= 0 && (t.z > FACE) !== (f.z > FACE)) continue
      const dx = t.x - f.x
      const dz = t.z - f.z
      const d = dx * dx + dz * dz
      if (d < best) {
        best = d
        tx = t.x
        tz = t.z
        found = true
      }
    }
    let hero = false
    const h = m.hero
    if (h?.up && (this.inside || f.lift > 0 || (h.z > FACE) === (f.z > FACE))) {
      const dx = h.x - f.x
      const dz = h.z - f.z
      const d = dx * dx + dz * dz
      // (the hero is who they would rather strike, a little: but never more than a few of them at once)
      const want = found ? (Math.sqrt(best) + (f.elite ? 8 : 5)) * (Math.sqrt(best) + (f.elite ? 8 : 5)) : far * far
      if (d < want && d < far * far && (f.elite || this.onHero() < FIGHTER.onHero)) {
        hero = true
        best = d
        tx = h.x
        tz = h.z
        found = true
      }
    }
    if (!found) return
    const enraged = f.elite && f.hp < f.maxHp * 0.5
    const k = pickArt(arts, Math.sqrt(best), enraged, f.cooling)
    if (k < 0) {
      f.yaw = turn(f.yaw, Math.atan2(tx - f.x, tz - f.z), 0.35)
      return
    }
    this.begin(f, k, tx, tz, hero)
  }

  private onHero(): number {
    let n = 0
    for (const f of this.fighters) if (f.up && f.atHero && (f.state === 'windup' || f.shot.on)) n++
    return n
  }

  private begin(f: Fighter, k: number, tx: number, tz: number, hero: boolean): void {
    const a = this.arts(f)[k]
    f.art = a
    f.artIndex = k
    f.state = 'windup'
    f.t = 0
    f.charge = 0
    f.atHero = hero
    f.pace = 0
    f.yaw = Math.atan2(tx - f.x, tz - f.z)
    aim(a, f.x, f.z, tx, tz, f.zone)
    f.landsAt = a.windup + flightOf(a, f.x, f.z, f.zone)
    f.cooling[k] = a.cool
    // (and the others a little: one art at a time)
    for (let j = 0; j < f.cooling.length; j++) if (j !== k) f.cooling[j] = Math.max(f.cooling[j], a.windup + a.recover)
    this.tally.casts++
    this.push('warn', f)
  }

  private release(f: Fighter): void {
    const a = f.art!
    f.state = 'recover'
    f.t = 0
    f.charge = 1
    this.push('release', f)
    const fly = f.landsAt - a.windup
    if (fly > 0) {
      const s = f.shot
      s.on = true
      s.t = 0
      s.dur = fly
      // (from the hands, chest high; from the wall walk, from its height)
      s.x0 = f.x + Math.sin(f.yaw) * 0.5
      s.z0 = f.z + Math.cos(f.yaw) * 0.5
      s.y0 = f.lift + 1.35
      s.x1 = f.zone.x
      s.z1 = f.zone.z
    } else this.land(f)
  }

  private cancel(f: Fighter): void {
    if (f.state !== 'windup') return
    f.state = 'recover'
    f.t = 0
    f.charge = 0
    this.tally.cancelled++
    this.push('cancel', f)
  }

  /** It lands: on whoever stands in the marked ground, as many as it can reach, and on the hero unless they are in the air. */
  private land(f: Fighter): void {
    const a = f.art
    if (!a) return
    const m = this.match
    const q = f.zone
    this.tally.landed++
    this.push('impact', f)
    // (a disc throws them out from its middle; a lane or a cone away from the caster)
    const fromX = q.shape === 'disc' ? q.x : f.x
    const fromZ = q.shape === 'disc' ? q.z : f.z
    let n = 0
    const list = this.own.targets.call(m, 'defender')
    for (let k = 0; k < list.length && n < a.most; k++) {
      const t = list[k]
      if (t.thing || !inZone(q, t.x, t.z, t.r)) continue
      if (this.own.strike.call(m, 'defender', t.id, a.damage * FIGHTER.soldiers, a.knock, fromX, fromZ, a.stun)) {
        n++
        this.tally.soldiersHit++
      }
    }
    const h = m.hero
    if (h?.up && inZone(q, h.x, h.z, 0.45) && !this.o.airborne?.()) {
      this.tally.heroHits++
      m.onHero(a.hero, fromX, fromZ, a.knock)
    }
  }

  /** The attackers beside a fighter strike it; their bowmen shoot at those in reach. */
  private melee(): void {
    const { reach, every, damage, men } = FIGHTER.melee
    this.meleeIn = every
    const list = this.own.targets.call(this.match, 'defender')
    for (const f of this.fighters) {
      if (!this.stands(f) || f.lift > 0) continue
      let n = 0
      for (let k = 0; k < list.length && n < men; k++) {
        const t = list[k]
        if (t.thing) continue
        const dx = t.x - f.x
        const dz = t.z - f.z
        const r = reach + t.r
        if (dx * dx + dz * dz < r * r) n++
      }
      if (n) this.hurt(f, n * damage, 0)
    }
  }

  private volley(): void {
    const { reach, every, damage, men } = FIGHTER.volley
    this.volleyIn = every
    const m = this.match
    if (m.stage !== 'outer') return
    for (const f of this.fighters) {
      if (!this.stands(f)) continue
      let n = 0
      for (const b of m.bands.values()) {
        if (b.q.side !== 'attack' || n >= men) continue
        for (const s of b.q.members) {
          if (n >= men) break
          const k = b.bodies.get(s.id)
          if (k?.role !== 'ranged' || !s.alive) continue
          const dx = s.x - f.x
          const dz = s.z - f.z
          if (dx * dx + dz * dz < reach * reach) n++
        }
      }
      // (behind the battlements a little less reaches them)
      if (n) this.hurt(f, n * damage * (f.lift > 0 ? 0.55 : 1), 0)
    }
  }

  /** A blow on a fighter. True: it was met. */
  hurt(f: Fighter, damage: number, stun: number): boolean {
    if (!this.stands(f) || !(damage > 0)) return false
    f.hp -= damage
    f.hitT = 0
    if (stun > 0) f.stun = Math.max(f.stun, Math.min(1.2, stun))
    if (f.hp > 0) return true
    f.hp = 0
    f.up = false
    f.deadT = 0
    f.pace = 0
    if (f.state === 'windup') this.cancel(f)
    f.state = 'hold'
    this.tally.felled++
    this.push('fell', f)
    if (f.elite) this.o.say?.(SAY.fell(this.name))
    return true
  }

  // ---- for the picture ----

  private push(type: CadreEventType, f: Fighter): void {
    const e = this.events[this.tail]
    e.type = type
    e.f = f
    this.tail = (this.tail + 1) % this.events.length
    // (a full ring forgets its oldest)
    if (this.tail === this.head) this.head = (this.head + 1) % this.events.length
  }

  /** The next thing that happened since the last call; null: nothing more. The object is used again. */
  next(): CadreEvent | null {
    if (this.head === this.tail) return null
    const e = this.events[this.head]
    this.head = (this.head + 1) % this.events.length
    return e
  }

  /** Drawn at all: standing, or lying where they fell for a while. */
  shown(f: Fighter): boolean {
    return f.present && (f.up || f.deadT < FIGHTER.bodies)
  }

  /** How they are drawn, for the checks (set by whoever draws them). */
  drawnBy: (() => unknown) | null = null

  info(): Record<string, unknown> {
    let up = 0
    for (const f of this.fighters) if (f.present && f.up) up++
    return {
      id: 'siege-bf-enemy-elemental-fighters', faction: this.faction, wave: this.wave, up, ...this.tally,
      fighters: this.fighters.map((f) => ({
        kind: f.kind, elite: f.elite, present: f.present, up: f.up, hp: Math.round(f.hp), x: +f.x.toFixed(1), z: +f.z.toFixed(1), lift: f.lift,
        state: f.state, art: f.art?.name ?? null, scale: 1,
      })),
      elite: { name: this.name, present: this.elite.present, up: this.elite.up },
      looks: this.drawnBy?.() ?? null,
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    const m = this.match as Partial<SiegeMatch>
    // (back to the class's own, unless somebody has laid theirs over ours since)
    if (m.heroTargets === this.laid.targets) m.heroTargets = this.own.targets
    if (m.strikeAt === this.laid.strike) m.strikeAt = this.own.strike
  }
}

/** `a` turned toward `b` by a share `k` of the way. */
function turn(a: number, b: number, k: number): number {
  let d = b - a
  d -= Math.PI * 2 * Math.round(d / (Math.PI * 2))
  return a + d * k
}
