// Where a defence is fought: the gate, which way is out, and the places on the wall. Pure.
//
// The gate's own space: u = along the wall, v = out of the base, both from the middle of the gate's outer face (m).
import type { BaseLayout } from '../../../layout/index.ts'

export interface Spot {
  x: number
  z: number
}

export interface WallPost extends Spot {
  /** The way out of the base from here, `atan2(x, z)`. */
  yaw: number
}

export interface GateSpec extends Spot {
  /** Unit vector out of the base; `x`, `z` are the middle of the gate's outer face. */
  outX: number
  outZ: number
  /** Half its opening, and how thick the wall is. */
  half: number
  thickness: number
}

export interface DefenseSite {
  gate: Readonly<GateSpec>
  /** Places for squads on the wall, the most important first. */
  posts: readonly WallPost[]
}

export const uOf = (g: GateSpec, x: number, z: number): number => (x - g.x) * g.outZ - (z - g.z) * g.outX
export const vOf = (g: GateSpec, x: number, z: number): number => (x - g.x) * g.outX + (z - g.z) * g.outZ

export function place<T extends Spot>(g: GateSpec, u: number, v: number, out: T): T {
  out.x = g.x + u * g.outZ + v * g.outX
  out.z = g.z - u * g.outX + v * g.outZ
  return out
}

/** Any gate in a straight front wall; the posts stand beside it, `along` metres to each side. */
export function gateSite(gate: GateSpec, along: readonly number[] = [12, 24]): DefenseSite {
  const yaw = Math.atan2(gate.outX, gate.outZ)
  return { gate, posts: along.flatMap((u) => [u, -u].map((s) => place(gate, s, -gate.thickness / 2, { x: 0, z: 0, yaw }))) }
}

/** A base of `src/bases/layout`: posts on the front wall, then the sides, then the back. */
export function siteOf(layout: BaseLayout): DefenseSite {
  const { gateOpening: o, outer, thickness: t } = layout.walls
  const front = gateSite({ x: (o.minX + o.maxX) / 2, z: o.maxZ, outX: 0, outZ: 1, half: (o.maxX - o.minX) / 2, thickness: t })
  const side = (x: number, z: number, yaw: number): WallPost => ({ x, z, yaw })
  const [l, r] = [outer.minX + t / 2, outer.maxX - t / 2]
  const at = [outer.maxZ / 2, outer.minZ / 2]
  return {
    gate: front.gate,
    posts: [
      ...front.posts,
      ...at.flatMap((z) => [side(r, z, Math.PI / 2), side(l, z, -Math.PI / 2)]),
      side(0, outer.minZ + t / 2, Math.PI),
    ],
  }
}

/** Inside the walls and clear of the gateway. */
export const isInside = (g: GateSpec, x: number, z: number): boolean => {
  const v = vOf(g, x, z)
  return v < -g.thickness || (v < 0 && Math.abs(uOf(g, x, z)) > g.half)
}

/** On the attackers' side of the wall. */
export const isOutside = (g: GateSpec, x: number, z: number): boolean => vOf(g, x, z) > 0

/** The next point to walk to on the way to (x, z): through the gate where the two are on different sides of it. */
export function throughGate(g: GateSpec, fromX: number, fromZ: number, x: number, z: number, out: Spot): Spot {
  const inside = isInside(g, fromX, fromZ)
  const wantIn = isInside(g, x, z)
  const lined = Math.abs(uOf(g, fromX, fromZ)) < g.half - 1
  const [near, far] = [3, g.thickness + 2.5]
  // (straight on until clear of the gateway, or the way to a post on the wall leads back into it)
  const clear = inside && (Math.abs(uOf(g, fromX, fromZ)) > g.half || vOf(g, fromX, fromZ) < -g.thickness - 2)
  if (wantIn && !clear) return place(g, 0, lined || inside ? -far : near, out)
  if (!wantIn && vOf(g, fromX, fromZ) < 0.5) return place(g, 0, lined || !inside ? near : -far, out)
  out.x = x
  out.z = z
  return out
}
