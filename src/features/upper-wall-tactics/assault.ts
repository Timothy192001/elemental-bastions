// Ladders and grappling lines against the front wall (pure: no DOM, no three.js, no chance but its seed). Nobody is added
// to the raid: a party is made of blades already marching in it, and for each party a few of the
// wave stay at home (`instead`), so its count only ever goes down and its end stays its own. While
// one of them carries, climbs or fights up there, this file moves them in place of `Raid.act`; let go of, they are the
// raid's again. The three methods it lays over are laid over this one raid, and taken off in `dispose`.
import { makeRng } from '../../bases/core/index.ts'
import type { RampartSpace, ShotSpec } from '../../bases/city-expansion/wall-defense/index.ts'
import { RAID, type Raid, type Raider } from '../../bases/integration/city-defense/raid.ts'

export const ASSAULT = {
  /** [ladders, grappling lines] of each wave */
  waves: [[0, 2], [1, 1], [1, 2], [2, 2], [2, 3]] as readonly (readonly [number, number])[],
  /** seconds into the wave for the first party, between two, and how long one waits for men to be made of */
  first: 5,
  every: 7,
  patience: 25,
  /** `instead`: blades of the wave that stay at home for each. Men on the wall are out of the gate's drop and draw the
   *  bows away from it, and without this a raid would be harder than its own rules were set for */
  ladder: { men: 4, instead: 4, hold: 1, raise: 2.4, climb: 1.7 },
  rope: { men: 1, instead: 1, hold: 0.45, raise: 1.3, climb: 2.3 },
  /** a ladder that stands draws in more, one every `every` s from this near, this many in all */
  recruit: { every: 4, near: 16, most: 3 },
  /** the foot stands this far from the wall, the tip this far over the walk */
  foot: 2.1,
  tip: 1.35,
  /** metres between two on one ladder */
  gap: 1.5,
  /** men made of who still have this much road before them (z) */
  road: 58,
  /** seconds a falling ladder takes, and a climb over the battlement */
  fall: 1.1,
  over: 0.55,
  /** on their way there they go under raised shields: this share of a blow gets through */
  shield: 0.25,
  /** a fall hurts this much a metre */
  hurt: 13,
  /** a shove past this (m/s) throws a climber off */
  shaken: 3.2,
  /** up there: a blow on a man, and one on the gate's windlass when nobody is left to stop them */
  man: { damage: RAID.blade.man, every: RAID.blade.every, reach: 1.7, run: 2.8 },
  windlass: { damage: 9, reach: 1.2 },
} as const

export type PartyKind = 'ladder' | 'rope'
export type PartyPhase = 'approach' | 'raise' | 'set' | 'falling' | 'gone'

export interface Party {
  id: number
  kind: PartyKind
  /** the gap in the battlement it goes for */
  x: number
  phase: PartyPhase
  /** seconds in this phase */
  t: number
  /** 0: it goes over */
  hold: number
  recruits: number
  /** where it is while it is carried, or was dropped */
  at: { x: number; z: number }
}

type ClimberState = 'walk' | 'climb' | 'over' | 'top'
interface Climber {
  party: Party
  state: ClimberState
  /** metres up the ladder, or seconds over the battlement */
  up: number
  slot: number
  /** their health a tick ago */
  hp: number
}

export interface Defender { id: number; x: number; y: number; z: number }

export type AssaultEvent =
  | { type: 'coming' | 'raise' | 'set' | 'topple' | 'lost'; kind: PartyKind; x: number; z: number }
  | { type: 'breach'; x: number; z: number }

export interface AssaultHost {
  /** everybody of the city's who stands on the wall now */
  defenders: () => readonly Defender[]
  onMan: (id: number, damage: number) => void
  onGate: (damage: number, by: Raider) => void
}

/** The raid's own methods this lies over (private there; a raid that no longer has them gets no ladders). */
interface Inside {
  act?: (r: Raider, dt: number) => void
  lie?: (r: Raider, dt: number) => void
  part?: () => void
  /** of this wave, still on their way */
  owed?: string[]
}

