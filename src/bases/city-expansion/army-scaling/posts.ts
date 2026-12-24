// Where everybody stands: a site's yards, lanes and walls turned into an ordered list of posts.
// Pure: no DOM, no Three. Metres and yaws as in `layout/`. An army of n takes the first n posts, so a
// growing garrison only ever adds soldiers and never reshuffles the ones already standing there.
import { makeRng } from '../../core/index.ts'
import { distanceToPolygon, distanceToSegment, zoneOf, type BaseLayout } from '../../layout/index.ts'

export type SoldierKind = 'spear' | 'archer' | 'officer'
export type Duty = 'parade' | 'drill' | 'march' | 'wall' | 'patrol'

/** Ground for ranks. `yaw` is the way they face; `width` runs along a rank, `depth` from front to back. */
export interface Yard {
  id: string
  kind: 'parade' | 'drill'
  x: number
  z: number
  yaw: number
  width: number
  depth: number
  /** Yards of one group fill side by side, lower groups first. */
  group: number
}

/** A street the columns march up on one side and down on the other. */
export interface MarchLane {
  id: string
  from: { x: number; z: number }
  to: { x: number; z: number }
  /** Middle of the street to the middle of the column. */
  half: number
}

/** A stretch of battlement: the line sentries stand on, looking along `yaw`. */
export interface WallRun {
  id: string
  from: { x: number; z: number }
  to: { x: number; z: number }
  y: number
  yaw: number
  /** Manned sooner when lower. */
  priority: number
}

export interface GarrisonSite {
  yards: readonly Yard[]
  lanes: readonly MarchLane[]
  walls: readonly WallRun[]
  /** Ground nobody on parade may stand on. */
  blocked?: (x: number, z: number) => boolean
}

export const FORMATION = {
  /** Metres between files and between ranks. */
  parade: { file: 1.15, rank: 1.45 },
  drill: { file: 1.9, rank: 3.1 },
  /** Files in one parade block, and the lane between blocks. */
  blockFiles: 6,
  aisle: 1.6,
  /** A marching squad: an officer, then ranks of two. */
  squad: { ranks: 4, file: 0.46, gap: 1.35, slots: 8 },
  wallSpacing: 3.1,
  /** Every fourth sentry walks: how far each way, and how far behind the others. */
  patrol: { every: 4, reach: 6, lane: 0.85 },
  /** Share of the army marching and drilling; the walls' share comes from Wall Readiness, the rest parade. */
  marchShare: 0.2,
  drillShare: 0.1,
} as const

export interface Post {
  id: string
  kind: SoldierKind
  duty: Duty
  x: number
  y: number
  z: number
  yaw: number
  /** March: which lane, which squad, how far behind the squad's head, and how far to its side. */
  lane: number
  squad: number
  back: number
  side: number
  /** 0-1, this soldier's own: small differences of timing, height and wear. */
  own: number
}

export const SQUAD_SIZE = 1 + FORMATION.squad.ranks * 2
export const SQUAD_LENGTH = FORMATION.squad.ranks * FORMATION.squad.gap

/** 0, 1/2, 1/4, 3/4, 1/8 ...: each next one lands in the widest gap left. */
export function spread(i: number): number {
  let out = 0
  let step = 0.5
  for (let n = i; n > 0; n = Math.floor(n / 2)) {
    if (n % 2 === 1) out += step
    step /= 2
  }
  return out
}

export function laneLength(l: MarchLane): number {
  return 2 * Math.hypot(l.to.x - l.from.x, l.to.z - l.from.z) + 2 * Math.PI * l.half
}

/** A place on the lane's loop: `s` metres along it, `side` metres to the marcher's left. */
export function laneAt(l: MarchLane, s: number, side: number, out: { x: number; z: number; yaw: number }): void {
  const dx = l.to.x - l.from.x
  const dz = l.to.z - l.from.z
  const len = Math.hypot(dx, dz)
  const ux = dx / len
  const uz = dz / len
  const turn = Math.PI * l.half
  const loop = 2 * (len + turn)
  let d = ((s % loop) + loop) % loop
  // Along the street, and across it (a = the marcher's right when heading from `from` to `to`).
  let along: number
  let across: number
  let hx: number
  let ha: number
  const second = d >= len + turn
  if (second) d -= len + turn
  const r = l.half + side
  if (d < len) {
    along = d
    across = r
    hx = 1
    ha = 0
  } else {
    const a = (d - len) / l.half
    along = len + Math.sin(a) * r
    across = Math.cos(a) * r
    hx = Math.cos(a)
    ha = -Math.sin(a)
  }
  if (second) {
    along = len - along
    across = -across
    hx = -hx
    ha = -ha
  }
  // The street's left of heading (ux, uz) with x to the left of z is (uz, -ux).
  out.x = l.from.x + ux * along + uz * across
  out.z = l.from.z + uz * along - ux * across
  out.yaw = Math.atan2(ux * hx + uz * ha, uz * hx - ux * ha)
}

