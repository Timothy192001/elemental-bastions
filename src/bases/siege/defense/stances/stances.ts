// A base's defence in one of two stances (pure): Forward Sally, where the hero leads the squads out and raises a
// barrier in front of the gate, and Lockdown Fort, where the gate is sealed and the squads man the wall and repair.
//
// `DefenseStances` gives orders and multipliers; moving, striking and drawing belong to the siege. Keep one scene and
// change it in place. Call `step` once a tick, then read `orders`, `hero`, `events`, `gate` and `barrier`.
import type { FactionId } from '../../../core/index.ts'
import type { StanceId } from '../../../war-gate/index.ts'
import { ForwardBarrier } from './barrier.ts'
import { BARRIER, STANCE_EFFECTS, STANCE_RULES as R } from './config.ts'
import { isInside, isOutside, place, throughGate, uOf, vOf, type DefenseSite, type Spot, type WallPost } from './site.ts'

export interface DefenseSquad extends Spot {
  readonly id: string
  /** Those still standing (0 = gone), and how many of them fight from afar. */
  soldiers: number
  ranged: number
}

export interface DefenseAttacker extends Spot {
  readonly id: string
  soldiers: number
}

/** A piece of the wall or the gate; the siege walls' `WallPart` (EB 3.6) fits as it is. Repairs add to `hp`. */
export interface DefensePart {
  readonly id: string
  readonly kind: 'wall' | 'gate'
  readonly box: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
  readonly outX: number
  readonly outZ: number
  readonly maxHp: number
  /** 0 = fallen: it cannot be repaired any more. */
  hp: number
  /** On fire: it is not repaired until that is over. */
  burnLeft?: number
}

/** The siege turrets' `Turret` (EB 3.4) fits as it is. */
export interface DefenseTurret extends Spot {
  readonly id: string
  readonly maxHp: number
  hp: number
}

export interface DefenseScene {
  squads: readonly DefenseSquad[]
  hero: (Spot & { up: boolean }) | null
  attackers: readonly DefenseAttacker[]
  parts: readonly DefensePart[]
  turrets: readonly DefenseTurret[]
  /** The way in, once the wall or the gate has fallen. */
  breach: Spot | null
}

/** muster and sortie lead to `field`, withdraw leads to `sealed`. */
export type DefensePhase = 'muster' | 'sortie' | 'field' | 'withdraw' | 'sealed'

export type DefenseTask =
  /** gather behind the gate; march out; stand in the field; go for `target`; shoot at `target` from the post */
  | 'muster' | 'march' | 'hold' | 'fight' | 'shoot'
  /** back through the gate; at a post on the wall; repairing `target`; standing in the breach */
  | 'withdraw' | 'man-wall' | 'repair' | 'plug'

export interface DefenseOrder {
  task: DefenseTask
  /** Where to walk now, how fast (share of its own speed), and the way to look on arriving. */
  x: number
  z: number
  pace: number
  yaw: number
  /** Its place is up on the wall. */
  onWall: boolean
  /** In its place. */
  there: boolean
  /** An attacker's id, or for `repair` a part's or turret's. */
  target: string | null
}

export type StanceProblem = 'same' | 'changing' | 'cooldown' | 'breached' | 'troops'

export const STANCE_PROBLEMS: Readonly<Record<StanceProblem, string>> = {
  same: 'Already in this stance.',
  changing: 'The troops are still on the move.',
  cooldown: 'Not ready yet.',
  breached: 'The wall has fallen: hold the breach.',
  troops: 'Too few soldiers to march out.',
}

export type StanceEvent =
  | { type: 'stance'; stance: StanceId; why: 'order' | 'rout' | 'breach' }
  | { type: 'phase'; phase: DefensePhase }
  | { type: 'barrier-raising' }
  | { type: 'barrier-up' }
  | { type: 'barrier-gap'; section: number }
  | { type: 'gate-sealed'; leftOutside: number }

export interface StanceSetup {
  faction: FactionId
  site: DefenseSite
  stance: StanceId
  /** Multiplies the barrier's health (hero level, upgrades). */
  power?: number
}

