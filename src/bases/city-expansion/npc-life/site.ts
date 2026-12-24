// Where the people live and what they do there (pure): stations for the four trades, strolls and meeting places for the
// citizens, and the ways between them.
import { makeRng, type FactionId } from '../../core/index.ts'
import { isWalkable, zoneOf, type BaseLayout, type ZoneId } from '../../layout/index.ts'
import { namesFor } from './dialogue.ts'
import type { CitySite, Person, Point, Station } from './types.ts'

/** Room a citizen needs. */
export const BODY = 0.42
/** How near a wall they may brush by. */
export const BRUSH = 0.36

const DISTRICTS: readonly ZoneId[] = ['spawn-plaza', 'marketplace', 'training-ground', 'workshop', 'arena', 'war-gate', 'citadel']

/** The starter base as a home for its people. Another city makes a `CitySite` of its own. */
export function siteFromLayout(layout: BaseLayout): CitySite {
  const walkable = (x: number, z: number, radius: number): boolean => isWalkable(layout, x, z, radius)
  /** The nearest free spot, on a widening spiral. */
  const free = (x: number, z: number): Point => {
    for (let i = 0; i < 160; i++) {
      const r = 0.16 * Math.sqrt(i) * 2
      const a = i * 2.399963
      const p = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }
      if (walkable(p.x, p.z, BODY + 0.1)) return p
    }
    return { x: layout.spawn.x, z: layout.spawn.z }
  }
  const at = (x: number, z: number, yaw: number, act: Station['act'], least: number, most: number): Station => ({ ...free(x, z), yaw, act, stay: [least, most] })
  const npc = (id: string): (typeof layout.npcs)[number] => layout.npcs.find((n) => n.id === id) ?? { ...layout.spawn, role: 'guide' }
  const spot = (id: string): Point & { yaw: number } => layout.interactions.find((n) => n.id === id) ?? layout.spawn

  // (right up to the anvil: the hammer reaches 0.7 m)
  const smith = { ...npc('smith') }
  const anvil = layout.solids.find((o) => o.id === 'anvil')
  if (anvil) {
    const xs = anvil.area.map((p) => p.x)
    smith.x = smith.x > xs[0] ? Math.max(...xs) + BODY + 0.13 : Math.min(...xs) - BODY - 0.13
  }
  const door = spot('smithy-door')
  const trainer = npc('trainer')
  const market = zoneOf(layout, 'marketplace')
  // (toward the plaza, from a zone at the side)
  const inward = (id: ZoneId): number => -Math.sign(zoneOf(layout, id).centre.x)
  const stalls = [1, 2, 3].map((i) => spot(`stall-${i}`))
  const dummies = [1, 2, 3].map((i) => spot(`dummy-${i}`))
  const mk = inward('marketplace')
  const tr = inward('training-ground')

  const stations: CitySite['stations'] = {
    blacksmith: [
      at(smith.x, smith.z, smith.yaw, 'hammer', 16, 26),
      at(door.x + inward('workshop') * 1.2, door.z - 2.6, door.yaw + Math.PI, 'hips', 6, 10),
      at(smith.x, smith.z, smith.yaw, 'hammer', 14, 22),
      at(door.x + inward('workshop') * 3.4, door.z + 0.8, door.yaw + Math.PI, 'idle', 5, 8),
    ],
    sergeant: [
      at(trainer.x, trainer.z, trainer.yaw, 'ease', 9, 15),
      ...dummies.map((d) => at(d.x + tr * 2.6, d.z + 1.3, d.yaw, 'point', 6, 10)),
      at(trainer.x + tr * 2, trainer.z - 5, trainer.yaw, 'hips', 6, 10),
    ],
    market: [
      ...stalls.map((s) => at(s.x + mk * 2.4, s.z + 1.7, s.yaw, 'ledger', 7, 13)),
      at(market.centre.x + mk * 6, market.centre.z, Math.atan2(mk, 0), 'hips', 6, 10),
    ],
    scout: [
      at(-8.4, 31.5, 0, 'lookout', 8, 14),
      at(-1.8, 34.5, 0, 'lookout', 8, 14),
      at(8.4, 31.5, 0, 'lookout', 8, 14),
      at(3.2, 29, Math.PI, 'ease', 6, 10),
    ],
  }

  const rng = makeRng(Math.imul(layout.seed, 131) + 9)
  const strolls: Point[] = []
  const taken = Object.values(stations).flat()
  const clear = (p: Point, far: number): boolean => [...taken, ...strolls, ...layout.interactions, ...layout.npcs].every((q) => Math.hypot(p.x - q.x, p.z - q.z) > far)
  for (const [id, n] of [['spawn-plaza', 5], ['marketplace', 4], ['war-gate', 2], ['citadel', 2], ['training-ground', 2], ['workshop', 2]] as const) {
    const { bounds: b } = zoneOf(layout, id)
    for (let tries = 0, got = 0; got < n && tries < 200; tries++) {
      const p = { x: b.minX + rng() * (b.maxX - b.minX), z: b.minZ + rng() * (b.maxZ - b.minZ) }
      if (!walkable(p.x, p.z, BODY + 0.3) || !clear(p, 1.9)) continue
      strolls.push(p)
      got++
    }
  }
  const chats: [Point, Point][] = []
  for (const p of strolls) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3
      const q = { x: p.x + Math.sin(a) * 1.35, z: p.z + Math.cos(a) * 1.35 }
      if (!walkable(q.x, q.z, BODY + 0.1) || [...strolls, ...taken, ...chats.flat()].some((o) => o !== p && Math.hypot(o.x - q.x, o.z - q.z) < 1)) continue
      chats.push([p, q])
      break
    }
  }
  return {
    bounds: layout.walls.inner,
    walkable,
    stations,
    strolls,
    chats,
    wallPosts: stations.scout.slice(0, 3).map(({ x, z }) => ({ x, z })),
    districts: DISTRICTS.map((id) => {
      const { centre } = zoneOf(layout, id)
      return { id, ...free(centre.x * 0.86, centre.z) }
    }),
  }
}

