/**
 * The move wheel, pure: hold the Moves button (phone), Z (keyboard) or D-pad left (controller) and a ring of every
 * element move shows; push toward one and let go to put it on its button. Attack-button moves fill the top half,
 * skill-button moves the bottom half, so a move is always found in the same place.
 */
export const WHEEL = {
  /** a drag shorter than this (px) picks nothing (let go there to cancel, or tap a move) */
  dead: 26,
  /** a press shorter than this (s) leaves the wheel open to tap a move */
  tapOpen: 0.25,
  /** the world runs at this speed while the wheel is open (never stops: other fighters still move) */
  slow: 0.35,
  /** controller: stick push that counts */
  stickDead: 0.45,
} as const

export type WheelItem = { key: string; button: 'attack' | 'skill'; name: string; on: boolean }

/** Screen angle (radians, 0 = right, clockwise with y down) of item i of n: attack items over the top, skill underneath. */
export function wheelAngle(i: number, items: readonly WheelItem[]): number {
  const att = items.filter((x) => x.button === 'attack').length
  const sk = items.length - att
  if (i < att) {
    // the top half, from the left (180°) round to the right (360°)
    return Math.PI + (Math.PI * (i + 0.5)) / att
  }
  const j = i - att
  // the bottom half, from the right (0°) round to the left (180°)
  return (Math.PI * (j + 0.5)) / Math.max(1, sk)
}

/** The item a drag of (dx, dy) points at (screen pixels, y down), or -1 inside the dead zone. */
export function wheelPick(dx: number, dy: number, items: readonly WheelItem[], dead: number = WHEEL.dead): number {
  if (!items.length || Math.hypot(dx, dy) < dead) return -1
  const a = Math.atan2(dy, dx)
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < items.length; i++) {
    let d = Math.abs(a - wheelAngle(i, items)) % (Math.PI * 2)
    if (d > Math.PI) d = Math.PI * 2 - d
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** Where item i sits on a wheel of radius r round (0, 0). */
export function wheelSpot(i: number, items: readonly WheelItem[], r: number): { x: number; y: number } {
  const a = wheelAngle(i, items)
  return { x: Math.cos(a) * r, y: Math.sin(a) * r }
}
