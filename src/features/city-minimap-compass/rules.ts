// What the strip and the map show and what a tap on them means (pure: no page). Yaw is the game's: 0 looks north (+z,
// where the War Gate stands) and falls as one turns right, so east is -x.
import { worldToRadar } from '../../game/minimap.ts'
import { wrapAngle } from '../../game/smooth.ts'
import { GUIDE_STEPS } from '../../bases/onboarding/index.ts'
import type { PlaceKind } from '../../bases/city-expansion/city-navigation/index.ts'

export interface Spot {
  x: number
  z: number
}

export type MarkId = 'war-gate' | 'blacksmith' | 'marketplace' | 'training' | 'wardrobe'

export interface Mark extends Spot {
  id: MarkId
  name: string
  /** The city's own place a waypoint is set on; null: the spot itself. */
  place: string | null
}

const NAMES: Readonly<Record<MarkId, string>> = {
  'war-gate': 'War Gate',
  blacksmith: 'Blacksmith',
  marketplace: 'Marketplace',
  training: 'Training Yard',
  wardrobe: 'Wardrobe',
}
export const MARK_IDS = Object.keys(NAMES) as readonly MarkId[]

interface PlaceLike {
  id: string
  kind: PlaceKind
  name: string
  stand: Spot
}

/** The five in the city as it stands now. The Wardrobe is opened at either spot of the workshop: it gets the anvil, and
 *  the Blacksmith has the door. A place the city does not have is left out. */
export function marksOf(places: readonly PlaceLike[], interactions: readonly (Spot & { id: string })[]): Mark[] {
  return MARK_IDS.flatMap((id): Mark[] => {
    const p = places.find((q) => q.kind === (id === 'wardrobe' ? 'blacksmith' : id))
    if (!p) return []
    const anvil = id === 'wardrobe' ? interactions.find((q) => q.id === 'anvil') : undefined
    const at = anvil ?? p.stand
    return [{ id, name: NAMES[id], x: at.x, z: at.z, place: anvil ? null : p.id }]
  })
}

// ---------- the objective ----------

export interface Objective extends Spot {
  name: string
  /** The mark it is on; null for any other place. */
  mark: MarkId | null
}

const GUIDE_KIND: Readonly<Record<string, PlaceKind>> = { marketplace: 'marketplace', army: 'training', blacksmith: 'blacksmith', arena: 'arena', 'war-gate': 'war-gate' }

/** Where the guide for new players sends them now, from what it keeps on the device; null: nowhere, or it is over. */
export function guideKind(stored: string | null): PlaceKind | null {
  try {
    const v = JSON.parse(stored ?? 'null') as { over?: unknown; done?: unknown } | null
    if (!v || v.over === true) return null
    const done = Array.isArray(v.done) ? v.done : []
    const step = GUIDE_STEPS.find((s) => s.id !== 'faction' && !done.includes(s.id))
    return (step?.zone && GUIDE_KIND[step.zone]) ?? null
  } catch {
    return null
  }
}

/** The player's own waypoint comes first, then the guide's place. */
export function objectiveOf(
  waypoint: (Spot & { placeId: string | null; name: string }) | null, guide: PlaceKind | null, places: readonly PlaceLike[], marks: readonly Mark[],
): Objective | null {
  if (waypoint) {
    // (the city puts a waypoint on the nearest free ground, so a spot's own mark is known by being close)
    const m = marks.find((q) => (waypoint.placeId ? q.place === waypoint.placeId : !q.place && Math.hypot(q.x - waypoint.x, q.z - waypoint.z) < 2.5))
    return { x: waypoint.x, z: waypoint.z, name: m?.name ?? waypoint.name, mark: m?.id ?? null }
  }
  const p = guide && places.find((q) => q.kind === guide)
  if (!p) return null
  const m = marks.find((q) => q.place === p.id)
  return { x: p.stand.x, z: p.stand.z, name: m?.name ?? p.name, mark: m?.id ?? null }
}

// ---------- the strip ----------

export const STRIP = {
  /** What it shows to either side of straight ahead (radians). */
  half: (100 * Math.PI) / 180,
  /** A button's side: the least a thumb needs, and so the least between two of them (px). */
  tap: 44,
  /** Looked at: this near to the middle (radians). */
  ahead: (12 * Math.PI) / 180,
} as const