interface Plan {
  order: DefenseOrder
  /** Stays on the wall during a sally. */
  reserve: boolean
  /** Which place in the field, and the post on the wall (-1 = none yet). */
  slot: number
  post: number
}

const newOrder = (): DefenseOrder => ({
  task: 'hold', x: 0, z: 0, pace: 1, yaw: 0, onWall: false, there: false, target: null,
})
const alive = (s: { soldiers: number }): boolean => s.soldiers > 0
const gap = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z)

export class DefenseStances {
  readonly faction: FactionId
  readonly site: DefenseSite
  readonly barrier: ForwardBarrier
  /** By squad id. The objects are used again: read them, do not keep them. */
  readonly orders = new Map<string, DefenseOrder>()
  /** The hero's order; only advice when a player steers the hero. */
  readonly hero = newOrder()
  /** What happened in the last step. */
  readonly events: StanceEvent[] = []
  stance: StanceId
  phase: DefensePhase
  /** Health put back so far. */
  repaired = 0
  private readonly plans = new Map<string, Plan>()
  private readonly raised: boolean[]
  private readonly at: Spot = { x: 0, z: 0 }
  private phaseT = 0
  private wait = 0
  private thinkT = 0
  private outCount = 0
  private field = 1
  private manned = 0
  private breached = false
  private force = 0

  constructor(setup: StanceSetup) {
    this.faction = setup.faction
    this.site = setup.site
    this.stance = setup.stance
    this.phase = setup.stance === 'sally' ? 'muster' : 'withdraw'
    this.barrier = new ForwardBarrier(setup.faction, setup.site.gate, setup.power)
    this.raised = this.barrier.sections.map(() => false)
  }

  /** guarded: opens for defenders only. sealed: for nobody. */
  get gate(): 'guarded' | 'sealed' {
    return this.phase === 'sealed' || this.phase === 'muster' ? 'sealed' : 'guarded'
  }

  get changing(): boolean {
    return this.phase !== 'field' && this.phase !== 'sealed'
  }

  /** Seconds until the stance can be changed again. */
  get cooldown(): number {
    return this.wait
  }

  /** Why this stance cannot be ordered now, or null. */
  problem(stance: StanceId): StanceProblem | null {
    if (stance === this.stance) return 'same'
    if (this.breached) return 'breached'
    if (this.changing) return 'changing'
    if (this.wait > 0) return 'cooldown'
    if (stance === 'sally' && this.force < R.sallyTroops) return 'troops'
    return null
  }

  /** Changes the stance, or says why not and changes nothing. */
  order(stance: StanceId): StanceProblem | null {
    const no = this.problem(stance)
    if (!no) this.change(stance, 'order')
    return no
  }

  step(scene: DefenseScene, dt: number): void {
    if (this.pending.length) {
      this.events.length = 0
      this.events.push(...this.pending)
      this.pending.length = 0
    } else this.events.length = 0
    this.live = true
    this.phaseT += dt
    if (!this.changing) this.wait = Math.max(0, this.wait - dt)
    this.enlist(scene)
    if (scene.breach && !this.breached) {
      this.breached = true
      if (this.stance === 'sally') this.change('lockdown', 'breach')
    }
    if (this.stance === 'sally') this.sally(scene)
    else this.lockdown(scene, dt)
    this.stepBarrier(scene, dt)
    this.live = false
  }

  /** What the turrets' own numbers are multiplied by now. */
  turretScale(out: { damage: number; fireRate: number; range: number }): typeof out {
    const k = this.stance === 'sally' ? STANCE_EFFECTS.turrets.sally : STANCE_EFFECTS.turrets.lockdown
    const u = this.stance === 'sally' ? (this.phase === 'muster' ? 0 : 1) : this.phase === 'sealed' ? this.manned : 0
    out.damage = 1 + (k.damage - 1) * u
    out.fireRate = 1 + (k.fireRate - 1) * u
    out.range = 1 + (k.range - 1) * u
    return out
  }

  /** What damage on the gate is multiplied by. */
  get gateTaken(): number {
    return STANCE_EFFECTS.gate[this.gate]
  }

