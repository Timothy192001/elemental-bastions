// Where the wall of a besieged base goes on, past the field's edge to the hills, and what of it is solid. Pure: no DOM, no
// Three. World metres as in the siege: the base's middle at 0, the enemy at -z.
import { FACE, WINGS, boxCircles, type Circle, type Spot } from '../../bases/integration/stage3/ground.ts'
import { LAYOUT } from '../../bases/layout/index.ts'

/** The middle of the wall's thickness. */
export const MIDDLE = FACE + LAYOUT.wallThickness / 2

export const LONG = {
  /** The base's own wall stopped here (|x|), a step past where the hero is held. */
  from: WINGS[0].maxX,
  /** Its last metre is in the bank round the field, which rises from 174. */
  to: 181,
  /** The first tower closes the base's own wall; the others stand along the rest of it. */
  towers: [61.4, 89, 117, 145, 171],
  /** Radius of a tower's drum at the top and at the foot, and how far it looks over the wall. */
  drum: { top: 3.15, foot: 3.6, over: 2.4 },
  /** The first is the greater, for the field looks at it. */
  first: { top: 3.5, foot: 4.05, over: 3.6 },
  /** The hero comes no further than the first tower; the camera a little further. */
  solidTo: 72,
  /** Trees and bushes so near to the wall are taken out of the ground it stands on. */
  clear: 1.6,
} as const

export type Drum = { top: number; foot: number; over: number }
export const drumOf = (i: number): Drum => (i === 0 ? LONG.first : LONG.drum)

/** The stretches of wall between the towers (|x|); each goes a little into its towers. */
export function stretches(): { from: number; to: number }[] {
  const at = LONG.towers
  return at.map((x, i) => ({ from: i === 0 ? LONG.from : at[i - 1] + 1, to: i === 0 ? x : x - 1 })).slice(1).concat({ from: at[at.length - 1] + 1, to: LONG.to })
}

/** What is solid of it, on both sides. */
export function longCircles(): Circle[] {
  const out: Circle[] = []
  for (const s of [1, -1]) {
    out.push({ x: s * LONG.towers[0], z: MIDDLE, r: LONG.first.foot })
    const a = s * LONG.from
    const b = s * LONG.solidTo
    boxCircles({ minX: Math.min(a, b), maxX: Math.max(a, b), minZ: FACE, maxZ: FACE + LAYOUT.wallThickness }, out)
  }
  return out
}

/** Does something that grows here stand in the new wall? */
export function inTheWay(x: number, z: number): boolean {
  const far = Math.abs(x)
  if (far < LONG.from || far > LONG.to) return false
  if (Math.abs(z - MIDDLE) < LAYOUT.wallThickness / 2 + LONG.clear) return true
  return LONG.towers.some((t, i) => {
    const r = drumOf(i).foot + LONG.clear
    const dx = far - t
    const dz = z - MIDDLE
    return dx * dx + dz * dz < r * r
  })
}

/** The round towers the siege builds itself: on the front wall, at its corners, and the low ones in the yard. */
export function ownDrums(turrets: readonly Spot[]): Spot[] {
  const x = LAYOUT.halfWidth + LAYOUT.wallThickness / 2
  const z = LAYOUT.halfDepth + LAYOUT.wallThickness / 2
  return [
    ...turrets.map((t) => ({ x: t.x, z: t.z })),
    { x, z }, { x: -x, z }, { x, z: -z }, { x: -x, z: -z },
    { x: -6, z: 3 }, { x: 6, z: 3 }, { x: -8, z: 23 }, { x: 8, z: 23 },
  ]
}