export interface Point { x: number; y: number; z: number }

/** How hard an elemental blast shakes a ladder: 1 throws a whole one over. Fire bites into the wood, the rest shove it. */
export function pushOf(s: Pick<ShotSpec, 'damage' | 'knock' | 'launch' | 'stagger' | 'freeze' | 'burn' | 'slow'>): number {
  return s.damage * 0.012 + (s.knock ?? 0) * 0.06 + (s.launch ?? 0) * 0.08 + (s.stagger ?? 0) * 0.4 + (s.freeze ?? 0) * 0.3 + (s.burn ?? 0) * 0.1 + (s.slow ?? 0) * 0.05
}

/** How far a point is from the line between two others. */
export function offLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const l = dx * dx + dy * dy + dz * dz
  const k = l > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l)) : 0
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k, p.z - a.z - dz * k)
}

export class WallAssault {
  readonly parties: Party[] = []
  /** everything thrown down so far */
  toppled = 0
  /** what has happened since it was last emptied */
  readonly events: AssaultEvent[] = []
  /** the outer face of the front wall (z), its walk's height, and the walk's middle line */
  readonly face: number
  readonly height: number
  private readonly line: number
  private readonly raid: Raid
  private readonly space: RampartSpace
  private readonly host: AssaultHost
  private readonly rnd: () => number
  private readonly men = new Map<Raider, Climber>()
  private readonly falling = new Map<Raider, number>()
  private readonly gaps: Record<PartyKind, number[]>
  private readonly laid: Required<Pick<Inside, 'act' | 'lie' | 'part'>> | null = null
  private wave = 0
  private clock = 0
  private due: { kind: PartyKind; at: number }[] = []
  private next = 1
  private thinned = false

  constructor(raid: Raid, space: RampartSpace, host: AssaultHost, seed = 1) {
    this.raid = raid
    this.space = space
    this.host = host
    this.rnd = makeRng(seed * 977 + 5)
    const { plan } = space
    this.face = plan.layout.walls.outer.maxZ
    this.height = plan.height
    this.line = plan.ring.z
    // clear of the gatehouse and of the bastions, whose guns look over them
    const xs = plan.embrasures.filter((e) => e.side === 'front' && Math.abs(e.x) > 10 && Math.abs(e.x) < 36).map((e) => e.x)
    this.gaps = { ladder: xs.filter((x) => Math.abs(x) < 25), rope: xs }
    const inside = raid as unknown as Inside
    const { act, lie, part } = inside
    if (typeof act !== 'function' || typeof lie !== 'function' || typeof part !== 'function' || !xs.length) return
    this.laid = { act: (r, dt) => this.act(r, dt, act), lie: (r, dt) => this.lie(r, dt, lie), part: () => this.part(part) }
    Object.assign(inside, this.laid)
  }

  /** False: the raid has changed inside, and there will be no ladders. */
  get works(): boolean {
    return !!this.laid
  }

  /** Raiders on a ladder or a line now, and those who are over the wall. */
  count(): { climbing: number; top: number } {
    let climbing = 0
    let top = 0
    for (const [r, c] of this.men) if (r.hp > 0) c.state === 'climb' ? climbing++ : c.state !== 'walk' && top++
    return { climbing, top }
  }

  stateOf(r: Raider): ClimberState | null {
    return this.men.get(r)?.state ?? null
  }

  foot(p: Party): Point {
    return { x: p.x, y: 0, z: this.face + (p.kind === 'ladder' ? ASSAULT.foot : ASSAULT.foot * 0.9) }
  }

  tip(p: Party): Point {
    return { x: p.x, y: this.height + ASSAULT.tip, z: this.face + 0.05 }
  }

  /** What stands against the wall now, or is going up. */
  get standing(): Party[] {
    return this.parties.filter((p) => p.phase === 'raise' || p.phase === 'set')
  }

  // ---- what the defenders do to it ----

