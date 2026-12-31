// Which boot a fighter who circles or backs off may lift, and when (pure). The motion library lets go of both between two steps: it
// thinks the leg behind is out of reach before it is, and waits to set the other one down until the clips are all but certain.

export const CIRCLE = {
  /** m/s: from where to where it holds. Slower, the library takes single steps; faster, nobody goes sideways */
  from: 0.9,
  to: 6.5,
  /** how much of the way may go ahead (cosine of the angle to where they face): more is the settled gait and never touched */
  ahead: 0.28,
  /** a boot stands until its leg is this long (share of its length). Any longer and it would creep after them */
  leg: 1,
  /** the clips are this sure that a boot stands: that is sure enough (a mix of a walk and a jog never quite agrees) */
  sure: 0.6,
  /** a boot has swung once the clips are less sure than this that it stands */
  swung: 0.35,
  /** a boot let go of before the clips lift it is carried this high (m), and in so many seconds up and down */
  high: 0.05,
  rise: 0.07,
} as const

/** Does a body that goes (vx, vz) in its own space (x: left, z: ahead) step round a foe, or back from one? */
export function circles(vx: number, vz: number): boolean {
  const v = Math.sqrt(vx * vx + vz * vz)
  return v > CIRCLE.from && v < CIRCLE.to && vz < CIRCLE.ahead * v
}

/** One body's boots, left and right. */
export class Boots {
  /** they step round a foe in this tick */
  on = false
  /** the clips have lifted the boot since it last stood: it may come down again */
  readonly swung = [true, true]
  /** how much higher than the library has it a boot is carried (m) */
  readonly lift = new Float64Array(2)

  /** How surely a boot is to stand (0..1), for what the clips say (`down`). `held`, `other`: whether this one and the other stand. */
  sure(i: number, down: number, held: boolean, other: boolean): number {
    if (held) this.swung[i] = false
    else if (down < CIRCLE.swung) this.swung[i] = true
    // (set down again behind the body it would only be torn off once more)
    if (!held && !this.swung[i] && other) return 0
    return Math.min(1, down / CIRCLE.sure)
  }

  /** Once a tick for each boot. */
  carry(i: number, held: boolean, dt: number): void {
    if (held) {
      this.lift[i] = 0
      return
    }
    const to = this.on && !this.swung[i] ? CIRCLE.high : 0
    const { lift } = this
    lift[i] += (to - lift[i]) * (1 - Math.exp(-dt / CIRCLE.rise))
    if (to === 0 && lift[i] < 1e-4) lift[i] = 0
  }
}

/** Does a boot stay where it stands? The last one does, for as long as its leg reaches. */
export const stays = (other: boolean, reach: number): boolean => !other && reach < CIRCLE.leg

/** How long a leg is whose ankle is (x, y, z) from its hip, as a share of `leg`. `sole`: how high the pose has the sole over the
 *  floor. One that it has under the floor is stood on the floor, and the leg is the shorter for it. */
export function reach(x: number, y: number, z: number, sole: number, leg: number): number {
  const h = y + Math.max(0, -sole)
  return Math.sqrt(x * x + h * h + z * z) / leg
}
