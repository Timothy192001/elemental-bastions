// What a Siege Champion does: three attacks each, all of them told beforehand by the ground they will hit. Pure (no
// Three, no page, seeded). A `BossZone` is both what is drawn on the ground and what hurts, so the two cannot differ:
// whoever stands outside the marked ground when it fills up is not touched.
import { clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { BOSS, SIEGE_BOSSES, bossHealth, bossReward, levelOf, type BossReward } from './bossConfig.ts'

export type ZoneShape = 'disc' | 'ring' | 'cone' | 'lane'

/** A piece of ground that is about to be hit. Yaw 0 looks along +z, as everywhere in the game. */
export interface BossZone {
  shape: ZoneShape
  x: number
  z: number
  yaw: number
  /** From here ... to here, metres from (x, z). A disc starts at 0. */
  inner: number
  outer: number
  /** A cone: half its angle in radians. A lane: half its width in metres. */
  half: number
  /** Seconds after the slam itself. */
  delay: number
}

export type BossEffect = 'slow' | 'stagger' | 'burn' | 'launch'

export interface BossAttack {
  id: string
  name: string
  /** Seconds of warning, and seconds it stands open afterwards. */
  windup: number
  recover: number
  /** Seconds before the same attack again. */
  cool: number
  /** Begun at a foe this far from its own edge. */
  reach: readonly [number, number]
  /** 2: only once it is enraged. */
  phase: 1 | 2
  damage: number
  knock: number
  effect: BossEffect
  effectTime: number
  /** It jumps to its foe and comes down there. */
  leap?: boolean
  /** The ground it hits, seen from where it stands (or lands): `ahead` metres before it, `side` to its left. */
  zones: readonly ZonePlan[]
}

export interface ZonePlan {
  shape: ZoneShape
  ahead?: number
  side?: number
  turn?: number
  inner?: number
  outer: number
  half?: number
  delay?: number
}

const deg = Math.PI / 180

/** A lane that runs away from the boss piece by piece. */
const running = (from: number, to: number, half: number, pieces: number, wait: number, turn = 0): ZonePlan[] =>
  Array.from({ length: pieces }, (_, i) => ({
    shape: 'lane' as const, turn, half, delay: i * wait,
    inner: from + ((to - from) * i) / pieces, outer: from + ((to - from) * (i + 1)) / pieces,
  }))

/** Discs on a circle round the boss. */
const crown = (n: number, r: number, size: number, delay: number, wait: number): ZonePlan[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return { shape: 'disc' as const, ahead: Math.cos(a) * r, side: Math.sin(a) * r, outer: size, delay: delay + i * wait }
  })