  /** An elemental blast in the open. True: something went over. */
  blast(at: Point, radius: number, push: number): boolean {
    let over = false
    for (const p of this.standing) {
      const reach = radius + 0.5
      const d = offLine(at, this.foot(p), this.tip(p))
      if (d > reach) continue
      p.hold -= push * (1 - 0.5 * (d / reach))
      if (p.hold > 0) continue
      this.topple(p)
      over = true
    }
    return over
  }

  topple(p: Party): void {
    if (p.phase === 'falling' || p.phase === 'gone') return
    this.toppled++
    this.events.push({ type: 'topple', kind: p.kind, x: p.x, z: this.face })
    this.enter(p, 'falling')
    for (const [r, c] of [...this.men]) if (c.party === p && (c.state === 'walk' || c.state === 'climb')) this.letGo(r, c.state === 'climb' ? 4 : 0)
  }

  /** Off the wall or the ladder, outward at `speed`; the raid's own again once they are down. */
  throwOff(r: Raider, speed: number, up = 0): void {
    const c = this.men.get(r)
    if (!c || c.state === 'walk') return
    // (from the walk it is a flight over the battlement: `thrown`)
    r.vy = c.state === 'climb' ? up : Math.max(up, 6.5)
    this.letGo(r, speed)
  }

  private letGo(r: Raider, speed: number): void {
    this.men.delete(r)
    if (r.y > 0.2) this.falling.set(r, r.y)
    r.vx *= 0.3
    r.vz = Math.max(r.vz, speed, r.z < this.face ? 6 : 0)
    r.arrived = false
  }

  // ---- the clock ----

  /** Once a frame, after the raid. */
  step(dt: number): void {
    if (!this.laid || !(dt > 0)) return
    const { raid } = this
    if (raid.phase !== 'wave') return void (this.parties.length && this.clear())
    if (raid.wave !== this.wave) this.begin(raid.wave)
    this.clock += dt
    // (half a second in: whoever else settles what a wave is made of has done so)
    if (!this.thinned && this.clock > 0.5) this.thin()
    const order = this.due[0]
    if (order && this.clock >= order.at) {
      if (this.form(order.kind) || this.clock > order.at + ASSAULT.patience) this.due.shift()
    }
    for (const r of this.men.keys()) if (r.hp <= 0) this.men.delete(r)
    for (const r of this.falling.keys()) if (r.hp <= 0) this.falling.delete(r)
    for (const p of this.parties) this.run(p, dt)
    for (let i = this.parties.length - 1; i >= 0; i--) if (this.parties[i].phase === 'gone') this.parties.splice(i, 1)
  }

  private begin(wave: number): void {
    this.clear()
    this.wave = wave
    this.clock = 0
    this.thinned = false
    const [ladders, ropes] = ASSAULT.waves[Math.min(wave, ASSAULT.waves.length) - 1] ?? [0, 0]
    // a line first, then in turn: one comes up while the other is looked at
    const kinds: PartyKind[] = []
    for (let i = 0; i < Math.max(ladders, ropes); i++) {
      if (i < ropes) kinds.push('rope')
      if (i < ladders) kinds.push('ladder')
    }
    this.due = kinds.map((kind, i) => ({ kind, at: ASSAULT.first + i * ASSAULT.every }))
  }

  /** The wave is over, or the fight: nothing of it stays, and nobody hangs in the air. */
  private clear(): void {
    for (const [r, c] of [...this.men]) c.state === 'walk' ? this.letGo(r, 0) : this.throwOff(r, 2)
    this.parties.length = this.due.length = 0
  }

  private enter(p: Party, phase: PartyPhase): void {
    p.phase = phase
    p.t = 0
    if (phase === 'raise' || phase === 'set') this.events.push({ type: phase, kind: p.kind, x: p.x, z: this.face })
  }

  /** The men who come over the wall come in place of others. */
  private thin(): void {
    this.thinned = true
    const { owed } = this.raid as unknown as Inside
    if (!Array.isArray(owed)) return
    let n = this.due.reduce((sum, d) => sum + ASSAULT[d.kind].instead, 0)
    for (let i = owed.length - 1; n > 0 && i >= 0; i--) if (owed[i] === 'blade') {
      owed.splice(i, 1)
      n--
    }
  }

