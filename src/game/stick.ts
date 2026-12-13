// Look plan Step 33: how far a stick push moves you. Pure; input.ts applies it to the phone stick and the
// controller's left stick (keys stay full speed, diagonals already normalised). Sprint still reads the raw push.

export const STICK = {
  /** phone stick: radial dead zone (share of the stick's radius) and the outer zone that counts as a full push */
  dead: 0.08,
  full: 0.85,
  /** controller left stick: worn sticks rest off centre, so a bigger dead zone (gamepad.ts `PAD.dead`), full near the rim */
  padDead: 0.15,
  padFull: 0.92,
  /** above 1: small pushes walk, the speed rises faster toward a full push */
  curve: 1.35,
}

/** Push share 0..1 → move share 0..1: nothing inside the dead zone, a soft curve, 1 in the outer zone. */
export function moveCurve(m: number, dead = STICK.dead, full = STICK.full, curve = STICK.curve): number {
  if (!(m > dead)) return 0
  const x = Math.min(1, (m - dead) / Math.max(1e-6, full - dead))
  return Math.pow(x, curve)
}

/** A stick vector (each axis -1..1) through the curve, radially: the direction is kept exactly. */
export function moveVector(x: number, y: number, dead = STICK.dead, full = STICK.full): [number, number] {
  const m = Math.hypot(x, y)
  if (m <= 0) return [0, 0]
  const k = moveCurve(Math.min(1, m), dead, full) / m
  return [x * k, y * k]
}
