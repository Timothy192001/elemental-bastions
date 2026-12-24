// What the tour has to know of a city, as plain numbers (pure: no DOM, no three.js). `matchCityTourSite` is the walled
// city the game draws in a match, `layoutTourSite` a `BaseLayout`; any other city hands over a `TourSite` of its own.
//
// x and z are world metres and yaw is the game's (0 looks along +z). Heights are metres over the city's floor.
import { CITY, at, cityLots, gateHouses, landmarks, palaceSpot, wallRuns, wallTowerAngles } from '../../../game/base-plan.ts'
import { LAYOUTS, type ElementId } from '../../../game/elements.ts'
import { heightAt } from '../../../game/terrain.ts'
import { FACTION_NAMES, toElement, type FactionId } from '../../core/index.ts'
import { distanceToPolygon, octagon, zoneOf, type BaseLayout, type Point, type Polygon } from '../../layout/index.ts'

/** Something the camera must not fly into. */
export interface TourBlock {
  /** Its outline, convex. */
  area: Polygon
  top: number
  /** Clear below this (the span over a gate); left out, it stands on the floor. */
  base?: number
}

export interface TourSite {
  faction: FactionId
  /** Written on the pictures. */
  name: string
  floorY: number
  center: Point
  /** From the middle to the outside of the walls. */
  radius: number
  wallTop: number
  /** The War Gate. `yaw` looks out of the city, `clear` is the height under its span. With `open: false` (a door hangs
   *  in it) the tour starts just inside. */
  gate: Point & { yaw: number; clear: number; open: boolean }
  market: Point
  forge: Point
  /** The faction's great building, or the wonder in the middle of the city. */
  landmark: Point & { radius: number; top: number; name: string }
  blocks: readonly TourBlock[]
  /** The ground's height in the world; left out, it is `floorY` everywhere. */
  groundAt?: (x: number, z: number) => number
}

/** How high the camera must be at a place to be clear of everything, over the floor. `y` is where it would fly:
 *  under a span it may stay. */
export type Ceiling = (x: number, z: number, y: number) => number

/** `pad`: how near a block's side still counts as over it. */
export function ceilingOf(site: TourSite, pad = 1.2): Ceiling {
  const near = site.blocks.map((b) => {
    const x = b.area.reduce((s, p) => s + p.x, 0) / b.area.length
    const z = b.area.reduce((s, p) => s + p.z, 0) / b.area.length
    const r = Math.max(...b.area.map((p) => Math.hypot(p.x - x, p.z - z))) + pad
    return { b, x, z, rr: r * r }
  })
  return (x, z, y) => {
    let top = site.groundAt ? site.groundAt(x, z) - site.floorY : 0
    for (const n of near) {
      if (n.b.top <= top || (n.b.base !== undefined && y < n.b.base - 0.5)) continue
      const dx = x - n.x
      const dz = z - n.z
      if (dx * dx + dz * dz < n.rr && distanceToPolygon(n.b.area, x, z) < pad) top = n.b.top
    }
    return top
  }
}

/** An upright box `w` across and `d` deep, turned to face `yaw`. */
export function turnedBlock(x: number, z: number, yaw: number, w: number, d: number, top: number, base?: number): TourBlock {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const p = (lx: number, lz: number): Point => ({ x: x + c * lx + s * lz, z: z - s * lx + c * lz })
  const area = [p(-w / 2, -d / 2), p(w / 2, -d / 2), p(w / 2, d / 2), p(-w / 2, d / 2)]
  return base === undefined ? { area, top } : { area, top, base }
}

const LANDMARK: Readonly<Record<FactionId, { name: string; top: number }>> = {
  stone: { name: 'The Stone Citadel', top: 21 },
  flame: { name: 'The Flame Citadel', top: 21 },
  gale: { name: 'The Sky Temple', top: 33 },
  tide: { name: 'The Ice Palace', top: 27 },
}

/** How far the towers' and the gatehouse's roofs reach over the wall's top. */
const ROOFS: Readonly<Record<ElementId, { tower: number; gate: number }>> = {
  earth: { tower: 9, gate: 10.5 },
  fire: { tower: 9, gate: 10.5 },
  air: { tower: 12, gate: 14.5 },
  water: { tower: 13, gate: 17 },
}

/** The faction's walled city as the game's world draws it. The market and the forge are where the walkable hub puts them:
 *  either side of the avenue's end. Say `gate: 'shut'` where a door hangs in the gateway. */