  /** What this squad's damage, dealt and taken, is multiplied by. */
  squadEffect(id: string): Readonly<{ damage: number; taken: number }> {
    const o = this.orders.get(id)
    if (o?.there && o.onWall) return STANCE_EFFECTS.wall
    if (o && this.phase === 'field' && (o.task === 'fight' || o.task === 'shoot' || o.task === 'hold')) return STANCE_EFFECTS.field
    return PLAIN
  }

  // ---- changes

  private readonly pending: StanceEvent[] = []
  private live = false

  /** (An order given between two steps is told in the next.) */
  private tell(e: StanceEvent): void {
    ;(this.live ? this.events : this.pending).push(e)
  }

  private change(stance: StanceId, why: 'order' | 'rout' | 'breach'): void {
    this.stance = stance
    this.wait = R.cooldown[stance]
    this.tell({ type: 'stance', stance, why })
    if (stance === 'sally') {
      this.pickReserve = true
      this.enter('muster')
    } else {
      this.thinkT = 0
      this.enter('withdraw')
    }
  }

  private enter(phase: DefensePhase): void {
    this.phase = phase
    this.phaseT = 0
    this.tell({ type: 'phase', phase })
  }

  private pickReserve = true

  /** Plans for new squads, none for fallen ones, and who goes out. */
  private enlist(scene: DefenseScene): void {
    this.force = 0
    for (const s of scene.squads) {
      if (!alive(s)) {
        this.plans.delete(s.id)
        this.orders.delete(s.id)
        continue
      }
      this.force += s.soldiers
      if (this.plans.has(s.id)) continue
      // (whoever joins once the others have marched out stays on the wall)
      const plan: Plan = { order: newOrder(), reserve: !this.pickReserve, slot: this.plans.size, post: -1 }
      this.plans.set(s.id, plan)
      this.orders.set(s.id, plan.order)
      this.thinkT = 0
    }
    if (!this.pickReserve || this.plans.size === 0) return
    this.pickReserve = false
    let keep: DefenseSquad | null = null
    let slot = 0
    if (this.plans.size >= R.reserveFrom) {
      for (const s of scene.squads) if (alive(s) && (!keep || s.ranged / s.soldiers > keep.ranged / keep.soldiers)) keep = s
    }
    this.outCount = 0
    for (const s of scene.squads) {
      const p = this.plans.get(s.id)
      if (!p) continue
      p.reserve = s === keep
      if (p.reserve) continue
      p.slot = slot++
      this.outCount += s.soldiers
    }
    this.field = Math.max(1, slot)
  }

  // ---- Forward Sally

  private sally(scene: DefenseScene): void {
    const g = this.site.gate
    const hero = scene.hero?.up ? scene.hero : null
    if (this.phase === 'muster') {
      if (this.allReady(scene, false) || this.phaseT > R.muster.most) this.enter('sortie')
    } else if (this.phase === 'sortie') {
      if ((this.barrier.phase === 'up' && this.allReady(scene, true)) || this.phaseT > R.sortie.most) this.enter('field')
    }
    let left = 0
    for (const s of scene.squads) if (this.plans.get(s.id)?.reserve === false) left += s.soldiers
    if (this.phase !== 'muster' && left < this.outCount * R.rout) {
      this.change('lockdown', 'rout')
      this.withdraw(scene)
      return
    }

    const led = !hero || this.phaseT > R.heroFirst || vOf(g, hero.x, hero.z) > 0 || this.phase === 'field'
    for (const s of scene.squads) {
      const p = this.plans.get(s.id)
      if (!p) continue
      if (p.reserve) this.manWall(scene, s, p)
      else if (this.phase === 'muster' || !led) this.go(s, p.order, 'muster', this.musterSpot(p), 1)
      else this.takeField(scene, s, p)
    }
    this.thinkWall(scene, true)
    if (!hero) return
    if (this.phase === 'muster') this.go(hero, this.hero, 'muster', place(g, 0, -g.thickness - 3, this.at), R.pace.hero)
    else this.standOut(scene, hero, this.hero, 0, BARRIER.depth - R.field.inside + 1.5, false, R.pace.hero, this.barrier.phase === 'up')
  }

