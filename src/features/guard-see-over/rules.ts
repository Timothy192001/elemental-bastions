// How high your own raised guard may stand so that you still see over it. Pure: no DOM, no three.js.

export const SEE = {
  /** an opponent within arm's reach is seen from here up: how far in front of you they stand, and the height (m) */
  foe: 1.8,
  from: 1,
  /** however low the camera is, this much of the wall stays (m) */
  least: 0.8,
  /** the whole curtain, and one slab of rock: half as wide as this (radians), and gone over this much more */
  curtain: 0.95,
  slab: 0.42,
  soft: 0.35,
  graze: 0.5,
  /** a curtain is cut this much more than the look over it asks: tongues of flame leap over the top of theirs, and wind
   *  has a haze about it. Flame burns this much calmer for it, too */
  trim: { fire: 1.15, water: 1, air: 1.35, earth: 1 },
  calm: 0.6,
  /** what is left of the dust the slabs throw up (how long it hangs, how high it goes) */
  dust: 0.35,
  /** flames go along with a fighter up to this fast (m/s) */
  carry: 12,
} as const

/** 1 within `half` of the middle, 0 from `half + soft` on. */
function within(angle: number, mid: number, half: number): number {
  let d = Math.abs(angle - mid)
  if (d > Math.PI) d = Math.PI * 2 - d
  return ease(1 - (d - half) / SEE.soft)
}
function ease(x: number): number {
  const u = Math.min(1, Math.max(0, x))
  return u * u * (3 - 2 * u)
}

/**
 * The height over your feet (m) up to which a piece of wall may stand: where the look from the camera to an opponent in
 * front of you passes it. `full` where it is not in the way, as it is from the side or from the front.
 * The camera is given in your own frame: `side` to the x of guard-look.ts `slabSpot`, `ahead` (behind you: negative), `up`.
 */
export function seeOver(full: number, side: number, ahead: number, up: number, reach: number, mid: number, half: number): number {
  // from the camera (t = 0) to the opponent (t = 1) over the ground, and where that crosses the round the wall stands on
  const dz = SEE.foe - ahead
  const a = side * side + dz * dz
  const b = -side * side + ahead * dz
  const c = side * side + ahead * ahead - reach * reach
  const q = b * b - a * c
  if (q <= 0 || a < 1e-6) return full
  const root = Math.sqrt(q)
  // (a look that only grazes the round comes and goes softly: 0 where it touches, 1 through the middle)
  const through = ease(q / (a * reach * reach) / SEE.graze)
  let top = full
  for (let k = -1; k <= 1; k += 2) {
    const t = (-b + k * root) / a
    if (t <= 0 || t >= 1) continue
    const w = within(Math.atan2(side * (1 - t), ahead + dz * t), mid, half) * through
    const line = Math.max(SEE.least, up + (SEE.from - up) * t)
    if (line < full) top = Math.min(top, full + (line - full) * w)
  }
  return top
}
