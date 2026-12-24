// "Defend": the outpost's walls held against a raid. The only file that knows all of the parts: the ramparts, cannons and
// garrison (`wall-defense`), the portcullis, barricade and rampart drop (`wall-gate-reinforcements`), walls that are
// damaged and mended and fires that spread (`wall-damage-repair`), and the raid's own rules (`raid.ts`).
import * as THREE from 'three'
import type { Plumes } from '../../../game/plume-visuals.ts'
import type { SiegeCue } from '../../../game/siege-sfx.ts'
import type { Cue } from '../../../game/element-sfx.ts'
import type { VoiceLine } from '../../../game/voice-lines.ts'
import { WIND } from '../../../game/wind.ts'
import { CityDamage, CityDamageVisuals, fireBuildings, type CityDamageEvent, type FireBuilding } from '../../city-expansion/wall-damage-repair/index.ts'
import { WallDefense, type SoldierOrder, type WallBlow, type WallFrame } from '../../city-expansion/wall-defense/index.ts'
import { GateReinforcements, gateSound, type DropBody, type DropHit } from '../../city-expansion/wall-gate-reinforcements/index.ts'
import type { CityThemeKit } from '../../city-details/theme-kits/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { BaseLayout, Solid } from '../../layout/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { RAID, Raid, type FirePot, type PotTarget, type Raider, type RaidPhase } from './raid.ts'
import { RaidLooks } from './raid-looks.ts'
import { RampartGate } from './rampart-gate.ts'

/** Who comes to whose gate. */
export const RAIDERS: Readonly<Record<FactionId, FactionId>> = { stone: 'flame', flame: 'tide', tide: 'gale', gale: 'stone' }

export type DefenseSound = { by: 'siege'; cue: SiegeCue; size: number } | { by: 'element'; cue: Cue; size: number }

export interface CityDefenseOptions {
  faction: FactionId
  layout: BaseLayout
  seed: number
  quality: 'low' | 'medium' | 'high'
  shadows: boolean
  /** what stands in the yard now */
  colliders: readonly BaseCollider[]
  /** wall materials by name, and the city's kit */
  materials: ReadonlyMap<string, THREE.Material>
  kit: CityThemeKit
  cards: Plumes
  hud?: HTMLElement
  active?: () => boolean
  onSound?: (s: DefenseSound, at: { x: number; z: number }) => void
  onShout?: (line: VoiceLine) => void
  onPhase?: (phase: RaidPhase, wave: number) => void
  onLook?: (dx: number, dy: number) => void
  /** the player was struck down out in the field */
  onDown?: () => void
}

export interface DefenseReport {
  phase: RaidPhase
  wave: number
  waves: number
  /** seconds to the next wave */
  left: number
  raiders: number
  /** 0-1 */
  gate: number
  walls: number
  fires: number
  crews: number
  men: number
  player: number
  portcullis: 'raised' | 'lowering' | 'lowered' | 'raising'
  braces: number
  /** 0-1 of the way to the next drop */
  drop: number
  dropName: string
}

const GATE_ID = 'war-gate'
/** The masonry over the ramparts cannot show a gap: a wall part never falls below this share of its health. */
const STANDS = 0.12
const HERO = { id: 0, hp: 100, mends: 4 } as const

/** The yard's solids as the repair crews walk round them. */
function solidsOf(list: readonly BaseCollider[]): Solid[] {
  return list.map((c, i) => ({
    id: `yard-${i}`, zone: 'spawn-plaza' as const, height: c.height ?? 3,
    area: c.kind === 'box' ? [{ x: c.minX, z: c.minZ }, { x: c.maxX, z: c.minZ }, { x: c.maxX, z: c.maxZ }, { x: c.minX, z: c.maxZ }] : c.points.map(([x, z]) => ({ x, z })),
  }))
}

/** What of the outpost can burn: its guild hall and dummies as the layout has them, and the quartermaster's two tents. */
export function yardTimber(layout: BaseLayout): FireBuilding[] {
  const all = fireBuildings(layout)
  const stall = all.find((b) => b.id === 'stall-1')
  const tent = (n: number, z: number): FireBuilding => ({ id: `tent-${n}`, x: Math.sign(stall?.x ?? 1) * 29, z, halfX: 2.95, halfZ: 2.45, height: 2.4, burns: 1 })
  return [...all.filter((b) => !b.id.startsWith('stall')), tent(1, 3), tent(2, 13)]
}

export class CityDefense {
  readonly group = new THREE.Group()
  readonly walls: WallDefense
  readonly gate: GateReinforcements<number>
  readonly city: CityDamage
  readonly raid: Raid
  /** the player's own health, out in the field */
  health: number = HERO.hp
  private readonly o: CityDefenseOptions
  private readonly frame: RampartGate
  private readonly damage: CityDamageVisuals
  private readonly looks: RaidLooks
  private readonly bodies: DropBody<number>[] = []
  private readonly targets: PotTarget[]
  private hero: { x: number; y: number; z: number } | null = null
  private time = 0

