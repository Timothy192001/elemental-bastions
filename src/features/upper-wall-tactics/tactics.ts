// Upper-wall tactics over one raid ("Defend" in the walkable city). `CityDefense` has no door for any of this and is not
// changed: its `update` is wrapped on this one object, so everything here runs in the raid's own time (it stands when the
// raid does) and sees the very frame the raid saw. Taken off again in `dispose`. Fetched with the first raid (register.ts).
import type * as THREE from 'three'
import type { CityDefense, DefenseSound } from '../../bases/integration/city-defense/index.ts'
import type { Raider } from '../../bases/integration/city-defense/raid.ts'
import { CANNON, CANNON_SHELLS, WALL_ABILITIES, type Aim, type Impact, type WallDefense, type WallFrame, aimFrom, muzzleOf } from '../../bases/city-expansion/wall-defense/index.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import type { MoveState } from '../../game/move.ts'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { AimArc, type ArcLook } from './aim-arc.ts'
import { type AimReading, BLAST, BLAST_NAMES, planBlast, readAim, worstThreat } from './aim-rules.ts'
import { AssaultLooks } from './assault-looks.ts'
import { type AssaultEvent, type Point, WallAssault, pushOf } from './assault.ts'
import { LEAP, type Leap, leapAt, planLeap, wayFrom } from './crossing.ts'
import { TacticsHud, type TacticsAct } from './hud.ts'

/** What is read of the raid's insides; a part that is gone one day is simply not used. */
interface Inside {
  o?: { shadows?: boolean; seed?: number; hud?: HTMLElement; active?: () => boolean; cards?: Plumes; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
  manStruck?: (id: number, damage: number) => void
  gateStruck?: (damage: number, ram: boolean, at: Raider) => void
}
type Roller = WallDefense['shots']['rollers'][number]
type Hero = Point & { yaw: number; mv?: MoveState }

/** The raid's own number for the hero. */
const HERO_ID = 0
/** The arc nobody holds is worked out this often (s): it asks the masonry a lot. */
const IDLE = 0.08

const BURST: Readonly<Record<FactionId, { cue: 'boom' | 'splash' | 'crack' | 'blade'; smoke: number }>> = {
  flame: { cue: 'boom', smoke: 0x4a3a30 }, tide: { cue: 'splash', smoke: 0xbfe4f2 }, stone: { cue: 'crack', smoke: 0x8c7a62 }, gale: { cue: 'blade', smoke: 0xeaf4f6 },
}

export class UpperWallTactics {
  readonly defense: CityDefense
  readonly assault: WallAssault
  /** what the arc says now */
  aim: AimReading | null = null
  leap: Leap | null = null
  private readonly inside: Inside
  private readonly faction: FactionId
  private readonly arc: AimArc
  private readonly looks: AssaultLooks
  private readonly hud: TacticsHud | null
  private readonly wrapped: CityDefense['update']
  /** the module's own thin arc, put out while ours is on */
  private readonly theirs: THREE.Object3D[]
  private readonly rolled = new WeakMap<Roller, Set<number>>()
  private hero: Hero | null = null
  private look = 0
  private leapT = 0
  private rest = 0
  private cool = 0
  private idle: { aim: Aim; at: number } | null = null
  private time = 0
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { o } = this.inside
    const { walls, raid } = defense
    this.faction = walls.faction
    this.assault = new WallAssault(raid, walls.space, {
      defenders: () => this.defenders(),
      onMan: (id, damage) => this.inside.manStruck?.call(defense, id, damage),
      onGate: (damage, by) => this.inside.gateStruck?.call(defense, damage, false, by),
    }, o?.seed ?? 1)
    this.arc = new AimArc(FACTION_COLORS[this.faction].accent)
    this.looks = new AssaultLooks(this.assault, !!o?.shadows)
    defense.group.add(this.arc.group, this.looks.group)
    this.theirs = [...(walls.group.getObjectByName('wall-defense-aim')?.children ?? [])]
    for (const m of this.theirs) m.visible = false
    this.hud = o?.hud ? new TacticsHud(o.hud, BLAST_NAMES[this.faction], (a) => this.act(a), () => this.live) : null
    const own = defense.update
    this.wrapped = (dt, f) => {
      // (somebody's wrapping may have outlived ours)
      if (this.gone) return own.call(defense, dt, f)
      const step = Math.min(0.1, Math.max(0, dt))
      this.before(step, f)
      own.call(defense, dt, f)
      this.after(step, f)
    }
    defense.update = this.wrapped
  }

