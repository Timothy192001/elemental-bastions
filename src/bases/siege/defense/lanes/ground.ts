// Where the defenders can stand, and the way there: a small tree of places from the yard inside the walls, out through
// the gate, along the wall's foot and down each road, or up onto the wall. Pure.
//
// The siege field's own frame: the attackers come from -z, the base lies at +z. Lanes are named as the ATTACKER sees
// them: 'left' is at +x, which is a defender's right (`DEFENDER_SIDE`).

export type LaneId = 'left' | 'center' | 'right'
export const LANE_IDS: readonly LaneId[] = ['left', 'center', 'right']

/** The side of the screen each lane is on for somebody who looks out from the wall. */
export const DEFENDER_SIDE: Readonly<Record<LaneId, LaneId>> = { left: 'right', center: 'center', right: 'left' }

/** `road`: out in front of the wall. `wall`: on top of it over the lane's end; once it has fallen, behind the gap. */
export type LineId = 'road' | 'wall'

export interface Spot {
  x: number
  z: number
}

/** A point to walk through. `width`: metres of room there. `y`: height over the ground (the wall's top). */
export interface RoutePoint extends Spot {
  y: number
  width?: number
}

/** What the lanes need of a battlefield; the siege field (EB 3.3) fits as it is. */
export interface LaneGround {
  readonly wall: { readonly faceZ: number; readonly thickness: number; readonly height: number }
  /** `line`: the middle of the road, from the attackers' camp to the wall's foot. */
  readonly lanes: Readonly<Record<LaneId, { readonly name: string; readonly line: readonly Readonly<Spot>[] }>>
}

export const POSTS = {
  /** Posts on a road, metres out from the wall's foot, in the order they are filled. Under the turrets, and between
   *  the field's rocks. */
  road: [20, 10],
  /** Squads on one stretch of wall. */
  wall: 1,
  /** Behind the wall: where a squad stands at a gap, and where the reserve musters (m from the wall's back). */
  gap: 6,
  yard: 14,
  musterGap: 5,
  /** Room kept clear along the field's walks, and the gate's width (m). */
  walk: 3.2,
  gate: 10,
} as const

export const slotsOn = (line: LineId): number => (line === 'road' ? POSTS.road.length : POSTS.wall)

/** The attackers' side of the wall, as the game's yaw. */
export const OUTWARD = Math.PI

export interface Place extends Readonly<RoutePoint> {
  readonly id: string
  /** The next place toward the yard; null for the yard itself. */
  readonly parent: Place | null
  readonly depth: number
  /** Which way to look from here. */
  readonly yaw: number
}

export type Places = ReadonlyMap<string, Place>

export const YARD = 'yard'
export const roadPlace = (lane: LaneId, slot: number): string => `road-${lane}-${slot}`
export const wallPlace = (lane: LaneId): string => `wall-${lane}`
export const gapPlace = (lane: LaneId): string => `gap-${lane}`

/** The point `far` metres up a road from the wall's foot, and the way the road runs there, away from the wall. */
function upRoad(line: readonly Readonly<Spot>[], far: number): { x: number; z: number; yaw: number } {
  let left = far
  for (let i = line.length - 1; i > 0; i--) {
    const a = line[i]
    const b = line[i - 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (left <= len || i === 1) {
      const k = len > 0 ? Math.min(1, left / len) : 0
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z) }
    }
    left -= len
  }
  throw new Error('a lane needs at least two points')
}

export function layPlaces(ground: LaneGround): Places {
  const places = new Map<string, Place>()
  const put = (id: string, parent: Place | null, x: number, z: number, o: { y?: number; width?: number; yaw?: number } = {}): Place => {
    const p: Place = { id, parent, depth: parent ? parent.depth + 1 : 0, x, z, y: o.y ?? 0, width: o.width, yaw: o.yaw ?? OUTWARD }
    places.set(id, p)
    return p
  }
  const { faceZ, thickness, height } = ground.wall
  const back = faceZ + thickness
  const foot = (lane: LaneId): Readonly<Spot> => {
    const { line } = ground.lanes[lane]
    return line[line.length - 1]
  }
  const yard = put(YARD, null, foot('center').x, back + POSTS.yard)
  for (const lane of LANE_IDS) {
    const gap = put(gapPlace(lane), yard, foot(lane).x, back + POSTS.gap)
    put(wallPlace(lane), gap, foot(lane).x, faceZ + thickness / 2, { y: height, width: POSTS.walk })
  }
  const inGate = put('gate', places.get(gapPlace('center')) ?? yard, foot('center').x, faceZ + thickness / 2, { width: POSTS.gate })
  const outGate = put('foot-center', inGate, foot('center').x, foot('center').z, { width: POSTS.walk })
  for (const lane of LANE_IDS) {
    let at = lane === 'center' ? outGate : put(`foot-${lane}`, outGate, foot(lane).x, foot(lane).z, { width: POSTS.walk })
    // the road's own corners on the way to the furthest post, and the posts, nearest first
    const { line } = ground.lanes[lane]
    const stops: { far: number; slot: number }[] = POSTS.road.map((far, slot) => ({ far, slot }))
    const furthest = Math.max(...POSTS.road)
    for (let i = line.length - 1, far = 0; i > 0; i--) {
      far += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z)
      if (far < furthest) stops.push({ far, slot: -1 })
    }
    stops.sort((a, b) => a.far - b.far)
    for (const s of stops) {
      const p = upRoad(line, s.far)
      at = put(s.slot < 0 ? `corner-${lane}-${s.far.toFixed(1)}` : roadPlace(lane, s.slot), at, p.x, p.z, { width: POSTS.walk, yaw: p.yaw })
    }
  }
  return places
}

/** Every place from `from` to `to`, both included: up the tree to where the two ways meet, and down again. */
export function wayBetween(from: Place, to: Place): Place[] {
  const up: Place[] = []
  const down: Place[] = []
  let a: Place | null = from
  let b: Place | null = to
  while (a && b && a !== b) {
    if (a.depth >= b.depth) {
      up.push(a)
      a = a.parent
    } else {
      down.push(b)
      b = b.parent
    }
  }
  if (a) up.push(a)
  return [...up, ...down.reverse()]
}

/** The two ends of the stretch of `way` nearest to a point. */
export function stretchAt(way: readonly Place[], x: number, z: number): readonly [Place, Place] {
  let best: readonly [Place, Place] = [way[0], way[0]]
  let near = Infinity
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1]
    const b = way[i]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t)
    if (d < near) {
      near = d
      best = [a, b]
    }
  }
  return best
}
