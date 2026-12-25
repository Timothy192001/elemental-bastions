// The whole of it behind one object: walls to run on, throws from them, cannons, the garrison and its orders.
import * as THREE from 'three'
import { HoldCharge, chargeNow, showCharge, tellThrown } from '../../../game/hold-charge.ts'
import type { FactionId } from '../../core/index.ts'
import type { BaseLayout } from '../../layout/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { AimVisuals } from './aimVisuals.ts'
import type { Vec3 } from './ballistics.ts'
import { CannonVisuals } from './cannonVisuals.ts'
import { type Aim, type AimRay, WALL_ABILITIES, WallCaster, aimFrom, chargedThrow } from './elevatedAiming.ts'
import { Garrison } from './garrison.ts'
import { GarrisonVisuals } from './garrisonVisuals.ts'
import { RampartVisuals } from './rampartVisuals.ts'
import { RampartSpace, planRamparts } from './rampartWalkway.ts'
import { ShotVisuals } from './shotVisuals.ts'
import { type ShotLook, SiegeShots, type WallBlow, type WallFoe } from './siegeShots.ts'
import { type ArmySide, type OrderCall, type OrderPlan, type RosterEntry, type SoldierOrder, orderCall, planOrder } from './soldierOrders.ts'
import { SoldierOrdersHud } from './soldierOrdersHud.ts'
import { CANNON, CANNON_NAMES, CANNON_SHELLS, type CannonShot, type WallCannon, WallCannons, gunnerSpot, muzzleOf } from './wallCannons.ts'
import { inGateSweep, layoutColliders } from './wallDefenseRules.ts'

export type WallSound = 'cannon' | 'impact' | 'throw' | 'gate' | 'take-cannon'

export interface WallDefenseHost {
  /** the enemies alive now */
  foes: () => readonly WallFoe[]
  /** one of them is struck */
  hit: (blow: WallBlow) => void
  /** an order was given: every post, for an army of the game's own, and the words, for a voice (`call.shout` is a `VoiceLine`) */
  onOrder?: (plan: OrderPlan, call: OrderCall) => void
  /** for the game's audio and camera shake; `size` 0..1 */
  onSound?: (sound: WallSound, at: Vec3, size: number) => void
  /** a thumb dragging on a throw's button turns the camera (px) */
  onLook?: (dx: number, dy: number) => void
}

export interface WallDefenseOptions {
  faction: FactionId
  layout: BaseLayout
  host: WallDefenseHost
  /** where the HUD goes: a positioned element over the picture (left out: no HUD) */
  hud?: HTMLElement
  side?: ArmySide
  seed?: number
  quality?: 'low' | 'medium' | 'high'
  ground?: (x: number, z: number) => number
  /** solids the layout does not know */
  colliders?: readonly BaseCollider[]
  /** soldiers of its own (20; 0: the game's army reads `posts` and gives its places through `roster`) */
  garrison?: number
  roster?: () => readonly RosterEntry[]
  /** false while another screen is open */
  active?: () => boolean
}

export interface WallFrame {
  /** the player's feet and facing; null while they are down */
  player: (Vec3 & { yaw: number }) | null
  camera: AimRay
  /** px of look since the last frame, and the stick (right, ahead): they swing a cannon while one is served */
  lookX?: number
  lookY?: number
  stickX?: number
  stickY?: number
}

const LOOKS: Readonly<Record<string, ShotLook>> = {
  'cinder-lob': 'ember', 'furnace-breath': 'flame', 'frost-lance': 'ice', 'breaker-wave': 'wave',
  'rampart-boulder': 'rock', quakefall: 'rock', 'keen-crescent': 'crescent', downdraft: 'gust',
}
const SIZES: Readonly<Record<string, number>> = { 'furnace-breath': 0.35, quakefall: 0.95, 'rampart-boulder': 0.55, 'frost-lance': 0.42, 'keen-crescent': 0.5 }

const GATE = { time: 1.4, wait: 14, sally: 4.5, safe: 8 } as const

export class WallDefense {
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly side: ArmySide
  readonly space: RampartSpace
  readonly shots: SiegeShots
  readonly cannons: WallCannons
  readonly caster: WallCaster
  readonly garrison: Garrison
  readonly hud: SoldierOrdersHud | null
  /** the last order given, and what it asked of whom */
  order: SoldierOrder | null = null
  posts: OrderPlan | null = null
  /** the gate is braced or its portcullis is down: it stays shut whatever is asked of it */
  barred = false
  /** the reticle now, while a throw is held or thrown */
  aim: Aim | null = null
  private readonly o: WallDefenseOptions
  private readonly walls: RampartVisuals
  private readonly guns: CannonVisuals
  private readonly fx: ShotVisuals
  private readonly men: GarrisonVisuals | null
  private readonly marks: AimVisuals
  private player: WallFrame['player'] = null
  private held: 0 | 1 | null = null
  /** the held throw charges once it is no longer a tap */
  private readonly charge = new HoldCharge<'0' | '1'>()
  private time = 0
  private gateWait = 0
  private near: WallCannon | null = null
  private readonly fired: CannonShot[] = []

