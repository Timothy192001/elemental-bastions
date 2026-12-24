// The crowd's bodies: the townsfolk's own (`living-citizens`), so a stroller looks like the merchant they pass. That
// system draws each trade as one instanced mesh near by and a light one further off, and poses whoever is far away every
// third frame. It has a mind of its own, made for a handful of fixed places: ours takes its place.
import * as THREE from 'three'
import { createLivingCitizensSystem, type CitizenRole, type CitizenWaypoint, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Body, Player } from './crowd.ts'

export type CrowdQuality = 'low' | 'medium' | 'high'

/** How many of whom. `low` is for phones, and has no recruits: a trade less is two draw calls less. */
export const COUNTS: Readonly<Record<CrowdQuality, Readonly<Record<'villager' | 'guard' | 'recruit', number>>>> = {
  low: { villager: 12, guard: 6, recruit: 0 },
  medium: { villager: 14, guard: 6, recruit: 4 },
  high: { villager: 20, guard: 8, recruit: 6 },
}

/** A list of places that makes the system cast exactly these people (it leaves a third of the strollers' places empty). */
export function casting(counts: Readonly<Record<'villager' | 'guard' | 'recruit', number>>): CitizenWaypoint[] {
  const of = (role: CitizenRole, n: number): CitizenWaypoint[] =>
    Array.from({ length: n }, (_, i) => ({ id: `${role}-${i}`, x: i, z: 0, yaw: 0, role, activity: role === 'recruit' ? 'work' : 'idle' }))
  return [...of('villager', Math.ceil(counts.villager * 1.5)), ...of('guard', counts.guard), ...of('recruit', counts.recruit)]
}

type Think = (dt: number, player: Player | null) => void

export class Bodies {
  readonly group: THREE.Group
  readonly bodies: readonly Body[]
  private readonly system: LivingCitizensSystem

  constructor(o: { faction: FactionId; seed: number; quality: CrowdQuality; shadows: boolean }, think: Think) {
    const counts = COUNTS[o.quality]
    this.system = createLivingCitizensSystem({
      // (another seed than the city's own people, or they would meet their doubles)
      faction: o.faction, seed: o.seed + 1409, waypoints: casting(counts), maxCount: counts.villager + counts.guard + counts.recruit,
      quality: o.quality === 'low' ? 'low' : 'high', castShadow: o.shadows, workProps: false, sparks: false,
    })
    const { brain } = this.system as unknown as { brain?: { update?: unknown } }
    if (typeof brain?.update !== 'function') throw new Error('living-citizens has no mind to take the place of')
    brain.update = think
    this.bodies = this.system.citizens as unknown as Body[]
    this.group = this.system.group
    this.group.name = 'city-npc-crowds'
  }

  update(dt: number, player: Player | null): void {
    this.system.update(dt, player)
  }

  /** Draw calls (without shadows) and triangles now. */
  info() {
    return this.system.info()
  }

  dispose(): void {
    this.system.dispose()
  }
}
