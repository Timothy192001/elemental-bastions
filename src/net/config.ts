// Online 1v1: where the duel server is. README.md, "Online 1v1", says how to put one up.

/**
 * The live duel server, e.g. 'wss://duel.example.com' (node) or 'wss://elemental-bastions-duel.<user>.partykit.dev'.
 * Empty: the published game has no online button at all.
 */
const LIVE_SERVER = ''

/** The server's address without a slash at the end, or '' when there is none. A build can name it too: VITE_DUEL_SERVER. */
export function duelServer(): string {
  const env = import.meta.env
  const set = String(env.VITE_DUEL_SERVER ?? '').trim() || LIVE_SERVER
  // (while developing: the one `npm run server` starts, on the machine that serves the page)
  const url = set || (env.DEV ? `ws://${location.hostname}:47322` : '')
  return url.replace(/^http/, 'ws').replace(/\/+$/, '')
}

/** A friend's code in the page's address (`?duel=CODE`), as it stands there. */
export function invitedTo(search: string): string | null {
  return new URLSearchParams(search).get('duel')
}

/** The link that opens this duel. */
export function inviteLink(code: string, page: string): string {
  const u = new URL(page)
  u.search = ''
  u.hash = ''
  u.searchParams.set('duel', code)
  return u.toString()
}