  constructor(o: WallDefenseOptions) {
    this.o = o
    this.faction = o.faction
    this.side = o.side ?? 'defend'
    const q = o.quality ?? 'high'
    const plan = planRamparts(o.layout)
    this.space = new RampartSpace(plan, { ground: o.ground, colliders: [...layoutColliders(o.layout), ...(o.colliders ?? [])] })
    const { ground } = this.space
    this.shots = new SiegeShots(o.host, ground, (x, y, z) => this.space.solidAt(x, y, z))
    this.cannons = new WallCannons(o.faction, plan.bastions, this.shots, ground)
    this.caster = new WallCaster(o.faction)
    const count = o.garrison ?? 20
    this.garrison = new Garrison({ faction: o.faction, space: this.space, shots: this.shots, cannons: this.cannons, hit: o.host.hit, count })
    this.walls = new RampartVisuals(plan, o.faction, { seed: o.seed, fine: q !== 'low' })
    this.guns = new CannonVisuals(o.faction, this.cannons.list.length)
    this.fx = new ShotVisuals(o.faction, ground, q)
    this.men = count ? new GarrisonVisuals(o.faction, count) : null
    this.marks = new AimVisuals(o.faction, ground)
    this.group.name = 'wall-defense'
    this.group.add(this.walls.group, this.guns.group, this.fx.group, this.marks.group)
    if (this.men) this.group.add(this.men.group)
    this.hud = o.hud
      ? new SoldierOrdersHud(o.hud, {
          faction: o.faction, side: this.side,
          order: (order) => this.give(order),
          cannon: () => this.useCannon(),
          fire: () => this.fire(),
          aim: (slot) => this.holdThrow(slot),
          release: (slot) => (slot === null ? this.dropThrow() : this.letFly(slot)),
          look: (dx, dy) => o.host.onLook?.(dx, dy),
          active: () => o.active?.() ?? true,
        })
      : null
  }

  // ---- orders ----

  give(order: SoldierOrder): OrderPlan {
    const men = this.o.roster?.() ?? this.garrison.living
    const plan = planOrder(order, men, this.space.plan, this.cannons.list, this.o.host.foes(), this.side)
    this.order = order
    this.posts = plan
    this.gateWait = 0
    this.cannons.breachersFirst = plan.breachersFirst
    if (this.side === 'defend') this.space.gateWay = plan.gate === 'open' || this.outside().length > 0
    if (this.garrison.soldiers.length) this.garrison.carryOut(plan)
    const call = orderCall(this.faction, order, this.side)
    this.hud?.announce(call)
    this.o.host.onOrder?.(plan, call)
    return plan
  }

  /** The game's own soldier has reached a cannon post: they load and fire it from now on. */
  manCannon(cannonId: string, soldier: number): boolean {
    const c = this.cannons.list.find((g) => g.id === cannonId)
    if (!c || c.gunner === 'player') return false
    this.cannons.take(c, soldier)
    return true
  }

  // ---- the player at a cannon ----

  /** The cannon the player serves. While there is one, `gunnerSpot` is where they stand and `cannonCamera` what they see. */
  get manning(): WallCannon | null {
    return this.cannons.mine
  }

  get gunnerSpot(): (Vec3 & { yaw: number }) | null {
    const c = this.manning
    return c && gunnerSpot(c)
  }