export const BOSS_ATTACKS: Readonly<Record<FactionId, readonly BossAttack[]>> = {
  tide: [
    { id: 'tide-slam', name: 'Glacier Slam', windup: 1.55, recover: 1.5, cool: 4, reach: [0, 5], phase: 1, damage: 70, knock: 7, effect: 'slow', effectTime: 3,
      zones: [{ shape: 'disc', ahead: 2.8, outer: 5.4 }] },
    { id: 'tide-lane', name: 'Rime Fissure', windup: 1.35, recover: 1.4, cool: 7, reach: [4, 14], phase: 1, damage: 55, knock: 4, effect: 'slow', effectTime: 4,
      zones: running(1.8, 17.8, 1.7, 4, 0.13) },
    { id: 'tide-ring', name: "Winter's Eye", windup: 2, recover: 1.9, cool: 13, reach: [0, 10], phase: 2, damage: 95, knock: 8, effect: 'slow', effectTime: 5,
      zones: [{ shape: 'ring', inner: 4.2, outer: 11.5 }] },
  ],
  stone: [
    { id: 'stone-slam', name: 'Hammerfall', windup: 1.75, recover: 1.7, cool: 4.5, reach: [0, 5], phase: 1, damage: 90, knock: 9, effect: 'stagger', effectTime: 1.1,
      zones: [{ shape: 'disc', ahead: 3.1, outer: 6.2 }] },
    { id: 'stone-stomp', name: 'Quake Step', windup: 1.05, recover: 1, cool: 6, reach: [0, 2.6], phase: 1, damage: 50, knock: 11, effect: 'launch', effectTime: 0.7,
      zones: [{ shape: 'disc', outer: 4.8 }] },
    { id: 'stone-rings', name: "Mountain's Echo", windup: 1.9, recover: 2, cool: 13, reach: [0, 11], phase: 2, damage: 80, knock: 8, effect: 'launch', effectTime: 0.8,
      zones: [{ shape: 'disc', outer: 4.6 }, { shape: 'ring', inner: 4.6, outer: 8.8, delay: 0.5 }, { shape: 'ring', inner: 8.8, outer: 13.2, delay: 1 }] },
  ],
  flame: [
    { id: 'flame-slam', name: 'Obsidian Cleaver', windup: 1.45, recover: 1.5, cool: 4, reach: [0, 5.5], phase: 1, damage: 75, knock: 7, effect: 'burn', effectTime: 3,
      zones: [{ shape: 'disc', ahead: 3.6, outer: 5 }] },
    { id: 'flame-sweep', name: 'Pyre Sweep', windup: 1.2, recover: 1.3, cool: 6, reach: [0, 6], phase: 1, damage: 60, knock: 9, effect: 'burn', effectTime: 3,
      zones: [{ shape: 'cone', inner: 0, outer: 8.4, half: 68 * deg }] },
    { id: 'flame-crown', name: 'Crown of Cinders', windup: 1.9, recover: 1.9, cool: 13, reach: [0, 10], phase: 2, damage: 70, knock: 5, effect: 'burn', effectTime: 5,
      zones: [{ shape: 'disc', outer: 4 }, ...crown(7, 8.2, 2.9, 0.35, 0.09)] },
  ],
  gale: [
    { id: 'gale-slam', name: 'Thunderfall', windup: 1.4, recover: 1.4, cool: 5, reach: [2, 13], phase: 1, damage: 65, knock: 12, effect: 'launch', effectTime: 0.8, leap: true,
      zones: [{ shape: 'disc', outer: 5.4 }] },
    { id: 'gale-razor', name: 'Razor Gale', windup: 1.15, recover: 1.1, cool: 5.5, reach: [0, 13], phase: 1, damage: 50, knock: 10, effect: 'stagger', effectTime: 0.6,
      zones: [{ shape: 'cone', inner: 0, outer: 16, half: 21 * deg }] },
    { id: 'gale-eye', name: 'Eye of the Tempest', windup: 1.75, recover: 1.8, cool: 12, reach: [0, 11], phase: 2, damage: 75, knock: 12, effect: 'launch', effectTime: 1,
      zones: [{ shape: 'ring', inner: 4.6, outer: 13 }, { shape: 'disc', outer: 4.6, delay: 0.95 }] },
  ],
}

/** Where a zone plan lies when the boss stands at (x, z) looking along `yaw`. */
export function placeZone(p: ZonePlan, x: number, z: number, yaw: number): BossZone {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
  const [ahead, side] = [p.ahead ?? 0, p.side ?? 0]
  return {
    shape: p.shape, x: x + s * ahead + c * side, z: z + c * ahead - s * side, yaw: yaw + (p.turn ?? 0),
    inner: p.inner ?? 0, outer: p.outer, half: p.half ?? 0, delay: p.delay ?? 0,
  }
}

const turnTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a))

/** Does a round body of radius `r` at (x, z) stand in the zone? A fighter whose middle is just outside is only grazed: safe.
 *  `whole`: any touch counts (a wall). */
export function inZone(q: BossZone, x: number, z: number, r = 0, whole = false): boolean {
  // the body's edge counts a little, so what looks inside is inside
  const slack = whole ? r : Math.min(r, 0.6) * 0.5
  const dx = x - q.x
  const dz = z - q.z
  if (q.shape === 'lane') {
    const [s, c] = [Math.sin(q.yaw), Math.cos(q.yaw)]
    const along = dx * s + dz * c
    return along >= q.inner - slack && along <= q.outer + slack && Math.abs(dx * c - dz * s) <= q.half + slack
  }
  const d = Math.hypot(dx, dz)
  if (d > q.outer + slack || (q.inner > 0 && d < q.inner - slack)) return false
  if (q.shape !== 'cone' || d < 0.5) return true
  return Math.abs(turnTo(q.yaw, Math.atan2(dx, dz))) <= q.half + slack / d
}

export type BossTargetKind = 'hero' | 'guard' | 'wall'

/** Whoever it may fight this tick. Keep the objects and change them in place. */
export interface BossTarget {
  id: string | number
  kind: BossTargetKind
  x: number
  z: number
  r: number
  /** Off the ground: slams pass under it. */
  airborne?: boolean
}

export type BossState = 'enter' | 'walk' | 'windup' | 'recover' | 'roar' | 'broken' | 'dying' | 'gone'