  constructor(o: CityDefenseOptions) {
    this.o = o
    const { faction, layout, quality } = o
    const sound = (s: DefenseSound, at: { x: number; z: number }): void => o.onSound?.(s, at)
    this.walls = new WallDefense({
      faction, quality, seed: o.seed, hud: o.hud, active: o.active, side: 'defend',
      // (the yard as it really stands comes as colliders)
      layout: { ...layout, solids: [] }, colliders: o.colliders,
      host: {
        foes: () => this.raid.living,
        hit: (b) => this.struck(b),
        onLook: o.onLook,
        onOrder: (plan, call) => {
          if (plan.gate === 'open') this.unbar()
          o.onShout?.(call.shout)
        },
        onSound: (what, at, size) => {
          if (what === 'cannon') sound({ by: 'element', cue: 'boom', size: 1 + size * 0.5 }, at)
          else if (what === 'impact') sound({ by: 'element', cue: 'thump', size: 0.6 + size }, at)
          else if (what === 'throw') sound({ by: 'element', cue: 'blade', size: 0.8 }, at)
          else sound({ by: 'siege', cue: 'creak', size: 0.6 }, at)
        },
      },
    })
    const { plan } = this.walls.space
    this.frame = new RampartGate(faction, plan, o.materials, o.shadows)
    this.gate = new GateReinforcements<number>(this.frame, {
      shadows: o.shadows,
      onDamage: (h) => this.dropped(h),
      onEvent: (e) => {
        const s = gateSound(e)
        if (s) sound(s, this.gate.frame)
      },
    })
    this.frame.settle()
    const stairs = plan.stairs.map((s): BaseCollider => ({ kind: 'box', minX: Math.min(s.ramp.minX, s.landing.minX), maxX: Math.max(s.ramp.maxX, s.landing.maxX), minZ: s.ramp.minZ, maxZ: s.ramp.maxZ, height: plan.height }))
    const buildings = yardTimber(layout)
    this.city = new CityDamage({
      faction, layout: { ...layout, solids: solidsOf([...o.colliders, ...stairs]) }, buildings, wallHp: RAID.wallHp,
      wind: { x: WIND.dirX, z: WIND.dirZ }, crews: { pace: 1.6 },
    })
    this.damage = new CityDamageVisuals(this.city, { tier: quality, kit: o.kit, walls: false, plumes: o.cards })
    this.targets = [
      ...this.city.walls.parts.filter((p) => p.id.startsWith('front-')).map((p) => ({ id: p.id, x: (p.box.minX + p.box.maxX) / 2, y: 4.5, z: p.box.maxZ })),
      ...buildings.map((b) => ({ id: b.id, x: b.x, y: b.height * 0.7, z: b.z })),
    ]
    this.looks = new RaidLooks(RAIDERS[faction], o.shadows)
    this.raid = new Raid({
      onGate: (damage, by, at) => this.gateStruck(damage, by === 'ram', at),
      onPot: (p) => this.potLands(p),
      targets: () => this.targets,
      field: () => this.field(),
      onMan: (id, damage) => this.manStruck(id, damage),
      onPhase: (phase, wave) => this.turn(phase, wave),
    }, o.seed)
    this.group.name = 'city-defense'
    this.group.add(this.walls.group, this.frame.group, this.damage.group, this.looks.group)
    this.walls.give('hold-ramparts')
    this.update(1e-3, { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })
  }

  // ---- what the player can order at the gate ----

  /** Portcullis down, or up again. False while our own would be shut out by it. */
  portcullis(): boolean {
    const p = this.gate.portcullis
    if (p.state === 'lowered' || p.state === 'lowering') return p.raise()
    if (this.walls.abroad) return false
    return p.lower()
  }

  /** Timber behind the doors, or away with it. False while they stand open. */
  brace(): boolean {
    const on = this.gate.doorsFree
    if (on && this.walls.abroad) return false
    return this.gate.brace(on)
  }

  drop(): boolean {
    return this.gate.drop.trigger()
  }

  order(o: SoldierOrder): void {
    this.walls.give(o)
  }

  private unbar(): void {
    this.gate.portcullis.raise()
    this.gate.brace(false)
  }

  // ---- blows ----

  private struck(b: WallBlow): void {
    const cold = b.freeze ?? 0
    this.raid.hurt(b.foe, {
      damage: b.damage, knock: b.knock, launch: b.launch, burn: b.burn, slow: b.slow, drag: 0.55, stagger: Math.max(b.stagger ?? 0, cold), dirX: b.dirX, dirZ: b.dirZ,
    })
  }

  private dropped(h: DropHit<number>): void {
    const r = this.raid.raiders.find((o) => o.id === h.body)
    if (!r) return
    const dx = r.x - h.fromX
    const dz = r.z - h.fromZ
    const d = Math.hypot(dx, dz) || 1
    // (a siege soldier's shove is over a longer slide than a raider's)
    this.raid.hurt(r.id, { damage: h.damage, knock: h.knock * 0.5, launch: h.launch, slow: h.slow?.time, drag: h.slow?.share, dirX: dx / d, dirZ: dz / d })
  }