  /** A press means something: the fight is on, and no other screen lies over it. */
  private get live(): boolean {
    return !this.defense.raid.over && (this.inside.o?.active?.() ?? true)
  }

  private get up(): boolean {
    return !!this.hero && this.defense.walls.space.isUp(this.hero.y)
  }

  private defenders(): { id: number; x: number; y: number; z: number }[] {
    const { garrison, space } = this.defense.walls
    const list: { id: number; x: number; y: number; z: number }[] = garrison.living.filter((s) => space.isUp(s.y))
    // (nobody is struck in the middle of a leap)
    if (this.hero && this.up && !this.leap) list.push({ id: HERO_ID, x: this.hero.x, y: this.hero.y, z: this.hero.z })
    return list
  }

  // ---- what the player does ----

  act(a: TacticsAct): boolean {
    return a === 'blast' ? this.blast() : this.jump()
  }

  /** The element, by hand, at whatever hangs on the wall here or has come over it. */
  blast(): boolean {
    const { hero, assault, defense } = this
    if (!hero || !this.up || this.leap || this.cool > 0 || defense.walls.manning || defense.raid.over) return false
    const plan = planBlast(assault, defense.raid.raiders, hero)
    if (!plan) return false
    this.cool = BLAST.cooldown
    hero.yaw = plan.yaw
    for (const r of plan.raiders) {
      defense.raid.hurt(r.id, { damage: BLAST.damage, stagger: 0.8 })
      if (r.hp > 0) assault.throwOff(r, BLAST.throw, 3)
    }
    for (const p of plan.parties) {
      p.hold -= BLAST.push
      if (p.hold <= 0) assault.topple(p)
    }
    const x = hero.x + Math.sin(plan.yaw) * 1.6
    const z = hero.z + Math.cos(plan.yaw) * 1.6
    this.burst(x, hero.y + 1.2, z, hero.y, Math.sin(plan.yaw), Math.cos(plan.yaw))
    return true
  }

  /** Down from the wall on the side they look at, or up to it. */
  jump(): boolean {
    const { hero, defense: { walls, raid } } = this
    if (!hero || this.leap || this.rest > 0 || raid.over || hero.mv?.grounded === false) return false
    const way = wayFrom(walls.space, hero, this.look)
    if (!way) return false
    const leap = planLeap(walls.space, hero, way, this.assault.standing.map((p) => p.x))
    if (!leap) {
      this.hud?.say('No room to leap here.')
      return false
    }
    // (off a cannon first, or it would hold them; and no throw is held on the way)
    if (walls.manning) walls.useCannon()
    walls.dropThrow()
    this.leap = leap
    this.leapT = 0
    this.sound({ by: 'element', cue: 'blade', size: 0.5 }, hero)
    return true
  }

  // ---- the frame ----

  private before(dt: number, f: WallFrame): void {
    this.hero = f.player as Hero | null
    this.look = Math.atan2(f.camera.dir.x, f.camera.dir.z)
    this.time += dt
    this.cool = Math.max(0, this.cool - dt)
    this.rest = Math.max(0, this.rest - dt)
    this.fly(dt)
  }

  private readonly spot: Point = { x: 0, y: 0, z: 0 }

