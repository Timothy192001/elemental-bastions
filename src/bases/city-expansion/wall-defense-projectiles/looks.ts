// What the looks of this folder share: a clock with the pools that run on it, and the number each faction has in a shader.
import type * as THREE from 'three'
import type { Pool } from '../../../game/earth-debris.ts'
import type { FactionId } from '../../core/index.ts'

export type LookTier = 'low' | 'medium' | 'high'

/** Share of a burst's pieces and cards let go on each quality. */
export const TIER_SHARE: Readonly<Record<LookTier, number>> = { low: 0.4, medium: 0.75, high: 1 }

export const KIND: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }

/** Pools whose instances are written once and moved by the graphics card, by one clock. */
export class Timed {
  readonly uTime = { value: 0 }
  private readonly pools: Pool[] = []
  private quiet = true

  add(p: Pool): Pool {
    this.pools.push(p)
    return p
  }

  /** Writes one instance: a value for each of the pool's attributes. `a`'s last number is filled in with the time. */
  put(p: Pool, life: number, ...v: readonly (readonly [number, number, number, number])[]): void {
    const i = p.slot(this.uTime.value, life) / 4
    v.forEach((q, n) => p.attrs[n].setXYZW(i, q[0], q[1], q[2], n ? q[3] : this.uTime.value + q[3]))
    this.quiet = false
  }

  step(dt: number): void {
    this.uTime.value += dt
    let busy = false
    for (const p of this.pools) {
      p.flush(this.uTime.value)
      busy ||= p.mesh.visible
    }
    // back to nought in a quiet moment, before the shaders' numbers grow coarse
    if (!busy && !this.quiet && this.uTime.value > 600) this.clear()
  }

  clear(): void {
    for (const p of this.pools) p.clear()
    this.uTime.value = 0
    this.quiet = true
  }

  dispose(): void {
    for (const p of this.pools) {
      p.mesh.removeFromParent()
      p.geo.dispose()
      ;(p.mesh.material as THREE.Material).dispose()
    }
  }
}
