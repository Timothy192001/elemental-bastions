// Where a soldier of the army behind the squads stands inside the walls, and whom they go for. Pure, and every number of it.
export interface Spot { x: number; z: number }

export const STREETS = {
  /** a foe this near (m) to a soldier, and this near to the squad they go with, is gone for */
  notice: 14,
  leash: 17,
  /** how far from a foe they stand to strike (m), and how far round to the side they come at them (radians) */
  blow: 1.2,
  side: 0.7,
  /** each who already goes for a foe makes that one seem this much further off (m); one's own foe seems this much nearer */
  shared: 3,
  /** no more than so many of them go for one foe: the squad is at him as well */
  most: 3,
  faithful: 2,
  /** they strike from this much further off than they mean to stand (m): in a throng nobody gets their very spot */
  near: 0.9,
  /** at a tower or the Citadel's core (which is in the keep: they stand at its wall): this far from its middle (m), as far
   *  round it to either side (radians), so many in a row and the next row this far behind (m); room kept to a tower's foot */
  ring: { turret: 2.5, core: 3, half: 1.3, row: 7, rank: 1.3, foot: 2.4 },
  /** round a squad that holds a place: this far outside it (m); beside and behind one that fights, as far round (radians) */
  guard: 1.7,
  cover: 2,
  /** on the way: the first pair this far behind the squad's edge, then pair after pair; half of a pair's width (m) */
  gap: 1.3,
  pair: 1.6,
  file: 0.85,
  /** a squad's way is kept every so many metres, and so many places of it */
  every: 0.5,
  places: 48,
  /** room to the squads' own soldiers and to foes (m) */
  room: 1.05,
} as const

/** Which way round the `n`-th comes: right, left, a little further right ... (radians, 0 is straight on). */
export const roundTo = (n: number, half: number, of: number): number => (n % 2 ? -1 : 1) * half * ((Math.floor(n / 2) + 1) / Math.max(1, Math.ceil(of / 2)))

/** `out`: `far` m from (x, z), turned by `by` from the way to (fromX, fromZ). */
export function beside(x: number, z: number, fromX: number, fromZ: number, by: number, far: number, out: Spot): Spot {
  const a = Math.atan2(fromX - x, fromZ - z) + by
  out.x = x + Math.sin(a) * far
  out.z = z + Math.cos(a) * far
  return out
}

/** The way a squad has gone, so that whoever follows goes round the same corners. Nothing is made once it is there. */
export class Way {
  private readonly at = new Float64Array(STREETS.places * 2)
  private n = 0

  /** The squad is at (x, z) now. */
  put(p: Spot): void {
    const { at } = this
    const last = ((this.n - 1) % STREETS.places) * 2
    if (this.n) {
      const dx = p.x - at[last]
      const dz = p.z - at[last + 1]
      if (dx * dx + dz * dz < STREETS.every * STREETS.every) return
    }
    const i = (this.n++ % STREETS.places) * 2
    at[i] = p.x
    at[i + 1] = p.z
  }

  /** `out`: `back` metres behind `p` along the way, `right` metres to the right of it. False: it has not come so far yet. */
  behind(p: Spot, back: number, right: number, out: Spot): boolean {
    const { at, n } = this
    let x = p.x
    let z = p.z
    let left = back
    for (let k = 1; k <= Math.min(n, STREETS.places); k++) {
      const i = ((n - k) % STREETS.places) * 2
      const dx = at[i] - x
      const dz = at[i + 1] - z
      const d = Math.sqrt(dx * dx + dz * dz)
      if (d > 1e-6 && d >= left) {
        // (they look the other way than the way is gone back)
        out.x = x + (dx / d) * left - (dz / d) * right
        out.z = z + (dz / d) * left + (dx / d) * right
        return true
      }
      left -= d
      x = at[i]
      z = at[i + 1]
    }
    out.x = x
    out.z = z
    return false
  }
}
