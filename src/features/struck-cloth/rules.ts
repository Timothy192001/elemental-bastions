// What a blow and an ice hit look like on a fighter's coat: every number, and which of the game's lights they are. Pure.

/** The two lights `game.ts` lays over a whole body, as shares of their strongest channel (linear). Fire, a downed hero and the
 *  Hollow Legion have others and keep them. `near`: how far a share may be off. */
export const LIGHTS = {
  /** a plain blow, 0xffb080: green and blue for its red */
  blow: { g: 0.4342, b: 0.2159, near: 0.03 },
  /** frost, 0xa8dcff: red and green for its blue */
  frost: { r: 0.3916, g: 0.7157, near: 0.03 },
} as const

export const STRUCK = {
  /** strength of the game's light (0.28 as a blow lands; frost 0.55, melting to 0) at which each is there in full */
  blowFull: 0.28,
  frostFull: 0.55,
  /** a blow: light on the cloth in its own colour, and a thin edge of it (how strong, how thin, how much of it takes the colour of the cloth) */
  lift: 0.8,
  edge: 0.36,
  edgePow: 2.6,
  edgeOwn: 0.5,
  /** rime: patches a metre, coarse to fine, and what each adds (together 1) */
  size: [8, 26, 84] as const,
  share: [0.36, 0.3, 0.34] as const,
  /** share of the noise that is white at full frost: on what hangs, more on what faces the sky (shoulders, hood, forearms) and at the hem */
  cover: 0.35,
  sky: 0.24,
  hem: 0.14,
  /** metres over the ground: below the first the hem's share counts in full, above the second not at all */
  hemFrom: 0.15,
  hemTo: 0.75,
  /** how soft the rime's rim is (noise), how much of the cloth it hides, and its colour (linear) and roughness */
  soft: 0.17,
  hides: 0.56,
  rime: [0.62, 0.73, 0.84] as const,
  rough: 0.62,
  /** cold light on the cloth, in its own colour */
  cold: 0.25,
} as const

const is = (a: number, b: number, near: number): boolean => Math.abs(a - b) < near

/** Is this light (linear, as the shader gets it) a plain blow's, or frost's? The same questions as in the shader. */
export const isBlow = (r: number, g: number, b: number): boolean => r > 0.004 && is(g / r, LIGHTS.blow.g, LIGHTS.blow.near) && is(b / r, LIGHTS.blow.b, LIGHTS.blow.near)
export const isFrost = (r: number, g: number, b: number): boolean => b > 0.004 && is(r / b, LIGHTS.frost.r, LIGHTS.frost.near) && is(g / b, LIGHTS.frost.g, LIGHTS.frost.near)
