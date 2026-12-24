// The work on one site as plain numbers: when each part of it happens, where every pole, plank and block goes, and
// how each moves. Pure: no Three, no DOM. Metres round the site's middle, y up from its ground, x along its width.
import { clamp, makeRng } from '../../core/index.ts'
import type { UpgradeKind } from './news.ts'

export type EffectTier = 'low' | 'medium' | 'high'

/** What is being built on: a box on the ground. */
export interface SiteBox {
  width: number
  depth: number
  height: number
}

/** Shares of a site's time, 0-1. */
export const BEATS = {
  /** The scaffolding is up. */
  scaffolded: 0.24,
  /** The old building gives way to the new one, under the thickest dust. */
  swap: 0.26,
  /** The last course is laid. */
  topped: 0.74,
  /** The scaffolding starts to come down. */
  strike: 0.78,
} as const

/** Seconds, start to finish. */
export const SECONDS: Readonly<Record<UpgradeKind, number>> = { building: 2.8, walls: 3.4, city: 4.4 }
/** A quick one takes this share of them. */
export const QUICK = 0.45
/** How much of a city's time passes before the last of its sites starts. */
export const CITY_STAGGER = 0.3

/** `bays` and `blocks` are shared by all the sites worked on at once. */
export const BUDGET: Readonly<Record<EffectTier, Readonly<{ sites: number; bays: number; lifts: number; blocks: number }>>> = {
  low: { sites: 3, bays: 18, lifts: 3, blocks: 110 },
  medium: { sites: 5, bays: 34, lifts: 4, blocks: 240 },
  high: { sites: 8, bays: 56, lifts: 5, blocks: 440 },
}
/** No site has fewer than these, however many there are. */
export const LEAST = { bays: 4, blocks: 24 } as const

/** Most of each that can ever be asked for. */
export const CAPACITY = { poles: 1200, planks: 640, blocks: 480 } as const

export const SCAFFOLD = {
  /** From the building's face to the poles. */
  out: 1.15,
  /** The least room between two poles, and between two decks. */
  bay: 2.2,
  lift: 2,
  /** How far the poles stand over the building, and in the ground. */
  over: 0.9,
  under: 0.5,
  pole: 0.065,
  brace: 0.045,
} as const

/** A pole from a to b, `r` thick; it goes up at `at` (0-1 of the scaffolding's own time) and down in reverse. */
export interface Pole {
  ax: number; ay: number; az: number
  bx: number; by: number; bz: number
  r: number
  at: number
  /** 0-1: which shade of timber; rope lashings are -1. */
  tone: number
}

export interface Plank {
  x: number; y: number; z: number
  yaw: number
  length: number
  width: number
  at: number
  tone: number
}

/** A block: from its pile to its place in the course. `at` and `land` are shares of the rise. */
export interface Block {
  x: number; y: number; z: number
  yaw: number
  length: number
  high: number
  deep: number
  pileX: number; pileY: number; pileZ: number
  pileYaw: number
  at: number
  land: number
  /** When it is put on the pile; below 0 with the scaffolding. */
  waits: number
  tone: number
}

export interface SitePlan {
  box: SiteBox
  poles: Pole[]
  planks: Plank[]
  blocks: Block[]
}

interface Side {
  /** Middle of the building's face, the way along it, the way out. */
  x: number; z: number
  ax: number; az: number
  ox: number; oz: number
  length: number
  yaw: number
}

function sides(b: SiteBox): Side[] {
  const w = b.width / 2, d = b.depth / 2
  return [
    { x: 0, z: d, ax: 1, az: 0, ox: 0, oz: 1, length: b.width, yaw: 0 },
    { x: w, z: 0, ax: 0, az: -1, ox: 1, oz: 0, length: b.depth, yaw: Math.PI / 2 },
    { x: 0, z: -d, ax: -1, az: 0, ox: 0, oz: -1, length: b.width, yaw: Math.PI },
    { x: -w, z: 0, ax: 0, az: 1, ox: -1, oz: 0, length: b.depth, yaw: -Math.PI / 2 },
  ]
}