  /** Every squad that goes out is at its place behind the gate, or `out` of it. */
  private allReady(scene: DefenseScene, out: boolean): boolean {
    for (const s of scene.squads) {
      const p = this.plans.get(s.id)
      if (!p || p.reserve) continue
      if (out ? vOf(this.site.gate, s.x, s.z) <= 0 : gap(s, this.musterSpot(p)) >= R.muster.near) return false
    }
    return true
  }

  private musterSpot(p: Plan): Spot {
    const g = this.site.gate
    const file = p.slot % 2 ? 2.5 : -2.5
    return place(g, file, -g.thickness - R.muster.behind - Math.floor(p.slot / 2) * R.muster.row, this.at)
  }

  private takeField(scene: DefenseScene, s: DefenseSquad, p: Plan): void {
    const u = this.field > 1 ? ((p.slot / (this.field - 1)) * 2 - 1) * BARRIER.half * R.field.spread : 0
    // (the arc is nearer the wall toward its ends)
    const v = BARRIER.depth * Math.sqrt(1 - (u / BARRIER.half) ** 2) - R.field.inside
    this.standOut(scene, s, p.order, u, v, s.ranged * 2 > s.soldiers, R.pace.march)
  }

  /** To a place outside the gate; from there at whoever comes near it. */
  private standOut(scene: DefenseScene, me: Spot, o: DefenseOrder, u: number, v: number, ranged: boolean, pace: number, fights = true): void {
    const g = this.site.gate
    const post = place(g, u, v, this.at)
    const { x, z } = post
    const foe = fights && vOf(g, me.x, me.z) > 0 ? nearest(scene.attackers, x, z, ranged ? R.engage.ranged : R.engage.melee) : null
    // nobody chases an attacker who is on or behind the wall
    if (foe && vOf(g, foe.x, foe.z) > 0) {
      const d = gap(foe, me)
      if (ranged) this.go(me, o, 'shoot', post, pace)
      else {
        const k = d > R.engage.standoff ? (d - R.engage.standoff) / d : 0
        this.at.x = me.x + (foe.x - me.x) * k
        this.at.z = me.z + (foe.z - me.z) * k
        this.go(me, o, 'fight', this.at, 1)
      }
      o.target = foe.id
      o.yaw = Math.atan2(foe.x - me.x, foe.z - me.z)
      return
    }
    this.go(me, o, 'hold', post, pace)
    if (!o.there) o.task = 'march'
  }

  // ---- Lockdown Fort

  private lockdown(scene: DefenseScene, dt: number): void {
    if (this.phase === 'withdraw') {
      this.withdraw(scene)
      const g = this.site.gate
      let left = 0
      for (const s of scene.squads) if (alive(s) && !isInside(g, s.x, s.z)) left++
      const heroOut = scene.hero?.up && !isInside(g, scene.hero.x, scene.hero.z)
      if ((left > 0 || heroOut) && this.phaseT <= R.withdraw.most) return
      this.enter('sealed')
      left = 0
      for (const s of scene.squads) if (alive(s) && isOutside(g, s.x, s.z)) left++
      this.tell({ type: 'gate-sealed', leftOutside: left })
    }
    const g = this.site.gate
    this.thinkWall(scene, false, dt)
    const crew = this.crew(scene)
    const job = crew ? this.job(scene) : null
    const plug = scene.breach
    let near: DefenseSquad | null = null
    let next: DefenseSquad | null = null
    if (plug) {
      for (const s of scene.squads) {
        if (!alive(s)) continue
        if (!near || gap(s, plug) < gap(near, plug)) {
          next = near
          near = s
        } else if (!next || gap(s, plug) < gap(next, plug)) next = s
      }
    }
    let there = 0
    let all = 0
    for (const s of scene.squads) {
      const p = this.plans.get(s.id)
      if (!p) continue
      if (isOutside(g, s.x, s.z)) {
        // the gate is shut behind them: they make their stand before it
        this.standOut(scene, s, p.order, uOf(g, s.x, s.z) > 0 ? 3 : -3, 3, false, 1)
        continue
      }
      if (plug && (s === near || s === next)) {
        this.go(s, p.order, 'plug', plug, 1)
        this.aim(scene, s, p.order, R.engage.melee)
        continue
      }
      if (s === crew && job) {
        this.mend(s, p.order, job, s.soldiers * R.repair.soldier * dt, scene)
        continue
      }
      this.manWall(scene, s, p)
      all++
      if (p.order.there) there++
    }
    this.manned = all ? there / all : 0

    const hero = scene.hero?.up ? scene.hero : null
    if (!hero) return
    if (isOutside(g, hero.x, hero.z)) this.standOut(scene, hero, this.hero, 0, 3, false, 1)
    else if (plug) {
      this.go(hero, this.hero, 'plug', plug, 1)
      this.aim(scene, hero, this.hero, R.engage.melee)
    } else {
      const work = this.job(scene)
      if (work) this.mend(hero, this.hero, work, R.repair.hero * dt, scene)
      else {
        // behind the gate, where every part of the front is near
        this.go(hero, this.hero, 'hold', place(g, 0, -g.thickness - 3, this.at), 1)
      }
    }
  }

