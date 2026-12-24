// What the garrison wears: dyes, arms and marks per faction, and each soldier's own share of them (pure).
import { FACTION_COLORS, FACTION_IDS, makeRng, type FactionId } from '../../../core/index.ts'

/** Colours as 0xrrggbb. Every list is drawn from by the seed. */
export interface ArmyTheme {
  tunic: readonly number[]
  /** trousers */
  under: readonly number[]
  /** scarves */
  outer: readonly number[]
  /** the leaders' capes and crests */
  cape: number
  crestColor: number
  trim: number
  leather: number
  metal: number
  wood: number
  shieldFace: number
  polearm: 'halberd' | 'glaive' | 'trident' | 'winged'
  shield: 'tower' | 'kite' | 'round' | 'oval'
  crest: 'ridge' | 'fin' | 'feather' | 'wave'
}

export const ARMY_THEMES: Readonly<Record<FactionId, Readonly<ArmyTheme>>> = {
  stone: {
    tunic: [0x4f6b3c, 0x47613a, 0x566b41], under: [0x6d5f49, 0x55493a], outer: [0x4b3d2b, 0x38472d],
    cape: 0x2f4a2a, crestColor: 0x7a8f4a, trim: 0xb6974c, leather: 0x5a3c25, metal: 0x8d918c, wood: 0x6b4a2c, shieldFace: 0x4a5f38,
    polearm: 'halberd', shield: 'tower', crest: 'ridge',
  },
  flame: {
    tunic: [0x8e2c27, 0x7f2a24, 0x96352a], under: [0x40342f, 0x2f292a], outer: [0x34201f, 0x44302a],
    cape: 0x6a1d1b, crestColor: 0xc8482a, trim: 0xc98c3c, leather: 0x43291d, metal: 0x77706d, wood: 0x4f3524, shieldFace: 0x7c2420,
    polearm: 'glaive', shield: 'kite', crest: 'fin',
  },
  gale: {
    tunic: [0xa9b0ae, 0x9fadb4, 0xb9b5a6], under: [0x6c7378, 0x8b8473], outer: [0x5f707e, 0x4f7f9c],
    cape: 0x5d7488, crestColor: 0xe6e2d4, trim: 0x4f7f9c, leather: 0x7a5a3a, metal: 0xb4bbc0, wood: 0x93754f, shieldFace: 0xc3c4ba,
    polearm: 'winged', shield: 'round', crest: 'feather',
  },
  tide: {
    tunic: [0x2f638e, 0x2c5a83, 0x376f93], under: [0x7b8a94, 0x4c5b68], outer: [0x1f3b59, 0x2c4d56],
    cape: 0x1c3d62, crestColor: 0x7fc0d2, trim: 0xd3dcdc, leather: 0x4d3b30, metal: 0xa7b2b9, wood: 0x6f5a48, shieldFace: 0x27598a,
    polearm: 'trident', shield: 'oval', crest: 'wave',
  },
}

/** What a vertex is painted with. A slot can be left off a soldier altogether, so all of them share one mesh. */
export const SLOT = {
  skin: 0, hair: 1, beard: 2, tunic: 3, under: 4, outer: 5, trim: 6, leather: 7, metal: 8, wood: 9, white: 10, dark: 11, bun: 12,
  cape: 13, capeTrim: 14, crest: 15, crestBase: 16, shield: 17, shieldRim: 18, shieldMark: 19,
} as const
export const SLOTS = 20

const SKIN: readonly number[] = [0xe3b795, 0xd6a27c, 0xc18a62, 0xa06c48, 0x7c4f34, 0x5a3826]
const HAIR: readonly number[] = [0x1d1714, 0x2b1d15, 0x4a2f1c, 0x6d4a2a, 0x8c8680, 0x15151a]

export type Rank = 'captain' | 'leader' | 'soldier'

export interface Outfit {
  color: number[]
  shown: boolean[]
  height: number
  breadth: number
}

/** The same faction, seed, rank and number always dress the same. */
export function outfitOf(faction: FactionId, seed: number, rank: Rank, id: number, theme: Readonly<ArmyTheme> = ARMY_THEMES[faction]): Outfit {
  const rnd = makeRng(Math.imul((seed | 0) + 41, 6151) + id * 104729 + FACTION_IDS.indexOf(faction) * 7907)
  const of = (list: readonly number[]): number => list[Math.floor(rnd() * list.length)]
  const color = new Array<number>(SLOTS).fill(0x808080), shown = new Array<boolean>(SLOTS).fill(true)
  const set = (slot: keyof typeof SLOT, c: number, on = true): void => {
    color[SLOT[slot]] = c
    shown[SLOT[slot]] = on
  }
  const leads = rank !== 'soldier', hair = of(HAIR)
  set('skin', of(SKIN))
  set('hair', hair)
  set('beard', hair, rnd() < (rank === 'captain' ? 0.7 : 0.35))
  // A company in one cut of cloth: only small differences from soldier to soldier.
  set('tunic', rank === 'captain' ? mixHex(theme.tunic[0], FACTION_COLORS[faction].main, 0.25) : of(theme.tunic))
  set('under', theme.under[0])
  set('outer', of(theme.outer))
  set('trim', theme.trim)
  set('leather', theme.leather)
  set('metal', rank === 'captain' ? mixHex(theme.metal, theme.trim, 0.3) : theme.metal)
  set('wood', theme.wood)
  set('white', 0xe9e4da)
  set('dark', 0x1a1412)
  set('bun', hair, false)
  set('cape', theme.cape, leads)
  set('capeTrim', theme.trim, leads)
  set('crest', theme.crestColor, leads)
  set('crestBase', theme.trim, leads)
  set('shield', theme.shieldFace, rank !== 'captain')
  set('shieldRim', theme.metal, rank !== 'captain')
  set('shieldMark', theme.trim, rank !== 'captain')
  // Plant dyes on wool and hide are never as pure as paint.
  for (const slot of ['tunic', 'under', 'outer', 'cape', 'crest', 'shield'] as const) color[SLOT[slot]] = faded(color[SLOT[slot]], 0.3)
  // Soldiers are chosen to stand level in the ranks.
  const height = rank === 'captain' ? 1.045 : 0.985 + rnd() * 0.035
  return { color, shown, height, breadth: height * (0.99 + rnd() * 0.05) }
}

function mixHex(a: number, b: number, k: number): number {
  const f = (s: number): number => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s
  return f(16) | f(8) | f(0)
}

/** Toward the grey of the same brightness. */
function faded(c: number, k: number): number {
  const grey = Math.round(((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11)
  return mixHex(c, grey * 0x10101, k)
}
