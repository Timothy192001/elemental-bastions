// Where the crowd's near level ends, so that only so many soldiers are drawn in it. Pure.
//
// A soldier of the near level costs about 2.5 times the far one's triangles and is drawn once more into the shadow map. With
// a fixed distance (army.ts `farFromPhone`, 20 m) that is a dozen soldiers on an open field and two hundred at a breach.
// This counts them by distance each frame and draws the line at the last one the tier can afford. It moves slowly, so
// soldiers do not change level back and forth.

const BINS = 64

export class NearBand {
  /** give this to `crowd.farFrom` (m) */
  from = 0
  private readonly bins = new Uint16Array(BINS)
  private x = 0
  private z = 0
  private to = 1

  /** A frame: the camera, and the furthest the near level may ever reach. */
  begin(x: number, z: number, furthest: number): void {
    this.x = x
    this.z = z
    this.to = furthest
    this.bins.fill(0)
  }

  add(x: number, z: number): void {
    const b = Math.floor((Math.hypot(x - this.x, z - this.z) / this.to) * BINS)
    if (b < BINS) this.bins[b]++
  }

  /** The new distance: at most `most` soldiers nearer, never under `nearest` m. */
  end(dt: number, most: number, nearest: number): number {
    let n = 0
    let b = 0
    while (b < BINS && n + this.bins[b] <= most) n += this.bins[b++]
    const want = Math.max(nearest, (b / BINS) * this.to)
    // (in at once when a crowd closes round the camera, out again slowly)
    if (this.from === 0 || want < this.from) this.from = want
    else this.from = Math.max(nearest, Math.min(want, this.from + Math.max(0, dt) * 3))
    return this.from
  }
}
