// The Element Charge (Tim 14 Dec: "get rid of the slide ... have them do like an element charge when you press
// that and you kind of dash through ... like the Earth guy has a big rock that he bursts through and disarm the
// enemies"), pure. A dodge at a sprint (move.ts, `MoveIntent.charge`) drives the fighter forward ~6.5 m in half a
// second, wrapped in their element. Every foe in the way is thrown aside, their guard broken and the attack they
// were winding up cancelled (stunned ~1 s: disarmed). Bots use it too. Drawn and run by element-charge-run.ts.
import type { ElementId } from './elements.ts'

export const CHARGE = {
  /** seconds before another charge */
  cd: 2.4,
  /** hit width round the path (plus the foe's own radius) */
  r: 1.15,
  /** what each element's charge does to a foe in the way */
  hit: {
    // Earth: a boulder shell: the hardest shove, the longest stun, thrown up a little
    earth: { damage: 26, aside: 15, ahead: 8, stun: 1.2, launch: 4, burn: 0, slow: 0 },
    // Fire: a comet: burns
    fire: { damage: 22, aside: 12, ahead: 7, stun: 0.9, launch: 2, burn: 2.5, slow: 0 },
    // Water: a wave: slows, carries foes further along
    water: { damage: 18, aside: 10, ahead: 12, stun: 0.9, launch: 0, burn: 0, slow: 2.4 },
    // Air: a gust: throws the furthest, the lightest hit
    air: { damage: 15, aside: 19, ahead: 6, stun: 0.8, launch: 5, burn: 0, slow: 0 },
  } as Record<ElementId, { damage: number; aside: number; ahead: number; stun: number; launch: number; burn: number; slow: number }>,
  /** bots: charge at a foe between these distances, this share of the times they could */
  bot: { near: 3.5, far: 9, chance: 0.35 },
} as const

/** Distance from (px, pz) to the segment a-b (the stretch of path run this tick). */
export function pathDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return Math.hypot(px - (ax + dx * u), pz - (az + dz * u))
}

/** Is a foe of radius `r` at (px, pz) in the way of this tick's run a-b? */
export function inPath(px: number, pz: number, r: number, ax: number, az: number, bx: number, bz: number): boolean {
  return pathDist(px, pz, ax, az, bx, bz) <= CHARGE.r + r
}

/**
 * The shove on a foe at (dx, dz) from the charger running along (ux, uz) (unit): thrown off to whichever side of
 * the path it stands on (straight ahead: to the right), plus a push along the run. Returns the knock velocity.
 */
export function chargeShove(el: ElementId, ux: number, uz: number, dx: number, dz: number): { vx: number; vz: number } {
  const H = CHARGE.hit[el]
  // the side: the cross product's sign (+ = to the right of the run)
  const side = ux * dz - uz * dx > 0 ? -1 : 1
  const rx = uz * side
  const rz = -ux * side
  return { vx: rx * H.aside + ux * H.ahead, vz: rz * H.aside + uz * H.ahead }
}

/** May a bot charge now? (a foe within its band, cool-down done, its roll under the chance) */
export function botCharges(dist: number, cd: number, roll: number): boolean {
  const B = CHARGE.bot
  return cd <= 0 && dist >= B.near && dist <= B.far && roll < B.chance
}
