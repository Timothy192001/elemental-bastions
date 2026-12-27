// The Arena's feel in numbers and pure rules (no DOM, no three.js): how fast a throw flies, how long a move is shown before it
// goes, how long blow upon blow may hold somebody, and what is left of shoves that land on top of each other.
import { hitWeight } from '../../game/hurt.ts'

/** Throws that fly straight. Heavy things (waves, rolling stone, walls, twisters) and arcs keep their pace: slow is how weight reads. */
export const FLIGHT = {
  /** nothing slower than this (m/s) stays as slow as it was: it makes up `gain` of what it lacks. Faster ones are left alone */
  brisk: 30,
  gain: 0.4,
} as const

export const flight = (speed: number): number => (speed > 0 && speed < FLIGHT.brisk ? speed + (FLIGHT.brisk - speed) * FLIGHT.gain : speed)

/** An element move of the computer's is shown for at least this long (s), whatever the skill: a quicker throw takes nothing from
 *  whoever has to read it. (Longer ones stay.) */
export const SHOWN = 0.42

/** Blow upon blow. One great stun runs its course; a chain of them does not go on for ever. */
export const POISE = {
  /** so many blows in one unbroken run ... */
  chain: 3,
  /** ... that has held them for so long (s) are enough: they come free */
  most: 1,
  /** on their feet and in command of themselves for so long (s), and the next blow begins a new run */
  gap: 0.3,
  /** come free, they stand firm for so long (s): blows hurt as ever, but only check them (s) and shove them less */
  firm: 1.2,
  flinch: 0.1,
  shoved: 0.5,
} as const

/** One fighter's. */
export class Poise {
  firm = 0
  held = 0
  blows = 0
  private free = 0

  /**
   * One tick. `stun[0]`: seconds still to go, cut to what is left of them (in an array, for a number handed about is garbage);
   * `down`: on the ground (that is never cut short); `struck`: a blow went through; `open`: their guard is broken, which is the
   * reward for good fighting and stays whole. True: they have just come free.
   */
  step(dt: number, stun: Float64Array, down: boolean, struck: boolean, open: boolean): boolean {
    if (open) {
      this.clear()
      return false
    }
    if (this.firm > 0) {
      this.firm -= dt
      if (!down && stun[0] > POISE.flinch) stun[0] = POISE.flinch
      return false
    }
    if (stun[0] > 0 || down) {
      this.free = 0
      this.held += dt
      if (struck) this.blows++
      if (down || this.blows < POISE.chain || this.held < POISE.most) return false
      this.clear()
      this.firm = POISE.firm
      stun[0] = 0
      return true
    }
    if (this.held > 0 && (this.free += dt) >= POISE.gap) this.clear()
    return false
  }

  clear(): void {
    this.firm = this.held = this.blows = this.free = 0
  }
}

export const SHOVE = {
  /** two shoves at once carry this much further than the stronger one alone, not as far as both */
  both: 1.15,
  /** and nobody is thrown faster than this (m/s): about 6 m in all, in a ring of 22 m */
  most: 20,
  /** a stunned body that slides slower than this (m/s) digs its heels in: it stops, and does not skate on */
  heels: 4.5,
  brake: 5,
} as const

/**
 * A blow has shoved a body that was already sliding at (`was[0]`, `was[1]`): `k` is the sum of the two, and becomes what is left
 * of it. `share`: how much of the new shove counts. True: it was cut.
 */
export function shove(k: Float64Array, was: Float64Array, share: number): boolean {
  const bx = was[0]
  const bz = was[1]
  const ax = (k[0] - bx) * share
  const az = (k[1] - bz) * share
  const x = bx + ax
  const z = bz + az
  const sum = x * x + z * z
  const before = bx * bx + bz * bz
  const added = ax * ax + az * az
  const most = Math.min(SHOVE.most, Math.sqrt(before > added ? before : added) * SHOVE.both)
  const cut = sum > most * most
  const s = cut ? most / Math.sqrt(sum) : 1
  k[0] = x * s
  k[1] = z * s
  return cut
}

/** A stunned body's slide `k` after a tick, besides the game's own drag. True: it was braked. */
export function heels(k: Float64Array, dt: number): boolean {
  const v = k[0] * k[0] + k[1] * k[1]
  if (v === 0 || v >= SHOVE.heels * SHOVE.heels) return false
  const left = Math.exp(-SHOVE.brake * dt)
  k[0] *= left
  k[1] *= left
  return true
}

/** The breath the world holds as something heavy lands, asked of the game's own hold: it takes the longer of two and never adds
 *  them up, and one meter keeps all of them short (`combat-feel-hitstop`). */
export const PAUSE = {
  /** how hard a blow has to be (src/game/hurt.ts `hitWeight`; 1 staggers) */
  heavy: 0.8,
  /** the player's own, and one on the player: being hit must not feel like lag (s) */
  dealt: 0.06,
  taken: 0.045,
} as const

/** Did something heavy land? `weight`: as the game has it, by the share of the victim's health. In a team fight everybody has two
 *  or three times a duellist's (`full`), and the hardest blows there came out as light: so it is `lost` against `full` too. */
export const isHeavy = (weight: number, lost: number, full: number): boolean => weight >= PAUSE.heavy || hitWeight(lost, full, 0) >= PAUSE.heavy
