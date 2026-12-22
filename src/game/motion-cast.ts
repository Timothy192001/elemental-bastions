/** Who wears which of the exported characters (pure). */
import type { ElementId } from './elements.ts'
import type { Bend } from './motion-roles.ts'

/** the character with a place of its own: Trial 2's player */
export const MAIN = 'v68'

const BENDS: Record<ElementId, readonly Bend[]> = { earth: ['earth', 'stone'], water: ['water', 'ice'], fire: ['fire'], air: ['air'] }

/**
 * Trial 2's player (`main`) wears V68 when it is there, else the character of their element, else one that says nothing
 * about elements. Everyone else wears the character of their own element, never the one the player has (`taken`) nor V68.
 * Null: the game's own captain.
 */
export function pickCharacter(list: readonly { id: string; bends: readonly Bend[]; state: string }[], el: ElementId, main: boolean, taken: string | null = null): string | null {
  const can = list.filter((c) => c.state !== 'bad' && c.id !== taken)
  const own = can.filter((c) => c.id !== MAIN && c.bends.some((b) => BENDS[el].includes(b)))
  // (the one that bends the fewest others is the most its element's own)
  own.sort((a, b) => a.bends.length - b.bends.length)
  if (!main) return own[0]?.id ?? null
  return (can.find((c) => c.id === MAIN) ?? own[0] ?? can.find((c) => !c.bends.length))?.id ?? null
}

/**
 * The modes whose two fighters move on the motion library: Trial 2 always. In the Trial its people keep the movement made
 * for them until character-forge has exported something (`exported`).
 */
export function libraryMode(mode: string, exported: boolean): boolean {
  return mode === 'trial2' || (mode === 'trial' && exported)
}
