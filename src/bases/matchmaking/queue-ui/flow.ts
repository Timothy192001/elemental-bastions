// One visit to the queue of an online siege: searching, the way out through an AI base, and the hand-over to the siege.
// Pure (no DOM, no clock of its own: times are milliseconds handed in). queue-screen.ts draws it.
//
//   searching -> found -> closing -> loading -> opening -> closed        stopped: no search runs, the AI base still can
import type { FactionId } from '../../core/index.ts'
import { waitText } from '../../war-gate/index.ts'

/** Every number of the screen, in seconds unless it says otherwise. */
export const FLOW = {
  /** how long the two sides stand on the page, for a rival and for an AI base the player just chose */
  found: 1.8, ai: 1.2,
  /** the curtain: closing over the page, and opening on the siege */
  close: 0.45, open: 0.6,
  /** no word from the server for this long after asking: it counts as out of reach */
  silent: 12,
  /** past this many times the expected wait, the estimate is no longer shown as one */
  overdue: 1.5,
  /** the AI base starts by itself this long after its time, should the server not say so */
  grace: 2,
} as const

export type QueueRole = 'attack' | 'defend'

export interface Side {
  name: string
  faction: FactionId
  trophies: number
}

export interface Opponent extends Side {
  /** the computer plays it: always shown as such */
  ai: boolean
}

export interface SiegeMatch {
  role: QueueRole
  opponent: Opponent
  /** the server's room; null for a siege against the computer */
  room: string | null
}

/** What is known of the queue; what is left out stays as it was. */
export interface QueueNews {
  /** seconds a search takes in all, null when nobody can say */
  expected?: number | null
  /** seconds from now until an AI base takes the rival's place */
  aiIn?: number
  /** rivals up to this many trophies away */
  band?: number
  /** others in the queue */
  searching?: number
}

/** Why no search runs. */
export type Trouble =
  /** this device has no connection */
  | 'no-net'
  /** the connection to the server broke, or it never answered */
  | 'dropped' | 'silent'
  /** this build knows no server */
  | 'no-server'
  /** the server speaks another version */
  | 'version'
  /** `onBattle` failed */
  | 'failed'

/** How one search talks back. Once that search is over nothing it says counts any more. */
export interface SearchLink {
  /** The server answered. */
  news(news?: QueueNews): void
  /** False when the player has already left or chosen the AI base. */
  matched(room: string, rival: Opponent): boolean
  /** The server says: no rival, play the computer. */
  ai(): void
  lost(why?: Trouble): void
}

export interface QueueHost {
  /** Ask the server for a rival. Returns how to stop: called once, however the search ends. */
  search(link: SearchLink): () => void
  /** The page is covered: put up the siege. The curtain opens once this has settled. */
  onBattle(match: SiegeMatch): unknown
  /** Left without a siege. */
  onCancel(): void
}

export interface QueueVisit {
  me: Side
  /** the AI base (or, defending, the AI army) that stands ready */
  ai: Side
  role?: QueueRole
  /** the War Gate's `waitSeconds`: shown until the server knows better */
  expected?: number | null
  /** the War Gate's `aiAfterSeconds`; without it only the server or the player ends the wait */
  aiAfter?: number
}

export type QueuePhase = 'closed' | 'searching' | 'stopped' | 'found' | 'closing' | 'loading' | 'opening'
export type LinkState = 'connecting' | 'online' | 'offline'

const amount = (n: number | null | undefined): number | null => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : null)

export class QueueFlow {
  phase: QueuePhase = 'closed'
  visit: QueueVisit | null = null
  match: SiegeMatch | null = null
  trouble: Trouble | null = null
  expected: number | null = null
  band: number | null = null
  searching: number | null = null
  private heard = false
  private aiAt: number | null = null
  private startedAt = 0
  /** when this phase began */
  private since = 0
  /** goes up with every search and every siege put up: what an older one says is not listened to */
  private turn = 0
  private stop: (() => void) | null = null
  private readonly host: QueueHost
  private readonly now: () => number
  private readonly changed: () => void

  constructor(host: QueueHost, now: () => number, changed: () => void = () => {}) {
    this.host = host
    this.now = now
    this.changed = changed
  }

  open(visit: QueueVisit, net = true): boolean {
    if (this.phase !== 'closed') return false
    this.visit = visit
    this.match = null
    this.search(net)
    return true
  }

  /** Whether another search could help. */
  get canRetry(): boolean {
    return this.phase === 'stopped' && this.trouble !== 'version' && this.trouble !== 'no-server'
  }

  retry(net = true): boolean {
    if (!this.canRetry) return false
    this.search(net)
    return true
  }

  /** The device's own connection came or went. */
  net(on: boolean): void {
    if (!on && this.phase === 'searching') this.halt('no-net')
    else if (on && this.phase === 'stopped' && this.trouble === 'no-net') this.search(true)
  }

  fightAi(): boolean {
    const v = this.visit
    if (!v || (this.phase !== 'searching' && this.phase !== 'stopped')) return false
    this.pair({ role: v.role ?? 'attack', opponent: { ...v.ai, ai: true }, room: null })
    return true
  }

  /** The player's way out; not once the siege has been settled on. */
  cancel(): boolean {
    if (this.phase !== 'searching' && this.phase !== 'stopped') return false
    this.close()
    return true
  }

  /** The host's way out, at any moment. `onCancel` follows unless the siege was already handed over. */
  close(): void {
    if (this.phase === 'closed') return
    const handed = this.phase === 'loading' || this.phase === 'opening'
    this.endSearch()
    this.to('closed')
    if (!handed) this.host.onCancel()
  }

