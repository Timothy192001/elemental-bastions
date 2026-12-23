/** Who wears which of the exported characters (pure). */
import type { ElementId } from './elements.ts'
import type { Bend } from './motion-roles.ts'

/** the character with a place of its own: Trial 2's earth or water player */
export const MAIN = 'v68'

const BENDS: Record<ElementId, readonly Bend[]> = { earth: ['earth', 'stone'], water: ['water', 'ice'], fire: ['fire'], air: ['air'] }

/** Who is being dressed: Trial 2's player or foe, or a captain of any other mode ('trial', where this began). */
export type Wearer = 'player' | 'foe' | 'trial'

/** A character as the loader lists it. */
export interface Listed {
  id: string
  bends: readonly Bend[]
  state: string
  /** only a training suit so far */
  plain?: boolean
  /** an outfit of the character designer's: only `pickOutfit` gives it out */
  tier?: string
}

const stoneOnly = (c: Listed): boolean => c.bends.length === 1 && c.bends[0] === 'stone'

/**
 * Trial 2: a fire or an air bender wears the fighter of that element. An earth or water player wears V68 when it is there, else the character of their element, else one that says nothing about
 * elements; the foe wears the character of its own element, never V68. Earth, on either side, is the stone bender before
 * the earth one: in character-forge's bending library that is V68, the hooded robe.
 * In every other mode a character of the right element is worn only once it has clothes of its own; the two that belong to
 * Trial 2 stay there. Never the one somebody else has (`taken`). Null: the game's own captain.
 */
export function pickCharacter(list: readonly Listed[], el: ElementId, who: Wearer, taken: string | null = null): string | null {
  const can = list.filter((c) => c.state !== 'bad' && c.id !== taken && !c.tier)
  const own = can.filter((c) => c.id !== MAIN && c.bends.some((b) => BENDS[el].includes(b)))
  // (the one that bends the fewest others is the most its element's own)
  own.sort((a, b) => a.bends.length - b.bends.length)
  if (who === 'trial') return own.find((c) => !c.plain && !stoneOnly(c))?.id ?? null
  const mine = own.find(stoneOnly) ?? own[0]
  if (who === 'foe') return mine?.id ?? null
  // (the main one bends stone and water: a fire or an air bender is that element's own fighter)
  if (el === 'fire' || el === 'air') return mine?.id ?? can.find((c) => c.id === MAIN)?.id ?? null
  return (can.find((c) => c.id === MAIN) ?? mine ?? can.find((c) => !c.bends.length))?.id ?? null
}

/** The exported character of this element in this outfit, when there is one (Trial 2's earth is the stone bender first). */
export function pickOutfit(list: readonly Listed[], el: ElementId, tier: string, who: Wearer): string | null {
  const own = list.filter((c) => c.tier === tier && c.state !== 'bad' && c.bends.some((b) => BENDS[el].includes(b)))
  return ((who === 'trial' ? own.find((c) => !stoneOnly(c)) : own.find(stoneOnly)) ?? own[0])?.id ?? null
}

/** What to call the character Trial 2's player will wear, or null for the game's own captain. */
export function wornName(list: readonly (Listed & { name: string })[], el: ElementId): string | null {
  const id = pickCharacter(list, el, 'player')
  const c = list.find((o) => o.id === id)
  return !c ? null : c.id === MAIN || (stoneOnly(c) && el !== 'fire' && el !== 'air') ? 'V68' : c.name
}

/**
 * The modes whose people move on the motion library: Trial 2 always, every other one once character-forge has exported
 * something (`exported`); without an export they keep the game's own movements.
 */
export function libraryMode(mode: string, exported: boolean): boolean {
  return mode === 'trial2' || exported
}
