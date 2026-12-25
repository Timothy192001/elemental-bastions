// Where the things stand, how one gets at them, and what their prompts say (pure). The spots were picked on what the walker
// bumps into in both views of all four cities, everything other features put up included; the test holds them to the layout.
import type { FactionId } from '../../bases/core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../bases/walker/index.ts'

export interface Spot { x: number; z: number; yaw: number }

/** The bell's little watchtower, looking at the plaza's middle (0, 2). */
export const BELL: Spot = { x: -8.5, z: -7, yaw: Math.atan2(8.5, 9) }
/** The bench, across from the market, its back to the wall. */
export const BENCH: Spot = { x: 13.6, z: 1.2, yaw: -Math.PI / 2 }
export const PERCH: Spot = { x: 7.5, z: -8, yaw: Math.atan2(-7.5, 10) }
/** Two by the gate, two at the plaza's corners. */
export const BRAZIERS: readonly Spot[] = [
  { x: -9, z: 32.4, yaw: 0 }, { x: 9, z: 32.4, yaw: 0.8 }, { x: -15.2, z: 12.6, yaw: 1.7 }, { x: 15.4, z: 12.5, yaw: 2.4 },
]

/** Metres: half the tower's foot, where its rope hangs before it, the seat, the perch's bar, the bowl's rim. */
export const SIZE = {
  tower: 0.85, rope: 1.04,
  bench: { half: 1.05, back: -0.32, front: 0.05, seat: 0.48 },
  perch: { r: 0.18, y: 0.92 },
  bowl: { r: 0.42, y: 0.96 },
} as const
/** How far from a thing's middle the hero stands to use it (m). */
export const STAND = { bell: 1.42, bench: 0.48, bird: 0.62, brazier: 0.92 } as const

/** A spot's own metres (+z is its front) to the city's. */
export function fromSpot(s: Spot, x: number, z: number): { x: number; z: number } {
  const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)]
  return { x: s.x + x * cos + z * sin, z: s.z - x * sin + z * cos }
}

const box = (s: Spot, x0: number, x1: number, z0: number, z1: number, height: number): PolyCollider => ({
  kind: 'poly', height,
  points: ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).map(([x, z]) => {
    const p = fromSpot(s, x, z)
    return [p.x, p.z] as const
  }),
})
const round = (s: Spot, r: number, height: number): PolyCollider => ({
  kind: 'poly', height,
  points: Array.from({ length: 8 }, (_, i) => [s.x + Math.sin((i / 8) * Math.PI * 2) * r, s.z + Math.cos((i / 8) * Math.PI * 2) * r] as const),
})

/** The seat reaches a little over what is solid: whoever turns round before it can sit straight down. */
export const SOLIDS: readonly PolyCollider[] = [
  box(BELL, -SIZE.tower, SIZE.tower, -SIZE.tower, SIZE.tower, 5),
  box(BENCH, -SIZE.bench.half, SIZE.bench.half, SIZE.bench.back, SIZE.bench.front, 0.9),
  round(PERCH, SIZE.perch.r, 1.4),
  ...BRAZIERS.map((b) => round(b, SIZE.bowl.r, 1)),
]

export type Kind = 'bell' | 'bench' | 'bird' | 'brazier'
export const ZONE = 'ambient-'
export const zoneOfKind = (kind: Kind, i = 0): string => `${ZONE}${kind}${kind === 'brazier' ? `-${i}` : ''}`

/** The birds' names. */
export const BIRD_NAMES: Readonly<Record<FactionId, string>> = { flame: 'Cinder', tide: 'Brine', stone: 'Flint', gale: 'Wisp' }

const front = (s: Spot, far: number): { x: number; z: number } => fromSpot(s, 0, far)

export interface Points {
  bell: InteractionPoint
  bird: InteractionPoint
  /** to sit down, and to get up again */
  sit: InteractionPoint
  rise: InteractionPoint
  braziers: readonly InteractionPoint[]
}
export function pointsOf(faction: FactionId): Points {
  const seat = { zoneId: zoneOfKind('bench'), ...front(BENCH, STAND.bench), range: 1.3 }
  return {
    bell: { zoneId: zoneOfKind('bell'), label: 'Ring the bell', ...front(BELL, STAND.bell), range: 1.7 },
    bird: { zoneId: zoneOfKind('bird'), label: `Pet ${BIRD_NAMES[faction]}`, x: PERCH.x, z: PERCH.z, range: 1.8 },
    sit: { ...seat, label: 'Sit down' },
    rise: { ...seat, label: 'Stand up' },
    braziers: BRAZIERS.map((b, i) => ({ zoneId: zoneOfKind('brazier', i), label: 'Light the brazier', x: b.x, z: b.z, range: 1.7 })),
  }
}

/** Where the hero stands to use a thing, coming from `x, z`, and which way they face then. */
export function standFor(kind: Kind, i: number, x: number, z: number): Spot {
  if (kind === 'bell') return { ...fromSpot(BELL, -0.1, STAND.bell), yaw: BELL.yaw + Math.PI }
  if (kind === 'bench') return { ...front(BENCH, STAND.bench), yaw: BENCH.yaw }
  // round things are used from wherever one comes
  const at = kind === 'bird' ? PERCH : BRAZIERS[i]
  const d = Math.hypot(x - at.x, z - at.z)
  const [ux, uz] = d > 1e-3 ? [(x - at.x) / d, (z - at.z) / d] : [Math.sin(at.yaw), Math.cos(at.yaw)]
  return { x: at.x + ux * STAND[kind], z: at.z + uz * STAND[kind], yaw: Math.atan2(-ux, -uz) }
}
