// How cloth burns on a fighter who was hit by fire. Every number, and the measure of a robe's texture. Pure but for three's types.
import { Vector3, type BufferGeometry, type SkinnedMesh } from 'three'

export const BURN = {
  /** `game.ts` heats a body with this colour (0xff4a10, linear 1 : 0.069 : 0.005); frost, a plain hit, a downed hero and the
   *  Hollow Legion have others and keep them. Most green for its red, and most blue for its green, that still count as fire */
  green: 0.12,
  blue: 0.3,
  /** heat (the light the game asks for: 0.14-0.5 while burning, 1.6 as fire lands) at which embers are fully there / at their widest */
  full: 0.25,
  most: 1.6,
  /** patches a metre, coarse to fine, and what each adds to the edge they burn along (together 1) */
  size: [6.5, 17, 46] as const,
  share: [0.6, 0.28, 0.12] as const,
  /** how much of the cloth has caught (share of the noise): at rest, more as fire lands, more toward the hem */
  caught: 0.345,
  land: 0.07,
  hem: 0.13,
  /** metres over the ground: below the first the hem's share counts in full, above the second not at all */
  hemFrom: 0.15,
  hemTo: 0.75,
  /** width of the glowing edge (noise), and how black what it left behind is */
  edge: 0.03,
  char: 0.9,
  /** what stays black when the fire is out: this times the scorch mark the game keeps (`marks.ts`: more for
   *  every hit, at most 0.85, half gone in 45 s), at most all of it */
  scar: 1.6,
  /** light of the fire on the whole cloth, in the cloth's own colour: everywhere, and more near the hem */
  warm: 0.35,
  warmHem: 0.5,
} as const

/** The time the embers creep by comes round again after this (ms): a whole number, so handing it on leaves no garbage. */
export const ROUND = 600_000
export const tick = (now: number, dt: number): number => (now + Math.round(dt * 1000)) % ROUND

/** Is this light (linear, as the shader gets it) the game's fire? The same question as in the shader. */
export const isFire = (r: number, g: number, b: number): boolean => r > 0.01 && g < r * BURN.green && b < g * BURN.blue

/** Texture coordinates a metre when a body cannot say. */
export const USUAL = 5
const a = new Vector3()
const b = new Vector3()
const c = new Vector3()
const known = new WeakMap<object, number>()

/** How many times a body's texture goes round in a metre of its cloth: every character is laid out differently, and embers
 *  are to be as large on each. From some twelve hundred of its triangles (`geo`: the shape in full, for a mesh may show a
 *  simpler level), once a shape. */
export function uvPerMetre(mesh: SkinnedMesh, geo: BufferGeometry = mesh.geometry): number {
  const had = known.get(geo)
  if (had !== undefined) return had
  const { index, attributes: { uv, position } } = geo
  let cloth = 0
  let picture = 0
  if (uv && position) {
    const corners = index ? index.count : position.count
    const step = Math.max(1, Math.floor(corners / 3 / 1200)) * 3
    for (let i = 0; i + 2 < corners; i += step) {
      const p = index ? index.getX(i) : i
      const q = index ? index.getX(i + 1) : i + 1
      const r = index ? index.getX(i + 2) : i + 2
      mesh.localToWorld(mesh.getVertexPosition(p, a))
      mesh.localToWorld(mesh.getVertexPosition(q, b)).sub(a)
      mesh.localToWorld(mesh.getVertexPosition(r, c)).sub(a)
      cloth += b.cross(c).length()
      picture += Math.abs((uv.getX(q) - uv.getX(p)) * (uv.getY(r) - uv.getY(p)) - (uv.getX(r) - uv.getX(p)) * (uv.getY(q) - uv.getY(p)))
    }
  }
  const k = Math.sqrt(picture / cloth)
  const found = k > 0.1 && k < 60 ? k : USUAL
  known.set(geo, found)
  return found
}
