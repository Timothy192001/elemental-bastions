// Where fast travel goes, what the wall walk is like up there, how the fade runs and where the Ramparts lie on the
// minimap (pure: no page, no three.js). Yaw is the game's: 0 looks north, +z, out of the War Gate.
import type { PlaceKind } from '../../bases/city-expansion/city-navigation/index.ts'
import type { BoxCollider } from '../../bases/walker/index.ts'
import { worldToRadar } from '../../game/minimap.ts'

export interface Spot {
  x: number
  z: number
}

export type StopId = 'war-gate' | 'blacksmith' | 'marketplace' | 'training' | 'ramparts'

export interface Stop extends Spot {
  id: StopId
  name: string
  /** The way one looks on arriving. */
  yaw: number
  /** The city's own place it is; null: the Ramparts, which its map does not have. */
  place: string | null
}

const NAMES: Readonly<Record<StopId, string>> = {
  'war-gate': 'War Gate',
  blacksmith: 'Blacksmith',
  marketplace: 'Marketplace',
  training: 'Training Yard',
  ramparts: 'Ramparts',
}
export const STOP_IDS = Object.keys(NAMES) as readonly StopId[]

/**
 * The walk along the front wall, west of the War Gate's towers (+x is west), the same in every faction's city. There are no
 * stairs to it in the walkable city, so the travel post up there is the way down. Held to the real walls by the test.
 */
export const WALL = {
  /** Where feet may be, the walker's own size left out already. */
  minX: 10.9, maxX: 34.4, minZ: 40.72, maxZ: 41.95,
  /** How high the walk is in the outpost and in the Giant City (m). */
  low: 5, high: 9,
  /** Where one arrives, and the post. */
  x: 13.6, z: 41.2, post: { x: 11.4, z: 40.62 },
  /** Moved further off it than this (m) one has gone somewhere else; less is a push of the city's when its walls change. */
  gone: 6,
} as const

interface PlaceLike {
  id: string
  kind: PlaceKind
  stand: Spot
  yaw: number
}

/** The five, in the list's order. A place the city does not have is left out. */
export function stopsOf(places: readonly PlaceLike[]): Stop[] {
  return STOP_IDS.flatMap((id): Stop[] => {
    if (id === 'ramparts') return [{ id, name: NAMES[id], x: WALL.x, z: WALL.z, yaw: 0, place: null }]
    const p = places.find((q) => q.kind === id)
    return p ? [{ id, name: NAMES[id], x: p.stand.x, z: p.stand.z, yaw: p.yaw, place: p.id }] : []
  })
}

/** Metres to a stop, or null when one stands there. */
export function farTo(stop: Stop, at: Spot, up: boolean): number | null {
  const wall = stop.place === null
  const d = Math.hypot(stop.x - at.x, stop.z - at.z)
  return wall === up && (wall || d < HERE) ? null : d
}
const HERE = 3

export const offWall = (at: Spot): number =>
  Math.hypot(Math.max(WALL.minX - at.x, 0, at.x - WALL.maxX), Math.max(WALL.minZ - at.z, 0, at.z - WALL.maxZ))

/** What keeps one on the wall walk, for a walker of this size. So low that the camera never minds it. */
export function rails(radius: number): BoxCollider[] {
  const [x0, x1, z0, z1] = [WALL.minX - radius, WALL.maxX + radius, WALL.minZ - radius, WALL.maxZ + radius]
  const box = (minX: number, maxX: number, minZ: number, maxZ: number): BoxCollider => ({ kind: 'box', minX, maxX, minZ, maxZ, height: 0.1 })
  return [box(x0 - 2, x1 + 2, z0 - 2, z0), box(x0 - 2, x1 + 2, z1, z1 + 2), box(x0 - 2, x0, z0, z1), box(x1, x1 + 2, z0, z1)]
}

// ---------- the fade ----------

export const FADE = {
  /** Seconds to black, the least of black, and back again. */
  out: 0.28, black: 0.12, in: 0.42,
  /** The same with Reduce motion. */
  calm: { out: 0.12, black: 0.08, in: 0.16 },
} as const

export type FadePhase = 'out' | 'black' | 'in' | 'over'

/** Dark, the move, light again. The move is made in the dark only, once, and the new view is drawn before it lifts. */
export class Fade {
  phase: FadePhase = 'out'
  readonly times: { readonly out: number; readonly black: number; readonly in: number }
  private readonly move: () => void
  private t = 0
  private frames = 0

  constructor(move: () => void, calm: boolean) {
    this.move = move
    this.times = calm ? FADE.calm : FADE
  }

  /** Once a frame. True: the phase has changed. */
  step(dt: number): boolean {
    const { phase, times } = this
    if (phase === 'over') return false
    this.t += dt
    if (phase === 'black') this.frames++
    // (a frame that took long must not cut the dark short: at least two are drawn in it)
    if (this.t < times[phase] || (phase === 'black' && this.frames < 2)) return false
    this.t = 0
    this.phase = phase === 'out' ? 'black' : phase === 'black' ? 'in' : 'over'
    if (this.phase === 'black') this.move()
    return true
  }
}

// ---------- the minimap ----------

export const PIN = {
  /** Its radius, how far it keeps from the map's other signs, and how near a tap has to be (px), as theirs. */
  sign: 8, apart: 16, tap: 20,
} as const

/** Where the Ramparts lie on a map `radius` px wide each way, from its middle: moved aside, a little at a time to either
 *  side round the map's middle, until it covers none of the others. */
export function pinAt(at: Spot, look: number, range: number, radius: number, others: readonly { x: number; y: number }[]): { x: number; y: number } {
  const rim = radius - PIN.sign - 1
  const q = worldToRadar(at.x, at.z, look, WALL.x, WALL.z, (range * rim) / radius, rim, true)
  // (right under one's feet there is no round to go: the arrow is there)
  const r = Math.max(Math.hypot(q.sx, q.sy), PIN.apart)
  const from = Math.hypot(q.sx, q.sy) < 0.01 ? 0 : Math.atan2(q.sy, q.sx)
  for (const reach of [r, Math.max(PIN.apart, rim - PIN.apart), rim]) {
    for (let k = 0; k <= 36; k++) {
      const a = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 18)
      const x = Math.cos(a) * reach
      const y = Math.sin(a) * reach
      if (others.every((o) => Math.hypot(o.x - x, o.y - y) >= PIN.apart)) return { x, y }
    }
  }
  return { x: q.sx, y: q.sy }
}

/** A tap at `x, y` px from the middle means the pin: near enough, and nearer than any other sign. */
export function pinHit(pin: { x: number; y: number }, x: number, y: number, others: readonly { x: number; y: number }[]): boolean {
  const d = Math.hypot(pin.x - x, pin.y - y)
  return d <= PIN.tap && others.every((o) => Math.hypot(o.x - x, o.y - y) >= d)
}
