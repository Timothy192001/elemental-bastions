// The raid on the walkable city ("Defend"), read from its public state once a frame: whose health went down, and by how
// much. However many fall in one frame, one blow is told: the nearest hard one.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID } from './rules.ts'

export interface Spot { readonly x: number; readonly y: number; readonly z: number }

export interface RaidTold {
  /** a blow of the player's, `far` metres from the hero, going along (dx, dz) */
  landed(heavy: boolean, far: number, dx: number, dz: number): void
  /** the hero is struck, along (dx, dz) */
  hurt(dx: number, dz: number): void
}

/** More raiders than this are never on the road at once (45 in the last wave, and the fallen). */
const SLOTS = 256

export class RaidReader {
  readonly raid: CityDefense
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly hp = new Float32Array(SLOTS)
  private health: number

  constructor(raid: CityDefense) {
    this.raid = raid
    this.health = raid.health
  }

  update(hero: Spot, told: RaidTold): void {
    const { raid, ids, hp } = this
    const lost = this.health - raid.health
    this.health = raid.health
    const list = raid.raid.raiders
    let best = -1
    let bestFar = Infinity
    let heavy = false
    let near = -1
    let nearFar = Infinity
    for (let k = 0; k < list.length; k++) {
      const r = list[k]
      const i = r.id % SLOTS
      // (squared, and no Math.hypot: it boxes its numbers, 2 KB a frame with sixty of them)
      const dx = r.x - hero.x
      const dz = r.z - hero.z
      const far = dx * dx + dz * dz
      if (r.hp > 0 && far < nearFar) {
        near = k
        nearFar = far
      }
      if (ids[i] !== r.id) {
        ids[i] = r.id
        hp[i] = r.hp
        continue
      }
      const took = hp[i] - r.hp
      hp[i] = r.hp
      if (took < RAID.blow) continue
      heavy ||= took >= RAID.heavy
      if (far < bestFar) {
        best = k
        bestFar = far
      }
    }
    if (best >= 0) {
      const r = list[best]
      told.landed(heavy, Math.sqrt(bestFar), r.x - hero.x, r.z - hero.z)
    }
    if (lost > RAID.hurt) {
      const r = near >= 0 ? list[near] : null
      told.hurt(r ? hero.x - r.x : 0, r ? hero.z - r.z : 0)
    }
  }
}
