// Which of the words over a fighter's head is said, and where each stands so that all can be read. Pure: no page, no Three.js.

export const WORDS = {
  /** two words are about the same thing when the second comes within so many seconds and so near the first (m on the ground) */
  moment: 0.25,
  near: 1,
  /** a letter's width and a line's height, as shares of the letters' size (800, spaced by 0.08 em: a little on the wide side) */
  letter: 0.79,
  line: 1.1,
  /** room between two words, and to the bars above and the picture's edge (px) */
  gap: 3,
  clear: 4,
  edge: 8,
  /** how fast a word that stood aside comes back to its own place (share of the way a second) */
  back: 9,
} as const

/** Words for one and the same thing, the least first: a parry is a parry, a deflect in time, or a perfect one. */
const SAME: readonly (readonly string[])[] = [['PARRY', 'PERFECT DEFLECT', 'PERFECT PARRY']]

/** Two words for one moment: 1 the first gives way, -1 the second does, 0 both are said. */
export function givesWay(first: string, second: string): -1 | 0 | 1 {
  if (first === second) return 1
  for (const family of SAME) {
    const a = family.indexOf(first)
    const b = family.indexOf(second)
    if (a >= 0 && b >= 0) return a < b ? 1 : -1
  }
  return 0
}

export const widthOf = (word: string, size: number): number => word.length * size * WORDS.letter

/** A word on the page: its middle, where the game would have it (`x`, `y`) and how far it stands from there (`dx`, `dy`). */
export interface Said { x: number; y: number; w: number; age: number; dx: number; dy: number; fresh: boolean }

/**
 * Finds a place for each word, the oldest first: it stands at its own, below `top` (px) and inside a picture `wide` px across,
 * and a newer one that would lie over it goes under it. `words` is sorted by this. Nobody jumps: a word goes aside at once as it is
 * said, and from then on only as far as it must; it comes back gently.
 */
export function place(words: Said[], n: number, size: number, top: number, wide: number, dt: number): void {
  // (a handful, nearly sorted already)
  for (let i = 1; i < n; i++) for (let k = i; k > 0 && words[k].age > words[k - 1].age; k--) {
    const w = words[k]
    words[k] = words[k - 1]
    words[k - 1] = w
  }
  const h = size * WORDS.line
  const ease = Math.exp(-WORDS.back * Math.max(0, dt))
  for (let i = 0; i < n; i++) {
    const s = words[i]
    const half = s.w / 2 + WORDS.edge
    const x = half * 2 > wide ? wide / 2 : Math.max(half, Math.min(wide - half, s.x))
    s.dx = x - s.x
    // where it would be: at its own place, or on its way back to it
    let y = Math.max(s.y + (s.fresh ? 0 : s.dy * ease), top + h / 2)
    for (let again = true, k = 0; again && k <= n; k++) {
      again = false
      for (let j = 0; j < i; j++) {
        const o = words[j]
        if (Math.abs(o.x + o.dx - x) >= (o.w + s.w) / 2 + WORDS.gap) continue
        const under = o.y + o.dy + h + WORDS.gap
        if (y < under - 1e-6 && y > o.y + o.dy - h - WORDS.gap) {
          y = under
          again = true
        }
      }
    }
    s.dy = y - s.y
    s.fresh = false
  }
}
