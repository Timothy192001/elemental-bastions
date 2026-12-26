// What a city is to somebody walking about it, in three dimensions (pure: no DOM, no three.js). The flat colliders of
// the yard get a height, and the fortress's one big box per wall is taken apart into what it really is: a body to run
// into, a walk on top between kerb and parapet, a stair that climbs, and the landing at its head.
import type { FortressCollider, Walkway } from '../../city-details/walls-gates-towers/types.ts'
import { buildShapes, type BaseCollider, type Shape } from '../../walker/collide.ts'

export type HeightAt = (x: number, z: number) => number

/** The parts of a `CityPerimeter` (or any fortress module) that matter here. */
export interface FortressSite {
  colliders: readonly FortressCollider[]
  walkways: readonly Walkway[]
}

/** Everything that stands in a city: what `CityWorld` has. */
export interface CitySite {
  /** houses, stalls, props, trees ... : flat colliders, heights over the ground they stand on */
  yard: readonly BaseCollider[]
  fortress: FortressSite
  /** the ground's own height (left out: flat at 0) */
  groundAt?: HeightAt
}

/** Something upright: a plan shape from `lo` to `hi` (m). */
export interface CitySolid {
  shape: Shape
  lo: number
  hi: number
  /** a walker whose feet are this high goes over it */
  over: number
  /** false: the camera does not mind it (small things are looked through, kerbs looked over) */
  camera: boolean
  /** a gate's moving part: asked anew each time whether it is there, and how high */
  live?: FortressCollider
}

export interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Level ground above the yard. */
export interface Deck extends Rect {
  id: string
  y: number
}

/** A stair as a slope, from `y0` at `from` to `y1` at `to` along one axis. */
export interface Ramp extends Rect {
  id: string
  axis: 'x' | 'z'
  from: number
  to: number
  y0: number
  y1: number
}

export interface CitySolids {
  solids: CitySolid[]
  decks: Deck[]
  ramps: Ramp[]
  groundAt: HeightAt
}

export const SOLIDS = {
  /** a step this high is taken in the stride (m) */
  step: 0.5,
  /** nobody climbs a yard's own things, however low they are (m over their ground) */
  yardLeast: 1,
  /** things smaller than this both ways are looked through, not run from by the camera (m) */
  small: 1.3,
  /** the kerb along the walk stops feet as a rail this high would (m) */
  kerb: 0.9,
} as const

const rectShape = (r: Rect): Shape => buildShapes([{ kind: 'box', ...r }])[0]
const size = (s: Shape): number => Math.max(s.maxX - s.minX, s.maxZ - s.minZ)
export const inRect = (r: Rect, x: number, z: number): boolean => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ

export function rampHeight(r: Ramp, x: number, z: number): number {
  const u = ((r.axis === 'x' ? x : z) - r.from) / (r.to - r.from)
  return r.y0 + (r.y1 - r.y0) * Math.max(0, Math.min(1, u))
}

/** `front-1/wall` and `front-1/stair` belong together; a module on its own has no prefix. */
const moduleOf = (id: string): string => id.slice(0, id.lastIndexOf('/') + 1)

/** A box by its extent along `axis` and across it. */
const along = (axis: 'x' | 'z', a0: number, a1: number, c0: number, c1: number): Rect =>
  axis === 'x'
    ? { minX: Math.min(a0, a1), maxX: Math.max(a0, a1), minZ: Math.min(c0, c1), maxZ: Math.max(c0, c1) }
    : { minX: Math.min(c0, c1), maxX: Math.max(c0, c1), minZ: Math.min(a0, a1), maxZ: Math.max(a0, a1) }

