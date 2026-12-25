// Personal bests at the practice dummy, one set for each faction's fighter (localStorage, one key; pure but for the store it
// is handed). In private mode they last until the page is closed.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import type { Result } from './rules.ts'

export const RECORDS_KEY = 'eb_practice_dummy_v1'

export const FEATS = ['dps', 'combo', 'hit'] as const
export type Feat = (typeof FEATS)[number]
export type Best = Readonly<Record<Feat, number>>
export type Records = Readonly<Record<FactionId, Best>>
export type Store = Pick<Storage, 'getItem' | 'setItem'>

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(99999, Math.max(0, Math.round(v))) : 0)

/** Whatever was stored, made safe. */
export function normalizeRecords(raw: unknown): Records {
  const all = record(record(raw).best)
  return Object.fromEntries(FACTION_IDS.map((f) => {
    const b = record(all[f])
    return [f, { dps: whole(b.dps), combo: whole(b.combo), hit: whole(b.hit) }]
  })) as Record<FactionId, Best>
}

export class RecordBook {
  private readonly store: Store | null
  private last: Records | null = null

  constructor(store: Store | null) {
    this.store = store
  }

  /** What the device holds now: another tab may have written. */
  private read(): Records {
    let kept: Records
    try {
      kept = normalizeRecords(JSON.parse(this.store?.getItem(RECORDS_KEY) ?? 'null'))
    } catch {
      kept = normalizeRecords(null)
    }
    const { last } = this
    if (!last) return kept
    // (what could not be stored still counts)
    return Object.fromEntries(FACTION_IDS.map((f) => [f, Object.fromEntries(FEATS.map((k) => [k, Math.max(kept[f][k], last[f][k])]))])) as unknown as Records
  }

  best(f: FactionId): Best {
    return this.read()[f]
  }

  /** Keeps what is better than ever before, and says what that was. */
  settle(f: FactionId, r: Result): Feat[] {
    const all = this.read()
    const fresh = FEATS.filter((k) => whole(r[k]) > all[f][k])
    if (!fresh.length) return fresh
    this.last = { ...all, [f]: { ...all[f], ...Object.fromEntries(fresh.map((k) => [k, whole(r[k])])) } }
    try {
      this.store?.setItem(RECORDS_KEY, JSON.stringify({ v: 1, best: this.last }))
    } catch {
      /* private mode, or full: they last until the page is closed */
    }
    return fresh
  }
}
