// Where the attackers' camp stands in a base siege, and what of it is solid (pure). Every number is in `CAMP`.
import { LANE_IDS, isOpen, type SiegeField } from '../../bases/siege/field/index.ts'
import { makeRng } from '../../bases/core/index.ts'

export type CampKind = 'command' | 'round' | 'ridge' | 'fire' | 'rack' | 'stores' | 'drum' | 'stakes'

export interface Pitch { kind: CampKind; x: number; z: number; yaw: number; seed: number }
export interface Spot { x: number; z: number }
export interface Circle extends Spot { r: number }

/** Half of what each takes up, across and deep (m), with its ropes. */
export const FOOT: Readonly<Record<CampKind, { x: number; z: number }>> = {
  command: { x: 3.6, z: 3.4 },
  round: { x: 2.6, z: 2.6 },
  ridge: { x: 2.3, z: 2.3 },
  fire: { x: 0.9, z: 0.9 },
  rack: { x: 1.3, z: 0.6 },
  stores: { x: 1.3, z: 0.9 },
  drum: { x: 0.9, z: 0.8 },
  stakes: { x: 1.9, z: 0.5 },
}

export const CAMP = {
  /** Two rows of tents (m from the back edge of the camp). The back one stands between the poles of the pennants. */
  rows: [{ back: 3.6, at: [-38, -26, -14, 22, 34] }, { back: 9.4, at: [-38.6, -31, -21.6, 21.6, 31, 38.6] }],
  /** The commander's tent, in the middle at the very back. */
  command: { x: -2.1, back: 2.7 },
  /** How far everything keeps from the ways out of the camp, from a soldier's place, and the tents from the middle (m). */
  way: 3.4,
  soldier: 1.4,
  lane: 8.6,
  /** How far a tent may stand off its mark (m), and be turned from the front (rad). */
  loose: 0.3,
  turn: 0.12,
} as const

/** The poles of the camp's pennants, as stage3/siege-world.ts scatters them: about where, and how far off (m). */
export const POLES = { at: [-32, -20, -8, 4, 16, 28, 40], back: 4.5, x: 1.6, z: 1.1 } as const

export interface CampSite {
  field: SiegeField
  seed: number
  /** Where the attackers stand as the siege begins. */
  soldiers: readonly Spot[]
  /** Other things that stand in the camp already. */
  taken: readonly Circle[]
}

/** How far a point is from what stands there, 0 inside. */
export const reach = (p: Pitch, x: number, z: number): number => {
  const f = FOOT[p.kind]
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  const dx = x - p.x
  const dz = z - p.z
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - f.x), Math.max(0, Math.abs(dx * s + dz * c) - f.z))
}

/** Squads fall in at the camp's middle and march from there to the head of their road. */
function toWays(field: SiegeField, p: Pitch): number {
  const from = field.waypoints.find((w) => w.kind === 'camp')!
  let best = Infinity
  for (const id of LANE_IDS) {
    const [a, b] = field.lanes[id].line
    for (let k = 0; k <= 16; k++) {
      best = Math.min(best, reach(p, from.x + ((a.x - from.x) * k) / 16, from.z + ((a.z - from.z) * k) / 16), reach(p, a.x + ((b.x - a.x) * k) / 16, a.z + ((b.z - a.z) * k) / 16))
    }
  }
  return best
}

