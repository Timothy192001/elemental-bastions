// The bar's hand on one raid (no page): gives the orders, keeps their cool-downs in the raid's own time, and does what
// each adds to wall-defense's order: the volley's loaded shells, the timber of the shield wall, the champion before the rams.
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import { RaidClock, leaveByGate } from '../war-gate-army-orders/raid-watch.ts'
import { Cooldowns, inPlace, isChampion, rate, squadsOf, type Rating, type Situation, type SquadBanner } from './orders.ts'

export type Raided = Pick<CityDefense, 'walls' | 'raid' | 'gate' | 'brace'>

export interface CommandView {
  order: SoldierOrder | null
  squads: SquadBanner[]
  there: number
  of: number
  /** raiders felled since the standing order was given */
  felled: number
  situation: Situation
}

/** Raiders nearer than this to the city's middle are at the gate (m). */
const AT_GATE = RAID.gate + 9
/** Seconds a volley waits for crews that are still on the stairs. */
const VOLLEY = 14

export class Commander {
  readonly raid: Raided
  readonly cooldowns = new Cooldowns()
  private readonly clock = new RaidClock()
  private known: SoldierOrder | null
  private from: number
  /** the volley being fired: cannons that have had their shell, and how long it goes on */
  private volley: { loaded: Set<string>; left: number } | null = null
  private bracing = false
  /** out through the gate, but it is still being cleared */
  private leaving = false

  constructor(raid: Raided) {
    this.raid = raid
    this.clock.tick(raid.walls)
    this.known = raid.walls.order
    this.from = raid.raid.felled
  }

  /** Null: given. Otherwise the seconds it still has to wait. */
  give(order: SoldierOrder): number | null {
    const wait = this.cooldowns.wait(order)
    if (wait > 0 || this.raid.raid.over) return wait
    this.raid.walls.give(order)
    this.cooldowns.start(order)
    this.standing(order)
    this.volley = order === 'man-cannons' ? { loaded: new Set(), left: VOLLEY } : null
    this.bracing = order === 'lockdown-gate'
    this.leaving = this.raid.walls.posts?.gate === 'open'
    this.wayOut()
    this.mark()
    return null
  }

  private standing(order: SoldierOrder | null): void {
    this.known = order
    this.from = this.raid.raid.felled
    this.volley = null
    this.bracing = this.leaving = false
  }

  /** Once a frame. */
  update(): void {
    const dt = this.clock.tick(this.raid.walls)
    if (this.raid.walls.order !== this.known) this.standing(this.raid.walls.order)
    this.mark()
    if (dt <= 0) return
    this.cooldowns.step(dt)
    this.fire(dt)
    this.bar()
    this.wayOut()
  }

  private fire(dt: number): void {
    const v = this.volley
    if (!v) return
    for (const c of this.raid.walls.cannons.list) {
      // the player's own cannon is loaded by their own hands
      if (typeof c.gunner !== 'number' || v.loaded.has(c.id)) continue
      v.loaded.add(c.id)
      c.load = 0
    }
    if ((v.left -= dt) <= 0) this.volley = null
  }

  /** Timber behind the doors, once, as soon as they are shut and nobody of ours is outside. */
  private bar(): void {
    if (!this.bracing) return
    const { gate, walls } = this.raid
    if (!gate.doorsFree || (walls.abroad === 0 && this.raid.brace())) this.bracing = false
  }

  /** (the army's switch holds them back by the same rule: once a tick for both) */
  private wayOut(): void {
    if (this.leaving) this.leaving = !leaveByGate(this.raid)
  }

  get champion(): boolean {
    for (const r of this.raid.raid.raiders) if (r.hp > 0 && isChampion(r, RAID.health.ram)) return true
    return false
  }

  /** While the champion is the mark, a ram is no more to the gunners than anybody else. */
  private mark(): void {
    const only = this.known === 'focus-breachers' && this.champion
    for (const r of this.raid.raid.raiders) if (r.kind === 'ram' && !isChampion(r, RAID.health.ram)) r.breacher = !only
  }

  view(): CommandView {
    const { raid, walls } = this.raid
    const men = walls.garrison.soldiers
    const squads = squadsOf(men)
    let [foes, atGate, rams] = [0, 0, 0]
    for (const r of raid.raiders) {
      if (r.hp <= 0) continue
      foes++
      if (r.z < AT_GATE) atGate++
      if (r.kind === 'ram' && !isChampion(r, RAID.health.ram)) rams++
    }
    const situation: Situation = {
      phase: raid.phase, foes, atGate, champion: this.champion, rams,
      shooters: squads[0].alive + squads[1].alive, spears: squads[2].alive,
    }
    return { order: this.known, squads, ...inPlace(this.known, men), felled: raid.felled - this.from, situation }
  }

  rating(order: SoldierOrder, s: Situation): Rating {
    return rate(order, s)
  }

  dispose(): void {
    this.known = null
    this.mark()
  }
}
