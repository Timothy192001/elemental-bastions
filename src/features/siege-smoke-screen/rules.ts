// The smoke screen of an attack (pure: no page, no Three): where the bank lies, how long, whom it hides, and what the tile says.
// World metres: the wall's face at `face`, the attackers come from -z.
import type { FactionId } from '../../bases/core/index.ts'
import type { LaneId } from '../../bases/siege/field/index.ts'

export const SCREEN = {
  /** Seconds until it is thick enough to hide anybody, that it hides them, and from the order to the next one. */
  rise: 1.5,
  life: 20,
  again: 45,
  /** How long it is, how much of that behind the foremost squad on its road, and how far it goes to either side (m).
   *  It runs along the road, as far beside its middle as that squad is, `aside` at the most. */
  deep: 28,
  behind: 6,
  half: 9,
  aside: 9,
  /** Whoever strikes from further off than this strikes blind, into the smoke or out of it (m): blades still land. */
  arm: 4,
  /** A squad has to be this near the wall for its road to be worth smoke (m): from there on their lines stand. */
  reach: 66,
  /** The key while the tray is open; 1 to 9 are taken. */
  key: 'Digit0',
} as const

export type Roads = Readonly<Record<LaneId, { readonly line: readonly { readonly x: number; readonly z: number }[] }>>

/** Where the middle of a road is at this depth (m across); past its ends it goes straight on. */
export function acrossAt(line: readonly { readonly x: number; readonly z: number }[], z: number): number {
  const last = line.length - 1
  if (z <= line[0].z) return line[0].x
  for (let i = 1; i <= last; i++) {
    const a = line[i - 1], b = line[i]
    if (z <= b.z) return a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z || 1)
  }
  return line[last].x
}

/** Where a bank begins for a squad at this depth: round it and before it, and up to the wall at the most. */
export const beginsAt = (z: number, face: number): number => Math.min(z - SCREEN.behind, face + 1 - SCREEN.deep)

/** Is this spot in a bank along that road that begins there, so far beside its middle? */
export function within(line: readonly { readonly x: number; readonly z: number }[], from: number, beside: number, x: number, z: number): boolean {
  return z > from && z < from + SCREEN.deep && Math.abs(x - beside - acrossAt(line, z)) < SCREEN.half
}

/** What the order is worth on each road: soldiers near the wall there; the foremost road wins a tie. Null: nobody is near. */
export function smokeRoad(near: Readonly<Record<LaneId, number>>, first: LaneId): LaneId | null {
  let best: LaneId | null = near[first] > 0 ? first : null
  for (const id of ['left', 'center', 'right'] as const) if (near[id] > (best ? near[best] : 0)) best = id
  return best
}

/** Which element makes it, and of what colour it is (sRGB): two tones, so a bank has depth. */
export const VEIL: Readonly<Record<FactionId, { readonly name: string; readonly tones: readonly [number, number] }>> = {
  flame: { name: 'Pitch smoke', tones: [0x2b2624, 0x463d38] },
  tide: { name: 'Sea fog', tones: [0xa9b8bd, 0xc3ced1] },
  stone: { name: 'Quarry dust', tones: [0xa89b82, 0xc0b49c] },
  gale: { name: 'Blown chaff', tones: [0xc9bd98, 0xdad0b0] },
}

/** How it is drawn, from the game's own pool of soft cards (`game/plumes.ts`), which the fighters' moves need as well. */
export const BANK = {
  /** Cards of it at once, by the game's quality; seconds each lasts, and how wide it is let go (m). */
  live: { low: 36, medium: 58, high: 84 },
  life: [3.6, 5],
  size: [6, 8.5],
  strength: 1,
  /** It comes up so many times as fast at first, and no more is made this long before it is over (s). */
  rush: 2,
  last: 3,
  /** No card starts nearer the hero, or the line from the eye to them, than this (m). */
  clear: 3.6,
  /** So many places are tried for one; then it is left out. */
  tries: 4,
} as const

const ROAD: Readonly<Record<LaneId, string>> = { left: 'Left road', center: 'Gate road', right: 'Right road' }
export type State = 'ready' | 'on' | 'wait'
/** The tile's name: the seconds it is up, or until the next. */
export const nameOf = (state: State, seconds: number): string => (state === 'ready' ? 'Smoke' : `${Math.ceil(seconds)} s`)
/** The small words under it, where there is room for them. */
export function wordOf(state: State, road: LaneId | null): string {
  if (state === 'on') return road ? ROAD[road] : 'Up'
  return state === 'wait' ? 'Again in' : 'Nobody can aim'
}
