// Where the banners hang (pure). The walls' yard side is a row of blind arches; `walls-gates-towers` hangs stiff cloth in
// every second one and leaves the others bare: ours go there. The outpost's plaza has no banners of its own.
import { perimeterFromLayout, planPerimeter } from '../../bases/city-details/walls-gates-towers/index.ts'
import type { BaseLayout } from '../../bases/layout/index.ts'

export interface Hang {
  x: number
  /** the bar's height */
  y: number
  z: number
  /** the way its face looks: 0 is +z */
  yaw: number
}

/** The two views of the city: how high their walls are and how many watchtowers a side (`CityWorld.makeDistrict`). */
export const VIEWS = {
  outpost: { height: 5, watchtowers: 1 },
  city: { height: 9, watchtowers: 3 },
} as const
export type ViewId = keyof typeof VIEWS

export const WALL_CLOTH = {
  width: 1.5,
  /** its length, as a share of the wall's height */
  drop: 0.56,
  /** the bar under the string course, and in front of it (m) */
  under: 0.68,
  out: 0.2,
  /** metres of wall to an arch (`drawWall`) */
  arch: 4,
} as const

export const POLE_CLOTH = { width: 1.35, length: 3, top: 4.9 } as const

/** Every bare arch on the yard side. Walls of an uneven number of arches have one in their middle. */
export function bareArches(layout: BaseLayout, view: ViewId): Hang[] {
  const { height, watchtowers } = VIEWS[view]
  const out: Hang[] = []
  for (const m of planPerimeter(perimeterFromLayout(layout, { height, watchtowers }))) {
    if (m.kind !== 'wall') continue
    const n = Math.max(1, Math.round(m.length / WALL_CLOTH.arch))
    const back = layout.walls.thickness / 2 + WALL_CLOTH.out
    const c = Math.cos(m.yaw)
    const s = Math.sin(m.yaw)
    for (let i = 0; i < n; i += 2) {
      const along = -m.length / 2 + ((i + 0.5) * m.length) / n
      out.push({ x: m.x + along * c - back * s, y: height - WALL_CLOTH.under, z: m.z - along * s - back * c, yaw: m.yaw + Math.PI })
    }
  }
  return out
}

/** What hangs on a wall already, and how wide it is. */
export interface Hung {
  x: number
  z: number
  wide: number
}

/** `most` of them, spread evenly over the whole round, and none behind what hangs there already (the city's ivy). */
export function wallBanners(layout: BaseLayout, view: ViewId, most: number, hung: readonly Hung[] = []): Hang[] {
  const all = bareArches(layout, view).filter((h) => hung.every((o) => Math.hypot(o.x - h.x, o.z - h.z) > (o.wide + WALL_CLOTH.width) / 2))
  if (all.length <= most) return all
  return Array.from({ length: most }, (_, i) => all[Math.floor(((i + 0.5) * all.length) / most)])
}

/** Four standards at the corners of the outpost's market, off the avenue and off everybody's way. */
export function plazaBanners(): Hang[] {
  return [[-5, -7.6], [5, -7.6], [-5, 11.6], [5, 11.6]].map(([x, z]) => ({ x, y: POLE_CLOTH.top, z, yaw: 0 }))
}