const left = (yaw: number): { x: number; z: number } => ({ x: Math.cos(yaw), z: -Math.sin(yaw) })
const ahead = (yaw: number): { x: number; z: number } => ({ x: Math.sin(yaw), z: Math.cos(yaw) })

type Draft = Omit<Post, 'own' | 'id'>
const draft = (kind: SoldierKind, duty: Duty, x: number, z: number, yaw: number, y = 0): Draft => ({
  kind, duty, x, y, z, yaw, lane: 0, squad: 0, back: 0, side: 0,
})

/** A yard's soldiers, front rank first: blocks of files with an officer out in front of each. */
function yardPosts(yard: Yard, site: GarrisonSite): Draft[] {
  const F = FORMATION
  const gap = yard.kind === 'drill' ? F.drill : F.parade
  const block = (F.blockFiles - 1) * gap.file
  const blocks = Math.max(1, Math.floor((yard.width + F.aisle) / (block + F.aisle)))
  const files = blocks === 1 ? Math.min(F.blockFiles, Math.floor(yard.width / gap.file) + 1) : F.blockFiles
  const wide = (files - 1) * gap.file
  const total = blocks * wide + (blocks - 1) * F.aisle
  const l = left(yard.yaw)
  const f = ahead(yard.yaw)
  const out: Draft[] = []
  const put = (kind: SoldierKind, across: number, back: number): void => {
    const deep = yard.depth / 2 - back
    const x = yard.x + l.x * across + f.x * deep
    const z = yard.z + l.z * across + f.z * deep
    if (!site.blocked?.(x, z)) out.push(draft(kind, yard.kind, x, z, yard.yaw))
  }
  const lead = yard.kind === 'drill' ? 2.6 : 1.7
  const ranks = Math.floor((yard.depth - lead) / gap.rank) + 1
  for (let r = 0; r < ranks; r++) {
    for (let b = 0; b < blocks; b++) {
      const first = -total / 2 + b * (wide + F.aisle)
      // The officer comes with the block's first rank, so nobody ever leads an empty square.
      if (r === 0) put('officer', first + wide / 2, 0)
      for (let i = 0; i < files; i++) put('spear', first + i * gap.file, lead + r * gap.rank)
    }
  }
  return out
}

function marchPosts(site: GarrisonSite): Draft[] {
  const S = FORMATION.squad
  const out: Draft[] = []
  for (let q = 0; q < S.slots; q++) {
    site.lanes.forEach((lane, li) => {
      const at = { x: 0, z: 0, yaw: 0 }
      const head = spread(q) * laneLength(lane)
      const squad = q * site.lanes.length + li
      const add = (kind: SoldierKind, back: number, side: number): void => {
        laneAt(lane, head - back, side, at)
        out.push({ ...draft(kind, 'march', at.x, at.z, at.yaw), lane: li, squad, back, side })
      }
      add('officer', 0, 0)
      for (let r = 0; r < S.ranks; r++) for (const side of [S.file, -S.file]) add('spear', (r + 1) * S.gap, side)
    })
  }
  return out
}

function wallPosts(site: GarrisonSite): Draft[] {
  const F = FORMATION
  const ranked: { post: Draft; at: number }[] = []
  for (const w of site.walls) {
    const dx = w.to.x - w.from.x
    const dz = w.to.z - w.from.z
    const len = Math.hypot(dx, dz)
    const n = Math.floor(len / F.wallSpacing) + 1
    // Places by evenly spread turns: the first few already cover the whole stretch.
    const turns = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => key(a, n) - key(b, n))
    turns.forEach((slot, turn) => {
      const t = n === 1 ? 0.5 : slot / (n - 1)
      const walks = turn % F.patrol.every === F.patrol.every - 1 && len > F.patrol.reach * 2 + 1
      const f = ahead(w.yaw)
      const post = draft(turn % 3 === 2 ? 'spear' : 'archer', walks ? 'patrol' : 'wall', w.from.x + dx * t, w.from.z + dz * t, w.yaw, w.y)
      if (walks) {
        // Kept clear of the stretch's ends, so the whole beat is on the wall.
        const mid = Math.min(len - F.patrol.reach, Math.max(F.patrol.reach, t * len)) / len
        post.kind = 'archer'
        post.x = w.from.x + dx * mid - f.x * F.patrol.lane
        post.z = w.from.z + dz * mid - f.z * F.patrol.lane
        post.yaw = Math.atan2(dx, dz)
      }
      ranked.push({ post, at: (turn + 1) / len + w.priority })
    })
  }
  return ranked.sort((a, b) => a.at - b.at).map((r) => r.post)
}