  private get gatePart() {
    return this.city.walls.parts.find((p) => p.id === GATE_ID)!
  }

  private gateStruck(damage: number, ram: boolean, at: Raider): void {
    const part = this.gatePart
    if (part.hp <= 0) return
    const { dealt } = this.city.hitWall(GATE_ID, damage * this.gate.ward)
    this.gate.braces.struck(dealt / part.maxHp)
    if (ram) this.o.onSound?.({ by: 'siege', cue: 'ramBoom', size: 1 }, at)
    if (part.hp <= 0) this.raid.lose()
  }

  private potLands(p: FirePot): void {
    const { cards } = this.o
    const wall = this.city.walls.parts.find((q) => q.id === p.at)
    cards.fireball(p.toX, p.toY, p.toZ, 0, wall ? 0.5 : 0.7, true)
    this.o.onSound?.({ by: 'element', cue: 'fireHit', size: 0.9 }, { x: p.toX, z: p.toZ })
    if (wall) {
      const room = wall.hp - wall.maxHp * STANDS
      if (room > 0) this.city.hitWall(wall.id, Math.min(RAID.torch.wall, room), 'flame')
    } else this.city.fire.igniteAt(p.toX, p.toZ, 1.5, 0.8)
  }

  private field(): { id: number; x: number; z: number }[] {
    const { space, garrison } = this.walls
    const out = (s: { x: number; y: number; z: number }): boolean => s.z > space.plan.gate.maxZ && !space.isUp(s.y)
    const list: { id: number; x: number; z: number }[] = garrison.living.filter(out)
    if (this.hero && out(this.hero)) list.push({ id: HERO.id, x: this.hero.x, z: this.hero.z })
    return list
  }

  private manStruck(id: number, damage: number): void {
    if (id !== HERO.id) return void this.walls.garrison.hurt(id, damage)
    this.health -= damage
    if (this.health > 0) return
    this.health = HERO.hp
    this.hero = null
    this.o.onDown?.()
  }

  // ---- the clock ----

  private turn(phase: RaidPhase, wave: number): void {
    if (phase === 'wave') this.city.beginWave(wave)
    else this.city.endWave()
    if (phase === 'rest') this.gate.braces.repair()
    if (phase === 'lost') this.unbar()
    this.o.onPhase?.(phase, wave)
  }

  /** Once a frame, after the player and the camera have moved. */
  update(dt: number, f: WallFrame): void {
    const step = Math.min(0.1, Math.max(0, dt))
    this.time += step
    this.hero = f.player
    this.health = Math.min(HERO.hp, this.health + HERO.mends * step)
    if (this.raid.phase !== 'lost') this.raid.update(step)
    const { gate, walls } = this
    walls.barred = !gate.doorsFree || gate.portcullis.state !== 'raised'
    walls.update(step, f)
    this.frame.setDoors(walls.space.gateOpen)
    this.bodies.length = 0
    for (const r of this.raid.raiders) if (r.hp > 0) this.bodies.push({ id: r.id, x: r.x, z: r.z, radius: r.r, hp: r.hp, lift: r.y })
    gate.update(step, this.bodies)
    const events = this.city.update(step)
    this.hear(events)
    // (a burning gate can fall without a blow)
    if (this.gatePart.hp <= 0) this.raid.lose()
    this.damage.update(step, events)
    this.looks.update(this.raid, step, this.time, this.o.cards)
  }

  private hear(events: readonly CityDamageEvent[]): void {
    for (const e of events) {
      if (e.type === 'stroke') this.o.onSound?.({ by: 'element', cue: e.what === 'water' ? 'splash' : 'thump', size: 0.4 }, e)
      else if (e.type === 'stage') {
        const b = this.city.walls.parts.find((p) => p.id === e.id)?.box
        if (b && e.to !== 'sound') this.o.onSound?.({ by: 'siege', cue: e.id === GATE_ID ? 'splinter' : 'grind', size: 0.8 }, { x: (b.minX + b.maxX) / 2, z: b.maxZ })
      }
    }
  }

  report(): DefenseReport {
    const { raid, gate } = this
    const city = this.city.report()
    const part = this.gatePart
    return {
      phase: raid.phase, wave: raid.wave, waves: RAID.waves, left: Math.max(0, raid.left), raiders: raid.remaining,
      gate: Math.max(0, part.hp / part.maxHp), walls: city.walls, fires: city.fires, crews: city.crewsOut,
      men: this.walls.garrison.living.length, player: this.health / HERO.hp,
      portcullis: gate.portcullis.state, braces: gate.braces.standing, drop: gate.drop.readiness, dropName: gate.drop.spec.name,
    }
  }

  dispose(): void {
    this.looks.dispose()
    this.damage.dispose()
    this.gate.dispose()
    this.frame.dispose()
    this.walls.dispose()
    this.o.cards.clear()
    this.group.removeFromParent()
  }
}
