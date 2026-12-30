// One attack, watched on the siege's own clock (`joinSieges`: stepped after the match, with the same seconds). It knows which
// beat the battle is in and when each began, keeps the lines that are to be shown, and gets the battle going again in the few
// places where it could stand still: an army nobody leads, a wall that never finishes falling, streets where nothing moves.
// Pure: no page, no Three. After it is made it allocates only when a beat changes or it steps in.
import { FACTION_NAMES } from '../../bases/core/index.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { zoneState } from '../../bases/siege/inner/index.ts'
import { BEATS, BEAT_INDEX, END, breachName, cueOf, reachOf, resultCue, type Beat, type Cue, type Reason, type Story } from './rules.ts'

/** What is read of the match that it keeps to itself (the test says so if it changes). */
interface Private {
  /** the player's last order before the wall; null until there is one */
  last?: unknown
  enter?: () => void
}

const NOBODY: readonly Figure[] = []
const NEVER = (): Record<Beat, number> => ({ intro: 0, field: NaN, walls: NaN, breach: NaN, streets: NaN, keep: NaN, result: NaN })

export type Step = 'advance' | 'breach' | 'press' | 'intro' | 'rejoin'
export const STEPPED_IN: Readonly<Record<Step, string>> = {
  advance: 'Your captains lead the army on to the walls.',
  breach: 'The wall is down: the army pours through.',
  press: 'Your captains press on to the keep.',
  intro: '',
  rejoin: 'You rejoin the storm at the breach.',
}

export class EndWatch implements Followers {
  readonly figures = NOBODY
  readonly match: SiegeMatch
  /** The announcer: the siege's stage hands it over once it is built. */
  say: ((text: string) => void) | null = null
  beat: Beat = 'intro'
  /** the battle's clock: s since the walk-up ended */
  clock = 0
  readonly at: Record<Beat, number> = NEVER()
  /** each beat as it was reached, in order (for the checks: never out of order, never twice) */
  readonly order: Beat[] = ['intro']
  /** times it stepped in, by what for */
  readonly stepped: Record<Step, number> = { advance: 0, breach: 0, press: 0, intro: 0, rejoin: 0 }
  /** the line for the end card, once it is over */
  story: Story | null = null
  active = true
  private readonly cues: Cue[] = []
  private wait = 0
  private lullT = 0
  private sign = NaN
  private ordered = false
  private readonly foe: string

  constructor(m: SiegeMatch) {
    this.match = m
    this.foe = FACTION_NAMES[m.o.defender]
  }

  /** The next line to show, or null. */
  take(): Cue | null {
    return this.cues.length ? this.cues.shift()! : null
  }

  get waiting(): number {
    return this.cues.length
  }

  step(dt: number): void {
    const m = this.match
    if (!this.active || !(dt > 0) || this.beat === 'result') return
    if (m.phase !== 'intro_cutscene') this.clock += dt
    this.breachLate()
    this.wait += dt
    if (this.wait < END.every && !m.result) return
    const seen = this.wait
    this.wait = 0
    this.look(seen)
  }

  /** Where the battle is now; `seen`: s since the last look. */
  private look(seen: number): void {
    const m = this.match
    let to: Beat = this.beat
    if (m.result) to = 'result'
    else if (m.phase === 'intro_cutscene') to = 'intro'
    else if (m.stage === 'inner' && m.inner) to = zoneState(m.inner, 'plaza').taken || zoneState(m.inner, 'citadel').open ? 'keep' : 'streets'
    else if (m.phase === 'breach_transition' || m.opening) to = 'breach'
    else if (m.stage === 'outer') to = this.atWalls() ? 'walls' : 'field'
    if (BEAT_INDEX[to] > BEAT_INDEX[this.beat]) this.reach(to)
    if (this.beat === 'field' || this.beat === 'walls') this.lead()
    if (this.beat === 'streets' || this.beat === 'keep') this.lull(seen)
  }

