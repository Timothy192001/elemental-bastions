// One duel of a live match, from its room to its result: watches the game's own `DuelClient` (src/net/client.ts) while
// a player fights with it. No page needed: the tests follow real clients in real rooms.
import type { DuelClient } from '../../../net/client.ts'
import type { DuelView } from '../../../net/interpolate.ts'
import type { NetEvent, NetRounds, Seat, SnapMsg } from '../../../net/protocol.ts'
import type { LivePlayer } from './live.ts'
import type { LaneResult } from './messages.ts'

export interface DuelJob {
  me: LivePlayer
  foe: LivePlayer
  /** team 0 opens the room and sits in seat 0; team 1 joins it under `code` */
  side: Seat
  code: string
  rounds: NetRounds
  onOpen(code: string): void
  onFight(): void
  onView(v: DuelView): void
  /** Once, always. Null: the connection went for good, nobody told us how it ended. `quit`: this player gave it up. */
  onEnd(r: LaneResult | null, quit: boolean): void
}

/** Puts the duel in front of the player. `close` gives it up: in the middle of a fight that is a defeat. */
export type StartDuel = (job: DuelJob) => { close(): void }

/** Follows a client into its duel. `after` runs when it is over, once the client's own screen has had its say. */
export function followDuel(client: DuelClient, job: DuelJob, after: () => void = () => {}): { close(): void } {
  let ended = false
  let opened = false
  let fighting = false
  const end = (r: LaneResult | null, quit = false): void => {
    if (ended) return
    ended = true
    queueMicrotask(() => {
      after()
      job.onEnd(r, quit)
    })
  }
  const look = (): void => {
    if (ended) return
    switch (client.state) {
      case 'waiting':
        if (job.side === 0 && !opened) {
          opened = true
          job.onOpen(client.code)
        }
        break
      case 'playing':
        if (client.seat !== job.side) end(null)
        else if (!fighting) {
          fighting = true
          job.onFight()
        }
        break
      case 'over': {
        const o = client.over
        end(o && client.seat === job.side ? { w: o.w, wins: [o.wins[0], o.wins[1]] } : null)
        break
      }
      case 'failed': end(null); break
      // (its player walked out)
      case 'idle': end({ w: (1 - job.side) as Seat, wins: [0, 0] }, true)
    }
  }
  const before = client.onchange
  client.onchange = () => {
    before?.()
    look()
  }
  const view = client.view.bind(client)
  client.view = () => {
    const v = view()
    if (v && !ended) job.onView(v)
    return v
  }
  if (job.side === 0) client.createRoom(job.rounds)
  else client.joinRoom(job.code)
  return { close: () => void (ended || client.leave()) }
}

/** Thins a fighter's own picture out for those who watch: ten a second, no event lost. */
export class SnapRelay {
  /** a whole health bar, as far as seen */
  full = 1
  private ev: NetEvent[] = []
  private sent = -Infinity
  private ms = -Infinity

  /** What to send now, or null. `watched`: somebody is there to see it. */
  take(v: DuelView, now: number, watched: boolean): SnapMsg | null {
    this.full = Math.max(this.full, v.f[0].hp, v.f[1].hp)
    if (!watched) {
      this.ev.length = 0
      return null
    }
    for (const e of v.ev) if (e.k !== 'deny' && e.k !== 'cast' && e.k !== 'wall') this.ev.push(e)
    if (now - this.sent < 95 || v.snap.ms <= this.ms) return null
    this.sent = now
    this.ms = v.snap.ms
    return { ...v.snap, ev: this.ev.splice(0), cd: {}, ack: 0, ping: [0, 0] }
  }
}
