// The watch at the Front War Gate: who stands where, and the steps of a shift change. Pure: no DOM, no Three.
import type { PathSpot, PatrolSite } from './patrolPaths.ts'

/** What a soldier carries, and so how it stands. */
export type SoldierKind = 'spear' | 'guard' | 'torch' | 'banner' | 'officer'

/** How far a guard keeps from the city's people and from what the player uses. */
export const NPC_ROOM = 1.05

export const GATE = {
  /** Between two guards of a line; the column marches with the same gaps, so everybody halts beside their own post. */
  spacing: 1.6,
  /** The first post, inside the gate. */
  first: 1.8,
  /** A line's distance from the middle: inside the gate's half opening, clear of its towers. */
  inset: 1.1,
  /** Where the relief faces the old guard, from the post toward the lane; half a gap along, so the lines pass through each other. */
  faceOff: 1.25,
  /** From the middle of the road to the relief's files: the pair without an escort, then escort and relief. */
  files: { alone: 0.62, escort: 0.6, relief: 1.62 },
} as const

export interface GuardPost extends PathSpot {
  id: string
  side: -1 | 1
  /** 0 is nearest the gate. */
  rank: number
  /** How far inside the gate. */
  depth: number
}

/** A place in the gate's own frame: `across` to the left of somebody looking out, `depth` metres inside. */
export function gateSpot(site: PatrolSite, across: number, depth: number, turn = 0): PathSpot {
  const { x, y, z, yaw } = site.gate
  const s = Math.sin(yaw)
  const c = Math.cos(yaw)
  return { x: x + across * c - depth * s, y, z: z - across * s - depth * c, yaw: yaw + turn }
}

/** Two lines facing each other across the way to the gate, `perSide` long or as long as there is room for. */
export function gatePosts(site: PatrolSite, perSide: number): GuardPost[] {
  const across = site.gateHalf - GATE.inset
  const posts: GuardPost[] = []
  for (let rank = 0; rank < perSide; rank++) {
    const depth = GATE.first + rank * GATE.spacing
    const pair = ([1, -1] as const).map((side) => ({
      ...gateSpot(site, side * across, depth, (-side * Math.PI) / 2), id: `gate-${side > 0 ? 'left' : 'right'}-${rank + 1}`, side, rank, depth,
    }))
    // The column needs even ranks: the lines end where the room does.
    if (!pair.every((p) => site.free(p.x, p.z))) break
    posts.push(...pair)
  }
  return posts
}

/** Torches come with the watches of the dark hours, one post in three; by day the same posts carry shield and spear. */
export function postKind(rank: number, night: boolean): SoldierKind {
  if (rank % 3 === 1) return night ? 'torch' : 'guard'
  return rank === 2 ? 'banner' : 'guard'
}

/** What a member of a patrol carries: an officer ahead of five or more, a banner in six or more, a torch at the back. */
export function patrolKind(index: number, size: number): SoldierKind {
  if (index === size - 1) return 'torch'
  if (index === 0 && size >= 5) return 'officer'
  return index === 1 && size >= 6 ? 'banner' : 'spear'
}

export const SHIFT_STEPS = ['muster', 'march-in', 'face-off', 'salute', 'step-out', 'step-in', 'form-up', 'march-home', 'dismiss'] as const
export type ShiftStep = (typeof SHIFT_STEPS)[number]

/** Seconds a step takes; the two marches last until the column is there. */
export const SHIFT_SECONDS: Readonly<Record<ShiftStep, number | null>> = {
  muster: 1.6,
  'march-in': null,
  'face-off': 2.4,
  salute: 2.4,
  'step-out': 2.2,
  'step-in': 2.4,
  'form-up': 2,
  'march-home': null,
  dismiss: 1.4,
}

export function nextStep(step: ShiftStep): ShiftStep | null {
  return SHIFT_STEPS[SHIFT_STEPS.indexOf(step) + 1] ?? null
}
