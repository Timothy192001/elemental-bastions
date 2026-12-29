// When a siege's five move buttons are on the screen (pure: no page, no Three).
// On the march nothing is in reach of them, so they are put away; they are back before a foe is, and at once when asked for.

export const TUCK = {
  /** metres to the nearest living foe: this near they are out ... */
  foe: 32,
  /** ... and the same for what stands still (wall, turret, barrier). A move goes for a mark 20 m off at most. */
  thing: 24,
  /** metres further off than that before it counts as gone, so a foe on the line does not make them come and go */
  slack: 5,
  /** seconds without any reason before they are put away */
  calm: 4,
  /** seconds they stay after they were asked for or used */
  asked: 8,
  /** seconds after they came out by a tap in which a second tap of the same thumb does not turn the page */
  twice: 0.3,
  /** seconds between two looks at the field */
  every: 0.2,
} as const

export interface Mark {
  x: number
  z: number
  /** how wide it is */
  r: number
  /** a wall, a turret: it does not come nearer by itself */
  thing: boolean
}

/** Is anything near enough to throw at? `out`: the buttons are out now, so it has to be further off to count as gone. */
export function inReach(marks: readonly Mark[], x: number, z: number, out: boolean): boolean {
  const more = out ? TUCK.slack : 0
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]
    const far = (m.thing ? TUCK.thing : TUCK.foe) + more + m.r
    const dx = m.x - x
    const dz = m.z - z
    if (dx * dx + dz * dz < far * far) return true
  }
  return false
}

/** One siege's buttons. A siege begins with them out, so that everybody sees once what there is. */
export class Tuck {
  tucked = false
  private left: number = TUCK.calm
  private since = 99

  /** `reason`: something is in reach, the hero was struck, or a move is being charged. */
  step(dt: number, reason: boolean): boolean {
    this.since += dt
    if (reason) {
      this.left = Math.max(this.left, TUCK.calm)
      this.tucked = false
    } else if ((this.left -= dt) <= 0) this.tucked = true
    return this.tucked
  }

  /** One of the five was pressed. */
  used(): void {
    this.left = TUCK.asked
  }

  /** The Set button was pressed. True: the press brought them out and must not turn the page as well. */
  ask(): boolean {
    const mine = this.tucked || this.since < TUCK.twice
    if (this.tucked) this.since = 0
    this.tucked = false
    this.used()
    return mine
  }
}
