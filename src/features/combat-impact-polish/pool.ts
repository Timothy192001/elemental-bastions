// Every hit there is, in one list of numbers that is made once. A blow writes its row and the shader does the rest from
// the clock alone, so a frame in which nothing lands costs a look at the clock. Pure: no three.js.
import { FACTION, LOOKS, type LookId } from './rules.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** Numbers a hit: where and since when, the way it went and how long it lives, faction, chance, flash and floor, share of
 *  the sparks, their reach, the ring and the tongues. */
export const STRIDE = 16
/** Blows have the first places, landings (which come by the dozen) the rest. */
export const MAJOR = 12
export const PLACES = 36
/** the sparks a hit can have (the mesh has them all; a look shows its share) */
export const SPARKS = 14

export class HitPool {
  readonly data = new Float32Array(PLACES * STRIDE)
  private readonly ends = new Float32Array(PLACES)
  /** seconds since the first of those that live now */
  now = 0
  /** places in use, counted from the first */
  top = 0
  /** the rows written since they last went to the card */
  from = PLACES
  to = -1
  private turn = 0
  readonly made = { hits: 0, dropped: 0 }

  /** (nx, ny, nz): the way it went, 1 long. `floor`: height of the ground there. `share`: of the sparks. False: no place. */
  add(id: LookId, f: FactionId, x: number, y: number, z: number, nx: number, ny: number, nz: number, floor: number, size = 1, share = 1, flash = 1): boolean {
    const look = LOOKS[id]
    const i = this.place('minor' in look)
    if (i < 0) {
      this.made.dropped++
      return false
    }
    const d = this.data
    const o = i * STRIDE
    const life = look.life * (0.85 + 0.15 * size)
    d[o] = x
    d[o + 1] = y
    d[o + 2] = z
    // (as if it had begun half a frame ago: the first picture already shows it)
    d[o + 3] = this.now - 1 / 120
    d[o + 4] = nx
    d[o + 5] = ny
    d[o + 6] = nz
    d[o + 7] = life
    d[o + 8] = FACTION[f]
    d[o + 9] = this.chance()
    d[o + 10] = look.flash * size * flash
    d[o + 11] = floor
    d[o + 12] = Math.min(1, (look.sparks / SPARKS) * share)
    d[o + 13] = look.reach * size
    d[o + 14] = look.ring * size
    d[o + 15] = look.tongues * size
    this.ends[i] = this.now + life
    if (i >= this.top) this.top = i + 1
    if (i < this.from) this.from = i
    if (i > this.to) this.to = i
    this.made.hits++
    return true
  }

  /** A free place. A blow takes the one that ends first if there is none; a landing goes without. */
  private place(minor: boolean): number {
    const a = minor ? MAJOR : 0
    const b = minor ? PLACES : MAJOR
    let first = a
    for (let i = a; i < b; i++) {
      if (this.ends[i] <= this.now) return i
      if (this.ends[i] < this.ends[first]) first = i
    }
    return minor ? -1 : first
  }

  /** 0-1, never the same twice running, and the same row of them every time: no random numbers of the game's are used up. */
  private chance(): number {
    this.turn = (this.turn + 0.61803398875) % 1
    return this.turn
  }

  step(dt: number): void {
    if (!this.top) return
    this.now += dt
    while (this.top > 0 && this.ends[this.top - 1] <= this.now) this.top--
    // (now and then, when nothing lives, the clock starts again: the card tells large numbers less well apart)
    if (!this.top && this.now > 120) this.clear()
  }

  clear(): void {
    this.now = this.top = 0
    this.ends.fill(0)
    // (a row left as it is would come alive again when the new clock gets there)
    for (let o = 7; o < this.data.length; o += STRIDE) this.data[o] = 0
    this.from = 0
    this.to = PLACES - 1
  }
}
