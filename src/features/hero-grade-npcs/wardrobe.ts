// Who wears what (pure): each trade as a list of the hero's own pieces and the things made for it.
import type { CharacterDesign } from '../../game/character-design.ts'
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import type { Finish } from './bake.ts'

export interface Trade {
  /** the game's own gear on top of the hero's robe (gear.ts); 'none' on the arms: the hero's own sleeves and bracers */
  design: CharacterDesign
  /** 0 an open hand .. 1 a fist */
  grips: { left: number; right: number }
  /** the hood over the head: worn by nobody, or by whoever has theirs up */
  hood: boolean
  /** a hood laid back, by whoever's is, or by all */
  back: 'some' | 'all' | null
  head: 'cap' | 'helm' | null
  apron: 'cloth' | 'hide' | null
  /** where the robe ends, if the fighter's own is longer (m) */
  hem: number
  /** the townsfolk's own things that stay in the hands */
  carries: 'props' | 'basket' | null
}

const robe = (o: Partial<CharacterDesign>): CharacterDesign => ({ outfit: 'robes', gauntlets: 'none', extras: [], ...o })

export const TRADES: Readonly<Record<CitizenRole, Trade>> = {
  villager: { design: robe({}), grips: { left: 0.55, right: 0.15 }, hood: true, back: 'some', head: null, apron: null, hem: 0.44, carries: 'basket' },
  merchant: { design: robe({ extras: ['sash'] }), grips: { left: 0.1, right: 0.1 }, hood: false, back: 'all', head: 'cap', apron: 'cloth', hem: 0.42, carries: null },
  smith: { design: robe({ gauntlets: 'bracers', extras: ['headband'] }), grips: { left: 1, right: 1 }, hood: false, back: null, head: null, apron: 'hide', hem: 0.52, carries: 'props' },
  guard: { design: { outfit: 'samurai', gauntlets: 'kote', extras: ['cloak'] }, grips: { left: 0.4, right: 1 }, hood: false, back: 'all', head: 'helm', apron: null, hem: 0.52, carries: 'props' },
  recruit: { design: { outfit: 'battlegear', gauntlets: 'wraps', extras: ['headband'] }, grips: { left: 1, right: 1 }, hood: false, back: null, head: null, apron: null, hem: 0.64, carries: null },
}

/** Not on anybody of the town: the hero's shoulder plate and pendant, and what nobody sees from a street away. */
export const LEFT_OFF = /^(ShoulderGuard|Pendant)|Buckles$/
/** The hero's own things on the forearm: only where the trade has nothing else there. (What is round the palm stays: the hand has
 *  no skin under it.) */
export const FOREARM = /^(Bracers|Wraps)/
/** Under a hood that is off the neckline needs no lining, and nobody sees inside a closed robe. */
export const HOOD = /^Hood/
export const SLEEVE = /^(Coat|Tunic)/
/** A sleeve's end when bracers, wraps or plates go on below the elbow (m from the middle, arms out). */
export const SLEEVE_END = 0.5

/** Robes are shortened from here down (m, in the file's pose), and trousers end this far above the hem: nobody sees the rest,
 *  and a knee would come through. */
export const WAIST = 0.92, UNDER_HEM = 0.13
/** What goes with the robe's length. */
export const HANGS = /^(Coat|CoatTrim|SashEnds)$/

/** What each of the hero's materials is on a citizen. */
export function finish(part: string, stuff: string): Finish {
  if (part === 'Skin') return { kind: 'skin', slot: 'skin', layer: 'skin', rough: 0.6 }
  if (part === 'Eyes') return { kind: 'eyes', slot: 'white', layer: 'skin', rough: 0.2 }
  if (stuff === 'hair') return { kind: 'hair', slot: 'hair', layer: 'grain', rough: 0.6 }
  const drape = /^(Coat|Tunic|SashEnds)/.test(part) ? 'skirt' as const : 'none' as const
  if (HOOD.test(part)) return { kind: 'dyed', slot: 'hoodUp', layer: 'wool', rough: 0.92 }
  if (/Lining$/.test(part)) return { kind: 'dyed', slot: 'under', layer: 'weave', rough: 0.95, drape }
  if (stuff === 'leather') return { kind: 'dyed', slot: 'leather', layer: 'hide', rough: 0.6, drape }
  if (stuff === 'metal') return { kind: 'dyed', slot: 'metal', layer: 'metal', rough: 0.4, metal: 0.78, drape }
  if (stuff === 'trim') return { kind: 'dyed', slot: 'trim', layer: 'weave', rough: 0.62, metal: 0.12, drape }
  if (part === 'ShinWraps') return { kind: 'dyed', slot: 'white', layer: 'weave', rough: 0.93 }
  if (/^Sash/.test(part)) return { kind: 'dyed', slot: 'outer', layer: 'weave', rough: 0.88, drape }
  if (part === 'Coat') return { kind: 'dyed', slot: 'tunic', layer: 'weave', rough: 0.9, drape }
  return { kind: 'dyed', slot: 'under', layer: 'weave', rough: 0.9, drape }
}

/** The smallest thing left (m) per kind of piece: near on a phone, near, and from further off. */
export interface Grain { face: number; hands: number; eyes: number; hair: number; cloth: number; small: number; gear: number }
export const GRAIN = {
  high: { face: 0.0075, hands: 0.012, eyes: 0.005, hair: 0.008, cloth: 0.036, small: 0.034, gear: 0.026 },
  low: { face: 0.0095, hands: 0.018, eyes: 0.007, hair: 0.02, cloth: 0.046, small: 0.042, gear: 0.042 },
  far: { face: 0.03, hands: 0.06, eyes: 0, hair: 0.05, cloth: 0.1, small: 0.12, gear: 0.13 },
} as const satisfies Record<string, Grain>
export type Fineness = keyof typeof GRAIN
