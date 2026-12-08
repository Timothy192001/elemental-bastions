// Where things go in each bastion (MASTER_PLAN 3.5). Pure numbers, no three.js, so the layout can
// be tested: the wall ring (unchanged from before: same blocks, same colliders), the spots where
// small props hug the walls (inside a wall block's existing collider, so nothing new to bump into),
// and the few big landmarks behind each base, which get their own colliders.
import type { ElementId } from './elements.ts'

export const RING = {
  /** Wall blocks sit on this circle around the core. */
  radius: 11,
  /** Blocks around the circle (some are left out for the gate). */
  steps: 18,
  /** No block within this angle of the gate (radians). */
  gateGap: 0.62,
  /** Blocks within this angle of the gate are the tall gate pillars. */
  pillar: 0.9,
  /** Each block's collider. */
  colliderR: 1.65,
}

export interface RingBlock {
  /** Angle around the core: x = sin(a) * r, z = cos(a) * r (the same convention as the gate yaw). */
  a: number
  /** Signed angle from the gate. */
  diff: number
  tall: boolean
}

/** The wall ring, exactly as world.ts has always built it. */
export function ringBlocks(yaw: number): RingBlock[] {
  const out: RingBlock[] = []
  for (let i = 0; i < RING.steps; i++) {
    const a = (i / RING.steps) * Math.PI * 2
    const diff = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw))
    if (Math.abs(diff) < RING.gateGap) continue
    out.push({ a, diff, tall: Math.abs(diff) < RING.pillar })
  }
  return out
}

/** Offset from the base centre for an angle and distance (base frame -> world x, z). */
export function at(a: number, r: number): { x: number; z: number } {
  return { x: Math.sin(a) * r, z: Math.cos(a) * r }
}

/**
 * Wall-hugging prop spots (braziers, lanterns, chime posts): just outside the wall at a block's
 * angle, so the block's collider already covers them. Only the side and back blocks (not the gate
 * pillars, not the blocks next to them).
 */
export function hugSpots(yaw: number, r = 12.3): { a: number; x: number; z: number }[] {
  return ringBlocks(yaw)
    .filter((b) => Math.abs(b.diff) > 1.3)
    .map((b) => ({ a: b.a, ...at(b.a, r) }))
}

/** Big landmarks behind each base and the colliders they add (offsets from the base centre). */
export interface Landmark {
  kind: 'bamboo' | 'pagoda' | 'falls' | 'forge'
  x: number
  z: number
  /** facing back toward the core */
  a: number
  colliders: { x: number; z: number; r: number }[]
}

export function landmarks(id: ElementId, yaw: number): Landmark[] {
  const back = yaw + Math.PI
  const one = (kind: Landmark['kind'], da: number, r: number, cr: number[]): Landmark => {
    const p = at(back + da, r)
    // colliders along the landmark's width (across the line to the core)
    const cols = cr.map((c, i) => {
      const off = (i - (cr.length - 1) / 2) * 2.2
      const q = at(back + da + off / r, r)
      return { x: q.x, z: q.z, r: c }
    })
    return { kind, x: p.x, z: p.z, a: back + da, colliders: cols }
  }
  switch (id) {
    case 'earth':
      return [one('bamboo', -0.55, 19, [1.3]), one('bamboo', 0.05, 20.5, [1.3]), one('bamboo', 0.62, 18.5, [1.3])]
    case 'fire':
      return [one('forge', 0, 18.5, [1.6, 1.6])]
    case 'air':
      return [one('pagoda', 0, 19.5, [3.1])]
    case 'water':
      return [one('falls', 0, 21, [1.8, 2.2, 1.8])]
  }
}

/** Stone looks for each bastion's walls (also used by the walls and towers the player builds). */
export const STONE_LOOK: Record<ElementId, { color: number; cap: number; rough: number; moss: number }> = {
  // massive grey granite, moss on the tops
  earth: { color: 0xb3b0a4, cap: 0x7f7c70, rough: 0.92, moss: 0.75 },
  // dark basalt
  fire: { color: 0x4a4140, cap: 0x2c2524, rough: 0.82, moss: 0 },
  // pale limestone
  air: { color: 0xf1eee6, cap: 0xffffff, rough: 0.6, moss: 0 },
  // wet blue-grey stone (low roughness = a damp sheen)
  water: { color: 0x7d8f98, cap: 0x5e717c, rough: 0.38, moss: 0.25 },
}
