// The other features that put batches into an attack siege, asked for by path: a folder that is gone, or no longer has
// what is used here, is left out and the rest go on. Only shapes are written down here; nothing of theirs is imported by name.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'

/** What `import.meta.glob` hands over: the module by its path. */
export type Found = Readonly<Record<string, unknown>>

export const PATHS = {
  story: '../siege-pacing-summary/rules.ts',
  pace: '../siege-pacing-summary/pace.ts',
  page: '../siege-pacing-summary/page.ts',
  words: '../war-gate-tactics/words.ts',
  tactic: '../war-gate-tactics/siege.ts',
  orders: '../war-gate-tactics/rules.ts',
  champions: '../siege-champions/rules.ts',
  encounter: '../siege-champions/encounter.ts',
  wagons: '../siege-supply-wagons/siege.ts',
  engines: '../siege-ram-catapult/siege.ts',
} as const

/** Vite finds them at build time; plain node has no glob, and the lab hands them in. */
export const FOUND: Found = import.meta.env
  ? import.meta.glob(['../siege-pacing-summary/rules.ts', '../siege-pacing-summary/pace.ts', '../siege-pacing-summary/page.ts', '../war-gate-tactics/words.ts', '../war-gate-tactics/siege.ts', '../war-gate-tactics/rules.ts', '../siege-champions/rules.ts', '../siege-champions/encounter.ts', '../siege-supply-wagons/siege.ts', '../siege-ram-catapult/siege.ts'], { eager: true })
  : {}

type Proto<T> = { prototype: T }
interface Cue { kind: string; title: string; text: string }
export interface StoryLike { side: string; done?: number; look(m: SiegeMatch, dt: number): Cue | null }
export interface PaceLike { m?: SiegeMatch; step(dt: number): void }
export interface PageLike { facts?: { label: string; value: string }[]; strip?: HTMLElement; update(): void }
export interface WordsLike { show?(word: string, small: string, big: string, bigFirst: boolean): void; wave(n: number, side: string): void; over(v: string, side: string, wave: number): void }
export interface TacticLike { m: SiegeMatch; taken: Set<string>; count(): void }
export interface ChampionDefLike { scale: number; ground: number; hp: number; damage?: number }
export interface EncounterLike {
  match: SiegeMatch
  foes: string
  faction: string
  wave: number
  actor: { fight: { x: number; z: number; y: number; alive: boolean } } | null
  names?: { enters: string; stands: string }
  step(dt: number): void
}
interface Timed { after: number; lost: number }

export interface Siblings {
  story?: Proto<StoryLike>
  pace?: Proto<PaceLike>
  page?: Proto<PageLike>
  words?: Proto<WordsLike>
  tactic?: Proto<TacticLike>
  extra?: number
  champions?: Record<string, ChampionDefLike>
  /** the champion's drop from the sky as it comes, m */
  champion?: { drop: number }
  encounter?: Proto<EncounterLike>
  /** Lists of `{ after, lost }`: when the supply wagons and the engines come, by time or by the attackers' losses. */
  wagons?: Timed[]
  engines?: Timed[]
}

const isClass = (v: unknown, method: string): boolean => typeof v === 'function' && typeof (v as { prototype?: Record<string, unknown> }).prototype?.[method] === 'function'
const timed = (v: unknown): Timed[] | undefined =>
  Array.isArray(v) && v.length && v.every((t) => t && typeof t.after === 'number' && typeof t.lost === 'number') ? (v as Timed[]) : undefined

/** What there is of them. `found`: the modules by path (a test or the lab hands in its own). */
export function siblings(found: Found = FOUND): Siblings {
  const get = (path: string): Record<string, unknown> | null => {
    const m = found[path]
    return m && typeof m === 'object' ? (m as Record<string, unknown>) : null
  }
  const out: Siblings = {}
  const story = get(PATHS.story)
  if (isClass(story?.WaveStory, 'look')) out.story = story!.WaveStory as Proto<StoryLike>
  const pace = get(PATHS.pace)
  if (isClass(pace?.SiegePace, 'step')) out.pace = pace!.SiegePace as Proto<PaceLike>
  const page = get(PATHS.page)
  if (isClass(page?.SiegePage, 'update')) out.page = page!.SiegePage as Proto<PageLike>
  const words = get(PATHS.words)
  if (isClass(words?.Words, 'over') && isClass(words?.Words, 'wave')) out.words = words!.Words as Proto<WordsLike>
  const tactic = get(PATHS.tactic)
  if (isClass(tactic?.SiegeTactic, 'count')) out.tactic = tactic!.SiegeTactic as Proto<TacticLike>
  const extra = (get(PATHS.orders)?.SIEGE_WAVES as { relief?: unknown })?.relief
  if (Array.isArray(extra) && extra.every(Number.isFinite)) out.extra = extra.reduce((a, b) => a + b, 0)
  const champions = get(PATHS.champions)
  const defs = champions?.CHAMPIONS as Record<string, ChampionDefLike> | undefined
  if (defs && typeof defs === 'object' && Object.values(defs).every((d) => typeof d?.scale === 'number' && typeof d.ground === 'number' && typeof d.hp === 'number')) out.champions = defs
  const shared = champions?.SIEGE_CHAMPION as { drop?: unknown } | undefined
  if (shared && typeof shared.drop === 'number') out.champion = shared as { drop: number }
  const encounter = get(PATHS.encounter)
  if (isClass(encounter?.Encounter, 'step') && isClass(encounter?.Encounter, 'enter')) out.encounter = encounter!.Encounter as Proto<EncounterLike>
  out.wagons = timed((get(PATHS.wagons)?.TRAIL as { waves?: unknown } | undefined)?.waves)
  out.engines = timed((get(PATHS.engines)?.TRAIN as { waves?: unknown } | undefined)?.waves)
  return out
}
