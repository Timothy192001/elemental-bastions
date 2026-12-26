// The city's stations as data (pure): what each one is, where in the city it is found, and which are in reach.

export type StationId =
  | 'blacksmith' | 'wardrobe' | 'market' | 'bounties' | 'drills' | 'war-room'
  | 'bases' | 'campaign' | 'planning' | 'settings' | 'tour'

/** The places of a base that have stations, by the ids of its layout's zones. */
export type PlaceId = 'workshop' | 'marketplace' | 'training-ground' | 'citadel' | 'war-gate'

export interface StationInfo {
  id: StationId
  name: string
  /** What it is for, in a line. */
  line: string
  /** Where it is; null for what has no place in the city. */
  place: PlaceId | null
  /** The city's own prompt (E) opens it already: no second prompt there. */
  hasDoor?: boolean
}

/** In the drawer's order. */
export const STATIONS: readonly StationInfo[] = [
  { id: 'blacksmith', name: 'Blacksmith', line: 'Forge weapons and armor', place: 'workshop', hasDoor: true },
  { id: 'wardrobe', name: 'Wardrobe', line: 'Dress your hero', place: 'workshop' },
  { id: 'market', name: 'Marketplace', line: 'Upgrades, goods and looks', place: 'marketplace' },
  { id: 'bounties', name: 'Bounty Board', line: 'Three new bounties a day', place: 'marketplace' },
  { id: 'drills', name: 'Training Drills', line: 'Practice combos, moves and flips', place: 'training-ground' },
  { id: 'war-room', name: 'War Room', line: 'Army, defense and trophies', place: 'citadel' },
  { id: 'bases', name: 'Saved Bases', line: 'Name, copy and share base designs', place: 'citadel' },
  { id: 'campaign', name: 'Siege Campaign', line: 'Twelve missions on your own', place: 'war-gate' },
  { id: 'planning', name: 'Attack Planning', line: 'Plan the next campaign siege', place: 'war-gate' },
  { id: 'settings', name: 'Settings', line: 'Graphics, sound and controls', place: null },
  { id: 'tour', name: 'Guided Tour', line: 'Four places to know', place: null },
]

export const stationInfo = (id: StationId): StationInfo => STATIONS.find((s) => s.id === id)!

export interface Spot {
  place: PlaceId
  x: number
  z: number
}

/** The keys that open the stations in reach, first to last. Neither means anything in the city itself. */
export const NEAR_KEYS = ['KeyF', 'KeyG'] as const

/** In reach this near (m), and out of it again a little further off, so that the prompt does not flicker. */
export const REACH = { near: 3.2, out: 3.8 } as const

const PLACES: readonly PlaceId[] = ['workshop', 'marketplace', 'training-ground', 'citadel', 'war-gate']

/** The doors of a starter base's layout. The Citadel has a door but no zone of a building screen. */
export function spotsOf(interactions: readonly { id: string; zone: string; x: number; z: number }[]): Spot[] {
  return interactions.flatMap((p) => {
    const place = p.id === 'citadel-door' ? 'citadel' : PLACES.find((q) => q === p.zone && q !== 'citadel')
    return place ? [{ place, x: p.x, z: p.z }] : []
  })
}

/** The place whose door is in reach of somebody at `x, z`; `was`: the place it was a moment ago. */
export function placeAt(spots: readonly Spot[], x: number, z: number, was: PlaceId | null = null): PlaceId | null {
  let best: PlaceId | null = null
  let bestFar = Infinity // (squared, as everything here)
  for (const s of spots) {
    const far = (s.x - x) ** 2 + (s.z - z) ** 2
    if (far <= (s.place === was ? REACH.out : REACH.near) ** 2 && far < bestFar) {
      best = s.place
      bestFar = far
    }
  }
  return best
}

const NONE: readonly StationInfo[] = []
/** (made once: it is asked for on every look round) */
const OFFERED = Object.fromEntries(PLACES.map((p) => [p, STATIONS.filter((s) => s.place === p && !s.hasDoor).slice(0, NEAR_KEYS.length)])) as unknown as Readonly<Record<PlaceId, readonly StationInfo[]>>

/** What is offered at a place, as many as there are keys for. */
export const stationsAt = (place: PlaceId | null): readonly StationInfo[] => (place ? OFFERED[place] : NONE)

export interface Camera {
  matrixWorldInverse: { elements: number[] }
}

/** What the tour's arrow asks of a camera, for eyes that look along `yaw` (0: +Z). `into`: one to turn, instead of a new one. */
export function eyesAt(yaw: number, into: Camera = { matrixWorldInverse: { elements: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }): Camera {
  const s = Math.sin(yaw)
  const c = Math.cos(yaw)
  const e = into.matrixWorldInverse.elements
  e[0] = e[10] = -c
  e[2] = -s
  e[8] = s
  return into
}
