// Cache terrain corners as in combat-trails-sparks. Keep doubles here so the
// slope and fit thresholds use exactly the same heights as surfaceAt.
import { WORLD_HALF } from '../../game/elements.ts'
import { currentMap, type MapDef } from '../../game/maps.ts'
import { GROUND_CELL, heightAt } from '../../game/terrain.ts'

const SIDE = 32

export class ImpactGround {
  private readonly x = new Int32Array(SIDE * SIDE)
  private readonly z = new Int32Array(SIDE * SIDE)
  private readonly heights = new Float64Array(SIDE * SIDE)

  private map: MapDef | null = null

  private corner(ix: number, iz: number): number {
    const slot = (ix & (SIDE - 1)) + (iz & (SIDE - 1)) * SIDE
    if (this.x[slot] !== ix || this.z[slot] !== iz) {
      this.heights[slot] = heightAt(ix * GROUND_CELL - WORLD_HALF, iz * GROUND_CELL - WORLD_HALF)
      this.x[slot] = ix
      this.z[slot] = iz
    }
    return this.heights[slot]
  }

  // fitDecal takes a bare function. Interpolate the same triangle as surfaceAt.
  readonly sample = (x: number, z: number): number => {
    // A new map can reuse the same mode and cell coordinates.
    const map = currentMap()
    if (this.map !== map) {
      this.x.fill(-2147483648)
      this.map = map
    }
    const gx = (x + WORLD_HALF) / GROUND_CELL
    const gz = (z + WORLD_HALF) / GROUND_CELL
    const ix = Math.floor(gx)
    const iz = Math.floor(gz)
    const fx = gx - ix
    const fz = gz - iz
    const b = this.corner(ix, iz + 1)
    const d = this.corner(ix + 1, iz)
    if (fx + fz <= 1) {
      const a = this.corner(ix, iz)
      return a + (d - a) * fx + (b - a) * fz
    }
    const c = this.corner(ix + 1, iz + 1)
    return c + (b - c) * (1 - fx) + (d - c) * (1 - fz)
  }
}