function sound(v: number, least: number): number {
  return Number.isFinite(v) ? Math.max(least, v) : least
}

export function planSite(box: SiteBox, tier: EffectTier, sharing = 1, seed = 1): SitePlan {
  const b: SiteBox = { width: sound(box.width, 1), depth: sound(box.depth, 0.6), height: sound(box.height, 1) }
  const budget = BUDGET[tier]
  const n = Math.max(1, sharing)
  const rnd = makeRng(seed)
  const poles: Pole[] = []
  const planks: Plank[] = []
  scaffold(b, Math.max(LEAST.bays, Math.floor(budget.bays / n)), budget.lifts, rnd, poles, planks)
  return { box: b, poles, planks, blocks: courses(b, Math.max(LEAST.blocks, Math.floor(budget.blocks / n)), rnd) }
}

function scaffold(b: SiteBox, most: number, lifts: number, rnd: () => number, poles: Pole[], planks: Plank[]): void {
  const out = SCAFFOLD.out
  const around = 2 * (b.width + b.depth) + 8 * out
  // (four sides, each rounded up to a whole bay: that many are held back)
  const bay = Math.max(SCAFFOLD.bay, around / Math.max(1, most - 3))
  const floors = Math.max(1, Math.min(lifts, Math.round(b.height / SCAFFOLD.lift)))
  const lift = b.height / floors
  const top = b.height + SCAFFOLD.over
  /** Up the ladder of floors: what stands lower goes up first. */
  const when = (y: number): number => clamp(y / top, 0, 1) * 0.72 + rnd() * 0.06
  const pole = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, at: number, tone = rnd()): void => {
    poles.push({ ax, ay, az, bx, by, bz, r, at, tone })
  }
  sides(b).forEach((s, side) => {
    const long = s.length + 2 * out
    const bays = Math.max(1, Math.ceil(long / bay - 0.25))
    const step = long / bays
    const at = (k: number, off: number): [number, number] => {
      const u = -long / 2 + k * step
      return [s.x + s.ax * u + s.ox * off, s.z + s.az * u + s.oz * off]
    }
    for (let k = 0; k < bays; k++) {
      const [x, z] = at(k, out)
      const [x2, z2] = at(k + 1, out)
      const lean = (rnd() - 0.5) * 0.09
      pole(x, -SCAFFOLD.under, z, x + s.ax * lean, top + rnd() * 0.35, z + s.az * lean, SCAFFOLD.pole, rnd() * 0.08)
      for (let f = 1; f <= floors; f++) {
        const y = f * lift - 0.12
        // a ledger from pole to pole, its ends run past them; the rope round the crossing
        const e = 0.22 / step
        pole(x - (x2 - x) * e, y, z - (z2 - z) * e, x2 + (x2 - x) * e, y + (rnd() - 0.5) * 0.06, z2 + (z2 - z) * e, SCAFFOLD.pole * 0.85, when(y))
        pole(x, y - 0.1, z, x, y + 0.1, z, SCAFFOLD.pole * 1.75, when(y) + 0.05, -1)
        // a putlog in to the wall, and two boards on them
        if (k > 0) {
          const [ix, iz] = at(k, 0.05)
          pole(x + s.ox * 0.18, y + 0.09, z + s.oz * 0.18, ix, y + 0.09, iz, SCAFFOLD.brace, when(y) + 0.04)
        }
        for (const off of [0.42, 0.84]) {
          const m = at(k + 0.5, off)
          planks.push({
            x: m[0], y: y + 0.17 + rnd() * 0.02, z: m[1], yaw: s.yaw + (rnd() - 0.5) * 0.03,
            length: step * (0.98 + rnd() * 0.08), width: 0.36, at: when(y) + 0.12, tone: rnd(),
          })
        }
        // a brace across every other bay, turning about from floor to floor
        if ((k + f + side) % 2 === 0) {
          const low = (f - 1) * lift + 0.2
          const [lx, lz, hx, hz] = f % 2 ? [x, z, x2, z2] : [x2, z2, x, z]
          pole(lx + s.ox * 0.09, low, lz + s.oz * 0.09, hx + s.ox * 0.09, y - 0.05, hz + s.oz * 0.09, SCAFFOLD.brace, when(y) + 0.1)
        }
      }
    }
  })
}

