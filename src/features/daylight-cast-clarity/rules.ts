// The numbers and pure rules of daylight cast clarity: how strong the dark layer is by the light of the day, what an event
// of a move throws and lays, and where a mark is left to the features that have one there. No page, no three.js.
// Tests: tests/daylight-cast-clarity.vitest.ts.
import type { Blow } from '../combat-trails-sparks/rules.ts'

/** The sun's strength (sky.ts) from which a glow alone still reads, and from which the ground is as bright as it gets:
 *  night 1.8, dawn 2.4, late gold 3.6, noon 4.7. */
export const SUN = { dim: 1.8, full: 3.4 } as const
/** 0: a dark match, 1: broad daylight. */
export function glare(sun: number): number {
  const k = Math.min(1, Math.max(0, (sun - SUN.dim) / (SUN.full - SUN.dim)))
  return k * k * (3 - 2 * k)
}

export const INK = {
  /** share of the dark layer that is left at night, when glows do the work */
  night: 0.35,
  /** a trail's backing against the ribbon it stands behind: so many times as wide, and so much more (m, half a width) */
  wider: 1.45,
  more: 0.05,
} as const

export const MARK = {
  /** m in radius: under whoever throws, by the throw's size; and where it comes down, by its own */
  launch: [0.62, 0.3, 1.15],
  land: [0.6, 0.62, 1.7],
  /** what bursts higher over the ground than this leaves none (m) */
  high: 2.2,
  /** left out where the ground has room for less than this share of it */
  room: 0.5,
} as const
const radius = ([a, b, most]: readonly [number, number, number], size: number): number => Math.min(most, a + b * Math.max(0, size))
export const launchMark = (size: number): number => radius(MARK.launch, size)
export const landMark = (size: number): number => radius(MARK.land, size)

/** What an event of a move is to us: it leaves the hand, it comes down or breaks, it strikes somebody, or a guard takes it. */
export type Beat = 'launch' | 'land' | 'hit' | 'block'
const BEATS: Readonly<Partial<Record<string, Beat>>> = {
  launch: 'launch', break: 'land', splash: 'land', shatter: 'land', slam: 'land', hit: 'hit', block: 'block',
}
export const beatOf = (type: string): Beat | undefined => BEATS[type]

/** Smaller than this it is a drop or a splinter: nothing of ours. */
export const LEAST = 0.4
/** The sparks of a beat, by how big it is. */
export const sparksOf = (beat: Beat, size: number): Blow => (beat === 'block' ? 'block' : beat !== 'launch' && size >= 1 ? 'heavy' : 'light')

/** Who marks the ground where an element bursts: `combat-ground-decals` one on one, `combat-trails-sparks` in the open battles.
 *  In the older sieges nobody does. */
const UNMARKED: ReadonlySet<string> = new Set(['siege', 'assault'])
/** Is a landing's mark ours? Flame's and Gale's throws set off a burst where they land, and so have one; Stone's and Tide's
 *  just break, and have none anywhere. (`look`: rules.ts `LOOK` of combat-trails-sparks.) */
export const marksLanding = (mode: string, look: number, burst: boolean): boolean => UNMARKED.has(mode) || (!burst && (look === 1 || look === 2))

/** One contact is told more than once: as a hit, a break and a burst. The same spot within this time is one (s; m, squared). */
export const ONCE = { time: 0.12, near: 1.1 * 1.1, places: 8 } as const
export class Lately {
  private readonly at = new Float32Array(ONCE.places * 3).fill(-1e3)
  private next = 0

  /** True the first time; the spot is remembered then. */
  first(x: number, z: number, now: number): boolean {
    const { at } = this
    for (let o = 0; o < at.length; o += 3) {
      const dx = x - at[o]
      const dz = z - at[o + 1]
      if (now - at[o + 2] < ONCE.time && dx * dx + dz * dz < ONCE.near) return false
    }
    at[this.next] = x
    at[this.next + 1] = z
    at[this.next + 2] = now
    this.next = (this.next + 3) % at.length
    return true
  }

  clear(): void {
    this.at.fill(-1e3)
    this.next = 0
  }
}

/** Most beats shown in one frame. */
export const MOST = 5
/** Further from the player than this nothing is shown (m). */
export const FAR = 40
