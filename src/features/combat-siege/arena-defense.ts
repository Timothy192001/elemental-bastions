// The raid on the walkable city ("Defend") as an arena. `CityDefense` has no door for any of this and may not be changed
// from here, so three of its inner parts are reached by name (`Inside`). A part that is gone one day is simply not used;
// what is wrapped is wrapped on this one raid, never on the class, and unwrapped again in `dispose`.
import * as THREE from 'three'
import type { Cue } from '../../game/element-sfx.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Raid, Raider, RaiderKind } from '../../bases/integration/city-defense/raid.ts'
import type { BaseLayout } from '../../bases/layout/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { MoveState } from '../../game/move.ts'
import type { Arena, Blow, Fighter, HeroAttack, Signal, Tier } from './types.ts'

/** The walker behind the hero (`RampartWalkerState`): the raid keeps the very object. */
export interface Walker { x: number; y: number; z: number; yaw: number; speed: number; mv: MoveState }

interface Inside {
  o?: { faction: FactionId; layout: BaseLayout; quality: Tier; seed: number; hud?: HTMLElement; onSound?: (s: { by: 'element'; cue: Cue; size: number }, at: { x: number; z: number }) => void }
  hero?: Partial<Walker> | null
  time?: number
  manStruck?: (id: number, damage: number) => void
  gateStruck?: (damage: number, ram: boolean, at: Raider) => void
  looks?: { update: (raid: { raiders: Raider[]; pots: Raid['pots'] }, ...rest: unknown[]) => void }
}

/** The raid's own number for the hero, and one of their blows (a blade has 180 health, a pot-thrower 140). */
export const HERO_ID = 0
const OWN_BLOW = 45
const GATE = 'war-gate'
/** How long a clock may stand (s) before the raid counts as halted: its own frame may come before ours or after. */
const HALT = 0.2

