// The game goes away (another app, a locked phone, another tab) and comes back. Pure but for what `RecoveryHost` does.
//
// Going: whatever was held is let go of (a thumb that is down when a phone locks gets no `touchend`), a match is paused, and
// the sound is put to sleep on purpose, for an iPhone that takes it away by itself may give it back with a clock that
// stands still. Coming back: held things are let go of once more, and the sound is asked for until it really runs. If the
// phone wants a tap first, the game's own unlocking (src/audio/unlock.ts) has it at the next one.

/** As much of an AudioContext as is used ('interrupted' is Safari's). */
export interface Sleeper {
  readonly state: string
  readonly currentTime: number
  suspend(): Promise<void>
  resume(): Promise<void>
}

export interface RecoveryHost {
  /** let go of every stick, key and button */
  letGo(): void
  /** pause a match that is running */
  pause(): void
  /** nothing may still be springing or counted as sounding */
  settle(): void
  sound(): Sleeper | null
}

export const WAKE = {
  /** s after coming back at which the sound is asked for (at once first; an iPhone may refuse that one) */
  tries: [0, 0.3, 1, 2.5] as readonly number[],
  /** s in which a clock that says it runs has to have moved */
  stuck: 0.5,
  /** s between two looks at a sound that was taken away while the game was in sight (a call, Siri) */
  watch: 1,
} as const

const hush = (): void => undefined

export class Recovery {
  private readonly host: RecoveryHost
  private gone = false
  /** the sound ran before: only then is it ours to bring back */
  private ran = false
  /** the next of `WAKE.tries`, or -1 when nothing is being woken */
  private next = -1
  private since = 0
  private clock = -1
  private clockAt = 0
  private look: number = WAKE.watch
  readonly made = { left: 0, back: 0, asked: 0, restarted: 0 }

  constructor(host: RecoveryHost) {
    this.host = host
  }

  get away(): boolean {
    return this.gone
  }

  get waking(): boolean {
    return this.next >= 0
  }

  /** The page is hidden or left. (Phones send two or three events for one leaving.) */
  leave(): void {
    const { host } = this
    if (this.gone) return
    this.gone = true
    this.made.left++
    // (gone again while the sound was still being asked for: that may be granted behind the locked screen)
    const asking = this.waking
    this.next = -1
    host.letGo()
    host.pause()
    host.settle()
    const s = host.sound()
    if (!s || s.state === 'closed' || (s.state !== 'running' && !asking)) return
    this.ran = true
    void s.suspend().catch(hush)
  }

  /** The page is seen again. */
  back(): void {
    if (!this.gone) return
    this.gone = false
    this.made.back++
    this.host.letGo()
    this.host.settle()
    if (this.ran) this.wake()
  }

  /** Asks a few times; what is still refused then is for the next tap, until it has run again. */
  private wake(): void {
    this.ran = false
    this.next = 0
    this.since = 0
    this.clock = -1
    this.step(0)
  }

  /** Every frame, real seconds. */
  step(dt: number): void {
    if (this.gone) return
    if (this.next < 0) {
      this.look -= dt
      if (this.look > 0) return
      this.look = WAKE.watch
      const state = this.host.sound()?.state
      if (state === 'running') this.ran = true
      else if (this.ran && state && state !== 'closed') this.wake()
      return
    }
    this.since += dt
    const s = this.host.sound()
    if (!s || s.state === 'closed') {
      this.next = -1
      return
    }
    if (s.state === 'running') {
      if (this.clock < 0) {
        this.clock = s.currentTime
        this.clockAt = this.since
      } else if (s.currentTime !== this.clock) {
        this.ran = true
        this.next = -1
      } else if (this.since - this.clockAt > WAKE.stuck) {
        // it says it runs and stands still: off and on again, once
        this.next = -1
        this.made.restarted++
        void s.suspend().catch(hush)
        void s.resume().catch(hush)
      }
      return
    }
    this.clock = -1
    if (this.next >= WAKE.tries.length) this.next = -1
    else if (this.since >= WAKE.tries[this.next]) {
      this.next++
      this.made.asked++
      void s.resume().catch(hush)
    }
  }
}

/** The page's events, as much as is used (a stand-in in the tests). */
export interface Page {
  readonly doc: Pick<Document, 'addEventListener' | 'removeEventListener'> & { readonly hidden: boolean }
  readonly win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'dispatchEvent'>
}

/** Tells `r` of leaving and coming back. Returns a function that stops listening. */
export function watchPage(page: Page, r: Pick<Recovery, 'leave' | 'back'>): () => void {
  const { doc, win } = page
  const seen = (): void => (doc.hidden ? r.leave() : r.back())
  const leave = (): void => r.leave()
  // (`focus` too: some phones bring a page back with nothing else)
  const back = (): void => {
    if (!doc.hidden) r.back()
  }
  doc.addEventListener('visibilitychange', seen)
  win.addEventListener('pagehide', leave)
  win.addEventListener('pageshow', back)
  win.addEventListener('focus', back)
  return () => {
    doc.removeEventListener('visibilitychange', seen)
    win.removeEventListener('pagehide', leave)
    win.removeEventListener('pageshow', back)
    win.removeEventListener('focus', back)
  }
}
