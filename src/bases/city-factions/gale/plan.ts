// Where everything in a Gale city stands, as plain numbers. Pure: no DOM, no three.js.
//
// Metres, the city's own frame: x across, y up, the cliff climbs toward -z and looks out over +z. The forecourt
// (level 0) lies at y = 0 with its front edge near z = 0; behind it rise `tier` terraces, joined by stairs.
// Stone stacks stand off to the sides, and sky-bridges reach out to them.
import { makeRng, type Rng } from '../../core/index.ts'
import type { GaleTheme } from './theme.ts'

export const GALE = {
  /** height of a terrace over the one below */
  rise: 4.2,
  depth: 13.5,
  /** the top terrace is deeper: the great pavilion stands there */
  topDepth: 23,
  halfWidth: 34,
  /** each terrace is this much narrower a side */
  shrink: 2.4,
  /** the cliff goes on this far below the forecourt */
  footing: 9,
  steps: 24,
  tread: 0.31,
  stairHalf: 2.5,
  bridgeHalf: 1.5,
  /** from a terrace's side edge to a stack's rim */
  bridgeSpan: 17,
  stackRadius: 6,
  pavilionRadius: 3.3,
  greatRadius: 6.4,
} as const

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Stair {
  /** the terrace it climbs to */
  level: number
  x: number
  /** z of its top (at the terrace's edge) and of its foot */
  top: number
  foot: number
}

export interface Terrace {
  level: number
  y: number
  halfWidth: number
  back: number
  /** the front edge, from -x to +x */
  front: readonly { x: number; z: number }[]
}

export interface Bridge {
  level: number
  side: 1 | -1
  from: Vec3
  to: Vec3
  /** how far the middle swings out of the straight line (m, toward +z) and rises above it */
  sweep: number
  crown: number
  stack: number
}

export interface Stack {
  x: number
  y: number
  z: number
  radius: number
}

export interface Pavilion extends Vec3 {
  radius: number
  yaw: number
  great: boolean
}

export interface House extends Vec3 {
  width: number
  depth: number
  height: number
  hue: number
}

export interface Pinnacle extends Vec3 {
  radius: number
  height: number
  yaw: number
  shape: 0 | 1 | 2
}

export interface GalePlan {
  seed: number
  tier: number
  terraces: readonly Terrace[]
  stairs: readonly Stair[]
  bridges: readonly Bridge[]
  stacks: readonly Stack[]
  pavilions: readonly Pavilion[]
  houses: readonly House[]
  portals: readonly { x: number; z: number; y: number; yaw: number }[]
  pinnacles: readonly Pinnacle[]
  /** ropes that pennants hang from */
  ropes: readonly { from: Vec3; to: Vec3; sag: number }[]
  /** poles with long streamers: foot and height */
  masts: readonly (Vec3 & { height: number })[]
  vanes: readonly (Vec3 & { height: number })[]
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; top: number }
}

/** z of a terrace's front edge at x. */
export function frontAt(terrace: Terrace, x: number): number {
  const f = terrace.front
  if (x <= f[0].x) return f[0].z
  for (let i = 1; i < f.length; i++) {
    if (x <= f[i].x) {
      const a = f[i - 1]
      const k = (x - a.x) / (f[i].x - a.x)
      return a.z + (f[i].z - a.z) * k
    }
  }
  return f[f.length - 1].z
}

