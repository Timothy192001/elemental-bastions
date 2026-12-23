// Where an arena's spawn points put people. Pure. A duel starts round the middle between the two duellists' spawns
// (`kind: 'player'`, one per `team`, tagged `duel` when there are others); Last Stand's horde comes in at the enemy
// spawns. An arena without them plays from the modes' own places.
import type { SpawnPoint } from './forge/runtime/types.ts'

export interface Entrance {
  x: number
  z: number
  /** They appear anywhere within this many metres. */
  radius: number
}
export interface ArenaStarts {
  duel: { x: number; z: number } | null
  entrances: readonly Entrance[]
}
export const NO_STARTS: ArenaStarts = { duel: null, entrances: [] }

/** The Duel's ring is 22 m round the arena's middle: a start further out than this would open on its rope. */
const DUEL_WITHIN = 13

export function arenaStarts(spawns: readonly SpawnPoint[]): ArenaStarts {
  const players = spawns.filter((s) => s.kind === 'player')
  const tagged = players.filter((s) => s.tags?.includes('duel'))
  const two = tagged.length >= 2 ? tagged : players
  const a = two[0]
  const b = two.find((s) => s !== a && s.team !== a?.team) ?? two[1]
  let duel: ArenaStarts['duel'] = null
  if (a && b) {
    const [x, z] = [(a.position[0] + b.position[0]) / 2, (a.position[2] + b.position[2]) / 2]
    if (Math.hypot(x, z) <= DUEL_WITHIN) duel = { x, z }
  }
  return { duel, entrances: spawns.filter((s) => s.kind === 'enemy').map((s) => ({ x: s.position[0], z: s.position[2], radius: s.radius ?? 2 })) }
}

/** The next fighter of the horde: entrances take turns, `r1` and `r2` (0..1) spread them out. */
export function entranceSpot(entrances: readonly Entrance[], turn: number, r1: number, r2: number): { x: number; z: number } {
  const e = entrances[turn % entrances.length]
  const r = e.radius * Math.sqrt(r1)
  return { x: e.x + Math.cos(r2 * Math.PI * 2) * r, z: e.z + Math.sin(r2 * Math.PI * 2) * r }
}
