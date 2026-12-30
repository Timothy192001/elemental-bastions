// How much is left of the light two features lay over every shot in the air and over the spot where it, or a blow, lands
// (README.md). Pure: numbers only.

/** Shares of what each lays down; `wide`: of its width. A share of 0 is not drawn at all. */
export interface Share {
  /** `astra-cast-vfx-light-spill`: its ball, its streak, its light on the ground, and whether that has a hoop */
  readonly spill: { readonly ball: number; readonly streak: number; readonly ground: number; readonly hoop: boolean }
  /** `astra-ref-ability-cast-vfx`: its ball and its hoop */
  readonly cast: { readonly ball: number; readonly wide: number; readonly ring: number }
}

/** The second ball round the same shot goes, and most of the first: the stone, the ice, the flame in it is what flies. The other
 *  one's trail stays as it is, so a shot is as easy to follow as before. */
export const FLIES: Share = {
  spill: { ball: 0, streak: 0.4, ground: 0.5, hoop: true },
  cast: { ball: 0.35, wide: 0.6, ring: 1 },
}

/** The same contact was told twice: one short spark and one hoop stay. */
export const LANDS: Share = {
  spill: { ball: 0, streak: 1, ground: 0.35, hoop: false },
  cast: { ball: 0.45, wide: 0.5, ring: 0.45 },
}

/** The real light of a contact, as a share: a pale floor and a pale robe burnt out in it. */
export const LIGHT = 0.5
