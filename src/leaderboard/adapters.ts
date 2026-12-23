// Where leaderboards live: this device, a backend, a storefront, or a backend with this device behind it. All of them are
// a `LeaderboardAdapter`, so the game never knows which it has.
//
// Scores come from the player's own page. A backend that wants a fair board has to check them (or work them out itself).

import type { KeyStore } from '../telemetry/ring.ts'
import { ahead, BOARDS, cleanEntry, isBoard, MAX_SCORE, place, type BoardId, type Entry } from './boards.ts'

export interface Ranked extends Entry {
  rank: number
}

export interface LeaderboardAdapter {
  /** Throws when it did not arrive. */
  submit(board: BoardId, entry: Entry): Promise<void>
  /** The best `limit` players. */
  top(board: BoardId, limit: number): Promise<Ranked[]>
  /** One player's line; null when they are not on the board. */
  find(board: BoardId, key: string): Promise<Ranked | null>
}

export const LOCAL = { key: 'eb_leaderboard', waitKey: 'eb_leaderboard_wait', most: 100 }

function readJson(store: KeyStore, key: string): unknown {
  try {
    return JSON.parse(store.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

const rank = (list: Entry[]): Ranked[] => list.sort(ahead).map((e, i) => ({ ...e, rank: i + 1 }))

/** The boards on this device: everybody who played here. */
export function localLeaderboard(store: KeyStore, most = LOCAL.most): LeaderboardAdapter {
  const read = (board: BoardId): Entry[] => {
    const list = (readJson(store, LOCAL.key) as Record<string, unknown> | null)?.[board]
    return (Array.isArray(list) ? list : []).map(cleanEntry).filter((e) => e !== null)
  }
  return {
    async submit(board, entry) {
      const e = cleanEntry(entry)
      if (!e) throw new Error('Not a leaderboard entry.')
      const all = Object.fromEntries(BOARDS.map((b) => [b, read(b)]))
      all[board] = place(board, all[board], e).slice(0, most)
      store.setItem(LOCAL.key, JSON.stringify(all))
    },
    top: async (board, limit) => rank(read(board)).slice(0, limit),
    find: async (board, key) => rank(read(board)).find((e) => e.key === key) ?? null,
  }
}

/**
 * A backend: `POST {base}/{board}` with an entry, `GET {base}/{board}?limit=n` for the best (a list of entries, best
 * first), `GET {base}/{board}/{key}` for one player with their `rank` (404: not there). `token` signs the player in.
 */
export function httpLeaderboard(base: string, o: { token?: () => string | null; fetch?: typeof fetch } = {}): LeaderboardAdapter {
  const url = new URL(base)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('The leaderboard address must be https.')
  const root = url.href.replace(/\/+$/, '')
  const get = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const call = async (path: string, body?: unknown): Promise<Response> => {
    const token = o.token?.()
    const res = await get(root + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok && res.status !== 404) throw new Error(`The leaderboard answered ${res.status}.`)
    return res
  }
  return {
    async submit(board, entry) {
      if (!(await call(`/${board}`, entry)).ok) throw new Error('There is no such leaderboard.')
    },
    async top(board, limit) {
      const res = await call(`/${board}?limit=${limit}`)
      const list: unknown = res.ok ? await res.json() : null
      if (!Array.isArray(list)) throw new Error('The leaderboard did not answer with a list.')
      return list.map(cleanEntry).filter((e) => e !== null).slice(0, limit).map((e, i) => ({ ...e, rank: i + 1 }))
    },
    async find(board, key) {
      const res = await call(`/${board}/${encodeURIComponent(key)}`)
      if (!res.ok) return null
      const raw = (await res.json()) as { rank?: unknown }
      const e = cleanEntry(raw)
      return e && Number.isSafeInteger(raw.rank) ? { ...e, rank: raw.rank as number } : null
    },
  }
}

/** The little a storefront's own library (Steam's through Electron or Tauri, say) has to offer. */
export interface StorefrontBridge {
  /** `keepBest` false: the new score replaces the old one */
  upload(board: string, score: number, keepBest: boolean): Promise<void>
  /** the storefront's own names and ids; `rank` from 1 */
  download(board: string, from: number, to: number): Promise<{ id: string; name: string; score: number; rank: number }[]>
  own(board: string): Promise<{ id: string; name: string; score: number; rank: number } | null>
}

/** A storefront knows its own player, so `find` always answers for whoever is signed in there. It keeps no elements. */
export function storefrontLeaderboard(bridge: StorefrontBridge, keepBest: (b: BoardId) => boolean): LeaderboardAdapter {
  const line = (r: { id: string; name: string; score: number; rank: number }): Ranked | null => {
    const e = cleanEntry({ key: r.id, name: r.name, element: null, score: r.score, at: 0 })
    return e && { ...e, rank: r.rank }
  }
  return {
    submit: (board, e) => bridge.upload(board, Math.max(-MAX_SCORE, Math.min(MAX_SCORE, Math.round(e.score))), keepBest(board)),
    top: async (board, limit) => (await bridge.download(board, 1, limit)).map(line).filter((r) => r !== null),
    async find(board) {
      const r = await bridge.own(board)
      return r && line(r)
    },
  }
}

export interface FallbackBoard extends LeaderboardAdapter {
  /** Where the last answer came from, to say so on screen. */
  readonly source: 'online' | 'device'
  /** Sends what could not be sent before. True when nothing is left waiting. */
  retry(): Promise<boolean>
}

/** `online` with this device behind it: a score is never lost, and there is always a board to show. */
export function withFallback(online: LeaderboardAdapter | null, store: KeyStore): FallbackBoard {
  const local = localLeaderboard(store)
  let source: 'online' | 'device' = 'device'
  type Wait = Partial<Record<BoardId, Entry>>
  // (one player a device: the newest rating or the best score of each board is all that has to arrive)
  const waiting = (): Wait => {
    const raw = readJson(store, LOCAL.waitKey)
    const out: Wait = {}
    if (raw && typeof raw === 'object') for (const [b, v] of Object.entries(raw)) {
      const e = cleanEntry(v)
      if (isBoard(b) && e) out[b] = e
    }
    return out
  }
  const setWait = (board: BoardId, e: Entry | undefined): void => store.setItem(LOCAL.waitKey, JSON.stringify({ ...waiting(), [board]: e }))
  let running: Promise<boolean> | null = null

  const retryNow = async (): Promise<boolean> => {
    if (!online) return false
    for (const board of BOARDS) {
      for (;;) {
        const e = waiting()[board]
        if (!e) break
        try {
          await online.submit(board, e)
        } catch {
          return false
        }
        // a newer one may have come in meanwhile: then that goes too
        if (JSON.stringify(waiting()[board]) === JSON.stringify(e)) setWait(board, undefined)
      }
    }
    return true
  }
  const retry = (): Promise<boolean> => (running ??= retryNow().finally(() => (running = null)))

  const ask = async <T>(from: (a: LeaderboardAdapter) => Promise<T>): Promise<T> => {
    if (online) {
      try {
        const got = await from(online)
        source = 'online'
        return got
      } catch {
        /* the device's own */
      }
    }
    source = 'device'
    return from(local)
  }
  return {
    get source() {
      return source
    },
    retry,
    async submit(board, entry) {
      await local.submit(board, entry)
      if (!online) return
      const was = waiting()[board]
      setWait(board, was && was.key === entry.key ? place(board, [was], entry)[0] : entry)
      await retry()
    },
    top: (board, limit) => ask((a) => a.top(board, limit)),
    find: (board, key) => ask((a) => a.find(board, key)),
  }
}