  private free(r: Raider): boolean {
    return r.kind === 'blade' && r.hp > 0 && r.y === 0 && !this.men.has(r) && !this.falling.has(r)
  }

  private form(kind: PartyKind): boolean {
    const spec = ASSAULT[kind]
    const free = this.raid.raiders.filter((r) => this.free(r) && r.z > ASSAULT.road)
    if (free.length < spec.men) return false
    const open = this.gaps[kind].filter((x) => !this.parties.some((p) => Math.abs(p.x - x) < 3))
    if (!open.length) return false
    // the other side of the gate from the last one
    const last = this.parties.at(-1)
    const other = last ? open.filter((x) => Math.sign(x) !== Math.sign(last.x)) : []
    const from = other.length ? other : open
    const x = from[Math.floor(this.rnd() * from.length)]
    free.sort((a, b) => a.z - b.z)
    const crew = free.slice(0, spec.men)
    const p: Party = { id: this.next++, kind, x, phase: 'approach', t: 0, hold: spec.hold, recruits: 0, at: { x: crew[0].x, z: crew[0].z } }
    this.parties.push(p)
    crew.forEach((r, slot) => this.men.set(r, { party: p, state: 'walk', up: 0, slot, hp: r.hp }))
    this.events.push({ type: 'coming', kind, x, z: this.face })
    return true
  }

  private run(p: Party, dt: number): void {
    p.t += dt
    if (p.phase === 'falling') return void (p.t >= ASSAULT.fall && (p.phase = 'gone'))
    const crew = [...this.men].filter(([, c]) => c.party === p)
    if (p.phase === 'approach') {
      if (!crew.length) {
        // (nobody left to carry it)
        this.events.push({ type: 'lost', kind: p.kind, x: p.at.x, z: p.at.z })
        p.phase = 'gone'
        return
      }
      const front = crew.slice(0, 2)
      p.at.x = front.reduce((n, [r]) => n + r.x, 0) / front.length
      p.at.z = front.reduce((n, [r]) => n + r.z, 0) / front.length
      const f = this.foot(p)
      if (front.every(([r]) => Math.hypot(r.x - f.x, r.z - f.z) < 1.7)) this.enter(p, 'raise')
    } else if (p.phase === 'raise') {
      // (it stands still while nobody lifts)
      if (!crew.some(([r]) => r.stun <= 0)) p.t -= dt
      if (!crew.length) this.topple(p)
      else if (p.t >= ASSAULT[p.kind].raise) this.enter(p, 'set')
    } else if (p.phase === 'set') {
      const { every, near, most } = ASSAULT.recruit
      if (p.kind === 'ladder' && p.recruits < most && p.t >= every * (p.recruits + 1)) {
        const f = this.foot(p)
        const far = (r: Raider): number => Math.hypot(r.x - f.x, r.z - f.z)
        const r = this.raid.raiders.filter((o) => this.free(o) && far(o) < near).sort((a, b) => far(a) - far(b))[0]
        p.recruits++
        if (r) this.men.set(r, { party: p, state: 'walk', up: 0, slot: 3, hp: r.hp })
      }
      // a line comes down when nobody is on it any more; a ladder stands until it is thrown down
      if (p.kind === 'rope' && !crew.some(([, c]) => c.state === 'walk' || c.state === 'climb')) p.phase = 'gone'
    }
  }

  // ---- one raider ----

  /** Nobody stands in anybody, but for those up there: the raid's rules know no height, and keep all out of the wall. */
  private part(own: () => void): void {
    const kept: [Raider, number, number][] = []
    for (const [r, c] of this.men) if (c.state !== 'walk') kept.push([r, r.x, r.z])
    for (const r of this.falling.keys()) if (r.y > 0) kept.push([r, r.x, r.z])
    own.call(this.raid)
    for (const [r, x, z] of kept) [r.x, r.z] = [x, z]
  }

