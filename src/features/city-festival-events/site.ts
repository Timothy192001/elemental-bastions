// Where everything stands (pure): the chest in the middle of the plaza, the crowd in rings round it, the lantern poles along
// the avenue. Laid out on the ground as it is now, for players build on it and other features stand there too.
import { clamp, makeRng } from '../../bases/core/index.ts'
import { distanceToSegment, type Point } from '../../bases/layout/index.ts'
import { pushOut, type BaseCollider, type InteractionPoint, type PolyCollider, type Shape } from '../../bases/walker/index.ts'

export type YardView = 'outpost' | 'city'

export const SITE = {
  /** The outpost's crossing lies between the market's stalls; in the Giant City the middle is the centrepiece's, and the
   *  chest stands before it. The townsfolk pass neither. */
  chest: { outpost: { x: 0, z: 7.2 }, city: { x: 0, z: 13.2 } },
  /** half the plinth (m), and how near one comes to open it (from its middle) */
  plinth: 0.95,
  range: 3.1,
  /** the avenue stays open for this far to either side of its middle */
  lane: 1.7,
  /** the crowd's rings, the room each of them takes, and the room between two */
  rings: [3.1, 4.2, 5.3, 6.4, 7.6, 8.9, 10.3],
  person: 0.36,
  gap: 1.05,
  /** the player is not hemmed in */
  player: 1.6,
  poleX: 6.3,
  poles: { outpost: [17.4, 10.6, 4.4], city: [19, 12.6, 2.6] },
  pole: 0.24,
  poleHeight: 5.2,
  /** how far a cord hangs through, as a share of its length */
  sag: 0.085,
} as const

/** Where players may put a statue or a brazier (`base-customization-props`, "Plaza"): it comes after us. */
const PADS = [{ x: 7, z: 13, r: 1.3 }, { x: -7, z: 13, r: 1.3 }, { x: 5.6, z: 21, r: 1 }, { x: -5.6, z: 21, r: 1 }]

export interface Seat extends Point { yaw: number }
/** A cord from pole to pole, by their numbers. */
export type Span = readonly [number, number]
export interface Layout { chest: Point; seats: Seat[]; poles: Point[]; spans: Span[] }

export interface Ground {
  view: YardView
  seed: number
  /** how many come */
  people: number
  /** what stands there, without our own */
  shapes: readonly Shape[]
  /** the townsfolk's ways */
  ways: readonly (readonly [Point, Point])[]
  /** doors, signposts and what else has a prompt */
  points: readonly Pick<InteractionPoint, 'x' | 'z'>[]
  player: Point | null
}

const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z)

function clear(g: Ground, p: Point, r: number): boolean {
  const at = pushOut(g.shapes, p.x, p.z, r)
  return at.free && at.x === p.x && at.z === p.z
}
const offWays = (g: Ground, p: Point, r: number): boolean => g.ways.every(([a, b]) => distanceToSegment(a, b, p.x, p.z) >= r)

/** The nearest place to `p` that will do, looked for in growing rings; null if there is none within `reach`. */
function near(p: Point, reach: number, good: (p: Point) => boolean): Point | null {
  if (good(p)) return { ...p }
  for (let r = 0.5; r <= reach; r += 0.5) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const q = { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r }
    if (good(q)) return q
  }
  return null
}

