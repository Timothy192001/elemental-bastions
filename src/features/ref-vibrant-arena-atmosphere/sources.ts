// Where heavy skills meet the ground, told by the game itself: its one place for element bursts, the happenings of the
// player's moves, and what comes down from the walls in City Defense. Only listened to; each is put on once for the visit.
import { toFaction, type FactionId } from '../../bases/core/types.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import { hearGame } from '../duel-arena-hazards/watch.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { Floor } from './impacts.ts'
import { burstSize, happening } from './rules.ts'

export type Tell = (faction: FactionId, x: number, z: number, size: number) => void

interface Happening { type: string; el: ElementId; x: number; z: number; size: number }
interface Looks { looks?: { event(e: Happening, bodies: unknown): void }[] }

/** The matches. */
export function hearMatches(tell: Tell, ground = surfaceAt): () => void {
  const undo = [hearGame((el, x, y, z, size, small) => {
    const s = burstSize(size, y - ground(x, z), small)
    if (s) tell(toFaction(el), x, z, s)
  })]
  let heard: MoveRunner | null = null
  // the runner tells its looks of everything it does, one after the other: the first of them has a listener beside it
  undo.push(beside(MoveRunner.prototype, 'step', (self: MoveRunner) => {
    if (heard === self) return
    heard = self
    const first = (self as unknown as Looks).looks?.[0]
    if (!first) return
    undo.push(around(first, 'event', (own, on) => function (this: typeof first, e, bodies) {
      own.call(this, e, bodies)
      if (!on()) return
      const s = happening(e.type, e.size)
      if (s) tell(toFaction(e.el), e.x, e.z, s)
    }))
  }))
  return () => {
    while (undo.length) undo.pop()!()
  }
}

/** Shots that are no element's burst. */
const PLAIN: ReadonlySet<string> = new Set(['arrow', 'shard'])

/** A raid on the base: read once a frame from the shots' own list of where they came down. */
export class RaidEar {
  readonly raid: CityDefense
  private last: unknown = null
  /** whose feet the floor is asked for: two floors lie over each other at the gate */
  private feet = 0
  readonly floor: Floor

  constructor(raid: CityDefense) {
    this.raid = raid
    const { space } = raid.walls
    this.floor = { heightAt: (x, z) => space.floorAt(x, z, this.feet), clearAt: () => Infinity }
    this.last = raid.walls.shots.impacts[0] ?? null
  }

  update(tell: Tell): void {
    const { impacts } = this.raid.walls.shots
    if (!impacts.length || impacts[0] === this.last) return
    this.last = impacts[0]
    for (let i = 0; i < impacts.length; i++) {
      const { x, y, z, spec } = impacts[i]
      if (PLAIN.has(spec.look)) continue
      this.feet = y
      if (y - this.floor.heightAt(x, z) <= 1.6) tell(spec.faction, x, z, Math.min(2.4, 0.4 + spec.radius * 0.42))
    }
  }
}