/** How a block spends the rise: in the air, and then in the course before the wall has taken it in. */
const FLIGHT = 0.15
const SHOWN = 0.16
const TAKEN_IN = 0.08
/** The first is laid here, the last by 1. */
const LAID_FROM = FLIGHT + 0.02

function courses(b: SiteBox, most: number, rnd: () => number): Block[] {
  const around = 2 * (b.width + b.depth)
  // blocks twice as long as they are high, larger for a large building; where there are too few of them the courses
  // have gaps, for blocks that dwarf the building look worse than those
  const high = clamp(Math.sqrt((around * b.height) / (2 * most)), 0.55, 0.7 + b.height * 0.025)
  const rows = Math.max(1, Math.floor(b.height / high))
  const rowHigh = b.height / rows
  const blocks: Block[] = []
  const all = sides(b)
  const inRow = all.map((s) => Math.max(1, Math.floor(s.length / (2 * high))))
  const kept = Math.min(1, most / (rows * inRow.reduce((n, k) => n + k, 0)))
  let owed = 0
  for (let row = 0; row < rows; row++) {
    all.forEach((s, side) => {
      const n = inRow[side]
      const long = s.length / n
      const shift = row % 2 ? 0.25 : -0.25
      for (let k = 0; k < n; k++) {
        owed += kept
        if (owed < 1 - 1e-9) continue
        owed--
        const u = -s.length / 2 + (k + 0.5 + (n > 1 ? shift : 0)) * long
        const land = LAID_FROM + (1 - LAID_FROM) * ((row + (k + rnd() * 0.6) / (n + 0.6)) / rows)
        blocks.push({
          x: s.x + s.ax * u + s.ox * 0.12, y: (row + 0.5) * rowHigh, z: s.z + s.az * u + s.oz * 0.12,
          yaw: s.yaw, length: long * (0.9 + rnd() * 0.06), high: rowHigh * 0.93, deep: clamp(high * 0.8, 0.45, 1.2),
          pileX: 0, pileY: 0, pileZ: 0, pileYaw: 0, at: land - FLIGHT, land, waits: -1, tone: rnd(),
        })
      }
    })
  }
  stack(blocks, all, b)
  return blocks
}

/** The heap's floors, blocks along by blocks deep. */
const HEAP = [[4, 2], [3, 2], [2, 1]] as const
const HEAPED = HEAP.reduce((n, [a, b]) => n + a * b, 0)

/** Two piles before the front corners, taken from the top and filled up again while there is more to lay. */
function stack(blocks: Block[], all: readonly Side[], b: SiteBox): void {
  const front = all[0]
  const last = [...blocks].sort((p, q) => q.land - p.land)
  last.forEach((k, i) => {
    const pile = i % 2 ? 1 : -1
    const j = i >> 1
    // the block that lay here before it
    k.waits = last[i + 2 * HEAPED]?.at ?? -1
    let floor = 0, left = j % HEAPED
    while (left >= HEAP[floor][0] * HEAP[floor][1]) left -= HEAP[floor][0] * HEAP[floor++][1]
    const [across] = HEAP[floor]
    const w = Math.min(k.length, 1.5)
    k.pileX = pile * Math.max(b.width * 0.32, 2 * w + 0.5) + ((left % across) - (across - 1) / 2) * w * 1.04
    k.pileZ = front.z + SCAFFOLD.out + 1.3 + Math.floor(left / across) * k.deep * 1.06
    k.pileY = (floor + 0.5) * k.high
    k.pileYaw = (k.tone - 0.5) * 0.16
  })
}

