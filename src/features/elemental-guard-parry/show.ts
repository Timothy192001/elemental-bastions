// What a met blow looks like, the same for a match and the raid: the shield, the sparks where the two meet, and the burst of
// a blow that lands inside the counter window.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { getSettings } from '../../game/settings.ts'
import { GuardLooks, type Spot } from './looks.ts'
import { SHIELD, SPARK, sparksFor, type Grade, type Tier } from './rules.ts'

function apart(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const x = a.x - b.x
  const z = a.z - b.z
  return Math.sqrt(x * x + z * z) || 1
}

export class Show {
  readonly looks: GuardLooks
  private readonly tier: Tier
  /** what was shown, for tests and scripts: blocks, parries, perfect parries; counters */
  readonly caught: [number, number, number] = [0, 0, 0]
  counters = 0

  constructor(scene: THREE.Object3D, tier: Tier) {
    this.tier = tier
    this.looks = new GuardLooks(scene, getSettings().teamColors)
  }

  private sparks(full: number): number {
    return sparksFor(full, this.tier, LOAD_SHED.share, getSettings().reduceMotion)
  }

  /** Whoever stands at `on` met a blow from `from`. */
  met(faction: FactionId, grade: Grade, on: Spot, from: { x: number; z: number }): void {
    const far = apart(on, from)
    const dx = (from.x - on.x) / far
    const dz = (from.z - on.z) / far
    this.caught[grade]++
    this.looks.shield(faction, grade, on, Math.atan2(dx, dz))
    this.looks.throw(faction, this.sparks(SPARK.count[grade]), on.x + dx * SHIELD.reach, on.y + SHIELD.chest, on.z + dz * SHIELD.reach, dx, dz)
  }

  /** A blow of `from`'s landed on whoever stands open at `on`. */
  counter(faction: FactionId, on: Spot, from: { x: number; z: number }): void {
    const far = apart(on, from)
    const dx = (on.x - from.x) / far
    const dz = (on.z - from.z) / far
    this.counters++
    this.looks.throw(faction, this.sparks(SPARK.counter), on.x - dx * 0.35, on.y + SHIELD.chest, on.z - dz * 0.35, dx, dz)
  }

  dispose(): void {
    this.looks.dispose()
  }
}
