// The slab a rider of Stone Ride stands on: how high its top is under each boot. Pure; tested in tests/slab-ride-footing.vitest.ts.

export const DECK = {
  /** a rider's own slab is no further from them than this, across the ground (m) */
  near: 1.2,
  /** half the slab, along (m): past its rim the top goes no further up or down */
  long: 1.06,
  /** a slab that is gone, or sinks faster than any hop comes down (m/s), has let its rider drop: they fall (m/s2) */
  sinks: 8,
  fall: 9.8,
  /** the clips that stand on a slab in a turn hold a boot as much as 13 cm clear of it: how soon it is down on it, and free
   *  again for the leap off (s) */
  down: 0.1,
  /** a rider posed less often than this (s) is posed for the ground where they are, not for where they were */
  often: 0.05,
}

/** One slab as it was last drawn. */
export class Deck {
  x = 0
  z = 0
  /** its top, over how high the rules have the rider (m): below 0 while it breaks out of the ground */
  over = 0
  /** how much the top rises per metre toward +x and +z */
  riseX = 0
  riseZ = 0

  /**
   * From the instance matrix that begins at `o` in `m` (column order: the second column is the slab's way up, the last one the
   * middle of its top). `rider`: how high the rules had its rider then, in the world.
   */
  read(m: ArrayLike<number>, o: number, rider: number): void {
    const up = m[o + 5] || 1
    this.riseX = -m[o + 4] / up
    this.riseZ = -m[o + 6] / up
    this.x = m[o + 12]
    this.over = m[o + 13] - rider
    this.z = m[o + 14]
  }
}

type Height = (x: number, z: number) => number

/** What one rider's legs are told of the ground, from the first moment of a ride until the slab has gone from under them. */
export class Footing {
  /** there is something under them that the ground's own height does not know of */
  on = false
  /** the slab under them; null: it let them drop, and `left` metres of its height are still to go, at `speed` */
  private deck: Deck | null = null
  /** 0..1: how far the boots are brought down onto it */
  down = 0
  private left = 0
  private speed = 0
  /** the rider, and the middle of the top */
  private x = 0
  private z = 0
  private top = 0
  /** the ground under the rider when they were posed last (null: they were not) */
  private was: number | null = null
  private floor: Height | null = null
  private flat = 0

  /** The slab is there and carries them. */
  get carried(): boolean {
    return this.deck !== null
  }

  /** The rules have a rider down on the ground at once when a ride is cut short: how high over it they still are (m). */
  get falls(): number {
    return this.on && !this.deck ? this.left : 0
  }

  /** Nothing under them but the ground. */
  clear(): void {
    this.on = false
    this.deck = this.floor = this.was = null
    this.left = this.speed = this.down = 0
  }

  /**
   * Once a tick, before the legs are placed. `deck`: the rider's slab (null: it is gone); it goes where they go. They are at
   * (`x`, `z`), `height` metres over the ground, which is `floor`, or `flat` everywhere. `stands`: on it, not on the way on or off.
   */
  tell(dt: number, deck: Deck | null, x: number, z: number, height: number, floor: Height | null, flat: number, stands: boolean): void {
    this.floor = floor
    this.flat = flat
    this.x = x
    this.z = z
    const high = deck ? Math.max(0, height + deck.over) : 0
    if (this.on && (!this.deck || high < this.left - DECK.sinks * dt)) deck = null
    this.deck = deck
    this.down = Math.min(1, Math.max(0, this.down + (stands && deck ? dt : -dt) / DECK.down))
    if (deck) {
      this.on = true
      this.speed = 0
      this.left = high
      // (the slab is drawn over the ground of a step ago: on a slope at 10 m/s that is several centimetres)
      const ground = this.ground(x, z)
      this.top = (this.was !== null && dt < DECK.often ? this.was : ground) + height + deck.over
      this.was = ground
    } else if (this.on) {
      this.speed += DECK.fall * dt
      this.left -= this.speed * dt
      if (this.left <= 0) this.clear()
    }
  }

  private ground(x: number, z: number): number {
    return this.floor ? this.floor(x, z) : this.flat
  }

  /** How high the ground, or the slab on it, is at a place. (A field: it is handed on without making anything.) */
  readonly at: Height = (x, z) => {
    const ground = this.ground(x, z)
    const { deck } = this
    if (!deck) return ground
    const dx = Math.min(DECK.long, Math.max(-DECK.long, x - this.x))
    const dz = Math.min(DECK.long, Math.max(-DECK.long, z - this.z))
    return Math.max(ground, this.top + deck.riseX * dx + deck.riseZ * dz)
  }
}

/** The rider's own among the first `n` slabs: the nearest that is near enough (null: none). */
export function deckUnder(decks: readonly Deck[], n: number, x: number, z: number): Deck | null {
  let best: Deck | null = null
  let most = DECK.near * DECK.near
  for (let i = 0; i < n; i++) {
    const d = decks[i]
    const far = (d.x - x) * (d.x - x) + (d.z - z) * (d.z - z)
    if (far > most) continue
    most = far
    best = d
  }
  return best
}

/** What `Legs` (src/game/motion-legs.ts) keeps of where the body was last tick and where its boots stand, in the world. */
export interface Stance {
  px: number
  pz: number
  pyaw: number
  readonly feet: readonly { x: number; z: number; yaw: number; sx: number; sz: number; sa: number }[]
}

/**
 * The slab has moved on, and what stands on it has moved with it: the boots, and where a step under way set out from. Without
 * this a rider is somebody shoved along at 10 m/s, and such a body never puts a boot down.
 */
export function carry(s: Stance, x: number, z: number, yaw: number): void {
  const turn = yaw - s.pyaw
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  for (let i = 0; i < 2; i++) {
    const f = s.feet[i]
    const fx = f.x - s.px
    const fz = f.z - s.pz
    f.x = x + fx * cos + fz * sin
    f.z = z - fx * sin + fz * cos
    f.yaw += turn
    const sx = f.sx - s.px
    const sz = f.sz - s.pz
    f.sx = x + sx * cos + sz * sin
    f.sz = z - sx * sin + sz * cos
    f.sa += turn
  }
  s.px = x
  s.pz = z
  s.pyaw = yaw
}