export const CITIZENS = { least: 0, most: 12 } as const

/** Everybody who lives here. The same faction, seed and site always give the same people with the same habits. */
export function castPeople(faction: FactionId, seed: number, citizens: number, site: CitySite): Person[] {
  const n = Math.max(CITIZENS.least, Math.min(CITIZENS.most, Math.floor(citizens) || 0))
  const names = namesFor(faction, seed, 4 + n)
  const people: Person[] = (['blacksmith', 'sergeant', 'market', 'scout'] as const)
    .map((role, i) => ({ id: role, role, name: names[i], stations: site.stations[role], partner: null }))
  const rng = makeRng(Math.imul(seed | 0, 977) + 5)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
  const acts: readonly Station['act'][] = ['idle', 'hips', 'idle', 'ease']
  // (nobody shares a place: each pair has its own meeting places and each citizen their own strolls)
  const chats = [...site.chats]
  const strolls = [...site.strolls]
  const take = <T>(list: T[], all: readonly T[]): T => (list.length ? list.splice(Math.floor(rng() * list.length), 1)[0] : pick(all))
  for (let i = 0; i < n; i += 2) {
    const pair = i + 1 < n ? 2 : 1
    const meet = pair === 2 && site.chats.length ? [take(chats, site.chats), take(chats, site.chats)] : []
    for (const m of meet) for (const p of m) for (let k = strolls.length - 1; k >= 0; k--) if (Math.hypot(strolls[k].x - p.x, strolls[k].z - p.z) < 0.5) strolls.splice(k, 1)
    for (let k = 0; k < pair; k++) {
      const alone = (): Station => ({ ...take(strolls, site.strolls), yaw: rng() * Math.PI * 2 - Math.PI, act: pick(acts), stay: [4, 10] })
      const stations = meet.length
        ? meet.flatMap((m): Station[] => {
            const [here, there] = [m[k], m[1 - k]]
            return [{ ...here, yaw: Math.atan2(there.x - here.x, there.z - here.z), act: 'talk', stay: [14, 14], chat: true }, alone()]
          })
        : [alone(), alone(), alone()]
      people.push({
        id: `citizen-${i + k + 1}`, role: 'citizen', name: names[4 + i + k], stations,
        partner: pair === 2 ? `citizen-${i + 2 - k}` : null,
      })
    }
  }
  return people
}

/** Ways round the buildings: A* over a one-metre grid, then pulled straight wherever the straight line is free. */
export class Ways {
  private readonly site: CitySite
  private readonly w: number
  private readonly h: number
  private readonly open: Uint8Array
  private readonly cost: Float32Array
  private readonly from: Int32Array

