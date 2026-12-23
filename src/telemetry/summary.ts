// What players replay most, worked out from events (this device's, or a server's list of everybody's). Pure.

import { STAGES, type PlayEvent, type Stage } from './events.ts'
import { PLAY_ELEMENT_NAME, PLAY_ELEMENTS, PLAY_MODE_NAME, PLAY_MODES, type PlayElement, type PlayMode } from './names.ts'

export interface Tally {
  picks: number
  starts: number
  finishes: number
  rematches: number
  drops: number
  /** rematches per finished match, 0..1 */
  rematchRate: number
  /** finished matches per match that was finished or left, 0..1 */
  finishRate: number
  /** the middle finished match (s) */
  medianSeconds: number
  /** where players left */
  dropAt: Record<Stage, number>
  /** the middle match that was left while fighting (s) */
  medianDropSeconds: number
}

export interface Summary {
  all: Tally
  modes: Record<PlayMode | 'other', Tally>
  elements: Record<PlayElement, Tally>
  /** mode and element together, most rematches first */
  replayed: { mode: PlayMode | 'other'; element: PlayElement; rematches: number; rematchRate: number }[]
}

function median(list: number[]): number {
  if (!list.length) return 0
  const s = [...list].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function tally(events: readonly PlayEvent[]): Tally {
  const of = (k: PlayEvent['kind']) => events.filter((e) => e.kind === k)
  const starts = of('start')
  const ends = of('end')
  const drops = of('drop')
  const rematches = starts.filter((e) => e.rematch).length
  const left = drops.filter((e) => e.stage !== 'setup').length
  return {
    picks: of('pick').length,
    starts: starts.length,
    finishes: ends.length,
    rematches,
    drops: drops.length,
    // (the ring may have let go of the match a rematch followed)
    rematchRate: ends.length ? Math.min(1, rematches / ends.length) : 0,
    finishRate: ends.length + left ? ends.length / (ends.length + left) : 0,
    medianSeconds: median(ends.map((e) => e.seconds ?? 0)),
    dropAt: Object.fromEntries(STAGES.map((s) => [s, drops.filter((e) => e.stage === s).length])) as Record<Stage, number>,
    medianDropSeconds: median(drops.filter((e) => e.stage === 'fight').map((e) => e.seconds ?? 0)),
  }
}

export function summarize(events: readonly PlayEvent[]): Summary {
  const modes = [...PLAY_MODES, 'other'] as const
  const replayed: Summary['replayed'] = []
  for (const mode of modes) for (const element of PLAY_ELEMENTS) {
    const t = tally(events.filter((e) => e.mode === mode && e.element === element))
    if (t.starts) replayed.push({ mode, element, rematches: t.rematches, rematchRate: t.rematchRate })
  }
  replayed.sort((a, b) => b.rematches - a.rematches || b.rematchRate - a.rematchRate)
  return {
    all: tally(events),
    modes: Object.fromEntries(modes.map((m) => [m, tally(events.filter((e) => e.mode === m))])) as Summary['modes'],
    elements: Object.fromEntries(PLAY_ELEMENTS.map((el) => [el, tally(events.filter((e) => e.element === el))])) as Summary['elements'],
    replayed,
  }
}

/** The summary as plain lines, for the console or an email. */
export function report(events: readonly PlayEvent[]): string {
  const s = summarize(events)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const line = (name: string, t: Tally) =>
    `${name.padEnd(16)} started ${t.starts}, finished ${t.finishes} (${pct(t.finishRate)}), rematch ${pct(t.rematchRate)}, median ${Math.round(t.medianSeconds)} s, left: ${STAGES.map((k) => `${k} ${t.dropAt[k]}`).join(', ')}`
  const out = [line('All', s.all), '']
  for (const m of [...PLAY_MODES, 'other'] as const) out.push(line(PLAY_MODE_NAME[m], s.modes[m]))
  out.push('')
  for (const e of PLAY_ELEMENTS) out.push(line(PLAY_ELEMENT_NAME[e], s.elements[e]))
  const top = s.replayed.filter((r) => r.rematches > 0).slice(0, 5)
  if (top.length) out.push('', 'Most replayed:', ...top.map((r, i) => `${i + 1}. ${PLAY_MODE_NAME[r.mode]} as ${PLAY_ELEMENT_NAME[r.element]}: ${r.rematches} rematches (${pct(r.rematchRate)})`))
  return out.join('\n')
}
