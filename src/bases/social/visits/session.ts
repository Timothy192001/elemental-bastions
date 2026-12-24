// The state of a visit (pure but for its clock): at home, on the way, or in somebody's base. Only in peace: a war at
// home or a siege there keeps the visitor out, and one that begins during the visit sends them home.
import type { BaseLayout } from '../../layout/index.ts'
import { isBaseId, readBaseSnapshot, snapshotLayout, type BaseSnapshot } from './snapshot.ts'
import type { VisitSource } from './sources.ts'

export const VISIT = {
  /** A base that has not come by then is given up (ms). */
  patience: 10_000,
} as const

/** Why the visitor is at home (again): of their own will, or what stood in the way. */
export type HomeReason = 'returned' | 'war' | 'under-siege' | 'not-found' | 'unreadable' | 'offline'

/** The reasons worth telling the player. */
export const HOME_NOTES: Readonly<Record<Exclude<HomeReason, 'returned'>, string>> = {
  war: 'Your base is at war. Visits have to wait for peace.',
  'under-siege': 'That base is under siege. Try again later.',
  'not-found': 'That base is no longer there.',
  unreadable: 'That base could not be read.',
  offline: 'That base could not be reached.',
}

export type VisitState =
  | { readonly phase: 'home'; readonly reason: HomeReason | null }
  | { readonly phase: 'travelling'; readonly id: string }
  | { readonly phase: 'visiting'; readonly base: BaseSnapshot; readonly layout: BaseLayout }

export interface VisitSessionHost {
  source: VisitSource
  /** Is the player's own base at peace? Asked before, on the way and during a visit. Left out: always. */
  atPeace?: () => boolean
  onChange?: (state: VisitState) => void
  patience?: number
}

export interface VisitSession {
  readonly state: VisitState
  /** Set out for a base. True once there; false if it came to nothing (`state` says why), or not from home. */
  visit(id: string): Promise<boolean>
  /** Home at once, also from halfway. False when there already. */
  returnHome(reason?: HomeReason): boolean
  /** Sends the visitor home if war has come. Once a frame. */
  checkPeace(): void
}

export function createVisitSession(host: VisitSessionHost): VisitSession {
  let state: VisitState = { phase: 'home', reason: null }
  let trip: AbortController | null = null
  const peace = (): boolean => host.atPeace?.() ?? true

  const go = (next: VisitState): void => {
    state = next
    host.onChange?.(next)
  }

  const returnHome = (reason: HomeReason = 'returned'): boolean => {
    if (state.phase === 'home') return false
    const old = trip
    trip = null
    go({ phase: 'home', reason })
    old?.abort()
    return true
  }

  const fail = (reason: HomeReason): false => {
    returnHome(reason)
    return false
  }

  /** What the source has, or 'offline' when it fails, is given up or takes too long. */
  const fetchBase = (id: string, signal: AbortSignal): Promise<{ value: unknown } | 'offline'> =>
    new Promise((done) => {
      const timer = setTimeout(() => done('offline'), host.patience ?? VISIT.patience)
      const end = (r: { value: unknown } | 'offline'): void => {
        clearTimeout(timer)
        done(r)
      }
      signal.addEventListener('abort', () => end('offline'))
      // (inside `then`, so a source that throws at once is caught as well)
      Promise.resolve().then(() => host.source.load(id, signal)).then((value) => end({ value }), () => end('offline'))
    })

  return {
    get state() { return state },
    async visit(id) {
      if (state.phase !== 'home') return false
      const stop: HomeReason | null = !peace() ? 'war' : !isBaseId(id) ? 'not-found' : null
      if (stop) {
        go({ phase: 'home', reason: stop })
        return false
      }
      const mine = (trip = new AbortController())
      go({ phase: 'travelling', id })
      const got = await fetchBase(id, mine.signal)
      // gone home meanwhile, perhaps on the way to another base already
      if (trip !== mine) return false
      if (got === 'offline') return fail('offline')
      if (got.value === null || got.value === undefined) return fail('not-found')
      const base = readBaseSnapshot(got.value)
      if (!base || base.id !== id) return fail('unreadable')
      if (base.underSiege) return fail('under-siege')
      if (!peace()) return fail('war')
      trip = null
      go({ phase: 'visiting', base, layout: snapshotLayout(base) })
      return true
    },
    returnHome,
    checkPeace() {
      if (state.phase !== 'home' && !peace()) returnHome('war')
    },
  }
}
