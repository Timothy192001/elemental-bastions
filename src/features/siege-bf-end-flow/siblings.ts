// What other features of the siege show at its end, asked for by path (as `defense-wave-preview/siblings.ts` does): a folder
// that is gone, or no longer has what is used here, is left alone, and this feature words its own line and end card only.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'

/** What `import.meta.glob` hands over: the module by its path. */
export type Found = Readonly<Record<string, unknown>>

export const PATHS = {
  /** the lines "Wave 1 of 3", "Wave 1 cleared" over a base siege */
  story: '../siege-pacing-summary/rules.ts',
  /** the three numbers on the end card, one of them "Waves cleared" */
  page: '../siege-pacing-summary/page.ts',
  /** the War Gate tactic's "Wave 2 of 3" and its last word, "All 3 waves won" */
  words: '../war-gate-tactics/words.ts',
} as const

/** Vite finds them at build time (they are in the game already, by their own features); plain node has no glob. */
export const FOUND: Found = import.meta.env
  ? import.meta.glob(['../siege-pacing-summary/rules.ts', '../siege-pacing-summary/page.ts', '../war-gate-tactics/words.ts'], { eager: true })
  : {}

type Proto<T> = { prototype: T }
interface Cue { kind: string; title: string; text: string }
export interface StoryLike { readonly side: string; look(m: SiegeMatch, dt: number): Cue | null }
export interface PageLike { facts?: { label: string; value: string }[]; strip?: HTMLElement; update(): void }
export interface WordsLike { show?(word: string, small: string, big: string, bigFirst: boolean): void; wave(n: number, side: string): void; over(v: string, side: string, wave: number): void }

export interface Siblings {
  story?: Proto<StoryLike>
  page?: Proto<PageLike>
  words?: Proto<WordsLike>
}

const isClass = (v: unknown, ...methods: string[]): boolean =>
  typeof v === 'function' && methods.every((k) => typeof (v as { prototype?: Record<string, unknown> }).prototype?.[k] === 'function')

/** What there is of them. `found`: the modules by path (a test hands in its own). */
export function siblings(found: Found = FOUND): Siblings {
  const get = (path: string): Record<string, unknown> | null => {
    const m = found[path]
    return m && typeof m === 'object' ? (m as Record<string, unknown>) : null
  }
  const out: Siblings = {}
  const story = get(PATHS.story)?.WaveStory
  if (isClass(story, 'look')) out.story = story as Proto<StoryLike>
  const page = get(PATHS.page)?.SiegePage
  if (isClass(page, 'update')) out.page = page as Proto<PageLike>
  const words = get(PATHS.words)?.Words
  if (isClass(words, 'wave', 'over')) out.words = words as Proto<WordsLike>
  return out
}