export function matchCityTourSite(faction: FactionId, o: { gate?: 'open' | 'shut'; name?: string } = {}): TourSite {
  const el = toElement(faction)
  const lay = LAYOUTS[el]
  const { yaw } = lay
  const wallH = CITY.wallH[el]
  const roofs = ROOFS[el]
  const go = (deg: number, r: number): Point => {
    const p = at(yaw + (deg * Math.PI) / 180, r)
    return { x: lay.x + p.x, z: lay.z + p.z }
  }
  const put = (p: Point, a: number, w: number, d: number, top: number, base?: number): TourBlock =>
    turnedBlock(lay.x + p.x, lay.z + p.z, a, w, d, top, base)

  const blocks: TourBlock[] = []
  for (const run of wallRuns(yaw)) {
    const n = Math.ceil(((run.a1 - run.a0) * CITY.wallR) / 6)
    const da = (run.a1 - run.a0) / n
    for (let i = 0; i < n; i++) {
      const a = run.a0 + da * (i + 0.5)
      blocks.push(put(at(a, CITY.wallR), a, da * CITY.wallR + 0.6, CITY.wallThick + 1.5, wallH + 2))
    }
  }
  for (const a of wallTowerAngles(yaw)) blocks.push(put(at(a, CITY.wallR), a, CITY.towerSize + 2, CITY.wallThick + 4, wallH + roofs.tower))
  for (const h of gateHouses(yaw)) blocks.push(put(h, h.a, CITY.gateHouse + 1, CITY.wallThick + 4.8, wallH + roofs.gate))
  const clear = 8
  blocks.push(put(at(yaw, CITY.wallR), yaw, CITY.gateHalf * 2 + 1.2, CITY.wallThick + 1.4, wallH + 5, clear))
  for (const l of cityLots(el, yaw)) blocks.push(put(l, l.a, l.w + 1.4, l.d + 1.4, 8))
  const palace = palaceSpot(yaw)
  const { name, top } = LANDMARK[faction]
  blocks.push(put(palace, palace.a, CITY.palace.w + 2.5, CITY.palace.d + 4, top + 1))
  for (const m of landmarks(el, yaw)) blocks.push(put(m, m.a, 9, 8, m.kind === 'pagoda' ? 24 : 14))
  blocks.push({ area: octagon(lay.x, lay.z, 1.6), top: 6 })

  return {
    faction,
    name: o.name ?? `${FACTION_NAMES[faction]} Bastion`,
    floorY: heightAt(lay.x, lay.z),
    center: { x: lay.x, z: lay.z },
    radius: CITY.wallR + CITY.wallThick / 2,
    wallTop: wallH + 2,
    gate: { ...go(0, CITY.wallR), yaw, clear, open: o.gate !== 'shut' },
    market: go(38, 13.6),
    forge: go(-39, 13.7),
    landmark: { x: lay.x + palace.x, z: lay.z + palace.z, radius: CITY.palace.w / 2 + 2, top, name },
    blocks,
    groundAt: heightAt,
  }
}

/** A `BaseLayout`, standing with its middle at `origin`. Its gate faces +z. */
export function layoutTourSite(
  layout: BaseLayout,
  o: { gate?: 'open' | 'shut'; name?: string; origin?: { x: number; y: number; z: number } } = {},
): TourSite {
  const { x: ox, y: floorY, z: oz } = o.origin ?? { x: 0, y: 0, z: 0 }
  const move = (p: Point): Point => ({ x: p.x + ox, z: p.z + oz })
  const { walls, solids, faction } = layout
  const keep = solids.find((s) => s.id === 'keep')
  const keepAt = zoneOf(layout, 'citadel').centre
  const top = keep?.height ?? 12
  const { gateOpening: g } = walls
  return {
    faction,
    name: o.name ?? `${FACTION_NAMES[faction]} Base`,
    floorY,
    center: { x: ox, z: oz },
    radius: Math.max(walls.outer.maxX, walls.outer.maxZ),
    wallTop: walls.height,
    gate: { ...move({ x: (g.minX + g.maxX) / 2, z: (g.minZ + g.maxZ) / 2 }), yaw: 0, clear: walls.height, open: o.gate !== 'shut' },
    market: move(zoneOf(layout, 'marketplace').centre),
    forge: move(zoneOf(layout, 'workshop').centre),
    landmark: { ...move(keepAt), radius: 8, top, name: 'The Citadel' },
    blocks: [
      ...walls.segments.map((s) => ({ area: s.area.map(move), top: walls.height })),
      ...solids.map((s) => ({ area: s.area.map(move), top: s.height })),
    ],
  }
}