export function buildCitySolids(site: CitySite): CitySolids {
  const groundAt = site.groundAt ?? (() => 0)
  const out: CitySolids = { solids: [], decks: [], ramps: [], groundAt }
  const add = (shape: Shape, lo: number, hi: number, more: Partial<CitySolid> = {}): void => void out.solids.push({ shape, lo, hi, over: hi - SOLIDS.step, camera: true, ...more })

  for (const shape of buildShapes(site.yard)) {
    const g = groundAt((shape.minX + shape.maxX) / 2, (shape.minZ + shape.maxZ) / 2)
    add(shape, -Infinity, g + shape.height, { over: g + Math.max(SOLIDS.yardLeast, shape.height), camera: size(shape) >= SOLIDS.small })
  }

  const { colliders, walkways } = site.fortress
  /** the box of a walkway's own module */
  const boxOf = (w: Walkway, kind: FortressCollider['kind']): FortressCollider | undefined => colliders.find((c) => c.kind === kind && moduleOf(c.id) === moduleOf(w.id))
  const done = new Set<FortressCollider>()
  /** landings by module: along which stretch the kerb is open */
  const open = new Map<string, Rect[]>()

  for (const w of walkways) {
    const box = w.kind === 'stair' ? boxOf(w, 'stair') : undefined
    const axis = Math.abs(w.to.x - w.from.x) > Math.abs(w.to.z - w.from.z) ? 'x' : 'z'
    if (!box || Math.abs(w.to[axis] - w.from[axis]) < 0.1) continue
    done.add(box)
    const cross = axis === 'x' ? 'z' : 'x'
    const [c0, c1] = [box.min[cross], box.max[cross]]
    out.ramps.push({ id: w.id, axis, from: w.from[axis], to: w.to[axis], y0: w.from.y, y1: w.to.y, ...along(axis, w.from[axis], w.to[axis], c0, c1) })
    // what the box has left beyond the last step is the landing
    const end = w.to[axis] > w.from[axis] ? box.max[axis] : box.min[axis]
    const landing = along(axis, w.to[axis], end, c0, c1)
    out.decks.push({ id: `${w.id}-landing`, y: w.to.y, ...landing })
    add(rectShape(landing), box.min.y, w.to.y)
    open.set(moduleOf(w.id), [...(open.get(moduleOf(w.id)) ?? []), landing])
  }

  for (const w of walkways) {
    const box = w.kind === 'deck' ? boxOf(w, 'wall') : undefined
    if (!box) continue // (towers and the gate's own deck have no way up)
    done.add(box)
    const axis = Math.abs(w.to.x - w.from.x) > Math.abs(w.to.z - w.from.z) ? 'x' : 'z'
    const cross = axis === 'x' ? 'z' : 'x'
    const H = w.from.y
    const [a0, a1] = [box.min[axis], box.max[axis]]
    // the parapet stands on the side where the walk leaves more of the wall's top free
    const lowGap = w.from[cross] - w.width / 2 - box.min[cross]
    const highGap = box.max[cross] - w.from[cross] - w.width / 2
    const parapetLow = lowGap > highGap
    const parapet: [number, number] = parapetLow ? [box.min[cross], box.min[cross] + lowGap] : [box.max[cross] - highGap, box.max[cross]]
    const kerb: [number, number] = parapetLow ? [box.max[cross] - highGap, box.max[cross]] : [box.min[cross], box.min[cross] + lowGap]
    add(rectShape(along(axis, a0, a1, box.min[cross], box.max[cross])), box.min.y, H)
    add(rectShape(along(axis, a0, a1, ...parapet)), box.min.y, box.max.y)
    out.decks.push({ id: w.id, y: H, ...along(axis, a0, a1, parapetLow ? parapet[1] : kerb[0], parapetLow ? kerb[1] : parapet[0]) })
    // the kerb, but for the heads of the stairs
    let runs: [number, number][] = [[a0, a1]]
    for (const l of open.get(moduleOf(w.id)) ?? []) {
      const [l0, l1] = axis === 'x' ? [l.minX, l.maxX] : [l.minZ, l.maxZ]
      runs = runs.flatMap(([p, q]): [number, number][] => [[p, Math.min(q, l0)], [Math.max(p, l1), q]])
    }
    for (const [p, q] of runs) if (q - p > 0.01) add(rectShape(along(axis, p, q, ...kerb)), H, H + SOLIDS.kerb, { over: H + SOLIDS.kerb, camera: false })
  }

  for (const c of colliders) {
    if (done.has(c)) continue
    const moves = c.kind === 'door' || c.kind === 'portcullis'
    if (!moves && !c.solid) continue
    add(rectShape({ minX: c.min.x, maxX: c.max.x, minZ: c.min.z, maxZ: c.max.z }), c.min.y, c.max.y, moves ? { live: c } : {})
  }
  return out
}
