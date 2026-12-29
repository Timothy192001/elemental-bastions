// Who stands in the player's way of seeing, and how much of them is left out of the picture. Pure.
//
// It goes by where a body stands alone and never by what was there a frame ago: nobody pops, and nobody has to be followed.

export const CLEAR = {
  /** the part of a soldier that is left out at most: one's own, and the enemy's, who must be seen coming */
  own: 0.84,
  foe: 0.5,
  /** (pairs: nothing is gone at the first number, all of it at the second, and it is soft at both ends)
   *
   *  nearer to the camera than this share of the way to the hero a body begins to go, and by the second it has gone. Between
   *  the two it is drawn 1.3 to 1.8 times as large as the hero */
  near: [0.78, 0.56],
  /** right before the hero it goes from this share of the way on (whoever is shoulder to shoulder with them stays) */
  before: [0.93, 0.85],
  /** m: half a body's width; half of what is kept free round the hero; over how much a body at its edge comes back */
  body: 0.42,
  hero: 0.45,
  soft: 0.5,
  /** m from the camera: at the lens nothing is left of a body at all */
  lens: [2, 1.2],
  /** m: how high a soldier is */
  tall: 1.85,
  /** a pennant's cloth: from and to how high over the ground, and half its length (m) */
  cloth: { low: 2.3, high: 3.05, half: 0.85 },
} as const

/** Where the answer lies in `Sight.n`. */
const COVER = 10
/** What is measured: from and to how high over its foot, and how far to either side (m). First a soldier, then a pennant's cloth. */
const SOLDIER = 0
const CLOTH = 3
const SHAPE = Float64Array.of(0, CLEAR.tall, CLEAR.body, CLEAR.cloth.low, CLEAR.cloth.high, CLEAR.cloth.half)

/**
 * The camera and the line from it to the hero's chest, worked out once a picture. Everybody's place is read straight out of the
 * list they are drawn from (sixteen numbers each, as an `InstancedMesh` keeps them), and the answer is left in `n`: a broken
 * number that is handed from one function to another leaves garbage behind, once for each soldier in each picture.
 */
export class Sight {
  /** camera x y z, the way to the hero x y z (one long), how far that is, the way over the ground x z, the slope along it;
   *  the last answer */
  private readonly n = new Float64Array(11)
  /** false: there is no hero to look at, and nobody is in the way */
  on = false

  look(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const dx = bx - ax
    const dy = by - ay
    const dz = bz - az
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz)
    const flat = Math.sqrt(dx * dx + dz * dz)
    this.on = far > 0.5 && flat > 0.3
    if (!this.on) return
    const { n } = this
    n[0] = ax
    n[1] = ay
    n[2] = az
    n[3] = dx / far
    n[4] = dy / far
    n[5] = dz / far
    n[6] = far
    n[7] = dx / flat
    n[8] = dz / flat
    n[9] = dy / flat
  }

  /**
   * How much something upright is in the way, 0..1, before it is known whose it is: whatever stands where `at` says from `o`
   * on, in the size of `SHAPE` from `what` on. Above 1 (to 2) it is so near the lens that nothing of it may be left. The answer
   * is `n[COVER]`.
   */
  private measure(at: ArrayLike<number>, o: number, what: number): void {
    const { n } = this
    n[COVER] = 0
    const tall = at[o + 5]
    const from = at[o + 13] + SHAPE[what] * tall
    const to = at[o + 13] + SHAPE[what + 1] * tall
    const rx = at[o + 12] - n[0]
    const ry = (from + to) / 2 - n[1]
    const rz = at[o + 14] - n[2]
    const deep = rx * n[3] + ry * n[4] + rz * n[5]
    const share = deep / n[6]
    if (share > CLEAR.before[0]) return
    // (what is behind the camera is not in the picture, but for an arm of whoever stands beside it)
    let u = (deep - CLEAR.lens[0]) / (CLEAR.lens[1] - CLEAR.lens[0])
    if (u >= 1) {
      n[COVER] = 2
      return
    }
    const lens = u > 0 ? u * u * (3 - 2 * u) : 0
    u = (share - CLEAR.near[0]) / (CLEAR.near[1] - CLEAR.near[0])
    let k = u >= 1 ? 1 : u > 0 ? u * u * (3 - 2 * u) : 0
    if (k < 1) {
      // beside the line, and over or under it where it passes them
      const aside = Math.abs(rx * n[8] - rz * n[7])
      const line = n[1] + n[9] * (rx * n[7] + rz * n[8])
      const room = CLEAR.hero * Math.max(0, share)
      const gap = Math.max(aside - SHAPE[what + 2] * tall - room, from - line - room, line - to - room)
      if (gap < CLEAR.soft) {
        u = gap > 0 ? 1 - gap / CLEAR.soft : 1
        let v = (share - CLEAR.before[0]) / (CLEAR.before[1] - CLEAR.before[0])
        if (v > 1) v = 1
        k = Math.max(k, u * u * (3 - 2 * u) * v * v * (3 - 2 * v))
      }
    }
    n[COVER] = k + lens
  }

  /** What is left out of the first `count` soldiers of a list, into `fade`; what somebody else left out already stays out. */
  soldiers(at: ArrayLike<number>, count: number, own: boolean, fade: Float32Array): void {
    if (!this.on) return
    const { n } = this
    const most = own ? CLEAR.own : CLEAR.foe
    for (let i = 0; i < count; i++) {
      this.measure(at, i * 16, SOLDIER)
      const cover = n[COVER]
      const out = cover <= 1 ? cover * most : most + (1 - most) * (cover - 1)
      if (out > fade[i]) fade[i] = out
    }
  }

  /** Pennants have no share to leave out: they are drawn in, down to nothing. True when one was changed. */
  pennants(at: Float32Array, count: number): boolean {
    if (!this.on) return false
    const { n } = this
    let moved = false
    for (let i = 0; i < count; i++) {
      const o = i * 16
      // (the size it is to have, whatever it has now: a picture may be drawn twice, and it is measured at its full size)
      const now = Math.sqrt(at[o] * at[o] + at[o + 1] * at[o + 1] + at[o + 2] * at[o + 2])
      if (!(now > 0)) continue
      at[o + 5] = 1
      this.measure(at, o, CLOTH)
      at[o + 5] = now
      const k = Math.max(0.001, 1 - n[COVER]) / now
      if (Math.abs(k - 1) < 1e-4) continue
      for (let c = 0; c < 11; c++) at[o + c] *= k
      moved = true
    }
    return moved
  }
}
