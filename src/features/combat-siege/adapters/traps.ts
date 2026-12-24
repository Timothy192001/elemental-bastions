// Buildable Defense Traps on the gate road. Nothing is won or lost in the walkable city's raid, so they cost nothing: two
// stand from the start, and one more may be laid before each wave, on spots that leave the middle of the road open.
import { DEFENSE_TRAPS, TrapSystem, TrapVisuals, TrapYard, trapSite, type DefenseTrapKind, type PlacedTrap, type TrapBody } from '../../../bases/city-expansion/base-defense-traps/index.ts'
import type { RaidPhase } from '../../../bases/integration/city-defense/raid.ts'
import type { BaseLayout } from '../../../bases/layout/index.ts'
import type { DefenseArena } from '../arena-defense.ts'
import type { Adapter, Stage } from '../types.ts'

/** What `trapLimit` allows a base half grown: four. */
export const TRAP_LEVEL = 5
export const TRAPS_AT_START = 2
/** In the order they are laid; z runs out from the gate, whose turrets the blades stop at (45). */
export const TRAP_SPOTS: readonly { kind: DefenseTrapKind; x: number; z: number; yaw: number }[] = [
  { kind: 'frost-slick', x: 0, z: 62, yaw: 0 },
  { kind: 'spike-barricade', x: -5.5, z: 55, yaw: 0 },
  { kind: 'ember-pit', x: 2.5, z: 68, yaw: 0 },
  { kind: 'gust-vent', x: 5.5, z: 55, yaw: 0 },
]
/** The raid's men slide further from a shove than a siege's soldiers do (the rampart drop uses the same share). */
const SHOVE = 0.5

export class TrapsAdapter implements Adapter {
  readonly id = 'defense-traps'
  readonly yard: TrapYard
  readonly system: TrapSystem
  readonly looks: TrapVisuals
  private readonly stage: Stage
  private readonly arena: DefenseArena
  private phase: RaidPhase | null = null
  private next = 0

  constructor(stage: Stage, arena: DefenseArena, layout: BaseLayout) {
    this.stage = stage
    this.arena = arena
    this.yard = new TrapYard(trapSite(layout), TRAP_LEVEL)
    this.system = new TrapSystem([], () => true)
    this.looks = new TrapVisuals(stage.root, { ground: () => 0, shadows: stage.tier === 'high' })
    for (let i = 0; i < TRAPS_AT_START; i++) this.lay()
  }

  /** Lays the next one; null when there are no more places. */
  lay(): PlacedTrap | null {
    while (this.next < TRAP_SPOTS.length) {
      const s = TRAP_SPOTS[this.next++]
      const done = this.yard.place(s.kind, s.x, s.z, s.yaw)
      if (!done.ok) continue
      this.system.add(done.trap)
      return done.trap
    }
    return null
  }

  update(dt: number): void {
    const { raid } = this.arena.defense
    if (raid.phase !== this.phase) {
      this.phase = raid.phase
      if (raid.phase === 'wave') this.system.beginWave()
      else this.system.endWave()
    }
    const quiet = raid.phase === 'muster' || raid.phase === 'rest'
    this.stage.offer('trap', quiet && this.next < TRAP_SPOTS.length)
    if (quiet && this.stage.pressed('trap')) {
      const t = this.lay()
      if (t) {
        this.stage.say(`${DEFENSE_TRAPS[t.kind].name} laid on the gate road.`)
        this.arena.sound(DEFENSE_TRAPS[t.kind].sounds.trigger, 0.8, t)
      }
    }
    // (a champion steps over what is laid for men, and a ram's wheels do not leave the ground)
    const bodies: TrapBody[] = []
    for (const r of raid.raiders) if (r.hp > 0 && !this.arena.unseen.has(r)) bodies.push({ id: r.id, x: r.x, z: r.z, radius: r.r, hp: r.hp, lift: r.y })
    const events = this.system.update(dt, bodies)
    for (const e of events) {
      if (e.type === 'fired') this.arena.sound(DEFENSE_TRAPS[e.trap.kind].sounds.fire, 1, e.trap)
      if (e.type !== 'hit') continue
      const b = bodies.find((o) => o.id === e.body)
      if (!b) continue
      const dx = b.x - e.fromX
      const dz = b.z - e.fromZ
      const d = Math.hypot(dx, dz) || 1
      raid.hurt(e.body, { damage: e.damage, knock: e.knock * SHOVE, launch: e.launch, dirX: dx / d, dirZ: dz / d })
    }
    if (this.system.live) for (const b of bodies) {
      const speed = this.system.speedOf(b.id)
      if (speed < 1) raid.hurt(b.id, { damage: 0, slow: 0.15, drag: 1 - speed })
    }
    this.looks.update(this.system.traps, events, dt)
  }

  dispose(): void {
    this.system.endWave()
    this.looks.dispose()
  }
}
