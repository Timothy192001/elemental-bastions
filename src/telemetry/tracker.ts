// Follows a player from picking a mode to the end of the match and the next one. The game calls `pick`, `start`,
// `fighting`, `end` and `leave`; a call that does not fit (an end without a start) does nothing, and none of them throws.

import type { TelemetryAdapter } from './adapter.ts'
import type { Exit, PlayEvent, Result, Stage } from './events.ts'
import { isGameMode, playElement, playMode } from './names.ts'
import { Ring, type KeyStore } from './ring.ts'

export interface TrackerOptions {
  store: KeyStore | null
  adapter?: TelemetryAdapter | null
  /** the browser asks not to be tracked: nothing is ever sent, whatever `setShare` says */
  optOut?: boolean
  size?: number
  now?: () => number
  random?: () => number
}

export const BATCH = 50

type Match = Pick<PlayEvent, 'mode' | 'game' | 'element'>

const ABC = '0123456789abcdefghijklmnopqrstuvwxyz'

export class Tracker {
  readonly ring: Ring
  private adapter: TelemetryAdapter | null
  private readonly optOut: boolean
  private readonly now: () => number
  private readonly visit: string
  private match: Match | null = null
  /** null: nothing going on; 'over': on the end screen */
  private at: Stage | 'over' | null = null
  private clock: () => number = () => 0
  private sending = false

  constructor(o: TrackerOptions) {
    this.ring = new Ring(o.store, o.size)
    this.adapter = o.adapter ?? null
    this.optOut = o.optOut ?? false
    this.now = o.now ?? Date.now
    const random = o.random ?? Math.random
    this.visit = Array.from({ length: 8 }, () => ABC[Math.floor(random() * 36) % 36]).join('')
    // a match the last visit never finished: the page was closed, or a phone threw it out
    const left = this.ring.open
    if (left) {
      this.ring.setOpen(null)
      this.ring.add(left)
    }
  }

  /** A mode was opened in the menu (and an element, if it is already known). */
  pick(mode: string, element?: string): void {
    if (this.at === 'loading' || this.at === 'fight') return
    this.match = about(mode, element)
    this.at = 'setup'
    this.put({ kind: 'pick' })
  }

  /** A match begins (its loading screen or intro). `seconds` reads the match clock; without it real time is counted. */
  start(mode: string, element: string, seconds?: () => number): void {
    const was = this.at === 'over' ? this.match : null
    if (this.at === 'loading' || this.at === 'fight') this.drop('restart')
    this.match = about(mode, element)
    const { game, mode: m, element: el } = this.match
    const rematch = !!was && was.mode === m && was.game === game && was.element === el
    const t0 = this.now()
    this.clock = seconds ?? (() => (this.now() - t0) / 1000)
    this.at = 'loading'
    this.put({ kind: 'start', rematch })
    this.save()
  }

  /** The player has control. */
  fighting(): void {
    if (this.at !== 'loading') return
    this.at = 'fight'
    this.save()
  }

  /** The match was decided. */
  end(result: Result): void {
    if (this.at !== 'loading' && this.at !== 'fight') return
    this.put({ kind: 'end', result, seconds: this.clock() })
    this.at = 'over'
    this.ring.setOpen(null)
    void this.flush()
  }

  /** Back to the menu: a drop if a match or its setup was left unfinished. */
  leave(): void {
    if (this.at !== null && this.at !== 'over') this.drop('menu')
    this.at = null
    this.match = null
    void this.flush()
  }

  /** The page is hidden: remember where the match stands, in case it never comes back. */
  save(): void {
    if (this.at === 'loading' || this.at === 'fight') this.ring.setOpen(this.event({ kind: 'drop', stage: this.at, exit: 'closed', seconds: this.clock() }))
  }

  /** The page is going away for good. */
  close(): void {
    if (this.at !== null && this.at !== 'over') this.drop('closed')
    this.at = null
    void this.flush(true)
  }

  /** The player's own choice; off until they say yes. */
  get share(): boolean {
    return !this.optOut && this.ring.share
  }

  setShare(on: boolean): void {
    this.ring.setShare(on)
  }

  setAdapter(a: TelemetryAdapter | null): void {
    this.adapter = a
  }

  /** Sends what is waiting; what does not arrive is tried again after the next match. */
  async flush(closing = false): Promise<void> {
    if (!this.adapter || !this.share || this.sending) return
    this.sending = true
    try {
      for (;;) {
        const events = this.ring.unsent(BATCH)
        if (!events.length || !this.share || !(await this.adapter.send({ v: 1, events }, closing))) return
        this.ring.markSent(events[events.length - 1].n)
      }
    } catch {
      /* offline: later */
    } finally {
      this.sending = false
    }
  }

  private drop(exit: Exit): void {
    const stage = this.at as Stage
    this.put({ kind: 'drop', stage, exit, seconds: stage === 'setup' ? 0 : this.clock() })
    this.ring.setOpen(null)
  }

  private event(e: Partial<PlayEvent> & Pick<PlayEvent, 'kind'>): Omit<PlayEvent, 'n'> {
    return { visit: this.visit, day: new Date(this.now()).toISOString().slice(0, 10), mode: 'other', ...this.match, ...e }
  }

  private put(e: Partial<PlayEvent> & Pick<PlayEvent, 'kind'>): void {
    this.ring.add(this.event(e))
  }
}

function about(mode: string, element?: string): Match {
  return { mode: playMode(mode), game: isGameMode(mode) ? mode : undefined, element: (element && playElement(element)) || undefined }
}
