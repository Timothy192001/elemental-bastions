// Combat depth Step 36 (D12 Dojo): the practice read-out. Pure: turns the last thing that happened between you and
// the dummy into words ("parry 0.05 s early", "PERFECT") and a spot on the window strip. No DOM, no Three.

export interface DojoEntry {
  kind: string // 'parried' | 'blocked' | 'hit' | ...
  toPlayer: boolean // the dummy struck the player (a defence) or the player struck the dummy
  pressAgo?: number // seconds since the guard was pressed, at the blow
  note?: string // 'PERFECT' | 'NORMAL'
  dmg?: number
}

export interface DojoRead {
  line: string
  tone: 'perfect' | 'good' | 'miss' | 'info'
  /** where the press landed on the strip (0 = at the blow, 1 = two windows before it), or -1 for none */
  mark: number
}

export const DOJO = {
  /** the strip spans this many parry windows before the blow */
  span: 2,
}

export function dojoRead(e: DojoEntry, parryWindow: number, perfectWindow: number): DojoRead {
  const span = parryWindow * DOJO.span
  const mark = e.pressAgo === undefined ? -1 : Math.max(0, Math.min(1, e.pressAgo / span))
  if (e.toPlayer) {
    if (e.kind === 'parried') {
      if (e.note === 'PERFECT') return { line: 'PERFECT', tone: 'perfect', mark }
      const early = (e.pressAgo ?? 0) - perfectWindow
      return { line: `parry · ${early.toFixed(2)} s early for PERFECT`, tone: 'good', mark }
    }
    if (e.kind === 'blocked') {
      const early = (e.pressAgo ?? 0) - parryWindow
      return { line: `block · ${early.toFixed(2)} s too early to parry`, tone: 'miss', mark }
    }
    if (e.kind === 'hit') return { line: 'hit · press block just before the blow', tone: 'miss', mark: -1 }
    if (e.kind.startsWith('peril-')) return { line: e.kind === 'peril-hit' ? 'peril hit you · jump a sweep, sidestep a grab or thrust' : `peril ${e.kind.slice(6)}`, tone: e.kind === 'peril-hit' ? 'miss' : 'perfect', mark: -1 }
  }
  if (e.kind === 'hit') return { line: `hit · ${Math.round(e.dmg ?? 0)} damage`, tone: 'info', mark: -1 }
  if (e.kind === 'blocked') return { line: 'blocked · try a heavy, a Breaker ender or Swirl', tone: 'info', mark: -1 }
  return { line: e.kind, tone: 'info', mark: -1 }
}

/** the window strip's parts as shares of its width: perfect part, then the rest of the parry window */
export function dojoStrip(parryWindow: number, perfectWindow: number): { perfect: number; parry: number } {
  const span = parryWindow * DOJO.span
  return { perfect: perfectWindow / span, parry: parryWindow / span }
}
