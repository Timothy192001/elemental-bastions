// Five formations for a garrison that defends its base (pure: no DOM, no three.js): their words, and who stands where.
//
// `planFormation` gives every soldier one post. Who walks there is not decided here: the garrison of the upper-wall
// defense (EB OV-32) reads the same shape of post, and so can any other army.
//
// Metres in the base's own frame (`starterBaseLayout`): the War Gate faces +z, yaw 0 looks along +z.
import type { VoiceLine } from '../../../game/voice-lines.ts'
import { distanceToPolygon, inPolygon, type BaseLayout } from '../../layout/index.ts'

export type FormationId = 'hold-ramparts' | 'shield-wall' | 'sally-forth' | 'focus-engines' | 'reserve-rally'
/** In the order of the menu and of keys 1 to 5. */
export const FORMATION_IDS: readonly FormationId[] = ['hold-ramparts', 'shield-wall', 'sally-forth', 'focus-engines', 'reserve-rally']

export interface FormationInfo {
  name: string
  /** on a small button */
  short: string
  does: string
  /** what the captain calls out */
  call: string
  /** the nearest of the game's own recorded shouts, for `audio.bark` */
  shout: VoiceLine
  /** the colour of its marks and its banner; the five stay apart for colour-blind eyes, and each has its own sign */
  tone: number
  /** its sign, as SVG path data in a box of 24 (the menu and the banner draw the same one) */
  icon: readonly string[]
}

export const FORMATIONS: Readonly<Record<FormationId, FormationInfo>> = {
  'hold-ramparts': {
    name: 'Hold the Ramparts', short: 'Ramparts', does: 'Bows and elements line the upper wall',
    call: 'Up on the wall! Hold the ramparts!', shout: 'holdLine', tone: 0x6cc4f5,
    icon: ['M3 21V8h4v3h3V8h4v3h3V8h4v13z', 'M9 21v-4a3 3 0 0 1 6 0v4'],
  },
  'shield-wall': {
    name: 'Shield-Wall Gatehouse', short: 'Shield Wall', does: 'Shields shut the way behind the main gate',
    call: 'Shields to the gate! Nothing gets through!', shout: 'standFast', tone: 0xf2b632,
    icon: ['M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6z', 'M12 7v10M8 11h8'],
  },
  'sally-forth': {
    name: 'Sally Forth Charge', short: 'Sally Forth', does: 'Gate open: push them back outside it',
    call: 'Open the gate! Sally forth!', shout: 'charge', tone: 0xff7a3c,
    icon: ['M4 12h12', 'M12 5l7 7-7 7', 'M4 6h4M4 18h4'],
  },
  'focus-engines': {
    name: 'Focus Siege Engines', short: 'Engines', does: 'Everyone shoots rams and towers first',
    call: 'Rams and towers first! Bring them down!', shout: 'takeThem', tone: 0xe58fc4,
    icon: ['M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14', 'M12 2v6M12 16v6M2 12h6M16 12h6'],
  },
  'reserve-rally': {
    name: 'Reserve Rally', short: 'Rally', does: 'Regroup at the plaza and bind wounds',
    call: 'Fall back to the plaza! Bind your wounds!', shout: 'fallBack', tone: 0x4fe0a8,
    icon: ['M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.6C20 15.4 12 20 12 20z', 'M12 10v5M9.5 12.5h5'],
  },
}

export type GarrisonRole = 'archer' | 'caster' | 'guard'

export interface GarrisonMan {
  id: number
  role: GarrisonRole
  x: number
  y: number
  z: number
  /** 0..1, for the rally; left out: unhurt */
  health?: number
}

export interface GarrisonFoe {
  id: number
  x: number
  z: number
  y?: number
  /** a siege engine, and which */
  engine?: 'ram' | 'tower'
  /** how the upper-wall defense marks an engine; counts as a ram */
  breacher?: boolean
}

export interface WallSpot {
  x: number
  y: number
  z: number
  yaw: number
}

