// Pure troop rules (MASTER_PLAN 5.3): marching soldiers heading for the same place form a squad behind a
// leader and walk in a wedge; some squads swing out to one side and come in on a flank; in Conquest a couple
// of soldiers stay on each post their side takes, to hold it.
import { hash01 } from './brain.ts'

export const SQUAD = {
  /** metres between ranks in the wedge */
  spacing: 2.3,
  /** a marcher this close to a squad's leader joins it (it then catches up while the leader slows) */
  joinRange: 45,
  /** largest squad; more start a new one */
  maxSize: 6,
  /** the wedge breaks up this close to the goal (everyone goes in on their own) */
  formUntil: 12,
  /** share of squads that flank */
  flankShare: 0.5,
  /** how far round (radians) a flanking squad swings from the straight line in */
  flankAngle: 0.85,
  /** only flank when the goal is this far away */
  flankMin: 30,
  /** a flanking squad turns straight in this close */
  flankDone: 14,
  /** the leader slows while a follower is this far (m) behind its slot ... */
  lagStart: 2.5,
  /** ... down to `slowest` of its speed at this lag */
  lagFull: 8,
  slowest: 0.55,
  /** soldiers that stay on each post their side holds */
  holdPerPost: 2,
}

export interface Marcher {
  id: number
  x: number
  z: number
  /** where it is going, as a name shared by all heading the same way (a post id, a core, a staging point) */
  goal: string
  gx: number
  gz: number
}

export interface SquadSlot {
  leaderId: number
  /** 0 = the leader */
  rank: number
  size: number
  /** -1 = flanks left, 1 = right, 0 = straight in */
  flank: number
}

/**
 * Group marchers into squads: by goal; the one nearest the goal leads, the others join it if close enough
 * (and the squad has room), else they lead a squad of their own. Ranks follow distance to the leader, so
 * the nearest take the front slots.
 */
export function formSquads(units: readonly Marcher[]): Map<number, SquadSlot> {
  const out = new Map<number, SquadSlot>()
  const byGoal = new Map<string, Marcher[]>()
  for (const u of units) {
    const list = byGoal.get(u.goal)
    if (list) list.push(u)
    else byGoal.set(u.goal, [u])
  }
  for (const [goal, list] of byGoal) {
    const d = (u: Marcher) => Math.hypot(u.x - u.gx, u.z - u.gz)
    const left = [...list].sort((a, b) => d(a) - d(b) || a.id - b.id)
    while (left.length) {
      const leader = left.shift()!
      const members = left
        .map((u) => ({ u, r: Math.hypot(u.x - leader.x, u.z - leader.z) }))
        .filter((m) => m.r <= SQUAD.joinRange)
        .sort((a, b) => a.r - b.r || a.u.id - b.u.id)
        .slice(0, SQUAD.maxSize - 1)
      const size = members.length + 1
      const flank = flankSide(leader.id, goal)
      out.set(leader.id, { leaderId: leader.id, rank: 0, size, flank })
      members.forEach((m, i) => {
        out.set(m.u.id, { leaderId: leader.id, rank: i + 1, size, flank })
        left.splice(left.indexOf(m.u), 1)
      })
    }
  }
  return out
}

/** Which way a squad led by `leaderId` to `goal` flanks: the same answer every time for the same pair. */
export function flankSide(leaderId: number, goal: string): number {
  let h = 0
  for (let i = 0; i < goal.length; i++) h = (h * 31 + goal.charCodeAt(i)) | 0
  const r = hash01(leaderId, h)
  if (r >= SQUAD.flankShare) return 0
  return r < SQUAD.flankShare / 2 ? -1 : 1
}

/** Wedge slot of `rank` behind the leader: right (+) / left (-) and back, in metres. */
export function wedgeSlot(rank: number, spacing = SQUAD.spacing): { right: number; back: number } {
  if (rank <= 0) return { right: 0, back: 0 }
  const row = Math.ceil(rank / 2)
  const side = rank % 2 === 1 ? 1 : -1
  return { right: side * row * spacing * 0.85, back: row * spacing }
}

/** World position of a wedge slot behind a leader at (lx, lz) heading along (hx, hz). */
export function slotPoint(lx: number, lz: number, hx: number, hz: number, rank: number): { x: number; z: number } {
  const hl = Math.hypot(hx, hz) || 1
  const fx = hx / hl
  const fz = hz / hl
  // right of the heading (x right, z forward): (fz, -fx)
  const s = wedgeSlot(rank)
  return { x: lx - fx * s.back + fz * s.right, z: lz - fz * s.back - fx * s.right }
}

/**
 * Where a squad leader at (x, z) walks on the way to (gx, gz): straight there, or for a flanking squad a point
 * swung `flankAngle` round the goal to its side, so the squad arcs in and arrives from the flank.
 */
export function leaderWaypoint(x: number, z: number, gx: number, gz: number, flank: number): { x: number; z: number } {
  const dx = x - gx
  const dz = z - gz
  const d = Math.hypot(dx, dz)
  if (!flank || d < SQUAD.flankDone || d < 0.01) return { x: gx, z: gz }
  // swing less as the squad gets closer, so the arc closes onto the goal
  const k = Math.min(1, (d - SQUAD.flankDone) / (SQUAD.flankMin - SQUAD.flankDone))
  const a = flank * SQUAD.flankAngle * k
  const r = d * 0.7
  const ux = dx / d
  const uz = dz / d
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: gx + (ux * c - uz * s) * r, z: gz + (ux * s + uz * c) * r }
}

/** Leader speed share: slows while the squad catches up (worst lag of a follower behind its slot, m). */
export function leaderPace(worstLag: number): number {
  if (worstLag <= SQUAD.lagStart) return 1
  const k = Math.min(1, (worstLag - SQUAD.lagStart) / (SQUAD.lagFull - SQUAD.lagStart))
  return 1 - k * (1 - SQUAD.slowest)
}

/** Does `id` stay to hold a post? The first `holdPerPost` of its side in the ring (lowest ids) do. */
export function holdsPost(id: number, inRing: readonly number[], perPost = SQUAD.holdPerPost): boolean {
  let lower = 0
  for (const o of inRing) if (o < id) lower++
  return inRing.includes(id) && lower < perPost
}
