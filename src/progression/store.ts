// The player's progression on this device (localStorage `eb_progression_v1`). In private mode it lasts until the page
// is closed.

import { PROGRESSION_KEY, normalizeProgression, type Progression } from './rules.ts'

let now: Progression | null = null
const heard = new Set<() => void>()

/** Hear of every change. */
export const onProgression = (f: () => void): void => void heard.add(f)

/** As it was last read or saved (cheap: asked every frame). */
export const getProgression = (): Progression => now ?? readProgression()

/** Read again, for another tab may have played too. */
export function readProgression(): Progression {
  try {
    const s = localStorage.getItem(PROGRESSION_KEY)
    if (s || !now) now = normalizeProgression(s ? JSON.parse(s) : null)
  } catch {
    now ??= normalizeProgression(null)
  }
  return now
}

export function saveProgression(p: Progression): void {
  now = p
  try {
    localStorage.setItem(PROGRESSION_KEY, JSON.stringify(p))
  } catch {
    /* private mode */
  }
  for (const f of heard) f()
}
