// The camera on an upright phone (Tim, 23 Dec: "stays cleanly centered"). An upright picture is less than half as wide as
// it is high: the shoulder offset, the pair framing of a fight and the look-ahead, all made for a wide one, pushed the
// player to its edge. Here they go, the camera stands a little further back with a taller view, and whatever else the aim
// does the player stays on the middle line and above the buttons. Pure; game.ts `updateCamera` / `desiredCamera` ask it.
// On a picture at least as wide as it is high `portraitShare` is 0 and nothing of this happens.

export const PORTRAIT = {
  /** width / height: all of it from here down, none of it from here up */
  full: 0.75,
  none: 1,
  /** further back (share), and a taller view (degrees; the width comes with it) */
  back: 1.12,
  fov: 8,
  /** of the further step back in flight and at a sprint, this share: the taller view shows more already */
  zoom: 0.45,
  /** looks down a little more (radians): what is ahead stands above the player instead of behind them */
  pitch: 0.09,
  /** one on one: turned this much further off the line to the foe (radians), so the player does not cover them */
  turn: 0.14,
  /** the player's middle stands between these heights of the picture (0 = the middle line, 1 = its top, -1 its foot) */
  low: -0.06,
  high: 0.16,
  /** height of that middle over their feet (m) */
  middle: 1,
} as const

/** How much of the upright framing there is for a picture of this shape (width / height): 0..1. */
export function portraitShare(aspect: number): number {
  const t = Math.max(0, Math.min(1, (PORTRAIT.none - aspect) / (PORTRAIT.none - PORTRAIT.full)))
  return t * t * (3 - 2 * t)
}

interface Point {
  x: number
  y: number
  z: number
}

/**
 * Turn the aim so the player's middle `p` stands where it should: on the line down the middle of the picture, and no lower
 * or higher in it than PORTRAIT allows. `cam` = where the camera is, `aim` = what it was going to look at (changed in
 * place), `fov` = the height of the view (degrees), `k` = `portraitShare`.
 */
export function centreAim(cam: Point, aim: Point, p: Point, fov: number, k: number): void {
  if (k <= 0) return
  const dx = p.x - cam.x
  const dz = p.z - cam.z
  const flat = Math.hypot(dx, dz)
  // (right over their head there is no line to speak of)
  if (flat < 0.3) return
  const ux = dx / flat
  const uz = dz / flat
  // across: the aim's distance along the line to the player stays, what is beside it goes
  const along = Math.max(0.5, (aim.x - cam.x) * ux + (aim.z - cam.z) * uz)
  aim.x += (cam.x + ux * along - aim.x) * k
  aim.z += (cam.z + uz * along - aim.z) * k
  // up and down: how far the player stands over the line of sight, as a share of half the picture
  const t = Math.tan((fov * Math.PI) / 360)
  const at = Math.atan2(p.y - cam.y, flat)
  const reach = Math.hypot(aim.x - cam.x, aim.z - cam.z)
  const sight = Math.atan2(aim.y - cam.y, reach)
  const lo = at - Math.atan(PORTRAIT.high * t)
  const hi = at - Math.atan(PORTRAIT.low * t)
  const want = Math.max(lo, Math.min(hi, sight))
  if (want !== sight) aim.y += (cam.y + Math.tan(want) * reach - aim.y) * k
}