/** When place `slot` of `n` is taken: the ends' middle first, then ever finer between. */
function key(slot: number, n: number): number {
  let bits = 1
  while (1 << bits < n) bits++
  let v = 0
  for (let b = 0; b < bits; b++) if (slot & (1 << b)) v |= 1 << (bits - 1 - b)
  return v
}

/** Every post of a site in the order they are filled, `most` at the most. */
export function garrisonPosts(site: GarrisonSite, seed: number, wallShare: number, most: number): Post[] {
  const yards = (kind: Yard['kind']): Draft[] => {
    const own = site.yards.filter((y) => y.kind === kind)
    return [...new Set(own.map((y) => y.group))].sort((a, b) => a - b).flatMap((g) => {
      const lists = own.filter((y) => y.group === g).map((y) => yardPosts(y, site))
      const longest = Math.max(...lists.map((l) => l.length))
      return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat()
    })
  }
  const pools = [
    { posts: yards('parade'), share: 1 - FORMATION.marchShare - FORMATION.drillShare - wallShare },
    { posts: wallPosts(site), share: wallShare },
    { posts: marchPosts(site), share: FORMATION.marchShare },
    { posts: yards('drill'), share: FORMATION.drillShare },
  ]
  const taken = pools.map(() => 0)
  const seen = new Map<string, number>()
  const out: Post[] = []
  while (out.length < most) {
    // Whoever is furthest behind their share gets the next soldier.
    let best = -1
    let need = -Infinity
    for (let k = 0; k < pools.length; k++) {
      if (taken[k] >= pools[k].posts.length) continue
      const behind = pools[k].share * (out.length + 1) - taken[k]
      if (behind > need) {
        need = behind
        best = k
      }
    }
    if (best < 0) break
    const p = pools[best].posts[taken[best]++]
    const at = p.duty === 'march' ? `march/${p.squad}/${p.back.toFixed(1)}/${p.side}` : `${p.duty}/${p.x.toFixed(1)}/${p.y}/${p.z.toFixed(1)}`
    const again = seen.get(at) ?? 0
    seen.set(at, again + 1)
    let h = Math.imul(seed | 0, 0x9e3779b1)
    for (let i = 0; i < at.length; i++) h = Math.imul(h ^ at.charCodeAt(i), 0x01000193)
    out.push({ ...p, id: again ? `${at}#${again}` : at, own: makeRng(h)() })
  }
  return out
}