  private withdraw(scene: DefenseScene): void {
    const g = this.site.gate
    for (const s of scene.squads) {
      const p = this.plans.get(s.id)
      if (!p) continue
      if (isInside(g, s.x, s.z)) this.manWall(scene, s, p)
      else this.go(s, p.order, 'withdraw', this.musterSpot(p), R.pace.back)
    }
    this.thinkWall(scene, false)
    const hero = scene.hero
    if (hero?.up) this.go(hero, this.hero, 'withdraw', place(g, 0, -g.thickness - 3, this.at), R.pace.back)
  }

  /** Shares the posts out: each squad the free one nearest the fight; they do not change over for a small gain. */
  private thinkWall(scene: DefenseScene, reserves: boolean, dt = 0): void {
    this.thinkT -= dt
    if (this.thinkT > 0 && !this.plansNeedPost(reserves)) return
    this.thinkT = R.wall.rethink
    const { posts } = this.site
    const threat = (i: number): number => {
      const foe = nearest(scene.attackers, posts[i].x, posts[i].z, Infinity)
      // (in quiet times, and between equals, the site's own order)
      return (foe ? gap(foe, posts[i]) : 0) + i * 0.5
    }
    for (const p of this.plans.values()) {
      if (reserves && !p.reserve) {
        p.post = -1
        continue
      }
      let best = -1
      for (let i = 0; i < posts.length; i++) {
        if (i !== p.post && this.taken(i)) continue
        if (best < 0 || threat(i) < threat(best)) best = i
      }
      // (more squads than posts: they share)
      if (best < 0) best = p.slot % Math.max(1, posts.length)
      if (p.post < 0 || threat(p.post) - threat(best) > R.wall.better) p.post = best
    }
  }

  private taken(i: number): boolean {
    for (const p of this.plans.values()) if (p.post === i) return true
    return false
  }

  private plansNeedPost(reserves: boolean): boolean {
    for (const p of this.plans.values()) if (p.post < 0 && (p.reserve || !reserves)) return true
    return false
  }

  private manWall(scene: DefenseScene, s: DefenseSquad, p: Plan): void {
    const post: WallPost | undefined = this.site.posts[p.post]
    if (!post) {
      this.go(s, p.order, 'muster', this.musterSpot(p), 1)
      return
    }
    this.go(s, p.order, 'man-wall', post, 1)
    p.order.onWall = true
    p.order.yaw = post.yaw
    if (p.order.there) this.aim(scene, s, p.order, R.wall.range)
  }

  private aim(scene: DefenseScene, me: Spot, o: DefenseOrder, range: number): void {
    const foe = nearest(scene.attackers, me.x, me.z, range)
    if (!foe) return
    o.target = foe.id
    o.yaw = Math.atan2(foe.x - me.x, foe.z - me.z)
  }

  // ---- repairs

  /** The squad that repairs: the one with the fewest ranged soldiers, and never the only one. */
  private crew(scene: DefenseScene): DefenseSquad | null {
    if (this.plans.size < 2) return null
    let best: DefenseSquad | null = null
    for (const s of scene.squads) {
      if (!alive(s) || isOutside(this.site.gate, s.x, s.z)) continue
      if (!best || s.ranged / s.soldiers < best.ranged / best.soldiers) best = s
    }
    return best
  }

  private jobId: string | null = null

