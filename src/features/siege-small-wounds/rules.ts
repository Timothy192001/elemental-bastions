// What a scratch is, and how much of it is shown. Pure: no DOM, no Three.js. See README.md.

export const WOUNDS = {
  /** a hit that takes less than this share of the hero's full health is a scratch; anything more is shown as ever */
  scratch: 0.05,
  /** s: scratches weigh on the picture together, and that weight falls to 37% in this time */
  forget: 1.2,
  /** the share of health lost of late at which scratches are shown at their strongest */
  full: 0.12,
  /** the red arc and the red edge: one scratch alone, and at their strongest (a light blow's: 0.55 and 0.42) */
  arc: [0.16, 0.5],
  edge: [0.06, 0.3],
  /** degrees: scratches from this near to an arc that is up renew it, and draw it this share of the way to them */
  same: 45,
  follow: 0.3,
  /** s between two numbers of scratches: what comes in between is added up */
  gather: 1,
  /** s between two scratches that jolt the picture, slow the world and buzz the phone */
  felt: 1.2,
} as const

/** `lost`: the share of full health this hit took. `left`: health after it. */
export const isScratch = (lost: number, left: number): boolean => left > 0 && lost < WOUNDS.scratch

/** The way from one angle to another, degrees, -180 to 180. */
export function turn(from: number, to: number): number {
  const d = (((to - from) % 360) + 360) % 360
  return d > 180 ? d - 360 : d
}

/** Scratches in a row: how much they weigh, what their next number says, and which of them are felt. */
export class Wounds {
  private weight = 0
  private sum = 0
  private sinceNumber: number = WOUNDS.gather
  private sinceFelt: number = WOUNDS.felt

  step(dt: number): void {
    if (!(dt > 0)) return
    this.weight *= Math.exp(-dt / WOUNDS.forget)
    this.sinceNumber += dt
    this.sinceFelt += dt
  }

  /** One more, which took `lost` of full health. How strongly to show it, 0 to 1. */
  add(lost: number): number {
    this.weight += Math.max(0, lost)
    return Math.min(1, this.weight / WOUNDS.full)
  }

  /** `amount` to be told in a number. */
  tell(amount: number): void {
    this.sum += amount
  }

  /** The number to put up now; 0: none yet. */
  number(): number {
    if (this.sum <= 0 || this.sinceNumber < WOUNDS.gather) return 0
    const n = this.sum
    this.sum = 0
    this.sinceNumber = 0
    return n
  }

  /** The next number comes no sooner than `gather` s from now. */
  wait(): void {
    this.sinceNumber = 0
  }

  /** Whether this one jolts the picture. */
  feels(): boolean {
    if (this.sinceFelt < WOUNDS.felt) return false
    this.sinceFelt = 0
    return true
  }

  clear(): void {
    this.weight = this.sum = 0
    this.sinceNumber = WOUNDS.gather
    this.sinceFelt = WOUNDS.felt
  }
}

/** From the first of `range` to the second. */
export const between = (range: readonly [number, number], k: number): number => range[0] + (range[1] - range[0]) * k
