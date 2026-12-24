// What the hub's walker stands on and runs into (pure: no DOM, no three.js). The city's floor is flat; stairs, walls and
// platforms are decks laid over it. Heights are metres above that floor.
import { type BaseCollider, type Shape, buildShapes } from '../../walker/index.ts'

export type HubSurface = 'grass' | 'dirt' | 'stone' | 'wood' | 'water' | 'lavaRock'

/** Something to walk on: a convex polygon, level or sloping evenly from `y0` to `y1`. */
export interface Deck {
  points: readonly (readonly [number, number])[]
  y0: number
  y1: number
  /** A slope starts at `from` and rises along the unit `dir` for `run` metres (left out: level at `y0`). */
  slope?: { from: readonly [number, number]; dir: readonly [number, number]; run: number }
  surface: HubSurface
}

/** Something to run into. `height` is where it ends for the camera; `low` things also end there for a body, which can
 *  jump over them or stand on a deck laid on top; `thin` ones (a post, a lantern) do not push the camera in. */
export type HubSolid = BaseCollider & { low?: boolean; thin?: boolean }

export const GROUND = {
  /** the highest step feet take without a jump, and the deepest they follow down without falling (m) */
  step: 0.45,
  drop: 0.5,
  /** shapes further away than this from a step's start cannot matter to it (m) */
  reach: 2,
} as const

interface ReadyDeck extends Deck {
  shape: Shape
}

const over = (s: Shape, x: number, z: number): boolean => {
  if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) return false
  for (let i = 0; i < s.pts.length; i++) {
    const a = s.pts[i]
    const b = s.pts[(i + 1) % s.pts.length]
    if (((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * s.side < -1e-9) return false
  }
  return true
}

export class HubGround {
  /** what the camera keeps clear of */
  readonly shapes: readonly Shape[]
  private readonly solids: readonly { shape: Shape; low: boolean }[]
  private readonly decks: readonly ReadyDeck[]

  constructor(solids: readonly HubSolid[], decks: readonly Deck[] = []) {
    const all = buildShapes(solids)
    this.shapes = all.filter((_, i) => !solids[i].thin)
    this.solids = all.map((shape, i) => ({ shape, low: solids[i].low === true }))
    const made = buildShapes(decks.map((d) => ({ kind: 'poly', points: d.points })))
    this.decks = decks.map((d, i) => ({ ...d, shape: made[i] }))
  }

  private static top(d: Deck, x: number, z: number): number {
    if (!d.slope) return d.y0
    const { from, dir, run } = d.slope
    const t = ((x - from[0]) * dir[0] + (z - from[1]) * dir[1]) / run
    return d.y0 + (d.y1 - d.y0) * Math.max(0, Math.min(1, t))
  }

  private under(x: number, z: number, feet: number): ReadyDeck | null {
    let best: ReadyDeck | null = null
    let y = 0
    for (const d of this.decks) {
      if (!over(d.shape, x, z)) continue
      const top = HubGround.top(d, x, z)
      if (top <= feet + GROUND.step && top >= y) {
        best = d
        y = top
      }
    }
    return best
  }

  /** The height somebody whose feet are at `feet` stands on here (0 = the city's floor). */
  heightAt(x: number, z: number, feet: number): number {
    const d = this.under(x, z, feet)
    return d ? HubGround.top(d, x, z) : 0
  }

  /** What is underfoot there; null on the city's own floor. */
  surfaceAt(x: number, z: number, feet: number): HubSurface | null {
    return this.under(x, z, feet)?.surface ?? null
  }

  /** How steep it is there (metres up a metre). */
  slopeAt(x: number, z: number, feet: number): number {
    const d = this.under(x, z, feet)
    return d?.slope ? Math.abs(d.y1 - d.y0) / d.slope.run : 0
  }

  /** What stops a body whose feet are at `feet`, near a place. `out` is filled and given back. */
  wallsFor(x: number, z: number, feet: number, out: Shape[] = []): Shape[] {
    out.length = 0
    const r = GROUND.reach
    for (const { shape: s, low } of this.solids) {
      if (x < s.minX - r || x > s.maxX + r || z < s.minZ - r || z > s.maxZ + r) continue
      if (low && s.height <= feet + GROUND.step) continue
      out.push(s)
    }
    return out
  }
}