  /** Whoever falls on the walk lies there, not in the masonry under it. */
  private lie(r: Raider, dt: number, own: (r: Raider, dt: number) => void): void {
    if (r.z >= this.face || r.y < this.height - 0.5) return own.call(this.raid, r, dt)
    r.dead += dt
    r.y = Math.max(this.height, r.y - 6 * dt)
    r.vx = r.vz = r.vy = 0
  }

  private act(r: Raider, dt: number, own: (r: Raider, dt: number) => void): void {
    const c = this.men.get(r)
    if (!c) {
      const from = this.falling.get(r)
      if (from !== undefined && r.z < RAID.gate) {
        // (the raid's own rules would have them outside at once)
        r.vy -= 20 * dt
        r.y = Math.max(0, r.y + r.vy * dt)
        r.x += r.vx * dt
        r.z += Math.max(r.vz, 2) * dt
      } else own.call(this.raid, r, dt)
      if (from === undefined || r.y > 0) return
      this.falling.delete(r)
      if (r.hp > 0) this.raid.hurt(r.id, { damage: from * ASSAULT.hurt, stagger: 1.2 })
      return
    }
    r.slow = Math.max(0, r.slow - dt)
    r.stun = Math.max(0, r.stun - dt)
    r.since += dt
    r.wait -= dt
    if (r.burn > 0) {
      r.burn -= dt
      r.hp -= 6 * dt
    }
    // (a man already down stays down)
    if (c.state === 'walk' && r.hp > 0 && r.hp < c.hp) r.hp = c.hp - (c.hp - r.hp) * ASSAULT.shield
    c.hp = r.hp
    if (r.hp <= 0) {
      this.raid.felled++
      return
    }
    const pace = r.stun > 0 ? 0 : r.slow > 0 ? 1 - r.drag : 1
    if (c.state === 'walk') this.walk(r, c, pace, dt)
    else if (c.state === 'climb') this.climb(r, c, pace, dt)
    else if (c.state === 'over') this.over(r, c, pace, dt)
    else this.fight(r, pace, dt)
  }

  private go(r: Raider, x: number, z: number, speed: number, near: number, dt: number): number {
    const dx = x - r.x
    const dz = z - r.z
    const d = Math.hypot(dx, dz)
    const v = d < near ? 0 : speed
    const k = 1 - Math.exp(-(speed > 0 ? 5 : 2.5) * dt)
    r.vx += ((d > 0 ? (dx / d) * v : 0) - r.vx) * k
    r.vz += ((d > 0 ? (dz / d) * v : 0) - r.vz) * k
    r.stride += Math.hypot(r.vx, r.vz) * dt
    if (d > 0.05) this.turn(r, Math.atan2(dx, dz), dt)
    return d
  }