/** The camp of one siege. What has no room (somebody stands there, a rock, a road) is left out. */
export function campPlan(site: CampSite): Pitch[] {
  const { field } = site
  const { minZ, maxZ } = field.camp
  const rng = makeRng(site.seed + 911)
  const out: Pitch[] = []
  const put = (kind: CampKind, x: number, z: number, yaw: number, loose = 0): void => {
    // (always as many numbers from the seed, whatever is left out)
    const p: Pitch = { kind, x: x + (rng() - 0.5) * 2 * loose, z: z + (rng() - 0.5) * 2 * loose, yaw: yaw + (rng() - 0.5) * 2 * loose * (CAMP.turn / CAMP.loose), seed: Math.floor(rng() * 1e6) }
    const f = FOOT[kind]
    const r = Math.max(f.x, f.z)
    // (the very back of the camp is the edge of the field: only rocks are asked about there)
    if (p.z + f.z > maxZ + 1 || !isOpen(field, p.x, Math.max(p.z, field.bounds.minZ + r), r)) return
    if (kind !== 'command' && Math.abs(p.x) - f.x < CAMP.lane) return
    if (toWays(field, p) < CAMP.way || site.soldiers.some((s) => reach(p, s.x, s.z) < CAMP.soldier)) return
    if (site.taken.some((c) => reach(p, c.x, c.z) < c.r)) return
    if (out.some((q) => near(p, q))) return
    out.push(p)
  }
  put('command', CAMP.command.x, minZ + CAMP.command.back, 0)
  CAMP.rows.forEach((row, r) => row.at.forEach((x, i) => put((i + r) % 2 ? 'round' : 'ridge', x, minZ + row.back, -Math.sign(x) * 0.1, CAMP.loose)))
  for (const s of [-1, 1]) {
    put('drum', s * 10.4, minZ + 7.6, -s * 0.35)
    put('fire', s * 14, minZ + 9.4, 0, 0.15)
    put('fire', s * 26.2, minZ + 10.6, 0, 0.15)
    put('rack', s * 26.2, minZ + 7.6, -s * 0.08, 0.1)
    put('stores', s * 34.8, minZ + 9.6, s * 1.45)
    put('stores', s * 14.6, minZ + 7.4, s * 0.12)
  }
  // sharpened stakes along the back, behind everything, and at the camp's two corners
  for (const s of [-1, 1]) {
    for (const x of [8.5, 13, 17.5, 22, 26.5, 31, 35.5]) put('stakes', s * x, minZ - 0.2, Math.PI)
    put('stakes', s * 41.6, minZ + 8, s * 1.35)
    put('stakes', s * 41.6, minZ + 14, s * 1.35)
  }
  return out
}

/** Do two things stand in each other's way? Told by the corners and middles of the one against the box of the other. */
function near(a: Pitch, b: Pitch): boolean {
  return corners(a).some((p) => reach(b, p.x, p.z) < 0.15) || corners(b).some((p) => reach(a, p.x, p.z) < 0.15)
}

export function corners(p: Pitch): Spot[] {
  const f = FOOT[p.kind]
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  const out: Spot[] = []
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) out.push({ x: p.x + u * f.x * c + v * f.z * s, z: p.z - u * f.x * s + v * f.z * c })
  return out
}

/** What the hero cannot walk through (the fires can be stepped over: they stop nobody). */
export function campCircles(plan: readonly Pitch[]): Circle[] {
  const out: Circle[] = []
  const at = (p: Pitch, u: number, v: number, r: number): void => {
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    out.push({ x: p.x + u * c + v * s, z: p.z - u * s + v * c, r })
  }
  for (const p of plan) {
    if (p.kind === 'round') at(p, 0, 0, 2.2)
    else if (p.kind === 'ridge') for (const u of [-0.75, 0.75]) for (const v of [-1, 0, 1]) at(p, u, v, 1.05)
    else if (p.kind === 'command') for (const u of [-2, -0.7, 0.7, 2]) for (const v of [-1, 0.6]) at(p, u, v, 1.3)
    else if (p.kind === 'drum') at(p, 0, 0, 0.75)
    else if (p.kind === 'fire') at(p, 0, 0, 0.55)
    else {
      const w = FOOT[p.kind].x
      const r = p.kind === 'stores' ? 0.7 : 0.45
      const n = Math.ceil((w - r) / r) + 1
      for (let i = 0; i < n; i++) at(p, (w - r) * ((2 * i) / (n - 1) - 1), 0, r)
    }
  }
  return out
}