  /** What is worked on: the piece begun until it is whole, else the worst one. */
  private job(scene: DefenseScene): DefensePart | DefenseTurret | null {
    if (this.budget(scene) <= 0) return null
    let best: DefensePart | DefenseTurret | null = null
    let worst: number = R.repair.from
    for (let i = 0; i < scene.parts.length + scene.turrets.length; i++) {
      const it = i < scene.parts.length ? scene.parts[i] : scene.turrets[i - scene.parts.length]
      const share = it.hp / it.maxHp
      if (it.hp <= 0 || ('burnLeft' in it && (it.burnLeft ?? 0) > 0)) continue
      if (it.id === this.jobId && share < R.repair.until) return it
      if (share < worst) {
        worst = share
        best = it
      }
    }
    this.jobId = best?.id ?? null
    return best
  }

  /** Health that can still be put back in this siege. */
  budget(scene: DefenseScene): number {
    let all = 0
    for (const p of scene.parts) all += p.maxHp
    for (const t of scene.turrets) all += t.maxHp
    return Math.max(0, all * R.repair.budget - this.repaired)
  }

  private mend(me: Spot, o: DefenseOrder, it: DefensePart | DefenseTurret, health: number, scene: DefenseScene): void {
    if ('box' in it) {
      // from the inner side
      const { minX, maxX, minZ, maxZ } = it.box
      this.at.x = (minX + maxX) / 2 - it.outX * ((maxX - minX) / 2 + 1.5)
      this.at.z = (minZ + maxZ) / 2 - it.outZ * ((maxZ - minZ) / 2 + 1.5)
    } else {
      this.at.x = it.x
      this.at.z = it.z
    }
    const near = gap(me, this.at) < R.repair.reach
    this.go(me, o, 'repair', this.at, 1)
    o.there = near
    o.target = it.id
    o.onWall = !('box' in it)
    if (!near) return
    const add = Math.min(health, it.maxHp - it.hp, this.budget(scene))
    it.hp += add
    this.repaired += add
  }

  // ---- the rest

  private stepBarrier(scene: DefenseScene, dt: number): void {
    const b = this.barrier
    const g = this.site.gate
    let channel = 0
    if (this.phase === 'sortie' || this.phase === 'field') {
      const hero = scene.hero
      if (hero?.up && gap(hero, b.middle) < BARRIER.heroNear && vOf(g, hero.x, hero.z) > 0) channel = 1
      else if (this.anyOutside(scene)) channel = 1 / BARRIER.alone
      if (channel > 0 && b.raise()) {
        this.raised.fill(true)
        this.tell({ type: 'barrier-raising' })
      }
    } else if (this.phase === 'sealed' && b.phase !== 'down') b.lower()
    const was = b.phase
    b.step(dt, channel)
    if (was === 'raising' && b.phase === 'up') this.tell({ type: 'barrier-up' })
    for (let i = 0; i < this.raised.length; i++) {
      if (!this.raised[i] || b.sections[i].hp > 0) continue
      this.raised[i] = false
      this.tell({ type: 'barrier-gap', section: i })
    }
  }

  private anyOutside(scene: DefenseScene): boolean {
    for (const s of scene.squads) if (alive(s) && vOf(this.site.gate, s.x, s.z) > 2) return true
    return false
  }

  /** Sends somebody to a place, through the gate if need be. */
  private go(me: Spot, o: DefenseOrder, task: DefenseTask, to: Spot, pace: number): void {
    const g = this.site.gate
    const { x, z } = to
    o.task = task
    o.pace = pace
    o.onWall = false
    o.target = null
    o.yaw = Math.atan2(g.outX, g.outZ)
    o.there = Math.hypot(me.x - x, me.z - z) < R.there
    throughGate(g, me.x, me.z, x, z, this.at)
    o.x = this.at.x
    o.z = this.at.z
  }
}

const PLAIN = { damage: 1, taken: 1 } as const

function nearest(foes: readonly DefenseAttacker[], x: number, z: number, range: number): DefenseAttacker | null {
  let best: DefenseAttacker | null = null
  let near = range
  for (const f of foes) {
    if (!alive(f)) continue
    const d = Math.hypot(f.x - x, f.z - z)
    if (d <= near) {
      near = d
      best = f
    }
  }
  return best
}