export type BossEvent =
  | { type: 'enter' }
  | { type: 'footfall'; x: number; z: number; left: boolean }
  /** The marked ground appears; every zone fills up over `windup` + its own delay. */
  | { type: 'telegraph'; attack: BossAttack; zones: readonly BossZone[]; windup: number }
  /** The wind-up was broken off: nothing will come of that telegraph. */
  | { type: 'cancelled'; attack: BossAttack }
  | { type: 'impact'; attack: BossAttack; zone: BossZone; first: boolean }
  /** For the host to deal. (`fromX`, `fromZ`) is where the blow came from. */
  | { type: 'hit'; attack: BossAttack; target: BossTarget; damage: number; knock: number; effect: BossEffect; effectTime: number; fromX: number; fromZ: number }
  | { type: 'enraged' }
  | { type: 'broken' }
  | { type: 'defeated'; reward: BossReward }
  | { type: 'gone' }

export interface BossSetup {
  faction: FactionId
  /** Of the base or the attacker, 1-10. */
  level?: number
  x: number
  z: number
  yaw?: number
  seed?: number
  /** Where it is going when nobody is near: the gate. */
  goal?: { x: number; z: number } | null
  /** Keep it out of what is solid; may change x and z. */
  collide?: (p: { x: number; z: number }, radius: number) => void
  /** Once, the moment it is beaten. */
  onDefeat?: (reward: BossReward) => void
}

export class SiegeBossFight {
  readonly faction: FactionId
  readonly level: number
  readonly attacks: readonly BossAttack[]
  readonly maxHp: number
  hp: number
  x: number
  z: number
  /** Metres off the ground (a leap). */
  y = 0
  yaw: number
  state: BossState = 'enter'
  /** Seconds in this state. */
  t = 0
  enraged = false
  /** 0..1: how near its stance is to breaking. */
  strain = 0
  /** The attack it is winding up or standing after, and how long its wind-up is this time. */
  attack: BossAttack | null = null
  windup = 0
  /** Ground still to be hit, and when (seconds of `clock`). */
  readonly pending: { zone: BossZone; at: number; attack: BossAttack; first: boolean }[] = []
  /** Metres walked (and turned), for the legs; metres a second now. */
  walked = 0
  pace = 0
  clock = 0
  goal: { x: number; z: number } | null
  /** Seconds since it was last hurt. */
  sinceHurt = 99
  private readonly setup: BossSetup
  private readonly rng: Rng
  private readonly ready = new Map<string, number>()
  private rest = 0
  private mended = 0
  private touchedHero = false
  private foot = 0
  private from = { x: 0, z: 0 }
  private to = { x: 0, z: 0, yaw: 0 }
  private events: BossEvent[] = []
  private began = false

  constructor(s: BossSetup) {
    this.setup = s
    this.faction = s.faction
    this.level = levelOf(s.level ?? 1)
    this.attacks = BOSS_ATTACKS[s.faction]
    this.hp = this.maxHp = bossHealth(s.faction, this.level)
    this.x = s.x
    this.z = s.z
    this.yaw = s.yaw ?? 0
    this.goal = s.goal ?? null
    this.rng = makeRng(s.seed ?? 1)
  }

  get alive(): boolean {
    return this.state !== 'dying' && this.state !== 'gone'
  }

  /** 0..1 of the wind-up, 0 outside one. */
  get charge(): number {
    return this.state === 'windup' ? clamp(this.t / this.windup, 0, 1) : 0
  }

  /** What happened in this step; the list is used again in the next one. */
  step(dt: number, targets: readonly BossTarget[] = []): readonly BossEvent[] {
    const out = this.events
    out.length = 0
    if (!(dt > 0) || !Number.isFinite(dt)) return this.flush(out)
    const n = Math.ceil(dt / BOSS.tick - 1e-9)
    for (let i = 0; i < n; i++) this.tick(dt / n, targets, out)
    return this.flush(out)
  }

  /** What `hurt` caused between two steps comes out with the next one, in front. */
  private late: BossEvent[] = []
  private flush(out: BossEvent[]): readonly BossEvent[] {
    if (this.late.length) {
      out.unshift(...this.late)
      this.late.length = 0
    }
    return out
  }

