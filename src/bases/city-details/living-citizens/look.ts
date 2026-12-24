// What the citizens wear: dyes per faction and each person's own choice from them (pure).
import { FACTION_COLORS, makeRng, type FactionId } from '../../core/index.ts'
import type { CitizenRole } from './types.ts'

/** Colours as 0xrrggbb. Every list is drawn from by the seed. */
export interface CitizenTheme {
  /** tunics and robes */
  tunic: readonly number[]
  /** trousers, sleeves, under-layers */
  under: readonly number[]
  /** cloaks, coats, hoods, aprons' straps */
  outer: readonly number[]
  /** hems, sashes, crests */
  trim: number
  leather: number
  metal: number
  wood: number
  /** goods on the merchant's table */
  goods: number
  /** the guards' long weapon */
  polearm: 'halberd' | 'glaive' | 'trident' | 'winged'
}

export const CITIZEN_THEMES: Readonly<Record<FactionId, Readonly<CitizenTheme>>> = {
  stone: {
    tunic: [0x4f6b3c, 0x64683d, 0x3e5c3a, 0x7a6a44], under: [0x6d5f49, 0x55493a, 0x8a7d63], outer: [0x4b3d2b, 0x38472d, 0x5e5038],
    trim: 0xb6974c, leather: 0x5a3c25, metal: 0x8d918c, wood: 0x6b4a2c, goods: 0x9a5b34, polearm: 'halberd',
  },
  flame: {
    tunic: [0x8e2c27, 0x87452e, 0x6d2622, 0x7a3b2a], under: [0x40342f, 0x5b463a, 0x2f292a], outer: [0x34201f, 0x65291f, 0x44302a],
    trim: 0xc98c3c, leather: 0x43291d, metal: 0x77706d, wood: 0x4f3524, goods: 0xb9772f, polearm: 'glaive',
  },
  gale: {
    tunic: [0xb9b5a6, 0x8ea2ad, 0xc4b88e, 0x9aa79a], under: [0x6c7378, 0x8b8473, 0xa8a598], outer: [0x7f909d, 0xcdc6b4, 0x5f707e],
    trim: 0x4f7f9c, leather: 0x7a5a3a, metal: 0xb4bbc0, wood: 0x93754f, goods: 0x7f9a5c, polearm: 'winged',
  },
  tide: {
    tunic: [0x2f638e, 0x3c7a92, 0x27486c, 0x4f7588], under: [0xb5bdbd, 0x7b8a94, 0x4c5b68], outer: [0x1f3b59, 0x587b8e, 0x2c4d56],
    trim: 0xd3dcdc, leather: 0x4d3b30, metal: 0xa7b2b9, wood: 0x6f5a48, goods: 0x8fb3b0, polearm: 'trident',
  },
}

/**
 * What a vertex is painted with: its slot's colour is each person's own, and a slot can be left off altogether
 * (hood up or down, long or short robe), so everyone of a role shares one mesh and one draw call.
 */
export const SLOT = {
  skin: 0, hair: 1, beard: 2, tunic: 3, under: 4, outer: 5, trim: 6, leather: 7, metal: 8, wood: 9,
  hoodUp: 10, hoodDown: 11, longRobe: 12, hot: 13, white: 14, goods: 15, dark: 16, bun: 17, shortRobe: 18, basket: 19,
  legs: 20,
} as const
export const SLOTS = 21

const SKIN: readonly number[] = [0xe3b795, 0xd6a27c, 0xc18a62, 0xa06c48, 0x7c4f34, 0x5a3826]
const HAIR: readonly number[] = [0x1d1714, 0x2b1d15, 0x4a2f1c, 0x6d4a2a, 0x8c8680, 0x15151a]

export interface Outfit {
  /** 0xrrggbb per slot */
  color: number[]
  shown: boolean[]
  /** size of the whole body and its breadth */
  height: number
  breadth: number
}

/** The clothes of one citizen: the same faction, seed, role and number always dress the same. */
export function outfitFor(faction: FactionId, seed: number, role: CitizenRole, id: number, theme: Readonly<CitizenTheme> = CITIZEN_THEMES[faction]): Outfit {
  const rnd = makeRng(Math.imul((seed | 0) + 17, 7349) + id * 104729)
  const of = (list: readonly number[]): number => list[Math.floor(rnd() * list.length)]
  const color = new Array<number>(SLOTS).fill(0x808080), shown = new Array<boolean>(SLOTS).fill(true)
  const set = (slot: keyof typeof SLOT, c: number, on = true): void => {
    color[SLOT[slot]] = c
    shown[SLOT[slot]] = on
  }
  const skin = of(SKIN), hair = of(HAIR), tunic = of(theme.tunic), outer = of(theme.outer)
  set('skin', skin)
  set('hair', hair)
  const bearded = role === 'smith' || rnd() < (role === 'merchant' ? 0.7 : role === 'recruit' ? 0 : 0.35)
  set('beard', hair, bearded)
  set('tunic', tunic)
  const under = of(theme.under)
  set('under', under)
  set('outer', role === 'smith' ? shade(theme.leather, 1.15) : outer)
  set('trim', theme.trim)
  set('leather', theme.leather)
  set('metal', theme.metal)
  set('wood', theme.wood)
  const hood = role === 'villager' ? rnd() : 1
  set('hoodUp', outer, hood < 0.5)
  set('hoodDown', outer, hood >= 0.5)
  const long = role === 'merchant' || (role === 'villager' && rnd() < 0.55)
  set('longRobe', tunic, long)
  set('shortRobe', tunic, !long)
  set('legs', under, !long)
  set('hot', 0xff8a35)
  set('white', 0xe9e4da)
  set('goods', theme.goods)
  set('dark', 0x1a1412)
  set('bun', hair, !bearded && rnd() < 0.7)
  set('basket', shade(theme.wood, 1.35), role === 'villager' && rnd() < 0.45)
  // A smith's hammer has to meet the anvil, so smiths are all of one height.
  const height = role === 'smith' ? 1 : 0.95 + rnd() * 0.09
  return { color, shown, height, breadth: height * (role === 'smith' ? 1.07 : 0.95 + rnd() * 0.08) }
}

/** The colours of a work place's own things (anvil, table). */
export function propOutfit(faction: FactionId, theme: Readonly<CitizenTheme> = CITIZEN_THEMES[faction]): Outfit {
  const o = outfitFor(faction, 0, 'smith', 0, theme)
  o.color[SLOT.tunic] = theme.tunic[0]
  o.color[SLOT.outer] = theme.under[0]
  o.color[SLOT.under] = shade(FACTION_COLORS[faction].main, 0.55)
  o.breadth = 1
  return o
}

function shade(c: number, k: number): number {
  const f = (s: number): number => Math.min(255, Math.round(((c >> s) & 255) * k)) << s
  return f(16) | f(8) | f(0)
}
