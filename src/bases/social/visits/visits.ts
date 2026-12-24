// Visits in the running game: the session, the walker in the visited base, and what is on screen.
import type { BaseLayout } from '../../layout/index.ts'
import { WalkerPrompt, type BaseWalker, type WalkerInput } from '../../walker/index.ts'
import { createVisitSession, type HomeReason, type VisitSessionHost, type VisitState } from './session.ts'
import type { BaseSnapshot } from './snapshot.ts'
import { VisitBar } from './visit-bar.ts'
import { visitorWalker } from './walk.ts'

export interface Visit {
  readonly base: BaseSnapshot
  readonly layout: BaseLayout
  readonly walker: BaseWalker
}

export interface VisitsHost extends Omit<VisitSessionHost, 'onChange'> {
  /** There: draw `layout` in place of the player's own base. */
  onArrive: (visit: Visit) => void
  /** Home again, or never got away: `HOME_NOTES` has the words for `reason`. `left` is the base to take down, if any. */
  onHome: (reason: HomeReason, left: Visit | null) => void
  /** Where the bar and the prompt go; the page's body by default. Has to be positioned. */
  parent?: HTMLElement
}

export interface Visits {
  readonly state: VisitState
  readonly visit: Visit | null
  /** On the way or there: the player's own base stands still. */
  readonly away: boolean
  start(id: string): Promise<boolean>
  returnHome(): boolean
  /** Once a frame with the walker's hands; does nothing at home. */
  update(dt: number, input: WalkerInput): void
  /** Home without a word to the host, and everything off the page. */
  destroy(): void
}

export function createVisits(host: VisitsHost): Visits {
  let visit: Visit | null = null
  let bar: VisitBar | null = null
  let prompt: WalkerPrompt | null = null
  let quiet = false

  const session = createVisitSession({
    source: host.source,
    atPeace: host.atPeace,
    patience: host.patience,
    onChange(s) {
      const parent = host.parent ?? document.body
      if (s.phase !== 'home') (bar ??= new VisitBar(parent, () => session.returnHome())).show(s)
      if (s.phase === 'visiting') {
        const p = (prompt = new WalkerPrompt(parent, () => visit?.walker.tap()))
        visit = { base: s.base, layout: s.layout, walker: visitorWalker(s.layout, () => session.returnHome(), p.show) }
        host.onArrive(visit)
      } else if (s.phase === 'home') {
        const left = visit
        visit = null
        prompt?.dispose()
        bar?.dispose()
        prompt = bar = null
        if (!quiet) host.onHome(s.reason ?? 'returned', left)
      }
    },
  })

  return {
    get state() { return session.state },
    get visit() { return visit },
    get away() { return session.state.phase !== 'home' },
    start: (id) => session.visit(id),
    returnHome: () => session.returnHome(),
    update(dt, input) {
      session.checkPeace()
      visit?.walker.update(dt, input)
    },
    destroy() {
      quiet = true
      session.returnHome()
      quiet = false
    },
  }
}
