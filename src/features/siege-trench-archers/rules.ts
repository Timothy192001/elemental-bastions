// The archers of the siege's trenches (pure): where they stand, when each of them shoots, and how an arrow flies. Metres and seconds.
import { makeRng } from '../../bases/core/index.ts'
import type { TrenchSegment } from '../siege-bf-trench-lines/plan.ts'

export const POST = {
  /** one archer for so much of a firing bay, and how far before its middle they stand, at the parapet */
  every: 2.75,
  ahead: 0.24,
  /** nobody shares a place with the hero: they make room along the trench, this fast (1/s) */
  room: 1.05,
  quick: 9,
  /** a hero this near is who a defender aims at, if they need not turn further than this (radians) */
  sees: 15,
  turns: 1.15,
} as const

export interface Post {
  readonly side: 'attacker' | 'defender'
  readonly x: number
  readonly z: number
  readonly yaw: number
  /** along the trench */
  readonly ux: number
  readonly uz: number
  readonly scale: number
  /** 0..1, their own number */
  readonly own: number
}

/** The camp lies at -z and the wall at +z: attackers look toward +z. */
export function postsOf(cuts: readonly TrenchSegment[], seed: number): Post[] {
  const rng = makeRng(seed + 733)
  const out: Post[] = []
  for (const s of cuts) {
    if (s.kind !== 'bay') continue
    const dir = s.side === 'attacker' ? 1 : -1
    const men = Math.max(1, Math.round(s.length / POST.every))
    for (let i = 0; i < men; i++) {
      const t = ((i + 0.36 + 0.28 * rng()) * s.length) / men
      const d = dir * POST.ahead
      out.push({
        side: s.side, x: s.ax + t * s.ux - d * s.uz, z: s.az + t * s.uz + d * s.ux,
        // (half with the trench, half with the enemy)
        yaw: (dir > 0 ? 0 : Math.PI) - Math.atan2(s.uz, s.ux) * 0.42 + rng() * 0.2 - 0.1,
        ux: s.ux, uz: s.uz, scale: 0.97 + rng() * 0.06, own: rng(),
      })
    }
  }
  return out
}

/** One shot from behind the parapet and back: the seconds at which a picture is taken. Close together where much happens. */
export const TIMES = [0, 0.45, 0.8, 1.05, 1.25, 1.45, 1.65, 1.85, 2.45, 2.52, 2.65, 2.9, 3.2, 3.5, 3.8] as const
export const PICTURES = TIMES.length
export const SHOT = {
  /** the arrow is on the string from here on, and leaves it here */
  nock: 0.3,
  loose: TIMES[8],
  over: TIMES[PICTURES - 1],
  /** seconds between two shots, spent down behind the bags; up to `own` more */
  rest: 1.2,
  own: 1.9,
  /** upright with the bow half raised: how they look out over the field when nobody shoots */
  watch: 1.05,
} as const

/** Seconds from one shot of theirs to the next. */
export const roundOf = (own: number): number => SHOT.over + SHOT.rest + SHOT.own * own
/** Where in a shot they are, `time` seconds into the siege: past its end they are down behind the bags, as at its start. */
export function shotAt(time: number, own: number): number {
  const round = roundOf(own)
  const t = (time + own * 97) % round
  return t < SHOT.over ? t : 0
}
/** The picture that second falls on, and how far on to the next it is. */
export function pictureAt(t: number): number {
  let i = 0
  while (i < PICTURES - 2 && t >= TIMES[i + 1]) i++
  const k = (t - TIMES[i]) / (TIMES[i + 1] - TIMES[i])
  return i + (k < 0 ? 0 : k > 1 ? 1 : k)
}

export const ARROW = {
  speed: 24,
  gravity: 9.8,
  /** seconds it is seen: its way, and then for a moment where it stuck */
  flies: 1.75,
  sticks: 0.9,
} as const
/** Seconds since this archer's last arrow left, or -1 when there is none to be seen. */
export function flownFor(time: number, own: number): number {
  const round = roundOf(own)
  const t = ((time + own * 97) % round) - SHOT.loose
  const since = t < 0 ? t + round : t
  // (none is in the air before anybody has shot)
  return since < ARROW.flies + ARROW.sticks && since < time ? since : -1
}

/** Seconds a fallen archer lies there before they sink, how fast, and when they are gone (as stage3.ts has it). */
export const FALL = { lies: 3.8, sinks: 1.1, gone: 5.6 } as const

/** Is somebody at (dx, dz) from the hero within a blow of that reach and arc? */
export function met(dx: number, dz: number, yaw: number, reach: number, minDot: number): boolean {
  const d = Math.sqrt(dx * dx + dz * dz)
  return d - 0.45 <= reach && (d < 0.6 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d >= minDot)
}

/** #653 dyes dug ground by (1, 0.55, 0.35): orange in any warm light. This is the same soil, only brown: `rgb` in place. */
export function earthen(rgb: { [i: number]: number }, at: number): void {
  const r = rgb[at]
  const dug = (r - rgb[at + 1]) / 0.45
  if (!(dug > 0)) return
  rgb[at] = r - dug * 0.14
  rgb[at + 1] = r - dug * 0.24
  rgb[at + 2] = r - dug * 0.36
}
