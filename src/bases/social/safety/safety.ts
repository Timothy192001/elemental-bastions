// The player's safety list as the game holds it: the rules of rules.ts, kept on this device, with a line out to
// the other players. Every social feature asks the same one.
import {
  acceptFriend, blockPlayer, contactRefusal, fileReport, friendState, newSafety, normalizeSafety, receiveFriend,
  removeFriend, reportSent, requestFriend, unblockPlayer,
  type Contact, type FriendNews, type Player, type Refusal, type Report, type ReportInput, type Result, type SafetyState,
} from './rules.ts'

export const SAFETY_KEY = 'elemental-bases-safety-v1'

export interface SafetyOptions {
  /** Your own account id. */
  me: () => string
  /** Tell another player's game about a friendship. Left out: nothing is sent. */
  tell?: (to: string, news: FriendNews) => void
  /** Send a report; it stays waiting until this resolves true. Left out: reports wait on this device. */
  sendReport?: (report: Report) => Promise<boolean>
  now?: () => number
  /** `localStorage` unless a test brings its own. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>
}

export interface Safety {
  readonly state: SafetyState
  /** Null if you may, else why not. The gate for voice, trade, challenges, messages and friend requests, both ways. */
  refusal(id: string, contact: Contact, theyBlockedYou?: boolean): string | null
  /** Each returns null when done, else why not. */
  request(player: Player): Refusal | null
  accept(id: string): Refusal | null
  remove(id: string): Refusal | null
  block(player: Player): Refusal | null
  unblock(id: string): Refusal | null
  report(input: ReportInput): Refusal | null
  /** News that came in from another player. */
  receive(from: Player, news: FriendNews): void
  /** Try the waiting reports again, for example when the connection is back. */
  flushReports(): Promise<void>
  /** Called after every change: end a call or a trade here the moment its other side is blocked. Returns the way out. */
  onChange(fn: () => void): () => void
  /** Stop listening to the page. */
  destroy(): void
}

export function createSafety(options: SafetyOptions): Safety {
  const now = options.now ?? Date.now
  const listeners = new Set<() => void>()
  let state = newSafety()
  /** The device would not store the last change, so what it holds is older than `state`. */
  let unsaved = false
  let sending = false

  function read(): void {
    if (unsaved) return
    try {
      const text = (options.storage ?? localStorage).getItem(SAFETY_KEY)
      state = text ? normalizeSafety(JSON.parse(text)) : newSafety()
    } catch {
      /* no storage, or not JSON: keep what we have */
    }
  }

  function keep(next: SafetyState): void {
    if (next === state) return
    state = next
    try {
      ;(options.storage ?? localStorage).setItem(SAFETY_KEY, JSON.stringify(state))
      unsaved = false
    } catch {
      unsaved = true
    }
    for (const fn of [...listeners]) fn()
  }

  /** One change, on top of whatever another tab may have stored meanwhile. */
  function change(rule: (s: SafetyState) => Result): Refusal | null {
    read()
    const r = rule(state)
    if (!r.ok) return r.why
    keep(r.state)
    return null
  }

  async function flushReports(): Promise<void> {
    const send = options.sendReport
    if (!send || sending) return
    sending = true
    try {
      // looked for anew each time: a report filed while another is on its way goes out too
      const tried = new Set<string>()
      for (;;) {
        const next = state.reports.find((r) => !r.sent && !tried.has(r.id))
        if (!next) break
        tried.add(next.id)
        if (!(await send(next).catch(() => false))) continue
        read()
        keep(reportSent(state, next.id))
      }
    } finally {
      sending = false
    }
  }

  function onStorage(e: StorageEvent): void {
    if (e.key !== SAFETY_KEY && e.key !== null) return
    read()
    for (const fn of [...listeners]) fn()
  }

  read()
  const page = typeof window === 'undefined' ? null : window
  page?.addEventListener('storage', onStorage)

  return {
    get state() { return state },
    refusal: (id, contact, theyBlockedYou) => contactRefusal(state, id, contact, theyBlockedYou),
    request(player) {
      const why = change((s) => requestFriend(s, options.me(), player, now()))
      if (!why) options.tell?.(player.id, friendState(state, player.id) === 'friends' ? 'accept' : 'request')
      return why
    },
    accept(id) {
      const why = change((s) => acceptFriend(s, id, now()))
      if (!why) options.tell?.(id, 'accept')
      return why
    },
    remove(id) {
      const why = change((s) => removeFriend(s, id))
      if (!why) options.tell?.(id, 'remove')
      return why
    },
    block(player) {
      let known = false
      const why = change((s) => {
        known = friendState(s, player.id) !== null
        return blockPlayer(s, options.me(), player, now())
      })
      // to them it looks like the end of a friendship and no more
      if (!why && known) options.tell?.(player.id, 'remove')
      return why
    },
    unblock: (id) => change((s) => unblockPlayer(s, id)),
    report(input) {
      const why = change((s) => fileReport(s, options.me(), input, now()))
      if (!why) void flushReports()
      return why
    },
    receive(from, news) {
      read()
      keep(receiveFriend(state, options.me(), from, news, now()))
    },
    flushReports,
    onChange(fn) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    destroy() {
      page?.removeEventListener('storage', onStorage)
      listeners.clear()
    },
  }
}
