// How bright the shade of a siege's walls is, as plain numbers. Light is told as luminance times strength. Pure.

export const SHADE = {
  /** the least light from the sky, and the least thrown back by the ground: walls and fighters get theirs mostly from there */
  sky: 1.4,
  ground: 3.2,
  /** the sun as the match has it: under the first it is dusk or a moon and nothing is added, from the second on all of it */
  sun: [1, 2],
  /** how far what is added leans from the light's own colour to white: 0 its own, 1 white */
  pale: 0.6,
} as const

/** What of a colour the eye takes for brightness (linear). */
export function bright(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** How much of it there is under such a sun, 0..1, with soft ends. */
export function dayShare(sun: number): number {
  const t = (sun - SHADE.sun[0]) / (SHADE.sun[1] - SHADE.sun[0])
  return t > 0 ? (t < 1 ? t * t * (3 - 2 * t) : 1) : 0
}

/** The light missing in the shade: what must come to `has` to bring it to `least`, by day. Never less than none. */
export function missing(day: number, has: number, least: number): number {
  return day > 0 && has > 0 && has < least ? (least - has) * day : 0
}
