// The shield walls in the raid on the walkable base ("Defend"), pure. The garrison shuts itself in behind the gate, and three
// walls stand side by side before the gate and the ramparts next to it: tall enough for the fire pots, which come in high, at the
// ramparts and at the yard behind them. The ends of the front wall are not covered. The raid has no door for this: its
// `update` is laid over on that one object, and the walls go by its own clock.
import { RAID, type CityDefense, type DefenseSound, type FirePot } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { ShieldWalls, type Shielded } from './rules.ts'

export const FRONT = {
  /** the middles of the three, half the width of each, how far out they stand, and how tall */
  middles: [0, -14.2, 14.2],
  half: 6.9,
  z: 45.9,
  tall: 7.2,
} as const

/** a pot's own pull (raid-looks.ts `potAt`), and the hand it leaves */
const G = 12
const HAND = 1.7
const RISES: Readonly<Record<FactionId, Cue>> = { stone: 'quake', tide: 'wave', flame: 'ignite', gale: 'thump' }

/** How high a pot is at a part of its way (0-1). */
export function potHeight(p: Pick<FirePot, 'toY'>, k: number): number {
  const T = RAID.torch.flight
  const t = k * T
  return HAND + ((p.toY - HAND + (G * T * T) / 2) / T) * t - (G * t * t) / 2
}

/** What is reached of the raid by name; a part that is gone one day is simply not used. */
interface Inside {
  o?: { onSound?: (s: DefenseSound, at: { x: number; z: number }) => void; cards?: { fireball?: (x: number, y: number, z: number, ground: number, size: number, small: boolean) => void } }
  time?: number
}

export class RaidShields implements Shielded {
  readonly walls = new ShieldWalls()
  private readonly defense: CityDefense
  private readonly inside: Inside
  private readonly ground: (x: number, z: number) => number
  private readonly undo: () => void
  private clock: number
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    this.ground = defense.walls.space.ground
    this.clock = this.inside.time ?? 0
    const { update } = defense
    const mine: typeof update = (dt, f) => {
      update.call(defense, dt, f)
      if (this.gone) return
      // (the raid's own clock: held up, it stands still for everybody)
      const now = this.inside.time ?? this.clock + dt
      const step = Math.min(0.1, Math.max(0, now - this.clock))
      this.clock = now
      if (step > 0) this.step(step)
    }
    defense.update = mine
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (defense.update === mine) defense.update = update
    }
  }

  hold(): boolean {
    const { walls: { order, garrison }, raid } = this.defense
    if (raid.over || order !== 'lockdown-gate' || !garrison.soldiers.some((s) => s.hp > 0) || !this.walls.call()) return false
    for (const x of FRONT.middles) this.walls.add(x, this.ground(x, FRONT.z), FRONT.z, 0, FRONT.half, FRONT.tall)
    this.sound(RISES[this.defense.walls.faction], 0.9, 0, FRONT.z)
    return true
  }

  private step(dt: number): void {
    const { raid } = this.defense
    if (raid.over && this.walls.left > 0) this.walls.dropAll()
    if (this.walls.left > 0) this.pots(dt)
    this.walls.step(dt)
  }

  private pots(dt: number): void {
    const { pots } = this.defense.raid
    const T = RAID.torch.flight
    for (let i = pots.length - 1; i >= 0; i--) {
      const p = pots[i]
      // (straight over the ground, so where it passes the walls is known; how high it is there is its own bow)
      const k = (FRONT.z - p.z) / (p.toZ - p.z)
      if (!(k > 0 && k <= 1)) continue
      const y = potHeight(p, k)
      if (!this.walls.stop(p.x, y, p.z, p.toX, y, p.toZ, (p.t - dt) / T, p.t / T)) continue
      pots.splice(i, 1)
      const { at } = this.walls
      this.inside.o?.cards?.fireball?.(at.x, at.y, at.z, this.ground(at.x, at.z), 0.4, true)
      this.sound('fireHit', 0.7, at.x, at.z)
    }
  }

  private sound(cue: Cue, size: number, x: number, z: number): void {
    this.inside.o?.onSound?.({ by: 'element', cue, size }, { x, z })
  }

  info(): Record<string, unknown> {
    const { left, wait, calls, stopped, list } = this.walls
    return { id: 'elemental-shield-walls', left, wait, calls, stopped, walls: list.filter((w) => w.on).map((w) => ({ x: w.x, y: w.y, z: w.z, left: w.left })) }
  }

  dispose(): void {
    this.gone = true
    this.walls.dropAll()
    this.undo()
  }
}