/** The base as the formations need it. */
export interface FormationSite {
  /** places to shoot from on the upper wall */
  wall: readonly WallSpot[]
  /** the gate's passage: `minZ` is its inner end, `maxZ` its outer one */
  gate: { minX: number; maxX: number; minZ: number; maxZ: number }
  plaza: { x: number; z: number; radius: number }
  ground: (x: number, z: number) => number
  /** room for somebody to stand inside the walls */
  open: (x: number, z: number) => boolean
}

export const FORMING = {
  /** metres between two shields in the wall, and between its ranks */
  shield: 0.95,
  /** clear of the gate's leaves, which swing inwards */
  behindGate: 4.8,
  /** how far the ends of the shield wall reach round the gap */
  cup: 0.9,
  /** archers this near the gate's middle can shoot down at it */
  overGate: 9,
  sally: { ahead: 13, cover: 4, gap: 1.5, turn: 0.55, look: 45 },
  rally: { rings: 2.4, step: 1.7, gap: 1.35, heal: 0.05, foe: 5 },
  /** already this near a place: they keep it */
  keep: 0.7,
  body: 0.55,
  wallPitch: 2.2,
} as const

export type PostGroup = 'wall' | 'gate' | 'field' | 'plaza'
export type PostStance = 'shoot' | 'shield' | 'charge' | 'rest'

export interface FormationPost {
  soldier: number
  x: number
  y: number
  z: number
  /** on the upper wall, or on the ground */
  up: boolean
  yaw: number
  stance: PostStance
  group: PostGroup
}

/** Ground to light up. A box turned by `yaw`, or a disc of radius `halfX`. */
export interface FormationZone {
  shape: 'box' | 'disc'
  group: PostGroup
  x: number
  y: number
  z: number
  yaw: number
  halfX: number
  halfZ: number
}

export interface FormationPlan {
  id: FormationId
  posts: FormationPost[]
  zones: FormationZone[]
  /** where the banner comes down: the heart of the formation */
  anchor: { x: number; y: number; z: number }
  gate: 'open' | 'shut'
  /** rams and towers before anybody else (`pickTarget`) */
  enginesFirst: boolean
  /** those who stand here get better: `rate` is a share of full health a second */
  heal: { x: number; z: number; radius: number; rate: number } | null
}

const isEngine = (f: GarrisonFoe): boolean => !!f.engine || !!f.breacher

/** A formation site from a base's blueprint. `wall`: the real places to shoot from, where somebody has built them. */
export function siteFromLayout(layout: BaseLayout, o: { wall?: readonly WallSpot[]; ground?: (x: number, z: number) => number } = {}): FormationSite {
  const { inner, outer, height, gateOpening } = layout.walls
  const wall: WallSpot[] = [...(o.wall ?? [])]
  if (!wall.length) {
    // an arm's length behind the parapet, all along the front and the two flanks
    const row = (half: number, at: (u: number) => WallSpot): void => {
      const n = Math.floor(half / FORMING.wallPitch)
      for (let i = -n; i <= n; i++) wall.push(at(i * FORMING.wallPitch))
    }
    row(inner.maxX - 1, (u) => ({ x: u, y: height, z: outer.maxZ - 1.05, yaw: 0 }))
    row(inner.maxZ - 3, (u) => ({ x: outer.minX + 1.05, y: height, z: u, yaw: -Math.PI / 2 }))
    row(inner.maxZ - 3, (u) => ({ x: outer.maxX - 1.05, y: height, z: u, yaw: Math.PI / 2 }))
  }
  const plaza = layout.zones.find((z) => z.id === 'spawn-plaza')
  const b = plaza?.bounds
  const r = FORMING.body
  return {
    wall,
    gate: { ...gateOpening },
    plaza: { x: plaza?.centre.x ?? 0, z: plaza?.centre.z ?? 0, radius: b ? Math.min(b.maxX - b.minX, b.maxZ - b.minZ) / 2 - 1 : 8 },
    ground: o.ground ?? (() => 0),
    open: (x, z) =>
      x > inner.minX + r && x < inner.maxX - r && z > inner.minZ + r && z < inner.maxZ - r &&
      !layout.solids.some((s) => inPolygon(s.area, x, z) || distanceToPolygon(s.area, x, z) < r),
  }
}

