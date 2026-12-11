// Element marks on fighters (look plan Step 22). Pure, no Three.js.
//
// Hits from an element leave its mark on the one hit, and the marks build up over a fight and fade slowly:
// Fire scorches (dark, a faint ember warmth), Water dampens (darker, glossier cloth), Earth leaves stone dust
// (paler, duller), Air leaves nothing. Ice frost comes from the hit timer the game already keeps. A captain's
// shader reads the four numbers (`captain.ts` marks layer); nothing here changes play.

export type MarkKind = 'scorch' | 'damp' | 'dust'
export interface Marks {
  scorch: number
  damp: number
  dust: number
}

export const MARKS = {
  /** added per hit, as a share of the fighter's health the hit took (so big hits mark more), at least `min` */
  perHit: 1.4,
  min: 0.06,
  /** never more than this, so a fighter never turns black */
  cap: 0.85,
  /** seconds for a mark to fade to half */
  half: { scorch: 45, damp: 25, dust: 60 } as Record<MarkKind, number>,
}

export function newMarks(): Marks {
  return { scorch: 0, damp: 0, dust: 0 }
}

/** Which mark an element's hit leaves (Air: none). */
export function markOf(element: string): MarkKind | null {
  return element === 'fire' ? 'scorch' : element === 'water' ? 'damp' : element === 'earth' ? 'dust' : null
}

/** A hit from `element` that took `share` (0..1) of the fighter's health. */
export function markHit(m: Marks, element: string, share: number): void {
  const k = markOf(element)
  if (!k) return
  m[k] = Math.min(MARKS.cap, m[k] + Math.max(MARKS.min, share * MARKS.perHit))
}

/** Fade every mark (frame-rate independent). */
export function fadeMarks(m: Marks, dt: number): void {
  if (dt <= 0) return
  for (const k of ['scorch', 'damp', 'dust'] as MarkKind[]) {
    if (m[k] <= 0) continue
    m[k] *= Math.pow(0.5, dt / MARKS.half[k])
    if (m[k] < 0.004) m[k] = 0
  }
}

export function clearMarks(m: Marks): void {
  m.scorch = m.damp = m.dust = 0
}