export class DefenseArena implements Arena {
  readonly kind = 'defense'
  readonly defense: CityDefense
  readonly scene: THREE.Scene
  readonly hud: HTMLElement | null
  readonly faction: FactionId
  readonly layout: BaseLayout | null
  readonly seed: number
  readonly ownSurge = false
  readonly pools = null
  readonly shields: ((a: HeroAttack) => number)[] = []
  readonly foes: Fighter[] = []
  signals: Signal[] = []
  me: Fighter | null = null
  walker: Walker | null = null
  /** drawn by somebody else: not one of the raid's own figures */
  readonly unseen = new Set<Raider>()
  /** hand or foot of the hero, once their body is known */
  limbs: ((i: number, out: THREE.Vector3) => boolean) | null = null
  private readonly inside: Inside
  private readonly pool = new Map<number, Fighter>()
  private readonly self: Fighter
  private pending: Signal[] = []
  private felled: number
  private gateHp: number
  private clock = -1
  private still = 0

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { o } = this.inside
    let top: THREE.Object3D = defense.group
    while (top.parent) top = top.parent
    this.scene = top as THREE.Scene
    this.hud = o?.hud ?? null
    this.faction = o?.faction ?? 'stone'
    this.layout = o?.layout ?? null
    this.seed = o?.seed ?? 1
    this.self = { id: HERO_ID, faction: this.faction, x: 0, y: 0, z: 0, yaw: 0, r: 0.45, alive: true }
    this.felled = defense.raid.felled
    this.gateHp = this.gate.hp
    this.wrap()
    this.read(0)
  }

  /** The raid if there is one that stands in a scene. */
  static find(defense: CityDefense | null): DefenseArena | null {
    return defense?.group?.parent ? new DefenseArena(defense) : null
  }

  private wrap(): void {
    const { inside } = this
    const struck = inside.manStruck
    if (struck) inside.manStruck = (id, damage) => {
      if (id !== HERO_ID) return struck.call(this.defense, id, damage)
      // (a blade's `since` is 0 in the moment it strikes)
      const by = this.defense.raid.raiders.find((r) => r.kind === 'blade' && r.since === 0 && this.self && Math.hypot(r.x - this.self.x, r.z - this.self.z) < 2.6)
      this.strikeHero({ damage, fromX: by?.x ?? this.self.x, fromZ: by?.z ?? this.self.z + 1, attacker: by?.id }, (left) => struck.call(this.defense, id, left))
    }
    const looks = inside.looks
    const draw = looks?.update
    if (looks && draw) looks.update = (raid, ...rest) => {
      const raiders = this.unseen.size ? raid.raiders.filter((r) => !this.unseen.has(r)) : raid.raiders
      draw.call(looks, { raiders, pots: raid.pots }, ...rest)
    }
  }

  /** A blow on the hero, less what their guard takes of it. */
  strikeHero(a: HeroAttack, deal: (damage: number) => void = (d) => this.inside.manStruck?.(HERO_ID, d)): void {
    let { damage } = a
    for (const shield of this.shields) damage = shield({ ...a, damage })
    if (damage > 0) this.pending.push({ type: 'struck', who: HERO_ID, mine: false })
    if (damage > 0) deal(damage)
  }

  /** A blow on the gate that is no raider's: through timber and grille like a ram's. */
  strikeGate(damage: number, by: Raider): void {
    this.inside.gateStruck?.call(this.defense, damage, true, by)
  }

  get gate(): { hp: number; maxHp: number } {
    return this.defense.city.walls.parts.find((p) => p.id === GATE) ?? { hp: 0, maxHp: 1 }
  }

  /** Raiders of the wave still on their way, as the raid keeps them: may be written. Null: it no longer keeps them so. */
  get owed(): RaiderKind[] | null {
    const list = (this.defense.raid as unknown as { owed?: RaiderKind[] }).owed
    return Array.isArray(list) ? list : null
  }

  valid(): boolean {
    let top: THREE.Object3D = this.defense.group
    while (top.parent) top = top.parent
    return top === this.scene
  }

  held(): boolean {
    return this.still > HALT
  }

  tier(): Tier {
    return this.inside.o?.quality ?? 'medium'
  }

  read(dt: number): void {
    ;[this.signals, this.pending] = [this.pending, []]
    const { inside, defense } = this
    const { raid } = defense
    this.still = inside.time === undefined || inside.time !== this.clock ? 0 : this.still + dt
    this.clock = inside.time ?? -1

    const h = inside.hero
    this.walker = h && h.mv && h.yaw !== undefined ? (h as Walker) : null
    this.me = null
    if (h && !raid.over) {
      this.me = Object.assign(this.self, { x: h.x ?? 0, y: h.y ?? 0, z: h.z ?? 0, yaw: h.yaw ?? 0 })
    }
    this.foes.length = 0
    for (const r of raid.raiders) {
      if (r.hp <= 0) {
        this.pool.delete(r.id)
        continue
      }
      let f = this.pool.get(r.id)
      if (!f) this.pool.set(r.id, (f = { id: r.id, faction: this.faction, x: 0, y: 0, z: 0, yaw: 0, r: r.r, alive: true }))
      f.x = r.x
      f.y = r.y
      f.z = r.z
      f.yaw = r.yaw
      this.foes.push(f)
    }
    if (raid.felled > this.felled) this.signals.push({ type: 'felled', count: raid.felled - this.felled })
    this.felled = raid.felled
    // (blades wear it down in small bites: only what comes in lumps is felt)
    const { hp, maxHp } = this.gate
    if (this.gateHp - hp > maxHp * 0.006) this.signals.push({ type: 'gate', x: 0, y: 2.4, z: this.gateFace })
    this.gateHp = hp
  }

  /** The outer face of the gate (z). */
  get gateFace(): number {
    return this.defense.walls.space.plan.gate.maxZ
  }

  /** What the hero stands on at (x, z), coming from height `y`. */
  floor(x: number, z: number, y = 0): number {
    return this.defense.walls.space.floorAt(x, z, y)
  }

  ground(): number {
    return 0
  }

  hurt(id: number, b: Blow): void {
    const x = b.pushX ?? 0
    const z = b.pushZ ?? 0
    const knock = Math.hypot(x, z)
    this.defense.raid.hurt(id, { damage: b.damage * OWN_BLOW, knock, launch: b.lift, stagger: b.stun, dirX: knock ? x / knock : 0, dirZ: knock ? z / knock : 0 })
  }

  draw(id: number, vx: number, vz: number): void {
    const r = this.defense.raid.raiders.find((o) => o.id === id)
    if (!r || r.kind === 'ram') return
    r.vx = vx
    r.vz = vz
  }

  limb(id: number, i: number, out: THREE.Vector3): boolean {
    return id === HERO_ID && !!this.limbs?.(i, out)
  }

  sound(cue: Cue, size: number, at: { x: number; z: number }): void {
    this.inside.o?.onSound?.({ by: 'element', cue, size }, at)
  }

  dispose(): void {
    // (own properties laid over the class's methods: away with them)
    delete this.inside.manStruck
    if (this.inside.looks) delete (this.inside.looks as Partial<NonNullable<Inside['looks']>>).update
    this.shields.length = 0
    this.unseen.clear()
    this.pool.clear()
    this.limbs = null
  }
}