  constructor(site: CitySite) {
    this.site = site
    const { bounds: b } = site
    this.w = Math.ceil(b.maxX - b.minX)
    this.h = Math.ceil(b.maxZ - b.minZ)
    this.open = new Uint8Array(this.w * this.h)
    this.cost = new Float32Array(this.w * this.h)
    this.from = new Int32Array(this.w * this.h)
    for (let i = 0; i < this.open.length; i++) this.open[i] = site.walkable(this.x(i), this.z(i), BODY + 0.12) ? 1 : 0
  }

  private x(i: number): number { return this.site.bounds.minX + (i % this.w) + 0.5 }
  private z(i: number): number { return this.site.bounds.minZ + Math.floor(i / this.w) + 0.5 }

  /** The free cell nearest to a point that can be walked to straight from it. */
  private cell(p: Point): number {
    let best = -1
    let far = Infinity
    const cx = Math.floor(p.x - this.site.bounds.minX)
    const cz = Math.floor(p.z - this.site.bounds.minZ)
    for (let z = Math.max(0, cz - 2); z <= Math.min(this.h - 1, cz + 2); z++) for (let x = Math.max(0, cx - 2); x <= Math.min(this.w - 1, cx + 2); x++) {
      const i = z * this.w + x
      if (!this.open[i]) continue
      const c = { x: this.x(i), z: this.z(i) }
      const d = Math.hypot(c.x - p.x, c.z - p.z)
      if (d < far && this.straight(p, c)) {
        far = d
        best = i
      }
    }
    return best
  }

  straight(a: Point, b: Point): boolean {
    const long = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(long / 0.25))
    // (somebody who brushes a wall can still leave it)
    for (let i = 1; i <= n; i++) if (!this.site.walkable(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, (long * i) / n < 0.5 ? BRUSH : BODY)) return false
    return true
  }

  /** The corners to walk by, `to` last; empty when there is no way. */
  find(a: Point, to: Point): Point[] {
    const goal = { x: to.x, z: to.z }
    if (this.straight(a, goal)) return [goal]
    const s = this.cell(a)
    const g = this.cell(goal)
    if (s < 0 || g < 0) return []
    this.cost.fill(Infinity)
    this.cost[s] = 0
    this.from[s] = -1
    const guess = (i: number): number => Math.hypot(this.x(i) - this.x(g), this.z(i) - this.z(g))
    // (a small binary heap of [score, cell])
    const heap: [number, number][] = [[guess(s), s]]
    const push = (e: [number, number]): void => {
      let i = heap.push(e) - 1
      while (i > 0 && heap[(i - 1) >> 1][0] > heap[i][0]) {
        const up = (i - 1) >> 1
        ;[heap[i], heap[up]] = [heap[up], heap[i]]
        i = up
      }
    }
    const pop = (): [number, number] => {
      const top = heap[0]
      const last = heap.pop()!
      if (heap.length) {
        heap[0] = last
        for (let i = 0; ;) {
          const l = i * 2 + 1
          const r = l + 1
          let m = i
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r
          if (m === i) break
          ;[heap[i], heap[m]] = [heap[m], heap[i]]
          i = m
        }
      }
      return top
    }
    while (heap.length) {
      const [score, i] = pop()
      if (i === g) break
      if (score > this.cost[i] + guess(i) + 1e-3) continue
      const x = i % this.w
      const z = Math.floor(i / this.w)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const nz = z + dz
        if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= this.w || nz >= this.h) continue
        const j = nz * this.w + nx
        if (!this.open[j] || !this.open[z * this.w + nx] || !this.open[nz * this.w + x]) continue
        const c = this.cost[i] + (dx && dz ? Math.SQRT2 : 1)
        if (c >= this.cost[j] - 1e-4) continue
        this.cost[j] = c
        this.from[j] = i
        push([c + guess(j), j])
      }
    }
    if (this.cost[g] === Infinity) return []
    const cells: Point[] = [goal]
    for (let i = g; i >= 0; i = this.from[i]) cells.push({ x: this.x(i), z: this.z(i) })
    cells.reverse()
    const out: Point[] = []
    let here: Point = a
    for (let i = 0; i < cells.length;) {
      let k = i
      for (let j = cells.length - 1; j > i; j--) if (this.straight(here, cells[j])) { k = j; break }
      here = cells[k]
      out.push(here)
      i = k + 1
    }
    return out
  }
}
