// What the drawer's tiles mean on each battlefield (pure: no page, no Three).
//   raid    "Defend" in the walkable base: the garrison's orders (wall-defense)
//   attack  a base siege, storming: the squads' commands
//   defend  a base siege, holding: stance, roads and walls
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CommandId } from '../../bases/siege/commands/index.ts'

export type Front = 'raid' | 'attack' | 'defend'
export type TileId = 'charge' | 'hold' | 'flank' | 'rally' | 'guns'

export interface Tile {
  id: TileId
  name: string
  does: string
}

const tile = (id: TileId, name: string, does: string): Tile => ({ id, name, does })

/** Left to right, keys 1-5; `guns` is the toggle under the others. */
export const TILES: Readonly<Record<Front, readonly Tile[]>> = {
  raid: [
    tile('charge', 'Charge', 'Out the gate'),
    tile('hold', 'Hold Line', 'Shield the gate'),
    tile('flank', 'Flank', 'Hit the rams'),
    tile('rally', 'Rally', 'Back to the wall'),
    tile('guns', 'Wall cannons', 'Crews fire at the road'),
  ],
  attack: [
    tile('charge', 'Charge', 'Storm the wall'),
    tile('hold', 'Hold Line', 'Gather and wait'),
    tile('flank', 'Flank', 'Round the side'),
    tile('rally', 'Rally', 'Follow me'),
  ],
  defend: [
    tile('charge', 'Charge', 'Out the gate'),
    tile('hold', 'Hold Line', 'Seal the gate'),
    tile('flank', 'Flank', 'Squad out'),
    tile('rally', 'Rally', 'All to the gate'),
    tile('guns', 'Man the walls', 'Squads up by the cannons'),
  ],
}

export const DRAWER = {
  /** seconds it stays open untouched */
  open: 9,
  /** seconds between two looks at the battle */
  every: 0.15,
  /** px a finger may slide in a tap */
  slip: 14,
} as const

export const NOT_YET = 'Not ready yet.'

// ---- the raid on the base ----

export type RaidLike = { walls: Pick<CityDefense['walls'], 'order'>; raid: Pick<CityDefense['raid'], 'over'> }

const RAID_ORDER: Readonly<Record<Exclude<TileId, 'guns'>, SoldierOrder>> = {
  charge: 'forward-sally', hold: 'lockdown-gate', flank: 'focus-breachers', rally: 'hold-ramparts',
}

/** The garrison's order behind a tile. The cannons are a toggle: a second press sends the crews back along the wall. */
export const raidOrder = (id: TileId, now: SoldierOrder | null): SoldierOrder =>
  id === 'guns' ? (now === 'man-cannons' ? 'hold-ramparts' : 'man-cannons') : RAID_ORDER[id]

export function raidTile(now: SoldierOrder | null): TileId | null {
  if (now === 'man-cannons') return 'guns'
  for (const id of ['charge', 'hold', 'flank', 'rally'] as const) if (RAID_ORDER[id] === now) return id
  return null
}

/** `send` passes the order on. Null: it stands now; else why not. */
export function giveRaid(raid: RaidLike, id: TileId, send: (order: SoldierOrder) => void): string | null {
  if (raid.raid.over) return 'The raid is over.'
  const order = raidOrder(id, raid.walls.order)
  if (raid.walls.order === order) return null
  send(order)
  return raid.walls.order === order ? null : NOT_YET
}

// ---- a base siege ----

export type SiegeLike = Pick<SiegeMatch, 'stage' | 'hero' | 'ground' | 'sectionShare' | 'lanes' | 'stances' | 'send' | 'recall' | 'setStance'>
type Lane = 'left' | 'center' | 'right'

/** The side road to go round by: where the wall is weaker, and the hero's own side when both stand alike. */
export function flankLane(m: Pick<SiegeLike, 'hero' | 'ground' | 'sectionShare'>): 'left' | 'right' {
  const { lanes } = m.ground.field
  const [l, r] = [m.sectionShare(lanes.left.goal), m.sectionShare(lanes.right.goal)]
  if (Math.abs(l - r) > 0.02) return l < r ? 'left' : 'right'
  const x = m.hero?.x ?? 0
  const off = (id: Lane): number => Math.abs(lanes[id].line[lanes[id].line.length - 1].x - x)
  return off('left') <= off('right') ? 'left' : 'right'
}

export function attackCommand(id: TileId, m: Pick<SiegeLike, 'hero' | 'ground' | 'sectionShare'>): CommandId {
  if (id === 'flank') return flankLane(m) === 'left' ? 'flank-left' : 'flank-right'
  return id === 'hold' ? 'regroup' : id === 'rally' ? 'follow-hero' : 'attack-wall'
}

const standing = (m: SiegeLike) => m.lanes.squads.filter((s) => s.phase !== 'fallen')
const heads = (s: { troops: readonly { count: number }[] }): number => s.troops.reduce((n, t) => n + t.count, 0)

/** True if somebody was called back. */
function gather(m: SiegeLike): boolean {
  const out = standing(m).filter((s) => s.post)
  for (const s of out) m.recall(s.id)
  return out.length > 0
}

const wallsManned = (m: SiegeLike): boolean => standing(m).some((s) => s.post?.line === 'wall')

export function defendTile(m: SiegeLike): TileId {
  return wallsManned(m) ? 'guns' : standing(m).some((s) => s.post) ? 'flank' : m.stances.stance === 'sally' ? 'charge' : 'hold'
}

/** Null: done; else why not. */
export function giveDefend(m: SiegeLike, id: TileId): string | null {
  if (m.stage !== 'outer') return m.stage === 'inner' ? 'They are inside: every squad fights where it stands.' : 'Not now.'
  const squads = standing(m)
  if (!squads.length) return 'No squad left to order.'
  if (id === 'charge' || id === 'hold' || id === 'rally') {
    const stance = id === 'charge' ? 'sally' : 'lockdown'
    const why = m.stances.stance === stance ? null : m.setStance(stance)
    // back to the gate is an order even while the gate itself is not ready; and holding the line, whoever stands on a road
    // or the wall stays there
    const back = id !== 'hold' && (!why || id === 'rally') && gather(m)
    return back ? null : why
  }
  if (id === 'flank') {
    const lane = flankLane(m)
    const free = squads.filter((s) => !(s.post?.lane === lane && s.post.line === 'road')).sort((a, b) => Number(!!a.post) - Number(!!b.post) || heads(b) - heads(a))
    if (!free.length) return 'Every squad is out there already.'
    return m.send(free[0].id, lane, true)
  }
  if (wallsManned(m)) {
    for (const s of squads) if (s.post?.line === 'wall') m.recall(s.id)
    return null
  }
  // one squad to each stretch of the wall that still stands, the middle first
  let why: string | null = null
  let sent = 0
  const left = [...squads]
  for (const lane of ['center', 'left', 'right'] as const) {
    if (!left.length || m.sectionShare(m.ground.field.lanes[lane].goal) <= 0) continue
    const no = m.send(left[0].id, lane, false)
    if (no) why = no
    else {
      left.shift()
      sent++
    }
  }
  return sent ? null : why ?? 'No wall left to stand on.'
}
