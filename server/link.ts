// Online 1v1: the two things a room needs from whatever runs it (node, PartyKit, a test), and how much talking is allowed.

/** One connection to a page. */
export interface Peer {
  send(text: string): void
  close(code: number, reason: string): void
}

export interface Clock {
  /** milliseconds; only differences count */
  now(): number
  /** call `fn` again and again; returns how to stop it */
  every(ms: number, fn: () => void): () => void
}

export const wallClock: Clock = {
  now: () => Date.now(),
  every(ms, fn) {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  },
}

/** Messages a second a page may send (it needs about 32), and how many in one burst after a hiccup. */
const TALK = { rate: 60, burst: 180 }

export class Talk {
  private left = TALK.burst
  private at: number
  constructor(now: number) {
    this.at = now
  }
  /** One more message; false = too many. */
  take(now: number): boolean {
    this.left = Math.min(TALK.burst, this.left + ((now - this.at) / 1000) * TALK.rate)
    this.at = now
    if (this.left < 1) return false
    this.left--
    return true
  }
}

export function tell(peer: Peer, msg: object): void {
  try {
    peer.send(JSON.stringify(msg))
  } catch {
    /* a connection that is just closing: its own close event follows */
  }
}

export function shut(peer: Peer, code: number, reason: string): void {
  try {
    peer.close(code, reason)
  } catch {
    /* already gone */
  }
}
