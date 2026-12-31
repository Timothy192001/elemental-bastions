// Rams against the garrison outside the wall: pure, and every number of it. World metres as the siege has them: the wall's
// face at FACE, the attackers come from -z, a yaw of 0 looks toward +z (the wall). README.md.

export const SALLY = {
  /** Seconds between two looks at the field (who goes, who stands in the way). The ram's pace is kept every tick. */
  look: 0.25,
  /** A ram's half width and its front from its middle (the ram train's `RAM.radius`; the test holds them together). */
  radius: 1.5,
  /** In its way: this far ahead of its front, and this far past its sides (m). */
  path: 1.9,
  wide: 0.55,
  /** Soldiers in its way that stop it; fewer than this slow it to this share of its pace. */
  stop: 3,
  slow: 0.4,
  /** A squad outside the wall goes for a ram this near (m), and lets it go this far from where it set out. */
  notice: 22,
  leash: 36,
  /** Squads on one ram, and the soldiers a squad needs to go at all. */
  per: 2,
  least: 2,
  /** Only squads this far before the wall's face (the wall's own garrison stays on it). */
  outside: 5,
  /** A ram already this far past a squad (toward the wall) is not run after, unless it is at the gate. */
  passed: 4,
  /** The blocking squad's place in front of the ram's front, the other's to its side (m). */
  ahead: 1.4,
  beside: 1.7,
  /** A place that moved less than this is no new order (m). */
  same: 1.2,
  /** Attackers (a squad's middle, or their hero) this near a squad: it is in a fight, and its commander has it (m), for so long (s). */
  contact: 6,
  rest: 3,
  /** Most squads sent out at one time (the jobs are made once). */
  jobs: 12,
} as const

/** Pace of a ram with this many soldiers in its way: 1 free, `slow`, or 0 held. */
export function paceWith(inWay: number): number {
  if (inWay >= SALLY.stop) return 0
  return inWay > 0 ? SALLY.slow : 1
}

/** Is a soldier at (x, z) in the way of a ram at (rx, rz) looking along `yaw`? */
export function inWay(rx: number, rz: number, yaw: number, x: number, z: number): boolean {
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const dx = x - rx
  const dz = z - rz
  const ahead = dx * fx + dz * fz
  if (ahead < SALLY.radius * 0.5 || ahead > SALLY.radius + SALLY.path) return false
  const across = dx * fz - dz * fx
  return across < SALLY.radius + SALLY.wide && across > -(SALLY.radius + SALLY.wide)
}

/**
 * Where a squad sent at a ram stands: the first across its road in front of it (while it rolls), the others at its sides.
 * At the gate there is no room in front: both go to its sides. Written into `out`.
 */
export function placeAt(rx: number, rz: number, yaw: number, rolling: boolean, slot: number, out: { x: number; z: number }): void {
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  if (rolling && slot === 0) {
    const d = SALLY.radius + SALLY.ahead
    out.x = rx + fx * d
    out.z = rz + fz * d
    return
  }
  const side = slot % 2 === 0 ? -1 : 1
  const d = SALLY.radius + SALLY.beside
  // (the right of a yaw is (cos, -sin))
  out.x = rx + fz * d * side - fx * 0.6
  out.z = rz - fx * d * side - fz * 0.6
}

/** Does a squad at (bx, bz) go for a ram at (rx, rz)? Near enough, outside the wall, and the ram not long past it. */
export function goesFor(bx: number, bz: number, rx: number, rz: number, rolling: boolean, face: number): boolean {
  if (bz > face - SALLY.outside) return false
  if (rolling && rz > bz + SALLY.passed) return false
  const dx = rx - bx
  const dz = rz - bz
  return dx * dx + dz * dz <= SALLY.notice * SALLY.notice
}

/** Has a squad that set out from (hx, hz) followed a ram at (rx, rz) too far? */
export function tooFar(hx: number, hz: number, rx: number, rz: number): boolean {
  const dx = rx - hx
  const dz = rz - hz
  return dx * dx + dz * dz > SALLY.leash * SALLY.leash
}