/** How far to turn right to look at a spot (negative: left). */
export const turnTo = (at: Spot, look: number, to: Spot): number => wrapAngle(look - Math.atan2(to.x - at.x, to.z - at.z))

/** Where a turn lies on a strip `width` px wide; what is behind waits at the end it is nearer to. */
export function stripX(turn: number, width: number): number {
  const reach = width / 2 - STRIP.tap / 2
  return width / 2 + Math.max(-1, Math.min(1, turn / STRIP.half)) * reach
}

/** Buttons at their bearings, moved aside so that none lies on another and all stay on the strip. In the order of `turns`. */
export function layStrip(turns: readonly number[], width: number): number[] {
  const { tap } = STRIP
  const order = turns.map((_, i) => i).sort((a, b) => turns[a] - turns[b] || a - b)
  const n = order.length
  const lo = tap / 2
  const hi = width - tap / 2
  const right: number[] = []
  const left: number[] = []
  // pushed to the right only, and to the left only; what lies half way between the two keeps the gaps of both
  for (let k = 0; k < n; k++) right[k] = Math.max(lo + k * tap, Math.min(hi - (n - 1 - k) * tap, Math.max(stripX(turns[order[k]], width), k ? right[k - 1] + tap : lo)))
  for (let k = n - 1; k >= 0; k--) left[k] = Math.max(lo + k * tap, Math.min(hi - (n - 1 - k) * tap, Math.min(stripX(turns[order[k]], width), k < n - 1 ? left[k + 1] - tap : hi)))
  const out: number[] = []
  order.forEach((i, k) => (out[i] = (right[k] + left[k]) / 2))
  return out
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const
export const facing = (yaw: number): string => POINTS[((Math.round((-yaw * 4) / Math.PI) % 8) + 8) % 8]

/** The one straight ahead, or -1. */
export function aheadOf(turns: readonly number[]): number {
  let best = -1
  turns.forEach((t, i) => {
    if (Math.abs(t) <= STRIP.ahead && (best < 0 || Math.abs(t) < Math.abs(turns[best]))) best = i
  })
  return best
}

export const metres = (m: number): string => `${Math.round(m)} m`

// ---------- the map ----------

export const MAP = {
  /** A sign's radius, how far apart two are kept, and how near a tap has to be (px). */
  sign: 8, apart: 15, tap: 20,
} as const

/** Where the signs lie from the map's middle, those out of its reach on its rim, none on another. */
export function layMap(at: Spot, look: number, spots: readonly Spot[], range: number, radius: number): { x: number; y: number }[] {
  const rim = radius - MAP.sign - 1
  const out = spots.map((s) => {
    const q = worldToRadar(at.x, at.z, look, s.x, s.z, (range * rim) / radius, rim, true)
    return { x: q.sx, y: q.sy }
  })
  for (let round = 0; round < 40; round++) {
    let moved = false
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const [a, b] = [out[i], out[j]]
        let dx = b.x - a.x
        let dy = b.y - a.y
        let d = Math.hypot(dx, dy)
        if (d >= MAP.apart - 0.05) continue
        if (d < 0.01) [dx, dy, d] = [1, 0, 1]
        const push = (MAP.apart - Math.hypot(b.x - a.x, b.y - a.y)) / 2 / d
        a.x -= dx * push
        a.y -= dy * push
        b.x += dx * push
        b.y += dy * push
        moved = true
      }
    for (const p of out) {
      const r = Math.hypot(p.x, p.y)
      if (r > rim) {
        p.x *= rim / r
        p.y *= rim / r
      }
    }
    if (!moved) break
  }
  return out
}

/** The ground under a point of the map, `x, y` px from its middle. */
export function groundAt(at: Spot, look: number, x: number, y: number, range: number, radius: number): Spot {
  const k = range / radius
  const s = Math.sin(look)
  const c = Math.cos(look)
  return { x: at.x - (x * c + y * s) * k, z: at.z + (x * s - y * c) * k }
}

/** The sign a tap means, or -1 for the ground. */
export function signAt(signs: readonly { x: number; y: number }[], x: number, y: number): number {
  let best = -1
  let far: number = MAP.tap
  signs.forEach((s, i) => {
    const d = Math.hypot(s.x - x, s.y - y)
    if (d <= far) [best, far] = [i, d]
  })
  return best
}
