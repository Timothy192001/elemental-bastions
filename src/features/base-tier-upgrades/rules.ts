// What each tier of the base adds to its yard, and where it goes. Pure: plain numbers out of the city's own plan. A spot is
// a wish; the thing stands on the nearest ground that is clear of everything there, of people, doors, streets and plots.
import { makeRng } from '../../bases/core/index.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints, type CityPlanFull } from '../../bases/integration/city-details/plan.ts'
import { distanceToPolygon, distanceToSegment, type BaseLayout, type Point, type WalkPath } from '../../bases/layout/index.ts'
import type { PolyCollider, Shape } from '../../bases/walker/index.ts'

export type Tier = 1 | 2 | 3
/** The Citadel's level (1..10) from which the yard is of tier 2 and of tier 3. */
export const FROM = { 2: 4, 3: 8 } as const

/** A level that cannot be read is a starter's. */
export const tierOf = (level: unknown): Tier => (typeof level !== 'number' || !(level >= FROM[2]) ? 1 : level >= FROM[3] ? 3 : 2)

// ---- what stands

export type Kind = 'lantern' | 'brazier' | 'banner'
export interface Stand extends Point { kind: Kind; yaw: number }

/** Radius of the foot, solid to whoever walks there, and the height (m). */
export const FOOT: Readonly<Record<Kind, { r: number; height: number }>> = {
  lantern: { r: 0.36, height: 2.9 },
  brazier: { r: 0.56, height: 1.5 },
  banner: { r: 0.34, height: 4.6 },
}

/** `to`: where along the avenue it looks. */
const pair = (kind: Kind, from: 2 | 3, x: number, z: number, to: number) => [-1, 1].map((s) => ({ kind, from, x: s * x, z, to }))
const WISHES = [
  // the yard's four corners
  ...pair('lantern', 2, 16.5, -21.5, 2), ...pair('lantern', 2, 16.8, 25.5, 2),
  // the way up to the Citadel, and the way in from the War Gate
  ...pair('brazier', 3, 4.4, -22.2, -10), ...pair('brazier', 3, 4.4, 28.2, 40),
  ...pair('banner', 3, 4.6, -19.6, 60), ...pair('banner', 3, 4.6, 24.6, 60),
]

/** Metres kept free from a thing's edge. A walker is 0.8 m wide. */
export const KEEP = { solid: 0.85, street: 0.15, door: 1.1, person: 0.75, way: 0.6, plot: 3.6, spawn: 2.5, wall: 0.8 } as const
/** The farthest a thing may stand from its wish (m); without a place by then it is left out. */
export const REACH = 5

/** Ground that other features have for their own at fixed places: circles. */
export const OTHERS: readonly (Point & { r: number })[] = [
  { x: -14, z: 0, r: 4 }, { x: 12.5, z: -4.5, r: 3.6 }, { x: 23.6, z: -15.4, r: 2.4 }, { x: 7, z: 16.6, r: 2.4 }, // daily stall, monument, dummy, Chronicle
  { x: -8.5, z: -7, r: 2.4 }, { x: 13.6, z: 1.2, r: 1.8 }, { x: 7.5, z: -8, r: 1.3 }, // bell, bench, perch
  { x: -9, z: 32.4, r: 1.6 }, { x: 9, z: 32.4, r: 1.6 }, { x: -15.2, z: 12.6, r: 1.6 }, { x: 15.4, z: 12.5, r: 1.6 }, // fire bowls
  ...[-1, 1].flatMap((s) => [
    { x: s * 5.6, z: 21, r: 1.4 }, { x: s * 7, z: 13, r: 1.8 }, // bought decorations
    { x: s * 5, z: -7.6, r: 0.9 }, { x: s * 5, z: 11.6, r: 0.9 }, // the market's standards
    { x: s * 6.5, z: 25, r: 0.9 }, { x: s * 12.5, z: 25, r: 0.9 }, { x: s * 9, z: -11, r: 0.9 }, // the squads' standards
  ]),
]