  /** A blow on the boss. Returns what it really took. */
  hurt(damage: number): number {
    if (!this.alive || this.state === 'enter' || !(damage > 0) || !Number.isFinite(damage)) return 0
    const k = this.state === 'broken' ? BOSS.poise.taken : this.state === 'roar' ? BOSS.enrage.taken : 1
    const took = Math.min(this.hp, damage * k)
    this.hp -= took
    this.sinceHurt = 0
    if (this.hp <= 1e-6) {
      this.hp = 0
      this.dropAttack()
      this.strain = 0
      this.go('dying')
      const reward = bossReward(this.faction, this.level, !this.touchedHero, this.clock)
      this.late.push({ type: 'defeated', reward })
      this.setup.onDefeat?.(reward)
      return took
    }
    if (!this.enraged && this.hp <= this.maxHp * BOSS.enrage.at && this.y <= 0) this.rage()
    else if (this.state !== 'broken' && this.state !== 'roar' && this.clock >= this.mended) {
      this.strain = Math.min(1, this.strain + took / (this.maxHp * BOSS.poise.share))
      // (in the air there is no stance to break: it stays at the brink until it lands)
      if (this.strain >= 1 && this.y <= 0) this.shatter()
    }
    return took
  }

  private rage(): void {
    this.enraged = true
    this.strain = 0
    this.dropAttack()
    this.go('roar')
    this.late.push({ type: 'enraged' })
  }

  private shatter(): void {
    this.dropAttack()
    this.strain = 0
    this.mended = this.clock + BOSS.poise.broken + BOSS.poise.again
    this.go('broken')
    this.late.push({ type: 'broken' })
  }

  private dropAttack(): void {
    // (also while its later rings are still filling up)
    if (this.attack && (this.state === 'windup' || this.pending.length)) this.late.push({ type: 'cancelled', attack: this.attack })
    this.pending.length = 0
    this.attack = null
  }

  private go(state: BossState): void {
    this.state = state
    this.t = 0
    this.pace = 0
  }

  private tick(dt: number, targets: readonly BossTarget[], out: BossEvent[]): void {
    if (this.state === 'gone') return
    if (!this.began) {
      this.began = true
      out.push({ type: 'enter' })
    }
    this.clock += dt
    this.t += dt
    this.sinceHurt += dt
    // beaten in the middle of a leap, it drops
    if (this.state !== 'windup') this.y = Math.max(0, this.y - 13 * dt)
    if (this.state !== 'broken' && this.sinceHurt > BOSS.poise.holds) this.strain = Math.max(0, this.strain - BOSS.poise.drains * dt)
    switch (this.state) {
      case 'enter':
        if (this.t >= BOSS.enter) this.go('walk')
        break
      case 'roar':
        if (this.t >= BOSS.enrage.roar) this.go('walk')
        break
      case 'broken':
        if (this.t >= BOSS.poise.broken) this.go('walk')
        break
      case 'dying':
        if (this.t >= BOSS.dying) {
          this.go('gone')
          out.push({ type: 'gone' })
        }
        break
      case 'walk':
        this.walk(dt, targets, out)
        break
      case 'windup':
        this.wind(dt)
        break
      case 'recover':
        if (this.t >= this.attack!.recover) {
          this.attack = null
          this.rest = (0.35 + 0.5 * this.rng()) * (this.enraged ? BOSS.enrage.rest : 1)
          this.go('walk')
        }
        break
    }
    this.strike(targets, out)
  }

  /** The nearest foe it minds, else the wall or gate it is at. */
  private pick(targets: readonly BossTarget[]): { t: BossTarget; gap: number } | null {
    let best: BossTarget | null = null
    let near = Infinity
    for (const t of targets) {
      const gap = Math.max(0, Math.hypot(t.x - this.x, t.z - this.z) - t.r - this.radius)
      // a wall is only worth a blow when nobody defends it
      const worth = gap + (t.kind === 'wall' ? BOSS.notice : 0)
      if (worth < near && gap <= (t.kind === 'wall' ? 2.5 : BOSS.notice)) {
        near = worth
        best = t
      }
    }
    return best && { t: best, gap: near - (best.kind === 'wall' ? BOSS.notice : 0) }
  }

  get radius(): number {
    return SIEGE_BOSSES[this.faction].radius
  }

  private walk(dt: number, targets: readonly BossTarget[], out: BossEvent[]): void {
    const me = SIEGE_BOSSES[this.faction]
    this.rest -= dt
    const foe = this.pick(targets)
    const to = foe?.t ?? this.goal
    this.pace = 0
    if (!to) return
    const [dx, dz] = [to.x - this.x, to.z - this.z]
    const d = Math.hypot(dx, dz)
    const off = d > 0.01 ? turnTo(this.yaw, Math.atan2(dx, dz)) : 0
    const turned = clamp(off, -me.turn * dt, me.turn * dt)
    this.yaw = turnTo(0, this.yaw + turned)
    if (foe && this.rest <= 0 && Math.abs(off - turned) < BOSS.facing && this.begin(foe.t, foe.gap, out)) return
    const [x0, z0] = [this.x, this.z]
    // it comes close enough for its slam, and stops where it is going
    const gap = foe ? foe.gap - 0.8 : d - 0.3
    if (gap > 0) {
      const v = Math.min(gap, me.speed * (this.enraged ? 1.15 : 1) * dt * Math.max(0, Math.cos(off - turned)))
      this.x += Math.sin(this.yaw) * v
      this.z += Math.cos(this.yaw) * v
    }
    this.setup.collide?.(this, me.radius)
    const went = Math.hypot(this.x - x0, this.z - z0)
    this.pace = went / dt
    this.walked += went + Math.abs(turned) * 0.7
    const foot = Math.floor(this.walked / me.stride)
    if (foot !== this.foot) {
      this.foot = foot
      out.push({ type: 'footfall', x: this.x, z: this.z, left: foot % 2 === 0 })
    }
  }