  /** A few times a second. */
  step(): void {
    const t = this.now()
    const s = (t - this.since) / 1000
    switch (this.phase) {
      case 'searching':
        if (this.aiAt !== null && t >= this.aiAt + FLOW.grace * 1000) this.fightAi()
        else if (!this.heard && s >= FLOW.silent) this.halt('silent')
        break
      case 'found':
        if (s >= (this.match?.opponent.ai ? FLOW.ai : FLOW.found)) this.to('closing')
        break
      case 'closing':
        if (s >= FLOW.close) this.handOver()
        break
      case 'opening':
        if (s >= FLOW.open) this.to('closed')
        break
    }
  }

  get link(): LinkState {
    if (this.phase === 'stopped') return this.trouble === 'version' || this.trouble === 'failed' ? 'online' : 'offline'
    return this.heard ? 'online' : 'connecting'
  }

  /** Seconds searched: from the clock and not from ticks, so it is right after the page was in the background. */
  get elapsed(): number {
    return this.phase === 'searching' ? Math.max(0, (this.now() - this.startedAt) / 1000) : 0
  }

  /** The estimated wait in words. With no estimate, how long it can take at most. */
  get wait(): string {
    if (this.phase === 'stopped') return 'Unknown'
    const left = this.aiAt === null ? null : Math.max(0, (this.aiAt - this.now()) / 1000)
    const t = this.elapsed
    const late = this.expected !== null && t > this.expected * FLOW.overdue
    if (this.expected !== null && !late && (left === null || this.expected - t <= left)) return `About ${waitText(this.expected)}`
    if (left !== null) {
      const step = left > 55 ? 60 : 5
      return `Up to ${waitText(Math.ceil(left / step) * step)}`
    }
    return late ? 'Longer than usual' : this.heard ? 'No estimate yet' : 'Checking'
  }

  private search(net: boolean): void {
    const v = this.visit
    if (!v) return
    const turn = ++this.turn
    const t = this.now()
    this.heard = false
    this.trouble = null
    this.expected = amount(v.expected)
    this.band = this.searching = null
    this.startedAt = t
    const after = amount(v.aiAfter)
    this.aiAt = after === null ? null : t + after * 1000
    if (!net) return this.halt('no-net')
    this.to('searching')
    const mine = (): boolean => turn === this.turn && this.phase === 'searching'
    const stop = this.host.search({
      news: (n) => { if (mine()) this.take(n ?? {}) },
      matched: (room, rival) => {
        if (!mine()) return false
        this.pair({ role: v.role ?? 'attack', opponent: rival, room })
        return true
      },
      ai: () => { if (mine()) this.fightAi() },
      lost: (why) => { if (mine()) this.halt(why ?? 'dropped') },
    })
    // (it may have been answered before it returned)
    if (mine()) this.stop = stop
    else stop()
  }

  private take(n: QueueNews): void {
    this.heard = true
    if (n.expected !== undefined) this.expected = amount(n.expected)
    const aiIn = amount(n.aiIn)
    if (aiIn !== null) this.aiAt = this.now() + aiIn * 1000
    this.band = amount(n.band) ?? this.band
    this.searching = amount(n.searching) ?? this.searching
    this.changed()
  }

  private pair(match: SiegeMatch): void {
    this.match = match
    this.trouble = null
    this.endSearch()
    this.to('found')
  }

  private halt(why: Trouble): void {
    this.trouble = why
    this.endSearch()
    this.to('stopped')
  }

  private handOver(): void {
    const match = this.match
    if (!match) return
    const turn = ++this.turn
    this.to('loading')
    const mine = (): boolean => turn === this.turn && this.phase === 'loading'
    new Promise((done) => done(this.host.onBattle(match))).then(
      () => { if (mine()) this.to('opening') },
      (e: unknown) => {
        console.error('The siege could not start', e)
        if (mine()) this.halt('failed')
      },
    )
  }

  private endSearch(): void {
    // (before `stop`: a socket may say that it closed while it is being closed)
    this.turn++
    const stop = this.stop
    this.stop = null
    stop?.()
  }

  private to(phase: QueuePhase): void {
    this.phase = phase
    this.since = this.now()
    this.changed()
  }
}

/** "0:07", "12:30". */
export function clockText(seconds: number): string {
  const s = Math.floor(Math.max(0, seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const LINK_TEXT: Readonly<Record<LinkState, string>> = { connecting: 'Connecting', online: 'Online', offline: 'Offline' }

export const aiButtonText = (role: QueueRole): string => (role === 'attack' ? 'Fight an AI base now' : 'Fight an AI army now')

const TROUBLE: Readonly<Record<Trouble, readonly [string, string]>> = {
  'no-net': ['No connection', 'The search goes on by itself once you are back online.'],
  dropped: ['Connection lost', 'The siege server cannot be reached.'],
  silent: ['No answer', 'The siege server does not answer.'],
  'no-server': ['No online sieges yet', 'There is no siege server to search on.'],
  version: ['Update needed', 'Reload the game to search for rivals again.'],
  failed: ['The siege could not start', 'Search again, or fight the computer.'],
}

/** The heading and the line under it while there is no opponent yet. */
export function queueText(f: Pick<QueueFlow, 'trouble' | 'band' | 'searching'>): readonly [string, string] {
  if (f.trouble) return TROUBLE[f.trouble]
  const others = f.searching === null ? '' : f.searching === 0 ? 'Nobody else is searching right now.' : f.searching === 1 ? 'One other is searching.' : `${f.searching} others are searching.`
  const near = f.band === null ? '' : `Looking up to ${f.band} trophies from yours.`
  return ['Searching for a rival', [near, others].filter(Boolean).join(' ') || 'Looking for a rival near your trophies.']
}