  private turn(r: Raider, yaw: number, dt: number): void {
    r.yaw += Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw)) * Math.min(1, dt * 7)
  }

  private walk(r: Raider, c: Climber, pace: number, dt: number): void {
    const p = c.party
    const f = this.foot(p)
    // two by two under it, the others close behind
    const x = f.x + (p.kind === 'rope' ? 0 : c.slot % 2 ? 0.55 : -0.55)
    const z = f.z + 0.5 + Math.floor(c.slot / 2) * 1.1
    r.vy -= 20 * dt
    r.y = Math.max(0, r.y + r.vy * dt)
    if (r.y === 0) r.vy = 0
    const laden = p.phase === 'approach' && p.kind === 'ladder' ? 0.88 : 1
    // (along the wall only once they are near it: the road is where the others are)
    const d = this.go(r, x, z, r.y > 0 ? 0 : RAID.speed.blade * pace * laden, 0.25, dt)
    r.x = Math.max(-40, Math.min(40, r.x + r.vx * dt))
    r.z = Math.max(RAID.gate - 0.4, r.z + r.vz * dt)
    r.arrived = d < 0.4
    if (p.phase !== 'set' || r.y > 0 || r.stun > 0) return
    if (Math.hypot(r.x - f.x, r.z - f.z) > 1.8) return
    // one after the other
    for (const o of this.men.values()) if (o.party === p && o.state === 'climb' && o.up < ASSAULT.gap) return
    c.state = 'climb'
    c.up = 0
    r.vx = r.vz = r.vy = 0
  }

  private climb(r: Raider, c: Climber, pace: number, dt: number): void {
    // (the raid adds a blow's shove to these three: that is how it is felt here)
    if (Math.hypot(r.vx, r.vz + 1.2) > ASSAULT.shaken + 1.2 || r.vy > 1.5) return this.throwOff(r, 3, 1)
    const p = c.party
    const a = this.foot(p)
    const b = this.tip(p)
    const long = Math.hypot(b.y - a.y, b.z - a.z)
    let room = long
    for (const o of this.men.values()) if (o !== c && o.party === p && o.state === 'climb' && o.up > c.up) room = Math.min(room, o.up - ASSAULT.gap)
    const was = c.up
    c.up = Math.max(c.up, Math.min(room, c.up + ASSAULT[p.kind].climb * pace * dt))
    const k = c.up / long
    r.x = p.x
    // (feet, not head, on the rungs: over the sill they step off)
    r.y = Math.max(0, a.y + (b.y - a.y) * k - 0.3)
    r.z = a.z + (b.z - a.z) * k + 0.25
    r.vx = 0
    // (legs that move; nobody goes anywhere by it)
    r.vz = c.up > was ? -1.2 : 0
    r.vy = 0
    r.stride += (c.up - was) * 1.6
    r.arrived = false
    this.turn(r, Math.PI, dt)
    if (c.up < long - 0.02) return
    c.state = 'over'
    c.up = 0
  }

  private over(r: Raider, c: Climber, pace: number, dt: number): void {
    if (Math.hypot(r.vx, r.vz) > ASSAULT.shaken + 1.2 || r.vy > 1.5) return this.throwOff(r, 3, 1)
    c.up += dt * pace
    const k = Math.min(1, c.up / ASSAULT.over)
    r.z = this.face + 0.3 + (this.line - this.face - 0.3) * k
    r.y = this.height + 1.05 * (1 - k * k)
    r.vx = r.vz = r.vy = 0
    if (k < 1) return
    c.state = 'top'
    r.y = this.height
    this.events.push({ type: 'breach', x: r.x, z: r.z })
  }

  /** On the walk: whoever of the city is nearest; with nobody left, on to the gate's windlass. */
  private fight(r: Raider, pace: number, dt: number): void {
    r.vy = 0
    // a hard shove outward takes them over the battlement
    if (r.vz > ASSAULT.shaken + 1) return this.throwOff(r, 3, 1)
    let foe: Defender | null = null
    let near = Infinity
    for (const d of this.host.defenders()) {
      const far = Math.hypot(d.x - r.x, d.z - r.z)
      // (only the front wall: the others have walks of their own)
      if (d.z < this.line - 2.5 || Math.abs(d.y - r.y) > 1.5 || far >= near) continue
      near = far
      foe = d
    }
    const { man, windlass } = ASSAULT
    const d = foe ? this.go(r, foe.x, foe.z, man.run * pace, man.reach * 0.75, dt) : this.go(r, 0, this.line, man.run * pace, windlass.reach * 0.7, dt)
    const to = this.space.move(r.x, r.z, r.y, r.vx * dt, r.vz * dt, 0.32)
    r.x = to.x
    r.z = to.z
    r.y = this.height
    r.arrived = d < man.reach
    if (r.stun > 0 || r.wait > 0) return
    if (foe ? d > man.reach : d > windlass.reach) return
    r.wait = man.every
    r.since = 0
    if (foe) this.host.onMan(foe.id, man.damage)
    else this.host.onGate(windlass.damage, r)
  }

  dispose(): void {
    if (this.raid.phase === 'wave') this.clear()
    const inside = this.raid as unknown as Inside
    // (own properties laid over the class's methods; somebody's after ours stay)
    if (this.laid) for (const k of ['act', 'lie', 'part'] as const) if (inside[k] === this.laid[k]) delete inside[k]
    this.men.clear()
    this.falling.clear()
  }
}