  /** The walker's own state is written: its next step goes on from there, so the camera and the body follow in one line. */
  private fly(dt: number): void {
    const { leap: l, hero: h, spot } = this
    if (!l) return
    // carried off by something else (struck down, an ultimate, a cannon): it is over
    leapAt(l, this.leapT, spot)
    if (!h || this.defense.raid.over || this.defense.walls.manning || Math.hypot(h.x - spot.x, h.y - spot.y, h.z - spot.z) > 2.5) return this.landed()
    this.leapT += dt
    const done = this.leapT >= l.time
    leapAt(l, this.leapT, spot)
    h.x = spot.x
    h.y = spot.y
    h.z = spot.z
    const turn = Math.atan2(l.to.x - l.from.x, l.to.z - l.from.z) - h.yaw
    h.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-10 * dt))
    if (h.mv) {
      const under = this.defense.walls.space.floorAt(h.x, h.z, h.y)
      h.mv.vx = h.mv.vz = 0
      h.mv.vy = l.v.y - LEAP.gravity * Math.min(this.leapT, l.time)
      h.mv.y = Math.max(0, h.y - under)
      // (the last step down is the walker's own, with its landing)
      h.mv.grounded = false
    }
    if (!done) return
    this.landed()
    const { cards } = this.inside.o ?? {}
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      cards?.smoke(h.x + Math.sin(a) * 0.3, h.y + 0.15, h.z + Math.cos(a) * 0.3, Math.sin(a) * 1.8, 0.3, Math.cos(a) * 1.8, 0.7, 0.5, h.y, 0x9a8b74, 0.4)
    }
    this.sound({ by: 'element', cue: 'thump', size: 0.6 }, h)
  }

  private landed(): void {
    this.leap = null
    this.rest = LEAP.rest
  }

  private after(dt: number, f: WallFrame): void {
    const { defense: { raid, walls }, assault } = this
    if (dt > 0) {
      for (const i of walls.shots.impacts) this.shake(i)
      for (const r of walls.shots.rollers) this.roll(r)
      assault.step(dt)
      for (const e of assault.events.splice(0)) this.hear(e)
    }
    this.looks.update(assault)
    this.aim = null
    const arc = raid.over || this.leap ? null : this.arcNow(f)
    this.arc.update(dt, arc, f.camera.from)
    this.show(dt)
  }

  /** The garrison's arrows and sparks move no ladder: that is for the player and the guns. */
  private shake(i: Impact): void {
    if (i.spec.source !== 'troop') this.assault.blast(i, i.spec.radius, pushOf(i.spec))
  }

  /** A wave that runs along the ground takes the feet from under a ladder, once each. */
  private roll(r: Roller): void {
    let met = this.rolled.get(r)
    if (!met) this.rolled.set(r, (met = new Set()))
    for (const p of this.assault.standing) {
      const foot = this.assault.foot(p)
      if (met.has(p.id) || Math.hypot(foot.x - r.x, foot.z - r.z) > r.spec.radius + 0.5) continue
      met.add(p.id)
      p.hold -= pushOf(r.spec)
      if (p.hold <= 0) this.assault.topple(p)
    }
  }

  private arcNow(f: WallFrame): ArcLook | null {
    const { hero, assault, defense: { walls } } = this
    if (!hero || !this.live) return null
    const foes = this.defense.raid.living
    const ladders = assault.standing.map((p) => ({ foot: assault.foot(p), tip: assault.tip(p) }))
    const gun = walls.manning
    if (gun) {
      const m = muzzleOf(gun)
      const mark = walls.cannons.mark(gun)
      const { radius } = CANNON_SHELLS[this.faction]
      this.aim = readAim({ point: mark, radius, from: gun, wait: gun.load, far: false, clear: true, foes, ladders })
      return { ...m, gravity: CANNON.gravity, time: mark.time, point: mark, radius, state: this.aim.state, idle: false }
    }
    const held = walls.aim
    if (!held && !this.up) return null
    if (held) this.idle = null
    else if (!this.idle || this.time - this.idle.at >= IDLE) this.idle = { aim: aimFrom(walls.space, WALL_ABILITIES[this.faction][0], hero, f.camera, foes), at: this.time }
    const a = held ?? this.idle!.aim
    const slot = WALL_ABILITIES[this.faction].indexOf(a.ability) === 1 ? 1 : 0
    const wait = walls.caster.casting ? 0 : walls.caster.ready[slot]
    this.aim = readAim({ point: a.point, radius: a.ability.radius, from: hero, wait, far: a.far, clear: a.clear, foes, ladders })
    return { from: a.from, v: a.v, gravity: a.ability.gravity, time: a.time, point: a.point, radius: a.ability.radius, state: this.aim.state, idle: !held }
  }

  private show(dt: number): void {
    if (!this.hud) return
    const { hero, assault, defense: { raid, walls } } = this
    const on = !!hero && this.live && !this.leap
    const threat = on ? worstThreat(assault, raid.raiders, hero) : null
    // (the picture's right is -x for somebody who looks along +z)
    const turn = threat && hero ? -(Math.atan2(threat.x - hero.x, threat.z - hero.z) - this.look) * (180 / Math.PI) : 0
    this.hud.update(dt, {
      aim: on ? this.aim : null,
      threat: threat && { text: threat.text, grave: threat.grave, turn },
      blast: on && this.up && !walls.manning && planBlast(assault, raid.raiders, hero) ? 1 - this.cool / BLAST.cooldown : null,
      way: on ? wayFrom(walls.space, hero, this.look) : null,
    })
  }

  // ---- seen and heard ----

  private hear(e: AssaultEvent): void {
    if (e.type === 'coming') return void (e.kind === 'ladder' && this.hud?.say('A ladder is coming. Blast it before it stands.'))
    if (e.type === 'raise') this.sound({ by: 'siege', cue: 'creak', size: 0.7 }, e)
    else if (e.type === 'set') this.sound({ by: 'element', cue: 'thump', size: 0.8 }, e)
    else if (e.type === 'breach') this.hud?.say('They are on the wall!')
    else if (e.type === 'topple') {
      this.sound({ by: 'siege', cue: 'splinter', size: e.kind === 'ladder' ? 0.9 : 0.5 }, e)
      if (e.kind === 'ladder') this.hud?.say('The ladder is down!')
    }
  }

  private burst(x: number, y: number, z: number, floor: number, dx: number, dz: number): void {
    const { cards } = this.inside.o ?? {}
    const b = BURST[this.faction]
    this.sound({ by: 'element', cue: b.cue, size: 1 }, { x, z })
    if (!cards) return
    if (this.faction === 'flame') cards.fireball(x, y, z, floor, 0.8, true)
    for (let i = 0; i < 10; i++) {
      const s = (i / 9 - 0.5) * 1.6
      const v = 6 + (i % 3) * 1.5
      const [vx, vz] = [(dx + dz * s) * v, (dz - dx * s) * v]
      if (this.faction === 'gale') cards.wisp(x, y, z, vx, 0.6, vz, 0.55, 0.9, floor)
      else cards.smoke(x, y, z, vx, 0.8, vz, 0.6, 0.8, floor - 4, b.smoke, 0.6)
    }
  }

  private sound(s: DefenseSound, at: { x: number; z: number }): void {
    this.inside.o?.onSound?.(s, { x: at.x, z: at.z })
  }

  /** For scripts and tests. */
  info() {
    const { assault } = this
    return { aim: this.aim, parties: assault.parties.map((p) => ({ kind: p.kind, phase: p.phase, x: p.x, hold: p.hold })), ...assault.count(), toppled: assault.toppled, leap: this.leap?.way ?? null, works: assault.works }
  }

  dispose(): void {
    this.gone = true
    // (an own property laid over the class's method; somebody's laid over ours stays)
    if (this.defense.update === this.wrapped) delete (this.defense as Partial<CityDefense>).update
    for (const m of this.theirs) m.visible = true
    this.assault.dispose()
    this.arc.dispose()
    this.looks.dispose()
    this.hud?.dispose()
  }
}
