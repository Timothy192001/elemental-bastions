// How a sprint about the base ends once the stick is let go (pure): the hero keeps their way and slows over a few steps,
// down to the walk; from there the game stops them as it always has. README.md.

export const RUN_OUT = {
  /** only a run is run out: a walk stops where it is let go (m/s) */
  from: 3,
  /** how hard the steps slow it (m/s each second) */
  slow: 12,
  /** slower than this it is a walk, and stops like one (m/s) */
  until: 1.6,
  /** the legs run on down to this; from here they come to a stand while the hero still moves (m/s) */
  legs: 4.6,
  /** less of the pace than this over the ground: something is in the way */
  held: 0.6,
  /** further than this from where the last step ended, somebody else moved the hero (m) */
  moved: 0.5,
} as const

export class RunOut {
  /** the pace asked for now (m/s); 0: nothing is run out */
  pace = 0
  /** the way it goes over the ground, 1 long */
  ux = 0
  uz = 0
  /** did the hands ask for a way at the last step? */
  private led = false
  private x = 0
  private z = 0

  stop(): void {
    this.pace = 0
    this.led = false
  }

  /** Before a step. `led`: the hands ask for a way. `stay`: stop at once, as without this. True: go on at `pace` along `ux, uz`. */
  ask(dt: number, led: boolean, stay: boolean, x: number, z: number, vx: number, vz: number): boolean {
    const loosed = this.led && !led
    this.led = led
    if (led || stay || !(dt > 0)) {
      this.pace = 0
      return false
    }
    const dx = x - this.x
    const dz = z - this.z
    if (dx * dx + dz * dz > RUN_OUT.moved * RUN_OUT.moved) this.pace = 0
    else if (loosed) {
      const v = Math.sqrt(vx * vx + vz * vz)
      if (v < RUN_OUT.from) return false
      this.pace = v
      this.ux = vx / v
      this.uz = vz / v
    }
    if (this.pace <= 0) return false
    this.pace -= RUN_OUT.slow * dt
    if (this.pace <= RUN_OUT.until) this.pace = 0
    return this.pace > 0
  }

  /** After the step: where it ended, and how fast it really went. */
  took(x: number, z: number, speed: number): void {
    this.x = x
    this.z = z
    if (speed < this.pace * RUN_OUT.held) this.pace = 0
  }
}
