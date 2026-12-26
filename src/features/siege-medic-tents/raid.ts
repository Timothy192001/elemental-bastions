// The medic tents of one raid on the walkable city ("Defend"): two behind the War Gate, for the garrison. Its soldiers are
// wounded out in the field; called back inside, those who stand behind the gate recover, between the waves too.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { GARRISON } from '../../bases/city-expansion/wall-defense/index.ts'
import { buildShapes } from '../../bases/walker/index.ts'
import { Patients, TENT, mended, nearestFree, pitch, tentAt, type Camp, type Tent } from './rules.ts'

/** Inwards from the gate's back, and from its middle to a side (m): by the ranks that hold the gate, clear of both stairs. */
export const COURT = { behind: 9, aside: 8.5, posts: 5 } as const
const HEIGHT = 2.5

/** What is reached of the raid by name; a part that is gone one day is simply not used. */
interface Clock { time?: number }
interface Yard { extra?: unknown[] }

export class RaidTents implements Camp {
  readonly defense: CityDefense
  readonly tents: Tent[] = []
  readonly patients = new Patients()
  given = 0
  open = true
  private clock: number
  private readonly solid: unknown[]
  /** each soldier's health as it was, and seconds since it last fell */
  private was = new Float32Array(0)
  private calm = new Float32Array(0)

  constructor(defense: CityDefense) {
    this.defense = defense
    this.clock = (defense as unknown as Clock).time ?? 0
    const { space } = defense.walls
    const back = space.plan.gate.minZ
    const free = (x: number, z: number): boolean => {
      const at = space.clearGround(x, z, TENT.room)
      return z < back - 6 && Math.abs(x) > 5 && Math.hypot(at.x - x, at.z - z) < 0.01
    }
    for (const s of [1, -1]) {
      const at = nearestFree(s * COURT.aside, back - COURT.behind, free)
      if (at) this.tents.push(pitch(at, { x: 0, z: back - COURT.posts }, 'defender'))
    }
    const r = TENT.solid * 0.9
    this.solid = buildShapes(this.tents.map((t) => ({ kind: 'box' as const, minX: t.x - r, maxX: t.x + r, minZ: t.z - r, maxZ: t.z + r, height: HEIGHT })))
      .map((shape) => ({ shape, y0: -Infinity, y1: HEIGHT, top: HEIGHT }))
    const yard = space as unknown as Yard
    if (yard.extra) yard.extra = [...yard.extra, ...this.solid]
  }

  /** Once a frame; the seconds are the raid's own, so that it stands still when the raid does. */
  update(): void {
    const { defense: d, patients, tents } = this
    const now = (d as unknown as Clock).time ?? this.clock
    const dt = Math.min(0.1, Math.max(0, now - this.clock))
    this.clock = now
    if (dt <= 0) return
    patients.n = 0
    for (const t of tents) t.busy = 0
    this.open = d.raid.phase !== 'lost'
    const { soldiers } = d.walls.garrison
    if (this.was.length < soldiers.length) {
      this.was = Float32Array.from(soldiers, (s) => s.hp)
      this.calm = new Float32Array(soldiers.length).fill(TENT.calm)
    }
    if (!this.open) return
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i]
      // (a hair's breadth: `was` keeps fewer digits)
      this.calm[i] = s.hp < this.was[i] - 0.01 ? 0 : this.calm[i] + dt
      const t = s.hp > 0 && s.hp < GARRISON.health && this.calm[i] >= TENT.calm && !d.walls.space.isUp(s.y) ? tentAt(tents, 'defender', s.x, s.z) : null
      if (t) {
        const hp = mended(s.hp, GARRISON.health, dt)
        this.given += hp - s.hp
        s.hp = hp
        t.busy++
        patients.add(s.x, 0, s.z)
      }
      this.was[i] = s.hp
    }
  }

  dispose(): void {
    this.open = false
    this.patients.n = 0
    const yard = this.defense.walls.space as unknown as Yard
    if (yard.extra) yard.extra = yard.extra.filter((s) => !this.solid.includes(s))
  }
}
