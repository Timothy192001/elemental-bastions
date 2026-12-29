// What is left out of a thing that stands on a siege's field, and where (pure). `glass.ts` says the same to the graphics card.

/** The groups in the scene that are seen through, by the names their own features give them. One that is not there is not missed.
 *  Walls, the gate and the Citadel are not among them: the camera keeps out of those by itself, and nobody is to look into a base. */
export const SEEN_THROUGH: ReadonlySet<string> = new Set([
  'siege-engines', // rams and trebuchets
  'medic-tents',
  'siege-war-camp',
  'siege-woven-camp', // the camp's flags
  'supply-wagons',
  'field-works', // stakes, fences, standards
  'siege-outwatch', // the outer guard's post on the road
  'siege-wall-stairs',
  'ov83-portcullis', // the scaffold over the gateway, its winch and the grid
  'war-gate-rally-horn',
  'faction-banner-capture',
])

export const PAST = {
  /** Round the line from the camera to the hero's chest: this much is left out ... */
  most: 0.9,
  /** ... within so many metres beside the hero (all of it, none of it), and as much less nearer the camera as things look larger there. */
  hole: [1.15, 1.6],
  /** The narrowest that gets, as a share: at the lens itself. */
  tip: 0.22,
  /** Shares of the way to the hero: up to the first all of it counts, past the second nothing does (what the hero stands at stays whole). */
  front: [0.86, 0.95],
  /** What is nearer the camera than the hero fills the picture beside them too: this much of it goes, over these shares of the way, and so wide. */
  thin: 0.8,
  near: [0.55, 0.8],
  wide: [2.6, 4.2],
  /** m from the lens: all of it goes, nothing does. */
  lens: [1.3, 2.4],
} as const

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** The share of a thing left out at the point (x, y, z): the camera is at a, the hero's chest at b. */
export function leftOut(ax: number, ay: number, az: number, bx: number, by: number, bz: number, x: number, y: number, z: number): number {
  const P = PAST
  const wx = bx - ax
  const wy = by - ay
  const wz = bz - az
  const ox = x - ax
  const oy = y - ay
  const oz = z - az
  const t = (ox * wx + oy * wy + oz * wz) / Math.max(wx * wx + wy * wy + wz * wz, 1e-4)
  const dx = ox - wx * t
  const dy = oy - wy * t
  const dz = oz - wz * t
  const side = Math.sqrt(dx * dx + dy * dy + dz * dz) / Math.max(P.tip, Math.min(1, t))
  const hole = P.most * (1 - smooth(P.hole[0], P.hole[1], side)) * (1 - smooth(P.front[0], P.front[1], t))
  const thin = P.thin * (1 - smooth(P.near[0], P.near[1], t)) * (1 - smooth(P.wide[0], P.wide[1], side))
  return Math.max(hole, thin, 1 - smooth(P.lens[0], P.lens[1], Math.sqrt(ox * ox + oy * oy + oz * oz)))
}