/** A starter base's garrison ground: gate squads, drill yard, muster fields, the avenue and the walls. */
export function siteFromLayout(layout: BaseLayout): GarrisonSite {
  const { walls } = layout
  const { inner, outer, gateOpening } = walls
  const training = zoneOf(layout, 'training-ground')
  const side = Math.sign(training.centre.x)
  const facing = (s: number): number => (-s * Math.PI) / 2
  const muster = (id: string, s: number, group: number, minZ: number, maxZ: number): Yard => {
    const near = 12
    const far = inner.maxX - 1.2
    return {
      id, kind: 'parade', x: (s * (near + far)) / 2, z: (minZ + maxZ) / 2, yaw: facing(s), width: maxZ - minZ, depth: far - near, group,
    }
  }
  const plots = layout.zones.filter((z) => z.id === 'marketplace' || z.id === 'workshop')
  const frontFrom = Math.max(...plots.map((z) => z.bounds.maxZ)) + 1.5
  const backTo = Math.min(...layout.zones.filter((z) => z.id === 'training-ground' || z.id === 'arena').map((z) => z.bounds.minZ)) - 1.5
  const yards: Yard[] = [
    { id: 'gate-left', kind: 'parade', x: -6.6, z: 29.2, yaw: facing(-1), width: 5.8, depth: 4.8, group: 0 },
    { id: 'gate-right', kind: 'parade', x: 6.6, z: 29.2, yaw: facing(1), width: 5.8, depth: 4.8, group: 0 },
    muster('muster-left', -1, 1, frontFrom, inner.maxZ - 1.2),
    muster('muster-right', 1, 1, frontFrom, inner.maxZ - 1.2),
    muster('court-left', -1, 2, inner.minZ + 1.2, backTo),
    muster('court-right', 1, 2, inner.minZ + 1.2, backTo),
    {
      id: 'drill-yard', kind: 'drill', x: side * 22.4, z: training.centre.z, yaw: facing(-side),
      width: training.bounds.maxZ - training.bounds.minZ - 2, depth: 9.4, group: 0,
    },
  ]
  const lanes: MarchLane[] = [{ id: 'avenue', from: { x: 0, z: -18 }, to: { x: 0, z: 30.5 }, half: 1.95 }]
  // Clear of the corners and the gatehouse, just behind the parapet.
  const step = 1.0
  const corner = 4.5
  const y = walls.height
  const run = (id: string, x0: number, z0: number, x1: number, z1: number, yaw: number, priority: number): WallRun => ({
    id, from: { x: x0, z: z0 }, to: { x: x1, z: z1 }, y, yaw, priority,
  })
  const f = outer.maxZ - step
  const b = outer.minZ + step
  const l = outer.minX + step
  const r = outer.maxX - step
  return {
    yards,
    lanes,
    walls: [
      run('front-left', gateOpening.minX - 4, f, outer.minX + corner, f, 0, 0),
      run('front-right', gateOpening.maxX + 4, f, outer.maxX - corner, f, 0, 0),
      run('left', l, outer.maxZ - corner, l, outer.minZ + corner, -Math.PI / 2, 0.03),
      run('right', r, outer.maxZ - corner, r, outer.minZ + corner, Math.PI / 2, 0.03),
      run('back', outer.minX + corner, b, outer.maxX - corner, b, Math.PI, 0.06),
    ],
    blocked: (x, z) =>
      layout.solids.some((s) => distanceToPolygon(s.area, x, z) < 0.7) ||
      layout.paths.some((p) => distanceToSegment(p.start, p.end, x, z) < p.width / 2 + 0.3) ||
      layout.npcs.some((n) => Math.hypot(n.x - x, n.z - z) < 1.3) ||
      layout.interactions.some((n) => Math.hypot(n.x - x, n.z - z) < 1.8) ||
      Math.hypot(layout.spawn.x - x, layout.spawn.z - z) < 4 ||
      x < inner.minX + 0.6 || x > inner.maxX - 0.6 || z < inner.minZ + 0.6 || z > inner.maxZ - 0.6,
  }
}

export interface BannerSpot {
  x: number
  y: number
  z: number
  yaw: number
}

/** Where banners are planted, in the order they go up: by the yards' front corners and along the walls in turn. */
export function bannerSpots(site: GarrisonSite, most: number): BannerSpot[] {
  const ground: BannerSpot[] = []
  for (const yard of [...site.yards].sort((a, b) => a.group - b.group)) {
    const l = left(yard.yaw)
    const f = ahead(yard.yaw)
    for (const s of [1, -1]) {
      const x = yard.x + l.x * s * (yard.width / 2 + 0.7) + (f.x * yard.depth) / 2
      const z = yard.z + l.z * s * (yard.width / 2 + 0.7) + (f.z * yard.depth) / 2
      if (!site.blocked?.(x, z)) ground.push({ x, y: 0, z, yaw: yard.yaw })
    }
  }
  const walls: BannerSpot[] = []
  for (let turn = 1; turn <= 5; turn++) {
    for (const w of site.walls) {
      const t = spread(turn)
      const f = ahead(w.yaw)
      // Behind the sentries and their beat, facing into the city.
      walls.push({
        x: w.from.x + (w.to.x - w.from.x) * t - f.x * 1.55, y: w.y, z: w.from.z + (w.to.z - w.from.z) * t - f.z * 1.55, yaw: w.yaw + Math.PI,
      })
    }
  }
  const out: BannerSpot[] = []
  for (let i = 0; out.length < most && (i < ground.length || i < walls.length); i++) {
    if (i < ground.length) out.push(ground[i])
    if (i < walls.length && out.length < most) out.push(walls[i])
  }
  return out
}