// ---------- movement ----------

const smooth = (t: number): number => t * t * (3 - 2 * t)
const share = (t: number, from: number, to: number): number => clamp((t - from) / (to - from), 0, 1)

/** Quick up, a little past the mark, and back. */
export function spring(t: number): number {
  if (t <= 0) return 0
  const u = Math.min(1, t) - 1
  return 1 + 2.2 * u * u * u + 1.2 * u * u
}

/** How much of a scaffold part stands, 0 to about 1; `falling` once it is on its way down. */
export function partUp(at: number, clock: number): { up: number; falling: boolean } {
  if (clock >= BEATS.strike) {
    // the last up is the first down
    const from = BEATS.strike + (1 - BEATS.strike) * 0.55 * (1 - clamp(at, 0, 1))
    const t = share(clock, from, from + (1 - BEATS.strike) * 0.42)
    return { up: 1 - t * t, falling: t > 0 }
  }
  const from = at * BEATS.scaffolded * 0.72
  return { up: spring(share(clock, from, from + BEATS.scaffolded * 0.28)), falling: false }
}

/** How far the new building has come, 0-1. */
export function riseShare(clock: number): number {
  return share(clock, BEATS.swap, BEATS.topped)
}

/** How much of the new building is out of the ground. */
export function standing(clock: number): number {
  const r = riseShare(clock)
  // (its top keeps level with the course being laid, and settles)
  return r >= 1 ? 1 : 1 - (1 - r) * (1 - 0.35 * smooth(r))
}

/** How much of the old building is still up. */
export function remaining(clock: number): number {
  const t = share(clock, BEATS.scaffolded * 0.55, BEATS.swap)
  return 1 - t * t
}

export interface BlockPose {
  x: number; y: number; z: number
  yaw: number
  tumble: number
  scale: number
}

/** Where a block is; `scale` 0 when there is nothing to see. */
export function poseBlock(k: Block, clock: number, out: BlockPose): BlockPose {
  const r = (clock - BEATS.swap) / (BEATS.topped - BEATS.swap)
  out.tumble = 0
  if (r <= k.at) {
    // waiting on its pile
    out.x = k.pileX
    out.y = k.pileY
    out.z = k.pileZ
    out.yaw = k.pileYaw
    // (none goes off half grown: a pile is filled up well before its turn comes round again)
    const early = Math.min(0.08, k.pileY * 0.02)
    out.scale = k.waits < 0 ? spring(share(clock, 0.02 + early, 0.1 + early)) : spring(share(r, k.waits + 0.01, Math.min(k.waits + 0.06, k.at)))
    return out
  }
  const f = share(r, k.at, k.land)
  const e = smooth(f)
  out.x = k.pileX + (k.x - k.pileX) * e
  out.z = k.pileZ + (k.z - k.pileZ) * e
  out.y = k.pileY + (k.y - k.pileY) * e + Math.sin(Math.PI * f) * (1.4 + k.y * 0.18)
  let turn = k.yaw - k.pileYaw
  if (turn > Math.PI) turn -= 2 * Math.PI
  out.yaw = k.pileYaw + turn * e
  out.tumble = Math.sin(Math.PI * f) * (k.tone - 0.5) * 1.6
  // laid; then the wall has it
  out.scale = 1 - smooth(share(r, k.land + SHOWN, k.land + SHOWN + TAKEN_IN))
  return out
}

/** When each of `n` sites starts, and how long each takes, within `seconds` in all. */
export function siteTimes(n: number, seconds: number): { starts: number[]; each: number } {
  if (n < 2) return { starts: n === 1 ? [0] : [], each: seconds }
  const spread = seconds * CITY_STAGGER
  return { starts: Array.from({ length: n }, (_, i) => (spread * i) / (n - 1)), each: seconds - spread }
}