  /** Is the front at the walls: somebody of the attack near the wall's face, or the wall hit? */
  private atWalls(): boolean {
    const m = this.match
    const near = FACE - END.walls
    const h = m.hero
    if (h && h.up && h.z >= near && m.o.player === 'attacker') return true
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z >= near) return true
    const sections = m.scene.sections
    for (let i = 0; i < sections.length; i++) if (m.sectionShare(sections[i].id) < 1 - END.scratched) return true
    return false
  }

  private reach(to: Beat): void {
    // (the end comes from wherever the battle is: what it never reached stays never)
    const from = to === 'result' ? BEAT_INDEX.result - 1 : BEAT_INDEX[this.beat]
    const end = BEAT_INDEX[to]
    for (let i = from + 1; i <= end; i++) {
      const b = BEATS[i]
      this.at[b] = this.clock
      this.order.push(b)
    }
    this.beat = to
    if (to === 'result') {
      this.story = this.tell()
      this.push(resultCue(this.story))
      return
    }
    const cue = cueOf(to, this.clock, breachName(this.match.opening?.id), this.foe)
    if (cue) this.push(cue)
  }

  private push(c: Cue): void {
    if (this.cues.length >= END.queue) this.cues.shift()
    this.cues.push(c)
  }

  /** How the attack came out, for the end card. */
  private tell(): Story {
    const m = this.match
    const r = m.result!
    const won = r.winner === 'attacker'
    let last: Beat = 'intro'
    for (let i = this.order.length - 1; i >= 0; i--) if (this.order[i] !== 'result') { last = this.order[i]; break }
    return {
      won, reason: r.reason as Reason, reach: reachOf(last, won), at: this.at,
      where: breachName(m.opening?.id ?? r.breached), heroUp: !!m.hero?.up,
    }
  }

  // ---- where it steps in ----

  /** Nobody leads the army: it stands at the camp while the battle is on. Its captains take it on, once. */
  private lead(): void {
    const m = this.match
    if (this.ordered || m.o.player !== 'attacker' || this.clock < END.idle) return
    if ((m as unknown as Private).last) {
      this.ordered = true
      return
    }
    const camp = m.ground.field.camp.maxZ + END.moved
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > camp) {
      this.ordered = true
      return
    }
    this.ordered = true
    if (m.command({ command: 'attack-wall' }).ok) this.stepIn('advance')
  }

  /** The wall fell and the siege still waits for it. */
  private breachLate(): void {
    const m = this.match
    if (m.phase !== 'breach_transition' || m.result || m.t < 4 + END.breachLate) return
    const p = m as unknown as Private
    if (typeof p.enter !== 'function') return
    p.enter.call(m)
    this.stepIn('breach')
  }

  /** Inside the walls nothing changes: no place is taken or lost, nobody falls. The squads go on to the keep. */
  private lull(seen: number): void {
    const s = this.match.inner
    if (!s || s.result) return
    let sign = s.core.hp
    for (let i = 0; i < s.zones.length; i++) sign += s.zones[i].progress * 1000 + (s.zones[i].taken ? 7 : 0)
    for (let i = 0; i < s.units.length; i++) sign += s.units[i].soldiers * 31
    if (sign !== this.sign) {
      this.sign = sign
      this.lullT = 0
      return
    }
    if ((this.lullT += seen) < END.lull) return
    this.lullT = 0
    if (this.match.command({ command: 'scatter' }).ok) this.stepIn('press')
  }

  /** The siege is over between two steps (a retreat from the pause menu): the watch catches up at once. */
  settle(): Story | null {
    if (this.active && this.match.result && this.beat !== 'result') this.look(0)
    return this.story
  }

  /** Something outside the match (the stage) stepped in. */
  stepIn(why: Step): void {
    this.stepped[why]++
    const line = STEPPED_IN[why]
    if (line) this.say?.(line)
  }

  info(): Record<string, unknown> {
    const at: Record<string, number | null> = {}
    for (const b of BEATS) at[b] = this.at[b] === this.at[b] ? +this.at[b].toFixed(1) : null
    return { id: 'siege-bf-end-flow', beat: this.beat, order: [...this.order], at, clock: +this.clock.toFixed(1), stepped: { ...this.stepped }, story: this.story && { ...this.story, at: undefined } }
  }
}
