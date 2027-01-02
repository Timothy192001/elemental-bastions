// Pure: the three fortification rings, what each puts on the yard's six plots, and what a press of one does: raise it, go on
// with what was in the way, or put back what stood there before.
import { plots as PLOTS, structures, type Building, type Settlement, type Structure } from '../../bases/integration/city-details/construction.ts'

export type RingId = 'inner-keep' | 'bastion-ring' | 'outer-citadel'

/** The rings from the middle outward: their plots (as `plots` counts them) and what stands on them. */
const RINGS: readonly { plots: readonly number[]; kind: Structure }[] = [
  { plots: [0, 1], kind: 'tower' }, // the pair by the avenue
  { plots: [4, 5], kind: 'lodge' }, // the pair behind the yard
  { plots: [2, 3], kind: 'cannon' }, // the pair out by the War Gate's corners
]

export interface Preset {
  id: RingId
  name: string
  /** how many rings it has, and the level of all that stands in them */
  tier: 1 | 2 | 3
}

export const PRESETS: readonly Preset[] = [
  { id: 'inner-keep', name: 'Inner Keep', tier: 1 },
  { id: 'bastion-ring', name: 'Bastion Ring', tier: 2 },
  { id: 'outer-citadel', name: 'Outer Citadel', tier: 3 },
]

export const presetOf = (id: string | undefined): Preset | undefined => PRESETS.find((p) => p.id === id)

/** Every plot as the preset wants it; one outside its rings is open ground. */
export function layoutOf({ tier }: Preset): Settlement {
  const out: Settlement = PLOTS.map(() => null)
  for (const { plots, kind } of RINGS.slice(0, tier)) for (const i of plots) out[i] = { kind, level: tier }
  return out
}

/** "2 Watchtowers, 2 Barracks Wings, level 2" */
export function wordsOf(p: Preset): string {
  return `${RINGS.slice(0, p.tier).map((r) => `${r.plots.length} ${structures[r.kind]}s`).join(', ')}, level ${p.tier}`
}

export const alike = (a: Building | null | undefined, b: Building | null | undefined): boolean => a?.kind === b?.kind && a?.level === b?.level
export const same = (a: Settlement, b: Settlement): boolean => a.length === b.length && a.every((x, i) => alike(x, b[i]))
export const copy = (s: Settlement): Settlement => s.map((b) => b && { ...b })

/** The last press, for as long as nothing else has been built since. */
export interface Trail {
  id: RingId
  /** what stood there before the preset */
  before: Settlement
  /** what the press left behind */
  after: Settlement
  /** it was on its way back to `before` */
  back: boolean
}

/** What pressing `p` is to bring about; null: it stands already, and there is nothing to go back to. */
export function wish(p: Preset, now: Settlement, trail: Trail | undefined): { to: Settlement; back: boolean; before: Settlement } | null {
  const layout = layoutOf(p)
  const stands = same(now, layout)
  const mine = trail?.id === p.id && same(now, trail.after) ? trail : null
  if (stands && !mine) return null
  const back = !!mine && (mine.back || stands)
  return { to: back ? copy(mine!.before) : layout, back, before: mine ? mine.before : copy(now) }
}

/** The plots that have to change, from the middle outward. */
export function steps(now: Settlement, to: Settlement): number[] {
  return RINGS.flatMap((r) => r.plots).filter((i) => !alike(now[i], to[i]))
}

/** What the panel says after a press. `left`: the plots where somebody was in the way. */
export function saying(name: string, back: boolean, left: readonly number[]): string {
  if (left.length) return `Somebody is in the way on plot ${left.map((i) => i + 1).join(', ')}. Tap ${name} again.`
  return back ? 'Your layout is back.' : `${name} stands. Tap it again to undo.`
}

/** Seconds after a ring was raised in which one more tap is the first one's echo: it would undo what was just built. */
export const REST = 0.45
/** Milliseconds between two plots. One building costs a phone a long frame (the ground about it is laid out anew): all at
 *  once would hold the picture still, one by one is no worse than the Place button, and is seen going up. */
export const GAP = 90
