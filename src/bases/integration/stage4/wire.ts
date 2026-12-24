// The page's siege client (EB 4.3) and the siege server (EB 4.2) were written with different messages. This socket speaks
// the client's to the page and the server's to the server, so neither had to change. No DOM.
import type { SiegeHello, SiegePlayer, SiegeRole, SiegeServerMsg as Heard } from '../../../../server/siege/protocol.ts'
import type { Socket } from '../../../net/client.ts'
import { SiegeClient, type SiegeClientMsg, type SiegeServerMsg } from '../../online/index.ts'
import { readLoadout, type Loadout } from './loadout.ts'
import type { SwapState } from './swap-sim.ts'

const ROLES: readonly SiegeRole[] = ['attack', 'defend']

export type Who = SiegePlayer & { role: SiegeRole; loadout: Loadout }

/** A page's message in the server's words; null for one it does not know. */
export function toServer(m: SiegeClientMsg, who: Who): SiegeHello | object | null {
  switch (m.t) {
    case 'hello': return { t: 'hello', v: m.v, token: m.token, ...who }
    case 'cmd': return { t: 'command', s: m.s, c: m.c }
    case 'input': return null
    default: return m
  }
}

/** A server's message in the client's words; null for what the client has no use for. */
export function toClient(m: Heard): SiegeServerMsg | null {
  switch (m.t) {
    case 'welcome': return { t: 'welcome', seat: ROLES.indexOf(m.role), token: m.token, cmd: m.ack, ack: 0 }
    case 'snap': return { t: 'snap', ms: Math.round(m.at * 1000), ack: 0, squads: [], shots: [], state: m.state, ev: m.ev.map((e) => ({ ...e, ms: Math.round(m.at * 1000) })) }
    case 'ack': return { t: 'cmd', s: m.s, ok: m.why === null, why: m.why ?? undefined }
    case 'roster': return { t: 'seats', seats: ROLES.map((r) => ({ on: !!m.seats.find((s) => s.role === r)?.on, ai: false, left: 0 })) }
    case 'over': return { t: 'over', result: m }
    // (the rival never came)
    case 'ai': return { t: 'refused', why: 'ai' }
    case 'refused': return { t: 'refused', why: m.why }
    case 'pong': return m
    default: return null
  }
}

export function siegeSocket(ws: Socket, who: Who): Socket {
  const s: Socket = {
    get readyState() { return ws.readyState },
    onopen: null, onmessage: null, onclose: null, onerror: null,
    send(text) {
      const m = toServer(JSON.parse(text) as SiegeClientMsg, who)
      if (m) ws.send(JSON.stringify(m))
    },
    close: (code, reason) => ws.close(code, reason),
  }
  ws.onopen = () => s.onopen?.()
  ws.onclose = (e) => s.onclose?.(e)
  ws.onerror = () => s.onerror?.()
  ws.onmessage = (e) => {
    let m: SiegeServerMsg | null = null
    try {
      m = toClient(JSON.parse(String(e.data)) as Heard)
    } catch {
      return
    }
    if (m) s.onmessage?.({ data: JSON.stringify(m) })
  }
  return s
}

/** Longer than the server waits for a rival who does not come (its `arrive`, 8 s). */
export const MEET_FOR = 12_000

/** Into the room, and out again with the rival's loadout; null if they never came or the way is broken. */
export async function meetRival(url: string, who: Who, open: (url: string) => Socket, wait = MEET_FOR): Promise<Loadout | null> {
  const net = new SiegeClient<unknown, SwapState>({ socket: (u) => siegeSocket(open(u), who) })
  net.join(url)
  try {
    for (const end = Date.now() + wait; Date.now() < end;) {
      const rival = net.view()?.state?.rival
      if (rival) return readLoadout(rival)
      if (net.link === 'lost' || net.link === 'over') return null
      await new Promise((go) => setTimeout(go, 50))
    }
    return null
  } finally {
    net.leave()
  }
}