/** `shapes`: what the walker bumps into in the outpost, without our own. */
export function arrange(plan: CityPlanFull, tier: Tier, shapes: readonly Shape[]): Stand[] {
  const { layout } = plan
  const { inner } = layout.walls
  const folk = outpostWaypoints(plan)
  const byId = new Map(folk.map((w) => [w.id, w]))
  const ways = folk.flatMap((w) => (w.links ?? []).flatMap((id) => (byId.has(id) ? [[w, byId.get(id)!] as const] : [])))
  const solids = shapes.map((s) => s.pts.map(([x, z]) => ({ x, z })))
  const out: Stand[] = []
  const clear = (x: number, z: number, r: number): boolean => {
    const away = (q: Point, room: number): boolean => Math.hypot(q.x - x, q.z - z) >= r + room
    return x > inner.minX + r + KEEP.wall && x < inner.maxX - r - KEEP.wall && z > inner.minZ + r + KEEP.wall && z < inner.maxZ - r - KEEP.wall &&
      layout.paths.every((p) => distanceToSegment(p.start, p.end, x, z) >= p.width / 2 + r + KEEP.street) &&
      [...plan.points, ...layout.interactions].every((q) => away(q, KEEP.door)) && folk.every((q) => away(q, KEEP.person)) &&
      ways.every(([a, b]) => distanceToSegment(a, b, x, z) >= r + KEEP.way) &&
      OTHERS.every((o) => away(o, o.r)) && plots.every((o) => away(o, KEEP.plot)) && away(spawn, KEEP.spawn) &&
      out.every((o) => away(o, FOOT[o.kind].r + KEEP.solid)) && solids.every((a) => distanceToPolygon(a, x, z) >= r + KEEP.solid)
  }
  for (const w of WISHES) {
    if (tier < w.from) continue
    const { r } = FOOT[w.kind]
    search: for (let far = 0; far <= REACH; far += 0.5) {
      for (let i = 0, n = far ? 24 : 1; i < n; i++) {
        // (outward first, mirrored left and right, so that pairs stay pairs wherever they can)
        const a = (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 12
        const x = w.x + Math.sign(w.x) * Math.cos(a) * far
        const z = w.z + Math.sin(a) * far
        if (!clear(x, z, r)) continue
        out.push({ kind: w.kind, x, z, yaw: w.kind === 'banner' ? 0 : Math.atan2(-x, w.to - z) })
        break search
      }
    }
  }
  return out
}

export function solidOf(s: Stand): PolyCollider {
  const { r, height } = FOOT[s.kind]
  return { kind: 'poly', height, points: Array.from({ length: 8 }, (_, i) => [s.x + Math.sin((i / 8) * Math.PI * 2) * r, s.z + Math.cos((i / 8) * Math.PI * 2) * r] as const) }
}

// ---- what lies

/** Half the width of the walkway on the avenue and on the side streets, the joint between two stones, the trim's band. */
export const WALK = { avenue: 1.75, street: 1.3, joint: 0.045, band: 0.3, line: 0.06 } as const
/** The round inlays on the avenue at tier 3. */
export const MEDALLIONS: readonly (Point & { r: number })[] = [{ x: 0, z: 17.5, r: 1.6 }, { x: 0, z: -11.5, r: 1.6 }]

export type Stone = 'flag' | 'band' | 'line'
/** A flat stone: its middle, half its sides along x and z. `shade` 0..1 is its own among its like. */
export interface Slab extends Point { hx: number; hz: number; what: Stone; shade: number }

const halfOf = (p: WalkPath): number => (p.id.startsWith('avenue') ? WALK.avenue : WALK.street)

/** The walkways' stones, none of them under anything that stands (`shapes`). Tier 2 has gaps where earth shows through;
 *  tier 3 is whole, with a dressed border and a metal line in it. */
export function walkways(layout: BaseLayout, tier: Tier, shapes: readonly Shape[]): Slab[] {
  if (tier === 1) return []
  const out: Slab[] = []
  const solids = shapes.filter((s) => (s.height ?? 1) > 0.2).map((s) => ({ s, area: s.pts.map(([x, z]) => ({ x, z })) }))
  const bare = (b: Slab): boolean => !solids.some(({ s, area }) =>
    s.minX < b.x + b.hx && s.maxX > b.x - b.hx && s.minZ < b.z + b.hz && s.maxZ > b.z - b.hz && distanceToPolygon(area, b.x, b.z) < Math.min(b.hx, b.hz) + 0.05)
  const avenue = layout.paths.filter((p) => p.id.startsWith('avenue'))
  const minZ = Math.min(...avenue.map((p) => p.end.z))
  const maxZ = Math.max(...avenue.map((p) => p.end.z))
  const runs = [
    { from: minZ, to: maxZ, at: 0, along: 'z' as const, half: WALK.avenue },
    ...layout.paths.filter((p) => !p.id.startsWith('avenue')).map((p) => {
      return { from: Math.sign(p.end.x) * WALK.avenue, to: p.end.x, at: p.start.z, along: 'x' as const, half: halfOf(p) }
    }),
  ]
  runs.forEach((run, n) => {
    // (a stream of its own for each, so that one more stone here moves none there)
    const rnd = makeRng(layout.seed * 811 + n * 97 + 5)
    const length = Math.abs(run.to - run.from)
    const way = Math.sign(run.to - run.from)
    const put = (s: number, across: number, hs: number, ha: number, what: Stone, shade: number): void => {
      const along = run.from + way * s
      const b: Slab = run.along === 'z' ? { x: across, z: along, hx: ha, hz: hs, what, shade } : { x: along, z: run.at + across, hx: hs, hz: ha, what, shade }
      if (bare(b)) out.push(b)
    }
    for (let s = 0; s < length - 0.2;) {
      const deep = Math.min(length - s, 0.62 + rnd() * 0.34)
      const count = run.half > 1.5 ? 4 : 3
      const cuts = Array.from({ length: count }, () => 0.75 + rnd() * 0.5)
      const all = cuts.reduce((a, b) => a + b, 0)
      let across = -run.half
      cuts.forEach((c, i) => {
        const wide = (c / all) * run.half * 2
        const shade = rnd()
        const gone = rnd() < (i === 0 || i === count - 1 ? 0.16 : 0.03)
        if (tier === 3 || !gone) put(s + deep / 2, across + wide / 2, (deep - WALK.joint) / 2, (wide - WALK.joint) / 2, 'flag', shade)
        across += wide
      })
      s += deep
    }
    if (tier < 3) return
    for (const side of [-1, 1]) {
      // the border opens where a side street comes in, and turns into that street's own
      const mouths = run.along === 'x' ? [] : runs.filter((r) => r.along === 'x' && Math.sign(r.to) === side)
        .map((r) => [r.at - run.from - r.half - WALK.band, r.at - run.from + r.half + WALK.band] as const).sort((a, b) => a[0] - b[0])
      let start = 0
      for (const [a, b] of [...mouths, [length, length] as const]) {
        const long = a - start
        const pieces = Math.max(1, Math.round(long / 1.15))
        for (let i = 0; long > 0.1 && i < pieces; i++) {
          const s = start + ((i + 0.5) * long) / pieces
          const shade = rnd()
          put(s, side * (run.half + WALK.band / 2), (long / pieces - WALK.joint) / 2, WALK.band / 2, 'band', shade)
          put(s, side * (run.half + WALK.band / 2), long / pieces / 2, WALK.line / 2, 'line', shade)
        }
        start = b
      }
    }
  })
  return out
}

// ---- the stalls' awnings

export interface Stall extends Point { yaw: number; scale: number }

/** An awning before a stall in the stall's own metres (+z faces the buyer): from over its roof's front edge out over the
 *  buyers, stayed from the sign above it, with no post on the ground. Its lip is above everybody's head. */
export function awningOf(scale: number): { half: number; back: number; front: number; high: number; low: number } {
  return { half: 1.42 * scale, back: 1.05 * scale, front: 1.2 * scale + 1.35, high: 2.88 * scale, low: Math.max(2.45, 2.12 * scale) }
}
