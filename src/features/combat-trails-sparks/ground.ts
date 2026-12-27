// The drawn ground's height, exactly as terrain.ts `surfaceAt` has it, for what asks in every frame: that works out three
// corners of the ground's grid each time and leaves 300 bytes behind; here a corner is worked out once and kept.
import { WORLD_HALF } from '../../game/elements.ts'
import { GROUND_CELL, heightAt } from '../../game/terrain.ts'

/** corners kept each way: any stretch of the field this many cells long (32 m) fits without one pushing out another */
const SIDE = 16

const NONE = -(2 ** 30)

export class Ground {
  private readonly high = new Float32Array(SIDE * SIDE)
  /** which corner that is, x and z; `NONE`: none yet */
  private readonly which = new Int32Array(SIDE * SIDE * 2)

  constructor() {
    this.clear()
  }

  /** (Another match may be on another map.) */
  clear(): void {
    this.which.fill(NONE)
  }

  /** The place in `high` of the corner (ix, iz). */
  private corner(ix: number, iz: number): number {
    const i = (ix & (SIDE - 1)) + (iz & (SIDE - 1)) * SIDE
    if (this.which[i * 2] !== ix || this.which[i * 2 + 1] !== iz) {
      this.which[i * 2] = ix
      this.which[i * 2 + 1] = iz
      this.high[i] = heightAt(ix * GROUND_CELL - WORLD_HALF, iz * GROUND_CELL - WORLD_HALF)
    }
    return i
  }

  /** Raises the height at `at[1]` by that of the ground at (`at[0]`, `at[2]`). (Written there: a number handed back is garbage.) */
  lift(at: Float32Array): void {
    const gx = (at[0] + WORLD_HALF) / GROUND_CELL
    const gz = (at[2] + WORLD_HALF) / GROUND_CELL
    const ix = Math.floor(gx)
    const iz = Math.floor(gz)
    const fx = gx - ix
    const fz = gz - iz
    const { high } = this
    const b = high[this.corner(ix, iz + 1)]
    const d = high[this.corner(ix + 1, iz)]
    if (fx + fz <= 1) {
      const a = high[this.corner(ix, iz)]
      at[1] += a + (d - a) * fx + (b - a) * fz
    } else {
      const c = high[this.corner(ix + 1, iz + 1)]
      at[1] += c + (b - c) * (1 - fx) + (d - c) * (1 - fz)
    }
  }
}
