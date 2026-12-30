// The end of an attack on a base at the War Gate, as one battle with no batches in it (pure: no page, no Three). The front
// pushes up to the walls, a gate or a wall is breached, the army and the hero storm in together, fight through the streets to
// the keep, and the siege ends when the keep falls, the army is broken or the time is up. Every number and every word here.

/** The beats of one attack, in the order they are fought. A beat that was gone through too fast to see is passed with the next. */
export const BEATS = ['intro', 'field', 'walls', 'breach', 'streets', 'keep', 'result'] as const
export type Beat = (typeof BEATS)[number]
export const BEAT_INDEX: Readonly<Record<Beat, number>> = { intro: 0, field: 1, walls: 2, breach: 3, streets: 4, keep: 5, result: 6 }

export const END = {
  /** The front is at the walls when the foremost attacker (a squad's middle, or the hero) is this near the wall's face (m), or
   *  a stretch of the wall has lost `scratched` of its health. */
  walls: 18,
  scratched: 0.03,
  /** s between two looks at the field (the soldiers are counted, not a frame's worth of them). */
  every: 0.25,
  /** The siege's own pause while the wall comes down is 4 s; a wall that is still coming down this much later is let through. */
  breachLate: 6,
  /** Nobody has given the army an order and it still stands at the camp `idle` s into the battle (within `moved` m of the
   *  camp's edge): its captains lead it on to the walls, once a siege. Some other feature that moves it first wins. */
  idle: 30,
  moved: 12,
  /** Inside the walls, nothing has changed (no place more or less taken, nobody fallen) for this long: the squads that were
   *  sent somewhere go on to the keep by themselves, once in each such lull. */
  lull: 45,
  /** The walk-up has run this many seconds of real time and still has the camera: it is cut. (It is about 20 s.) */
  intro: 75,
  /** After the breach the hero is this far outside the wall's face (m) for `lost` s: they are brought to the breach. */
  outside: 22,
  lost: 10,
  /** At most this many lines are waiting to be shown; they stand `stands` s each (as the siege's own lines do). */
  queue: 4,
  stands: 2.6,
} as const

/** A line over the field: a beat has begun or is over. Allocated only when there is something to say. */
export type CueKind = 'start' | 'clear' | 'win' | 'lose'
export interface Cue { kind: CueKind; title: string; text: string; beat: Beat }

/** Where a wall was opened: the siege's own section ids (`ground.ts`), or the wall's parts when a stretch beside them fell. */
export function breachName(id: string | null | undefined): string {
  if (!id) return 'the wall'
  if (id === 'gate' || id === 'war-gate') return 'the gate'
  if (/left/.test(id)) return 'the left wall'
  if (/right/.test(id)) return 'the right wall'
  return 'the wall'
}

const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
export const clock = (s: number): string => {
  const n = Math.max(0, Math.floor(s || 0))
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}

/** What is said as each beat begins. `at`: the battle's clock, `where`: `breachName`, `foe`: the defenders' faction's name. */
export function cueOf(beat: Beat, at: number, where: string, foe: string): Cue | null {
  switch (beat) {
    case 'field': return { kind: 'start', beat, title: 'The battle is joined', text: `Push the front up to the ${foe} walls` }
    case 'walls': return { kind: 'start', beat, title: 'At the walls', text: 'Break through the gate or a weak stretch of wall' }
    case 'breach': return { kind: 'clear', beat, title: `${upper(where)} is breached`, text: `Storm in with the army · ${clock(at)}` }
    case 'streets': return { kind: 'start', beat, title: 'Into the streets', text: 'Take the Plaza to open the keep' }
    case 'keep': return { kind: 'start', beat, title: 'Storm the keep', text: 'Take the Citadel or break its core' }
    default: return null
  }
}

/** How an attack ended, as the siege's result says it. */
export type Reason = 'citadel-captured' | 'core-destroyed' | 'troops-lost' | 'time-up' | 'retreat'
/** How far it came: 0 the field, 1 the walls, 2 the breach and the streets, 3 the keep, 4 taken. */
export type Reach = 0 | 1 | 2 | 3 | 4

/** What one attack came to, kept by the watch as it is fought. */
export interface Story {
  won: boolean
  reason: Reason
  reach: Reach
  /** the battle's clock when each beat began; NaN: never */
  at: Readonly<Record<Beat, number>>
  where: string
  /** the hero still stood when the army was broken */
  heroUp: boolean
}

/** Every beat once, each after the one before, from the walk-up to the result; the result may come after any of them. */
export function inOrder(order: readonly string[]): boolean {
  if (order[0] !== 'intro' || order[order.length - 1] !== 'result') return false
  for (let i = 1; i < order.length; i++) {
    const now = BEAT_INDEX[order[i] as Beat]
    const was = BEAT_INDEX[order[i - 1] as Beat]
    if (now === undefined || (now !== was + 1 && !(order[i] === 'result' && now > was))) return false
  }
  return true
}

export const reachOf = (beat: Beat, won: boolean): Reach => (won ? 4 : beat === 'keep' ? 3 : beat === 'breach' || beat === 'streets' ? 2 : beat === 'walls' ? 1 : 0)

/** The banner as it ends. */
export function resultCue(s: Story): Cue {
  if (s.won) return { kind: 'win', beat: 'result', title: 'The keep has fallen', text: s.reason === 'core-destroyed' ? 'Its core is broken: the base is yours' : 'The base is yours' }
  const text = s.reason === 'time-up' ? 'The defenders held until the time ran out' : s.reason === 'retreat' ? 'The retreat is sounded' : s.heroUp ? 'Your army is broken; one blade cannot take a keep' : 'Your army and its hero are broken'
  return { kind: 'lose', beat: 'result', title: s.reason === 'time-up' ? 'Out of time' : s.reason === 'retreat' ? 'Retreat' : 'The attack is broken', text }
}