  /** Picks among the attacks that would reach; the one it has not used for longest is the likeliest. */
  private begin(foe: BossTarget, gap: number, out: BossEvent[]): boolean {
    let pick: BossAttack | null = null
    let best = -Infinity
    for (const a of this.attacks) {
      const since = this.clock - (this.ready.get(a.id) ?? -20)
      if ((a.phase === 2 && !this.enraged) || since < 0 || gap < a.reach[0] || gap > a.reach[1]) continue
      const score = Math.min(since, 20) * (0.4 + this.rng()) + (a.phase === 2 ? 6 : 0)
      if (score > best) [best, pick] = [score, a]
    }
    if (!pick) return false
    this.attack = pick
    this.windup = pick.windup * (this.enraged ? BOSS.enrage.windup : 1)
    this.go('windup')
    this.ready.set(pick.id, this.clock + this.windup + pick.cool * (this.enraged ? BOSS.enrage.rest : 1))
    const yaw = Math.atan2(foe.x - this.x, foe.z - this.z)
    this.from = { x: this.x, z: this.z }
    this.to = { x: this.x, z: this.z, yaw }
    if (pick.leap) {
      this.to.x = foe.x - Math.sin(yaw) * (this.radius + foe.r)
      this.to.z = foe.z - Math.cos(yaw) * (this.radius + foe.r)
      this.setup.collide?.(this.to, this.radius)
    }
    const zones = pick.zones.map((p) => placeZone(p, this.to.x, this.to.z, yaw))
    zones.forEach((zone, i) => this.pending.push({ zone, at: this.clock + this.windup + zone.delay, attack: pick, first: i === 0 }))
    out.push({ type: 'telegraph', attack: pick, zones, windup: this.windup })
    return true
  }

  private wind(dt: number): void {
    const a = this.attack!
    // the ground is marked for where it will look: it only has to finish turning
    this.yaw = turnTo(0, this.yaw + clamp(turnTo(this.yaw, this.to.yaw), -3 * dt, 3 * dt))
    const u = clamp(this.t / this.windup, 0, 1)
    if (a.leap) {
      const k = clamp((u - LEAP.from) / (1 - LEAP.from), 0, 1)
      this.x = this.from.x + (this.to.x - this.from.x) * k
      this.z = this.from.z + (this.to.z - this.from.z) * k
      this.y = LEAP.high * 4 * k * (1 - k)
    }
    if (this.t < this.windup) return
    this.y = 0
    this.yaw = turnTo(0, this.to.yaw)
    this.go('recover')
    if (this.strain >= 1) this.strain = 0.99
  }

  private strike(targets: readonly BossTarget[], out: BossEvent[]): void {
    for (let i = 0; i < this.pending.length; ) {
      const p = this.pending[i]
      if (this.clock < p.at - 1e-6 || this.state === 'windup') {
        i++
        continue
      }
      this.pending.splice(i, 1)
      const { zone, attack } = p
      out.push({ type: 'impact', attack, zone, first: p.first })
      for (const target of targets) {
        if (target.airborne || !inZone(zone, target.x, target.z, target.r, target.kind === 'wall')) continue
        if (target.kind === 'hero') this.touchedHero = true
        out.push({
          type: 'hit', attack, target, effect: attack.effect, effectTime: attack.effectTime,
          damage: attack.damage * (1 + BOSS.perLevel.damage * (this.level - 1)) * BOSS.against[target.kind],
          knock: target.kind === 'wall' ? 0 : attack.knock,
          fromX: zone.shape === 'cone' || zone.shape === 'lane' ? this.x : zone.x,
          fromZ: zone.shape === 'cone' || zone.shape === 'lane' ? this.z : zone.z,
        })
      }
    }
  }
}

/** A leap: the share of the wind-up it crouches for, and how high it goes. */
export const LEAP = { from: 0.42, high: 4.2 } as const
