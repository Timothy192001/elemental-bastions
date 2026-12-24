// What the siege server's queue says, put into the screen's words. Pure. Reads the messages of both EB 4.2 (the queue in
// server/siege) and EB 4.1 (the protocol module), which differ in a few fields; what is not one of them is left alone.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import type { Opponent, QueueNews, SearchLink } from './flow.ts'

type Fields = Record<string, unknown>
const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : undefined)

/** What a search usually takes: the middle one of the last few. Null with nobody else there, or none known. */
export function usualWait(searching: number, waits: readonly number[]): number | null {
  const known = waits.filter((w) => Number.isFinite(w) && w >= 0).sort((a, b) => a - b)
  if (searching < 1 || !known.length) return null
  const mid = known.length >> 1
  return known.length % 2 ? known[mid] : (known[mid - 1] + known[mid]) / 2
}

function rivalOf(v: unknown): Opponent | null {
  if (!isFields(v) || typeof v.name !== 'string' || !FACTION_IDS.includes(v.faction as FactionId)) return null
  return { name: v.name, faction: v.faction as FactionId, trophies: num(v.trophies) ?? num(v.rating) ?? 0, ai: v.ai === true }
}

/** Hands one message (already parsed) to the search. False when it was none of the queue's, or could not be used. */
export function hearQueue(link: SearchLink, msg: unknown): boolean {
  if (!isFields(msg)) return false
  switch (msg.t) {
    case 'queued': {
      const news: QueueNews = { aiIn: num(msg.aiIn), band: num(msg.band), searching: num(msg.searching) }
      if (Array.isArray(msg.waits)) news.expected = usualWait(news.searching ?? 0, msg.waits as number[])
      link.news(news)
      return true
    }
    case 'pong':
      link.news()
      return true
    case 'matched': {
      const rival = rivalOf(msg.rival)
      return !!rival && typeof msg.room === 'string' && msg.room !== '' && link.matched(msg.room, rival)
    }
    case 'ai':
      link.ai()
      return true
    case 'refused':
      link.lost(msg.why === 'version' ? 'version' : 'dropped')
      return true
    default:
      return false
  }
}