/** A point of a bridge's middle line, t from 0 (terrace) to 1 (stack). */
export function bridgeAt(b: Bridge, t: number): Vec3 {
  const hump = 4 * t * (1 - t)
  return {
    x: b.from.x + (b.to.x - b.from.x) * t,
    y: b.from.y + (b.to.y - b.from.y) * t + b.crown * hump,
    z: b.from.z + (b.to.z - b.from.z) * t + b.sweep * hump,
  }
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function makeTerrace(level: number, tier: number, stair: number | null, rng: Rng): Terrace {
  const halfWidth = GALE.halfWidth - GALE.shrink * level
  const base = -GALE.depth * level
  const bow = 1.6 + rng() * 1.2
  const wave = 0.35 + rng() * 0.45
  const phase = rng() * Math.PI * 2
  const edge = (x: number): number =>
    base + bow * Math.cos((x / halfWidth) * Math.PI * 0.5) - bow * 0.5 + wave * Math.sin(x * 0.19 + phase)
  const front: { x: number; z: number }[] = []
  const n = Math.round((halfWidth * 2) / 1.6)
  const at = stair === null ? 0 : edge(stair)
  for (let i = 0; i <= n; i++) {
    const x = -halfWidth + (2 * halfWidth * i) / n
    // straight where a stair meets it
    const near = stair === null ? 0 : 1 - smooth(GALE.stairHalf + 1.6, GALE.stairHalf + 6, Math.abs(x - stair))
    front.push({ x, z: edge(x) * (1 - near) + at * near })
  }
  return { level, y: GALE.rise * level, halfWidth, back: -GALE.depth * tier - GALE.topDepth, front }
}

export function planGaleCity(theme: Pick<GaleTheme, 'seed' | 'tier'>): GalePlan {
  const { seed, tier } = theme
  const rng = makeRng(seed ^ 0x6a1e)
  const first: 1 | -1 = rng() < 0.5 ? -1 : 1
  /** the side a level's own stair comes up on */
  const sideOf = (level: number): 1 | -1 => (level % 2 ? first : (-first as 1 | -1))

  const terraces: Terrace[] = [makeTerrace(0, tier, null, rng)]
  const stairs: Stair[] = []
  for (let level = 1; level <= tier; level++) {
    const x = sideOf(level) * (5 + rng() * 2.4)
    const terrace = makeTerrace(level, tier, x, rng)
    const top = frontAt(terrace, x)
    terraces.push(terrace)
    stairs.push({ level, x, top, foot: top + GALE.steps * GALE.tread })
  }
  const last = terraces[tier]
  const midOf = (level: number, x: number): number => {
    const front = frontAt(terraces[level], x)
    return level === tier ? front - GALE.depth * 0.5 : (front + frontAt(terraces[level + 1], x)) / 2
  }

  const bridges: Bridge[] = []
  const stacks: Stack[] = []
  for (let level = 1; level <= tier; level++) {
    const side = sideOf(level)
    const w = terraces[level].halfWidth
    const from = { x: side * w, y: terraces[level].y, z: midOf(level, side * (w - 1)) }
    const x = side * (w + GALE.bridgeSpan + rng() * 3 + GALE.stackRadius)
    const y = from.y + 0.4 + rng() * 1.4
    const z = from.z + (rng() - 0.5) * 4
    stacks.push({ x, y, z, radius: GALE.stackRadius })
    bridges.push({
      level, side, from,
      to: { x: x - side * (GALE.stackRadius - 0.6), y, z },
      sweep: 1.6 + rng() * 1.4, crown: 0.9 + rng() * 0.4, stack: stacks.length - 1,
    })
  }

  const pavilions: Pavilion[] = []
  for (let level = 1; level < tier; level++) {
    for (const side of [1, -1] as const) {
      // the side with the bridge always has one; the other usually
      if (side !== sideOf(level) && rng() < 0.25) continue
      const x = side * (terraces[level].halfWidth - 8 - rng())
      pavilions.push({ x, y: terraces[level].y, z: midOf(level, x) + 0.6, radius: GALE.pavilionRadius, yaw: rng() * 0.4, great: false })
    }
  }
  const crown = { x: 0, y: last.y, z: frontAt(last, 0) - 12.5 }
  pavilions.push({ ...crown, radius: GALE.greatRadius, yaw: Math.PI / 8, great: true })
  for (const s of stacks) pavilions.push({ x: s.x, y: s.y, z: s.z, radius: 2.7, yaw: rng() * 0.6, great: false })

  // houses lean on the wall behind them, clear of the stair in it and of the pavilions
  const houses: House[] = []
  for (let level = 0; level < tier; level++) {
    const w = terraces[level + 1].halfWidth
    const blocked = [{ x: stairs[level].x, half: GALE.stairHalf + 1.2 }]
    for (const p of pavilions) if (!p.great && p.y === terraces[level].y && Math.abs(p.x) < w) blocked.push({ x: p.x, half: p.radius + 1.6 })
    let x = -w + 3 + rng() * 2
    while (x < w - 8) {
      const width = 5.2 + rng() * 2
      const mid = x + width / 2
      const hit = blocked.find((b) => Math.abs(b.x - mid) < b.half + width / 2)
      if (hit) {
        x = hit.x + hit.half + 0.3 + rng()
        continue
      }
      // a gap now and then, where the wall shows its doors
      if (rng() < 0.8) {
        const depth = 4.2 + rng() * 0.7
        const z = Math.min(frontAt(terraces[level + 1], x), frontAt(terraces[level + 1], mid), frontAt(terraces[level + 1], x + width))
        houses.push({ x: mid, y: terraces[level].y, z: z + depth / 2 - 0.15, width, depth, height: rng() < 0.45 ? 5.7 : 3.2, hue: rng() })
      }
      x += width + 1.6 + rng() * 2.6
    }
  }

  const portals: { x: number; z: number; y: number; yaw: number }[] = []
  for (let level = 1; level <= tier; level++) {
    const t = terraces[level]
    for (let x = -t.halfWidth + 3.4; x < t.halfWidth - 3; x += 4.7) {
      if (Math.abs(x - stairs[level - 1].x) < GALE.stairHalf + 2.4) continue
      if (houses.some((h) => h.y === terraces[level - 1].y && Math.abs(h.x - x) < h.width / 2 + 1.7)) continue
      const slope = frontAt(t, x + 0.8) - frontAt(t, x - 0.8)
      portals.push({ x, y: terraces[level - 1].y, z: frontAt(t, x), yaw: -Math.atan2(slope, 1.6) })
    }
  }

  const pinnacles: Pinnacle[] = []
  const top = last.y
  const backs = 7 + tier
  for (let i = 0; i < backs; i++) {
    const across = (i / (backs - 1)) * 2 - 1
    const radius = 5 + rng() * 2.6
    pinnacles.push({
      x: across * (last.halfWidth + 5) + (rng() - 0.5) * 3,
      y: -GALE.footing,
      z: last.back - 1.5 - rng() * 5 + Math.abs(across) * 4,
      radius,
      height: GALE.footing + top + 4 + (1 - Math.abs(across)) * (7 + tier) + rng() * 6,
      yaw: rng() * Math.PI * 2,
      shape: Math.floor(rng() * 3) as 0 | 1 | 2,
    })
  }
  for (let i = 0, tries = 0; i < 3 + tier * 2 && tries < 200; tries++) {
    const side = rng() < 0.5 ? -1 : 1
    const radius = 2.6 + rng() * 2.6
    const x = side * (GALE.halfWidth + 6 + rng() * 26)
    const z = last.back + 4 + rng() * (-last.back - 6)
    const clear = stacks.every((s) => Math.hypot(s.x - x, s.z - z) > s.radius + radius + 2.5)
      && bridges.every((b) => [0, 0.25, 0.5, 0.75, 1].every((t) => {
        const p = bridgeAt(b, t)
        return Math.hypot(p.x - x, p.z - z) > radius + GALE.bridgeHalf + 3.2
      }))
      && pinnacles.every((p) => Math.hypot(p.x - x, p.z - z) > (p.radius + radius) * 0.7)
    if (!clear) continue
    // lower toward the front, so the city keeps its view
    const share = z / last.back
    pinnacles.push({
      x, y: -GALE.footing, z, radius, height: GALE.footing + 1.5 + share * (top + 5) * (0.5 + rng() * 0.6),
      yaw: rng() * Math.PI * 2, shape: Math.floor(rng() * 3) as 0 | 1 | 2,
    })
    i++
  }

  const masts: (Vec3 & { height: number })[] = []
  const ropes: { from: Vec3; to: Vec3; sag: number }[] = []
  for (let level = 0; level <= tier; level++) {
    const t = terraces[level]
    const pair = [-1, 1].map((side) => {
      const x = side * (t.halfWidth - 1.8)
      const mast = { x, y: t.y, z: frontAt(t, x) - 1, height: 7.4 }
      masts.push(mast)
      return { x, y: t.y + mast.height - 0.3, z: mast.z }
    })
    // from the masts to the eaves of what stands above, never across a stair at head height
    if (level < tier) {
      const goal = { x: 0, y: terraces[level + 1].y + 6.2, z: frontAt(terraces[level + 1], 0) - 0.6 }
      masts.push({ x: goal.x, y: terraces[level + 1].y, z: goal.z, height: 6.5 })
      for (const p of pair) ropes.push({ from: p, to: goal, sag: 1.5 + rng() * 0.5 })
    } else {
      const eave = { x: crown.x, y: crown.y + 11.6, z: crown.z }
      for (const p of pair) ropes.push({ from: p, to: eave, sag: 1.6 })
    }
  }
  for (const b of bridges) {
    const s = stacks[b.stack]
    ropes.push({
      from: { x: b.side * (terraces[b.level].halfWidth - 1.8), y: b.from.y + 7.1, z: frontAt(terraces[b.level], b.side * (terraces[b.level].halfWidth - 1.8)) - 1 },
      to: { x: s.x, y: s.y + 6.1, z: s.z }, sag: 1.7,
    })
  }

  const vanes: (Vec3 & { height: number })[] = []
  for (const p of pavilions) vanes.push({ x: p.x, y: p.y + roofTop(p), z: p.z, height: p.great ? 1.9 : 1.15 })
  for (const h of houses) if (h.height > 4 && rng() < 0.6) vanes.push({ x: h.x + h.width * 0.3, y: h.y + houseRidge(h) - 0.12, z: h.z, height: 1 })

  const maxX = Math.max(...stacks.map((s) => Math.abs(s.x) + s.radius), ...pinnacles.map((p) => Math.abs(p.x) + p.radius))
  return {
    seed, tier, terraces, stairs, bridges, stacks, pavilions, houses, portals, pinnacles, ropes, masts, vanes,
    bounds: {
      minX: -maxX, maxX, minZ: Math.min(...pinnacles.map((p) => p.z - p.radius)),
      maxZ: Math.max(...terraces[0].front.map((p) => p.z)) + 1,
      top: Math.max(...pinnacles.map((p) => p.y + p.height), crown.y + 16),
    },
  }
}

/** Height of a pavilion's roof peak over the ground it stands on. */
export function roofTop(p: Pick<Pavilion, 'radius' | 'great'>): number {
  return p.great ? 12.1 : 0.45 + 3 + p.radius * 0.86
}

/** Height of a house's ridge over the ground it stands on. */
export function houseRidge(h: Pick<House, 'height' | 'depth'>): number {
  return h.height + (h.depth / 2 + 0.75) * 0.82
}

/** Height of the ground people stand on at a place in the city's frame, or null where there is none. */
export function floorAt(plan: GalePlan, x: number, z: number): number | null {
  for (const s of plan.stacks) if (Math.hypot(x - s.x, z - s.z) <= s.radius - 0.7) return s.y
  for (const b of plan.bridges) {
    const t = (x - b.from.x) / (b.to.x - b.from.x)
    if (t < 0 || t > 1) continue
    const p = bridgeAt(b, t)
    if (Math.abs(z - p.z) <= GALE.bridgeHalf - 0.3) return p.y
  }
  for (const s of plan.stairs) {
    if (Math.abs(x - s.x) <= GALE.stairHalf - 0.35 && z >= s.top && z <= s.foot) {
      const top = plan.terraces[s.level].y
      return top - Math.min(GALE.rise, ((z - s.top) / (s.foot - s.top)) * GALE.rise)
    }
  }
  for (let i = plan.terraces.length - 1; i >= 0; i--) {
    const t = plan.terraces[i]
    if (Math.abs(x) <= t.halfWidth && z >= t.back && z <= frontAt(t, x)) return t.y
  }
  return null
}

/** What stands in the way on a floor, as upright cylinders. */
export function solidsOf(plan: GalePlan): { x: number; z: number; r: number; y: number; height: number }[] {
  const out: { x: number; z: number; r: number; y: number; height: number }[] = []
  for (const p of plan.pavilions) {
    for (let i = 0; i < 8; i++) {
      const a = p.yaw + ((i + 0.5) / 8) * Math.PI * 2
      out.push({ x: p.x + Math.sin(a) * p.radius * 0.86, z: p.z + Math.cos(a) * p.radius * 0.86, r: p.great ? 0.3 : 0.2, y: p.y, height: 3.4 })
    }
  }
  for (const h of plan.houses) {
    // a row of circles as wide as the house is deep
    const r = h.depth / 2
    const n = Math.max(2, Math.ceil(h.width / r))
    for (let i = 0; i < n; i++) {
      out.push({ x: h.x - h.width / 2 + r * 0.8 + ((h.width - r * 1.6) * i) / (n - 1), z: h.z, r, y: h.y, height: h.height })
    }
  }
  for (const m of plan.masts) out.push({ x: m.x, z: m.z, r: 0.22, y: m.y, height: m.height })
  return out
}