type Place = Omit<FormationPost, 'soldier'>

/** One man to each place, in the order of the places. Whoever stands on one already keeps it, so a line closes up without everybody moving. */
function assign(men: readonly GarrisonMan[], places: readonly Place[]): FormationPost[] {
  const free = new Set(men)
  const taken: (GarrisonMan | null)[] = places.map(() => null)
  const nearest = (p: Place, most: number): GarrisonMan | null => {
    let best: GarrisonMan | null = null
    let bestD = most
    for (const m of free) {
      // (stairs lie between: a man on the same floor is nearer than he looks)
      const d = Math.hypot(m.x - p.x, m.z - p.z) + Math.abs(m.y - p.y) * 2
      if (d < bestD) {
        best = m
        bestD = d
      }
    }
    return best
  }
  for (const most of [FORMING.keep, Infinity])
    places.forEach((p, i) => {
      if (taken[i]) return
      const m = nearest(p, most)
      if (!m) return
      taken[i] = m
      free.delete(m)
    })
  return places.flatMap((p, i) => (taken[i] ? [{ soldier: taken[i].id, ...p }] : []))
}

/** 0, then one to each side in turn: a rank fills from its middle, and one man more never moves the others. */
const fromMiddle = (i: number, across: number): number => {
  const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1)
  return across % 2 ? k : k - 0.5
}

function boxRound(posts: readonly FormationPost[], group: PostGroup, yaw: number, pad: number): FormationZone {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, y = -Infinity
  for (const p of posts) {
    const a = p.x * c - p.z * s
    const b = p.x * s + p.z * c
    a0 = Math.min(a0, a)
    a1 = Math.max(a1, a)
    b0 = Math.min(b0, b)
    b1 = Math.max(b1, b)
    y = Math.max(y, p.y)
  }
  const a = (a0 + a1) / 2
  const b = (b0 + b1) / 2
  return { shape: 'box', group, x: a * c + b * s, y, z: -a * s + b * c, yaw, halfX: (a1 - a0) / 2 + pad, halfZ: (b1 - b0) / 2 + pad }
}

