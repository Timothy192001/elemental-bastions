// The champion's body in a siege, as numbers (pure): how much of it is left out of the picture where it hides the hero, and
// where a hero who walks into it is held. The shader (glass.ts) is written from the same numbers.

export const GLASS = {
  /** m round the hero's chest that are kept free, measured where the hero stands (a cone from the camera), and its soft edge as a
   *  share of that. Up to the edge the whole figure fits: the soles are 1.3 m under the chest */
  hole: 2,
  edge: 0.35,
  /** what is left out there at most: a ghost of the champion stays */
  most: 0.93,
  /** the way from the camera to the hero is 0 to 1: from here on nothing is left out, for it is no longer before them */
  front: [0.9, 0.98],
  /** nearer to the camera than this it is drawn over half the page, so it thins as a whole (all of it, then nothing of it) */
  near: [0.55, 0.8],
  thin: 0.6,
  /** ... out to so many metres to the side, measured where the hero stands */
  wide: [2.4, 3.8],
  /** m from the camera: at the lens nothing is left */
  lens: [0.9, 1.8],
} as const

/** Nearer to the camera than this share of the way the cone gets no narrower. */
export const TIP = 0.25

const soft = (a: number, b: number, x: number): number => {
  const u = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a)
  return u * u * (3 - 2 * u)
}

/** How much is left out (0..1) of what is at (px, py, pz), seen from a, with the hero's chest at b: the shader's own sum. */
export function leftOut(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const t = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / Math.max(dx * dx + dy * dy + dz * dz, 1e-4)
  const ex = px - ax - dx * t
  const ey = py - ay - dy * t
  const ez = pz - az - dz * t
  const G = GLASS
  const side = Math.sqrt(ex * ex + ey * ey + ez * ez) / Math.min(1, Math.max(TIP, t))
  const hole = G.most * (1 - soft(G.hole * (1 - G.edge), G.hole, side)) * (1 - soft(G.front[0], G.front[1], t))
  const thin = G.thin * (1 - soft(G.near[0], G.near[1], t)) * (1 - soft(G.wide[0], G.wide[1], side))
  const lens = 1 - soft(G.lens[0], G.lens[1], Math.sqrt((px - ax) ** 2 + (py - ay) ** 2 + (pz - az) ** 2))
  return Math.max(hole, thin, lens)
}

export const HOLD = {
  /** m: half a hero's width */
  hero: 0.42,
  /** Somebody it came down on is let out at this speed, m/s, never thrown out. */
  out: 5,
  /** m/s: no hero comes at it faster (their next step is reckoned with) */
  pace: 12,
  /** It is no wall above this share of its height: a glider passes over its head. */
  over: 0.85,
  /** m it may be off the ground in a leap and still be in the way */
  leap: 0.6,
} as const

/** Where the hero is held, `x` and `z`, after `press` said that they are to be. One a siege; makes nothing. */
export class Hold {
  x = 0
  z = 0
  /** They were last seen outside it: whoever is inside now has walked in, however long the frame was, and is taken back at once. */
  private outside = false
  /** m from its middle when last seen or put somewhere */
  private far = 0

  /** It is in nobody's way: who is inside when it is again has been stood on. */
  free(): void {
    this.outside = false
  }

  /**
   * The hero at (hx, hz), the champion's middle at (cx, cz), `r` metres round. True: they belong at `x`, `z`. The hero's own
   * step comes after this one in a tick, so whoever keeps pushing is put that one step off: what is drawn is the surface,
   * whatever the frame took.
   */
  press(dt: number, hx: number, hz: number, cx: number, cz: number, r: number, yaw: number): boolean {
    if (!(dt > 0)) return false
    const min = r + HOLD.hero
    let dx = hx - cx
    let dz = hz - cz
    const was = Math.sqrt(dx * dx + dz * dz)
    if (was > min + 0.02) {
      this.outside = true
      this.far = was
      return false
    }
    // (right in its middle: out by its side)
    if (was < 1e-3) {
      dx = Math.cos(yaw)
      dz = -Math.sin(yaw)
    } else {
      dx /= was
      dz /= was
    }
    const to = this.outside ? min + Math.min(HOLD.pace, Math.max(0, (this.far - was) / dt)) * dt : Math.min(min, was + HOLD.out * dt)
    if (to >= min) this.outside = true
    this.far = Math.max(to, was)
    if (to <= was) return false
    this.x = cx + dx * to
    this.z = cz + dz * to
    return true
  }
}