  /** Takes the cannon in reach, or hops off the one being served. */
  useCannon(): boolean {
    if (this.manning) {
      this.cannons.leave('player')
      return true
    }
    if (!this.near) return false
    const c = this.near
    if (typeof c.gunner === 'number') {
      // its soldier steps back to the wall
      const s = this.garrison.soldiers.find((m) => m.id === c.gunner)
      if (s?.post) {
        const e = this.space.plan.embrasures.filter((m) => Math.hypot(m.x - c.x, m.z - c.z) > 4).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0]
        s.post = { soldier: s.id, x: e.x, z: e.z, up: true, yaw: e.yaw, stance: 'shoot' }
        s.path = null
        s.arrived = false
      }
    }
    this.dropThrow()
    this.cannons.take(c, 'player')
    this.o.host.onSound?.('take-cannon', c, 0.3)
    return true
  }

  fire(): boolean {
    const c = this.manning
    return !!c && this.cannons.fire(c)
  }

  /** Over the gunner's shoulder, along the barrel. */
  cannonCamera(): { x: number; y: number; z: number; aimX: number; aimY: number; aimZ: number } | null {
    const c = this.manning
    if (!c) return null
    const a = c.out + c.yaw
    const s = Math.sin(a)
    const k = Math.cos(a)
    const down = Math.tan(c.pitch * 0.55)
    return { x: c.x - s * 3.7 - k * 0.95, y: c.y + 1.55, z: c.z - k * 3.7 + s * 0.95, aimX: c.x + s * 14, aimY: c.y - 1.5 + down * 14, aimZ: c.z + k * 14 }
  }

  // ---- the player's throws ----

  /** Shows the reticle of a throw; it goes when `letFly` is called. */
  holdThrow(slot: 0 | 1): void {
    if (!this.player || this.manning) return
    this.held = slot
    this.charge.down(slot ? '1' : '0')
  }

  /** The thrower has planted their feet and a throw charges. */
  get charging(): boolean {
    return this.charge.charging
  }

  dropThrow(): void {
    this.held = null
    this.charge.cancel()
    showCharge(chargeNow.wall, false)
  }

  /** Throws where the camera looks. False: still cooling down, or busy. */
  letFly(slot: 0 | 1): boolean {
    const level = this.held === slot ? this.charge.level : 0
    this.dropThrow()
    if (!this.player || this.manning || !this.caster.start(slot, level)) return false
    tellThrown(chargeNow.wall, this.faction, level)
    return true
  }

  /** The way the thrower should face now (a yaw), or null. */
  get facing(): number | null {
    return this.aim && this.player ? Math.atan2(this.aim.point.x - this.player.x, this.aim.point.z - this.player.z) : null
  }

  // ---- the frame ----

  /** how many of our own (the player too) are out in the field */
  get abroad(): number {
    return this.outside().length
  }

  private outside(): readonly Vec3[] {
    const z = this.space.plan.gate.minZ - 0.6
    const { outer } = this.space.plan.layout.walls
    const out = (p: Vec3): boolean => !this.space.isUp(p.y) && (p.z > z || p.x < outer.minX || p.x > outer.maxX || p.z < outer.minZ)
    const list: Vec3[] = this.garrison.living.filter(out)
    if (this.player && out(this.player)) list.push(this.player)
    return list
  }

  private stepGate(dt: number, foes: readonly WallFoe[]): void {
    // an attacker's gate is the enemy's: it stays as the siege leaves it (`space.gateOpen`)
    if (this.side === 'attack') return
    const mid = this.space.plan.gate
    const gz = (mid.minZ + mid.maxZ) / 2
    let open = this.posts?.gate === 'open'
    if (!open && this.outside().length && this.posts) {
      // our own are still out there: it waits for them, but not for ever
      this.gateWait += dt
      open = this.gateWait < GATE.wait
    }
    const p = this.player
    // the player is let through a shut gate while no enemy could follow
    if (!open && p && !this.space.isUp(p.y) && Math.hypot(p.x, p.z - gz) < GATE.sally + mid.maxX && Math.abs(p.z - gz) < GATE.sally)
      open = !foes.some((f) => Math.hypot(f.x, f.z - gz) < GATE.safe + mid.maxX)
    if (this.barred) open = false
    this.space.gateWay = open
    const was = this.space.gateOpen
    // (never on somebody standing in it)
    const inWay = [...this.garrison.living, ...(p ? [p] : [])].some((s) => !this.space.isUp(s.y) && inGateSweep(mid, s))
    if (open) this.space.gateOpen = Math.min(1, was + dt / GATE.time)
    else if (!inWay) this.space.gateOpen = Math.max(0, was - dt / GATE.time)
    if ((was === 0) !== (this.space.gateOpen === 0) || (was === 1) !== (this.space.gateOpen === 1)) this.o.host.onSound?.('gate', { x: 0, y: 2, z: gz }, 0.6)
  }

  /** Once a frame, after the player and the camera moved. */
  update(dt: number, f: WallFrame): void {
    const step = Math.min(0.1, Math.max(0, dt))
    const { host } = this.o
    const foes = host.foes()
    this.time += step
    this.player = f.player
    this.stepGate(step, foes)

    const mine = this.manning
    if (mine && !f.player) this.cannons.leave('player')
    else if (mine) this.cannons.swing(mine, (f.lookX ?? 0) + (f.stickX ?? 0) * step * 420, (f.lookY ?? 0) - (f.stickY ?? 0) * step * 260)
    this.near = f.player && !this.manning ? this.cannons.near(f.player.x, f.player.y, f.player.z) : null

    // two steps of the rules in a slow frame: nobody runs further than their own length at once
    const n = Math.max(1, Math.ceil(step / (1 / 30) - 1e-6))
    this.fired.length = 0
    const impacts = []
    for (let i = 0; i < n && step > 0; i++) {
      const h = step / n
      this.garrison.step(h, foes)
      this.cannons.step(h, foes)
      this.fired.push(...this.cannons.fired)
      this.shots.step(h)
      impacts.push(...this.shots.impacts)
    }
    this.shots.impacts.splice(0, Infinity, ...impacts)
    for (const s of this.fired) host.onSound?.('cannon', s.from, 1)
    for (const i of impacts) if (i.spec.look !== 'arrow') host.onSound?.('impact', i, Math.min(1, i.spec.radius / 7))

    this.stepThrow(step, f, foes)
    this.walls.update(this.time, this.space.gateOpen)
    this.guns.update(this.cannons.list, this.time)
    this.men?.update(this.garrison.soldiers, step, this.time)
    this.fx.update(step, this.shots, this.fired)
    this.showHud()
  }

  private stepThrow(dt: number, f: WallFrame, foes: readonly WallFoe[]): void {
    if (!f.player || this.manning) {
      this.caster.cancel()
      if (this.held !== null) this.dropThrow()
    }
    if (this.held !== null) {
      // (while the last throw is on its way or this one cools down it is only aimed)
      this.charge.step(dt, this.caster.casting || this.caster.ready[this.held] > 0 ? 'wait' : 'yes')
      showCharge(chargeNow.wall, this.charge.charging, this.faction, this.charge.level, this.facing ?? f.player?.yaw ?? 0)
    }
    const go = this.caster.step(dt)
    const casting = go?.ability ?? this.caster.casting
    const ability = casting ?? (this.held !== null ? chargedThrow(WALL_ABILITIES[this.faction][this.held], this.charge.level) : null)
    this.aim = ability && f.player ? aimFrom(this.space, ability, f.player, f.camera, foes) : null
    const a = this.aim
    if (go && a) {
      if (go.ability.big) chargeNow.wall.blows++
      for (let i = 0; i < go.throws; i++) {
        // a stream spreads a little, or all of it would be one spot
        const k = go.ability.kind === 'stream' ? 1.6 : 0
        const v = { x: a.v.x + (Math.random() - 0.5) * k, y: a.v.y + (Math.random() - 0.5) * k, z: a.v.z + (Math.random() - 0.5) * k }
        this.shots.fire({ ...go.ability, source: 'player', look: LOOKS[go.ability.id], size: (SIZES[go.ability.id] ?? 0.4) * (go.ability.big ?? 1) }, a.from, v)
      }
      this.o.host.onSound?.('throw', a.from, go.ability.big ? 0.5 + 0.2 * go.ability.big : 0.5)
    }
    const c = this.manning
    if (c) {
      const m = muzzleOf(c)
      const mark = this.cannons.mark(c)
      this.marks.show({ ...m, gravity: CANNON.gravity, time: mark.time, point: mark, radius: CANNON_SHELLS[this.faction].radius, ready: c.load <= 0, locked: foes.some((e) => Math.hypot(e.x - mark.x, e.z - mark.z) < 2) }, f.camera.from, this.time)
    } else if (a) this.marks.show({ from: a.from, v: a.v, gravity: a.ability.gravity, time: a.time, point: a.point, radius: a.ability.radius, ready: !a.far && a.clear, locked: a.foe !== null }, f.camera.from, this.time)
    else this.marks.hide()
  }

  private showHud(): void {
    if (!this.hud) return
    const c = this.manning ?? this.near
    const names = CANNON_NAMES[this.faction]
    const up = !!this.player && !this.manning && this.space.isUp(this.player.y)
    this.hud.update({
      order: this.order,
      cannon: c ? { state: this.manning ? 'mine' : 'near', name: names.gun, shell: names.shell, load: c.load / c.loadTime } : null,
      throws: up ? WALL_ABILITIES[this.faction].map((a, i) => ({ name: a.name, wait: this.caster.ready[i as 0 | 1] / a.cooldown, held: this.held === i || this.caster.slot === i })) : null,
    })
  }

  /** A fresh fight: nothing in the air, nobody at the cannons. */
  reset(): void {
    this.shots.clear()
    this.fx.puffs.clear()
    this.caster.cancel()
    this.dropThrow()
    for (const c of this.cannons.list) {
      c.gunner = null
      c.load = 0
    }
  }

  dispose(): void {
    this.dropThrow()
    this.hud?.dispose()
    for (const v of [this.walls, this.guns, this.fx, this.marks, this.men]) v?.dispose()
    this.group.removeFromParent()
  }
}
