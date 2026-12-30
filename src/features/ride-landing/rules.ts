// When a ride through the air is over: the Glider's wind and the Orb let their fighter down before the move itself ends. Pure.

/** The clips that hang in the air by themselves, and how high the rules carry the fighter in them (m): `hold.up` of the
 *  Glider in bending-fireair-moves.ts, `SHAPE.ride.lift` in bending-world.ts (tests/ride-landing.vitest.ts compares them). */
export const FLOATS: Readonly<Record<string, number>> = { Air_Glider_Hover: 2.6, Air_Scooter: 0.4 }

/** The leap off the slab. Its way down is told apart from its pose (the clip's `root`), and nobody else adds it. */
export const LEAP_OFF = 'stone.ride.dismount'

export const RIDE = {
  /** it has been up once it was this near its height, and comes down once it is below the second (shares of that height) */
  up: 0.985,
  down: 0.965,
  /** from higher than this it is a fall, with a pose of its own (m); from lower the legs just reach for the ground */
  fall: 1,
  /** this low it stands on the ground (m) */
  ground: 0.004,
  /** the least a landing counts for (m/s of fall): the knees give, for the wind has set them down gently */
  soft: 3.2,
} as const

/** One fighter's ride. `tell` once a tick; then `falls` says whether the body has let go of the ride, `vy` how fast it falls
 *  (m/s) and `touched` that its boots are down in this very tick. */
export class Ride {
  falls = false
  touched = false
  readonly n = new Float64Array(4) // the last height, the speed of the fall, the fastest it was, the height of the ride
  private serial = NaN
  private far = false
  private up = false
  private landed = false

  get vy(): number {
    return this.n[1]
  }

  /** How hard the landing is (m/s). */
  get fall(): number {
    return Math.max(RIDE.soft, -this.n[2])
  }

  clear(): void {
    this.falls = this.touched = this.far = this.up = this.landed = false
    this.serial = NaN
    this.n.fill(0)
  }

  /** `top`: how high this clip is carried, undefined for any other move and for none. */
  tell(dt: number, serial: number, top: number | undefined, height: number): void {
    const { n } = this
    this.touched = false
    if (top === undefined) {
      if (this.serial === this.serial) this.clear()
      return
    }
    if (serial !== this.serial) {
      this.clear()
      this.serial = serial
      this.far = top > RIDE.fall
      n[3] = top
      n[0] = height
    }
    const v = dt > 0 ? (height - n[0]) / dt : 0
    n[0] = height
    if (height >= top * RIDE.up) this.up = true
    // (a hop on the Orb rises and falls above its height: still on it)
    if (this.up && !this.falls && height < top * RIDE.down) this.falls = true
    if (!this.falls || this.landed) return
    n[1] = Math.min(0, v)
    n[2] = Math.min(n[2], n[1])
    if (height <= RIDE.ground) {
      this.landed = this.touched = true
      n[1] = 0
    }
  }

  /** How much of the way down to the ground the legs are not told of yet (m): off a low ride they reach for it bit by bit, or
   *  the boots would jump down to it in one tick. */
  get hidden(): number {
    if (this.far || !this.falls || this.landed) return 0
    return this.n[0] * Math.min(1, this.n[0] / this.n[3])
  }

  /** In a real fall between the ride and the ground. */
  get inAir(): boolean {
    return this.far && this.falls && !this.landed
  }
}