export function planFormation(id: FormationId, men: readonly GarrisonMan[], site: FormationSite, foes: readonly GarrisonFoe[] = []): FormationPlan {
  const F = FORMING
  const { gate, plaza, ground } = site
  const midX = (gate.minX + gate.maxX) / 2
  const guards = men.filter((m) => m.role === 'guard')
  const casters = men.filter((m) => m.role === 'caster')
  const archers = men.filter((m) => m.role === 'archer')
  const shooters = men.filter((m) => m.role !== 'guard')
  const posts: FormationPost[] = []

  /** `n` places in ranks behind a point, `across` to a rank; what stands in the way is left out. */
  const ranks = (n: number, z0: number, across: number, gap: number, stance: PostStance, cup = 0): Place[] => {
    const out: Place[] = []
    for (let i = 0; out.length < n && i < n * 4 + 80; i++) {
      const u = fromMiddle(i % across, across)
      const x = midX + u * gap
      const z = z0 - Math.floor(i / across) * gap * 1.05 + cup * ((2 * u) / across) ** 2
      if (site.open(x, z)) out.push({ x, y: ground(x, z), z, up: false, yaw: 0, stance, group: 'gate' })
    }
    return out
  }
  const onWall = (some: readonly WallSpot[]): Place[] => some.map((w) => ({ x: w.x, y: w.y, z: w.z, up: true, yaw: w.yaw, stance: 'shoot', group: 'wall' }))
  const front = site.wall.filter((w) => Math.abs(w.yaw) < 0.1).sort((a, b) => Math.abs(a.x - midX) - Math.abs(b.x - midX))
  const flanks = site.wall.filter((w) => Math.abs(w.yaw) >= 0.1).sort((a, b) => b.z - a.z)
  // both sides of the gate alike, every other pair first: a longer line, and room to run past
  const line = [...front.filter((_, i) => i % 4 < 2), ...front.filter((_, i) => i % 4 >= 2), ...flanks]
  const shieldsAt = gate.minZ - F.behindGate
  const across = Math.max(2, Math.min(8, Math.floor((gate.maxX - gate.minX - 1) / F.shield)))
  /** Guards behind the shut gate, and with them whoever found no room on the wall. */
  const reserve = (left: readonly GarrisonMan[]): void => {
    const rest = [...guards, ...left]
    posts.push(...assign(rest, ranks(rest.length, shieldsAt, Math.min(6, across), 1.3, 'shield')))
  }
  const without = (all: readonly GarrisonMan[], placed: readonly FormationPost[]): GarrisonMan[] => {
    const ids = new Set(placed.map((p) => p.soldier))
    return all.filter((m) => !ids.has(m.id))
  }

  let gateWay: FormationPlan['gate'] = 'shut'
  let heal: FormationPlan['heal'] = null
  /** the way the men in the field look */
  let fieldYaw = 0

  if (id === 'hold-ramparts') {
    const up = assign(shooters, onWall(line.slice(0, shooters.length)))
    posts.push(...up)
    reserve(without(shooters, up))
  } else if (id === 'shield-wall') {
    // shields across the gap, their ends drawn forward round it; staffs behind them, bows straight above
    posts.push(...assign(guards, ranks(guards.length, shieldsAt, across, F.shield, 'shield', F.cup)))
    const over = assign(archers, onWall(front.filter((w) => Math.abs(w.x - midX) <= F.overGate)))
    posts.push(...over)
    const behind = [...casters, ...without(archers, over)]
    const depth = Math.ceil(guards.length / across) * F.shield * 1.05
    posts.push(...assign(behind, ranks(behind.length, shieldsAt - depth - 0.8, across, 1.1, 'shoot')))
  } else if (id === 'sally-forth') {
    gateWay = 'open'
    const near = foes.filter((f) => f.z > gate.maxZ - 2 && Math.hypot(f.x - midX, f.z - gate.maxZ) < F.sally.look)
    if (near.length) {
      const x = near.reduce((n, f) => n + f.x, 0) / near.length - midX
      const z = near.reduce((n, f) => n + f.z, 0) / near.length - gate.maxZ
      fieldYaw = Math.max(-F.sally.turn, Math.min(F.sally.turn, Math.atan2(x, Math.max(1, z))))
    }
    const c = Math.cos(fieldYaw)
    const s = Math.sin(fieldYaw)
    const field = (a: number, b: number, stance: PostStance): Place => {
      const x = midX + a * c + b * s
      const z = Math.max(gate.maxZ + 1.2, gate.maxZ - a * s + b * c)
      return { x, y: ground(x, z), z, up: false, yaw: fieldYaw, stance, group: 'field' }
    }
    // a wedge of spears with the staffs behind it; bows cover them from the wall. No spears: the bows go themselves
    const spears = guards.length ? guards : shooters
    const rowOf = (i: number): number => Math.floor((Math.sqrt(8 * i + 1) - 1) / 2)
    const deep = F.sally.gap * 0.85
    const tip = Math.max(F.sally.ahead, F.sally.cover + 2 + rowOf(spears.length - 1) * deep)
    const wedge = spears.map((_, i) => {
      const row = rowOf(i)
      return field((i - (row * (row + 1)) / 2 - row / 2) * F.sally.gap, tip - row * deep, 'charge')
    })
    posts.push(...assign(spears, wedge))
    if (guards.length) {
      posts.push(...assign(casters, casters.map((_, i) => field(fromMiddle(i % 7, 7) * 1.7, F.sally.cover - Math.floor(i / 7) * 1.4, 'shoot'))))
      const up = assign(archers, onWall(line.slice(0, archers.length)))
      posts.push(...up)
      const left = without(archers, up)
      posts.push(...assign(left, ranks(left.length, shieldsAt, across, 1.2, 'shoot')))
    }
  } else if (id === 'focus-engines') {
    const engines = foes.filter(isEngine)
    const far = (w: WallSpot): number => Math.min(...engines.map((e) => Math.hypot(e.x - w.x, e.z - w.z)))
    const best = engines.length ? site.wall.map((w) => ({ w, d: far(w) })).sort((a, b) => a.d - b.d).map((o) => o.w) : line
    const up = assign(shooters, onWall(best.slice(0, shooters.length)))
    posts.push(...up)
    reserve(without(shooters, up))
  } else {
    heal = { x: plaza.x, z: plaza.z, radius: plaza.radius, rate: F.rally.heal }
    // rings round the plaza's middle, which stays free for the hero; the worst hurt are placed first, so they stand inmost
    const places: Place[] = []
    for (let r = F.rally.rings; places.length < men.length && r < plaza.radius + 12; r += F.rally.step) {
      // (the last ring is spread all round, however few are left for it)
      const n = Math.min(men.length - places.length, Math.floor((Math.PI * 2 * r) / F.rally.gap))
      for (let i = 0; i < n && places.length < men.length; i++) {
        const a = (i / n) * Math.PI * 2
        const x = plaza.x + Math.sin(a) * r
        const z = plaza.z + Math.cos(a) * r
        if (site.open(x, z)) places.push({ x, y: ground(x, z), z, up: false, yaw: a, stance: 'rest', group: 'plaza' })
      }
    }
    const hurt = men.filter((m) => (m.health ?? 1) < 0.5)
    const inmost = assign(hurt, places.slice(0, hurt.length))
    posts.push(...inmost, ...assign(without(men, inmost), places.slice(hurt.length)))
  }

  const zones: FormationZone[] = []
  if (heal) zones.push({ shape: 'disc', group: 'plaza', x: heal.x, y: ground(heal.x, heal.z), z: heal.z, yaw: 0, halfX: heal.radius, halfZ: heal.radius })
  for (const yaw of new Set(posts.filter((p) => p.up).map((p) => p.yaw))) zones.push(boxRound(posts.filter((p) => p.up && p.yaw === yaw), 'wall', yaw, 0.5))
  for (const group of ['gate', 'field'] as const) {
    const some = posts.filter((p) => p.group === group)
    if (some.length) zones.push(boxRound(some, group, group === 'field' ? fieldYaw : 0, 0.8))
  }
  const main: PostGroup = id === 'shield-wall' ? 'gate' : id === 'sally-forth' ? 'field' : id === 'reserve-rally' ? 'plaza' : 'wall'
  const heart = zones.find((z) => z.group === main) ?? zones[0]
  return {
    id, posts, zones, gate: gateWay, enginesFirst: id === 'focus-engines', heal,
    anchor: heart ? { x: heart.x, y: heart.y, z: heart.z } : { x: midX, y: ground(midX, shieldsAt), z: shieldsAt },
  }
}

/** Whom a soldier shoots at under a plan: with `enginesFirst` any engine in range before any man, a ram before a tower. */
export function pickTarget<T extends GarrisonFoe>(plan: Pick<FormationPlan, 'enginesFirst'> | null, from: { x: number; z: number }, foes: readonly T[], range: number): T | null {
  let best: T | null = null
  let bestScore = Infinity
  for (const f of foes) {
    const d = Math.hypot(f.x - from.x, f.z - from.z)
    if (d > range) continue
    const score = d - (plan?.enginesFirst && isEngine(f) ? (f.engine === 'tower' ? 1000 : 1010) : 0)
    if (score < bestScore) {
      best = f
      bestScore = score
    }
  }
  return best
}

export const enginesOf = <T extends GarrisonFoe>(foes: readonly T[]): T[] => foes.filter(isEngine)