export function layOut(g: Ground): Layout {
  const rnd = makeRng(g.seed * 7723 + (g.view === 'city' ? 91 : 17))
  const want = SITE.chest[g.view]
  const chest = near(want, 6, (p) => clear(g, p, SITE.plinth + 0.9) && offWays(g, p, SITE.plinth + 0.9)) ?? { ...want }

  const poles: Point[] = []
  const spans: Span[] = []
  // west and east in pairs, joined across the avenue and along it; a pole without a place takes its cords along
  let before: readonly [number, number] | null = null
  for (const z of SITE.poles[g.view]) {
    const pair = [-1, 1].map((side) => near({ x: side * SITE.poleX, z }, 1.5, (p) => clear(g, p, SITE.pole + 0.5) && offWays(g, p, SITE.pole + 0.5)
      && PADS.every((q) => far(p, q) > q.r + SITE.pole + 0.3) && g.points.every((q) => far(p, q) > 1) && far(p, chest) > 2.5))
    const [l, r] = pair.map((p) => (p ? poles.push(p) - 1 : -1))
    if (l >= 0 && r >= 0) spans.push([l, r])
    if (before) for (const [a, b] of [[before[0], l], [before[1], r]]) if (a >= 0 && b >= 0) spans.push([a, b])
    before = [l, r]
  }

  const seats: Seat[] = []
  for (const ring of SITE.rings) {
    const n = Math.floor((ring * Math.PI * 2) / 1.25)
    const turn = rnd() * Math.PI * 2
    // round about in big steps, so that a ring which is not filled is not full on one side only
    const by = [7, 5, 3, 2, 1].find((k) => n % k !== 0 || k === 1)!
    for (let i = 0; i < n && seats.length < g.people; i++) {
      const a = turn + ((((i * by) % n) + (rnd() - 0.5) * 0.3) / n) * Math.PI * 2
      const r = ring + (rnd() - 0.5) * 0.35
      const p = { x: chest.x + Math.sin(a) * r, z: chest.z + Math.cos(a) * r }
      if (Math.abs(p.x) < SITE.lane + SITE.person || !clear(g, p, SITE.person + 0.2) || !offWays(g, p, 1.1)) continue
      if (seats.some((q) => far(p, q) < SITE.gap) || poles.some((q) => far(p, q) < 0.9) || PADS.some((q) => far(p, q) < q.r + 0.4)) continue
      if (g.points.some((q) => far(p, q) < 1.3) || (g.player && far(p, g.player) < SITE.player)) continue
      seats.push({ ...p, yaw: Math.atan2(chest.x - p.x, chest.z - p.z) })
    }
  }
  return { chest, seats, poles, spans }
}

const round = (p: Point, r: number, height: number, n = 8): PolyCollider => ({
  kind: 'poly', height,
  points: Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2
    return [p.x + Math.sin(a) * r, p.z + Math.cos(a) * r] as const
  }),
})

/** What the player bumps into. */
export function solidsOf(l: Layout, parts: { chest: boolean; party: boolean }): BaseCollider[] {
  const { plinth, person, pole, poleHeight } = SITE
  return [
    ...(parts.chest ? [{ kind: 'box' as const, minX: l.chest.x - plinth, maxX: l.chest.x + plinth, minZ: l.chest.z - plinth * 0.8, maxZ: l.chest.z + plinth * 0.8, height: 1.3 }] : []),
    ...(parts.party ? [...l.poles.map((p) => round(p, pole, poleHeight)), ...l.seats.map((p) => round(p, person, 1.7, 6))] : []),
  ]
}

/** Does something stand now where we do? Then it is laid out anew. */
export function blocked(l: Layout, shapes: readonly Shape[], parts: { chest: boolean; party: boolean }): boolean {
  const hit = (p: Point, r: number): boolean => {
    const at = pushOut(shapes, p.x, p.z, r)
    return !at.free || at.x !== p.x || at.z !== p.z
  }
  return (parts.chest && hit(l.chest, SITE.plinth)) || (parts.party && (l.seats.some((p) => hit(p, SITE.person)) || l.poles.some((p) => hit(p, SITE.pole))))
}

/** A point of a hanging cord, `t` 0..1 from pole to pole; writes into `out`. */
export function cordAt(a: Point, b: Point, t: number, out: { x: number; y: number; z: number }): void {
  const k = clamp(t, 0, 1)
  out.x = a.x + (b.x - a.x) * k
  out.z = a.z + (b.z - a.z) * k
  out.y = SITE.poleHeight - 0.12 - Math.hypot(b.x - a.x, b.z - a.z) * SITE.sag * 4 * k * (1 - k)
}