/** Where on the way an attack stopped, in words that follow "stopped" or "broken". */
const placeOf = (r: Reach): string => (r >= 3 ? 'at the foot of the keep' : r === 2 ? 'in the streets before the keep' : r === 1 ? 'under the walls' : 'on the field before the walls')

/** The line under the end card's title: the battle told in one sentence. */
export function storyLine(s: Story): string {
  const { at } = s
  const walls = at.walls === at.walls && !(at.breach <= at.walls + 1) ? `The front reached the walls at ${clock(at.walls)}, ` : ''
  const breach = at.breach === at.breach ? `${s.where} fell at ${clock(at.breach)}` : ''
  if (s.won) {
    const keep = at.result === at.result ? ` and the keep at ${clock(at.result)}` : ''
    return breach ? `${upper(walls + breach + keep)}.` : 'The keep has fallen.'
  }
  const how = s.reason === 'time-up' ? `the defenders held ${placeOf(s.reach)} until the time ran out` : s.reason === 'retreat' ? `you sounded the retreat ${placeOf(s.reach)}` : `the army was broken ${placeOf(s.reach)}`
  return breach ? `${upper(walls + breach)}, but ${how}.` : walls ? `${upper(walls)}but ${how}.` : `${upper(how)}.`
}

export interface Row { label: string; value: string }

/** The end card's rows for an attack: how long the field and the streets took, the keep, the cost. */
export function rowsOf(s: Story, r: { stage1Time: number; stage2Time: number; captured: number; destroyed: number; lost: number; deployed: number }, kills: number): Row[] {
  const keep = s.won ? (s.reason === 'core-destroyed' ? 'Core broken' : 'Taken') : s.reach >= 3 ? `${Math.round(Math.max(0, Math.min(1, r.captured)) * 100)}% taken` : 'Not reached'
  return [
    { label: 'Battlefield', value: clock(r.stage1Time) },
    { label: 'Inside the walls', value: r.stage2Time > 0 ? clock(r.stage2Time) : 'Never' },
    { label: 'The keep', value: keep },
    { label: 'Destruction', value: `${Math.round(Math.max(0, Math.min(1, r.destroyed)) * 100)}%` },
    { label: 'Soldiers lost', value: `${Math.max(0, r.lost)} of ${Math.max(0, r.deployed)}` },
    { label: 'Your foes felled', value: String(Math.max(0, Math.round(kills))) },
  ]
}

export function titleOf(s: Story): { kicker: string; title: string } {
  if (s.won) return { kicker: 'Base siege · Victory', title: 'The keep has fallen' }
  return { kicker: 'Base siege · Defeat', title: s.reason === 'time-up' ? 'Out of time' : s.reason === 'retreat' ? 'Retreat' : 'The attack is broken' }
}

/** The second number of the three on the end card (`siege-pacing-summary`), in the place of the batches it used to count. */
export function reachedFact(s: Story): Row {
  if (s.won) return { label: 'Taken', value: 'Keep' }
  return { label: 'Reached', value: s.reach >= 3 ? 'Keep' : s.reach === 2 ? 'Streets' : s.reach === 1 ? 'Walls' : 'Field' }
}

/** The big word's line at the very end (`war-gate-tactics`), by how far the attack came. */
export function verdictOf(s: Story): string {
  if (s.won) return 'The keep has fallen'
  return s.reason === 'time-up' ? 'Out of time' : `Stopped ${placeOf(s.reach)}`
}

// ---- words that count batches ----

/** Does this text count batches? */
export const counts = (text: string): boolean => /\bwaves?\b/i.test(text)

const NUMBERED = /\bwave\s+\d+(\s+of\s+\d+)?\s*[·:\-–—]?\s*/gi
const CLEARED = /\bwaves?\s+(cleared|held|won)\b/gi
const EVERY = /\ball\s+\d+\s+waves\s+(won|turned back|cleared)\b/gi
const STOPPED = /\b(stopped|lost)\s+in\s+wave\s+\d+(\s+of\s+\d+)?/gi
const ORDINAL = /\b(the\s+)?(first|second|third|fourth|fifth|last|final|next)\s+wave\b/gi

/** The same words without counting batches. `reach`: how far the attack has come, for the few that need it. Text that counts
 *  nothing comes back as it was (the same string); a line that was nothing but a count comes back empty. */
export function clean(text: string, reach: Reach = 0): string {
  if (!counts(text)) return text
  const out = text
    .replace(EVERY, 'The base is taken')
    .replace(STOPPED, (_m, how: string) => `${upper(how.toLowerCase())} ${placeOf(reach)}`)
    .replace(CLEARED, (_m, how: string) => (how.toLowerCase() === 'cleared' ? 'Reached' : upper(how.toLowerCase())))
    .replace(NUMBERED, '')
    .replace(ORDINAL, (_m, the: string | undefined, which: string) => `${the ?? ''}${which.toLowerCase() === 'third' || which.toLowerCase() === 'last' || which.toLowerCase() === 'final' ? 'last push' : 'next push'}`)
    .replace(/\bwaves\b/gi, 'pushes')
    .replace(/\bwave\b/gi, 'push')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return out ? upper(out) : ''
}
