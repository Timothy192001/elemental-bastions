// Online 1v1 on plain node: one process, one port, the rooms in memory. The addresses are PartyKit's, so the same page
// talks to either: /parties/lobby/<any> is the quick-match queue, /parties/main/<CODE> (or /party/<CODE>) a duel room.

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocketServer, type WebSocket } from 'ws'
import { NET, secureBelow } from '../src/net/protocol.ts'
import { DuelRoom } from './duel-room.ts'
import { Matchmaker } from './matchmaker.ts'
import { wallClock, type Clock, type Peer } from './link.ts'
import { SiegeHost } from './siege/node.ts'
import { swapSim } from '../src/bases/integration/stage4/swap-sim.ts'
import { SOCIAL_MAX_MESSAGE, SocialRooms } from '../src/bases/integration/stage5/server.ts'

export interface DuelServerOptions {
  port?: number
  host?: string
  /** pages from these origins only (`https://name.github.io`); empty = anybody's */
  origins?: readonly string[]
  /** rooms at the same time; more are turned away */
  maxRooms?: number
  maxConnections?: number
  clock?: Clock
  /** tests: how fast the rooms' time runs, and how long the queue waits for a person (s) */
  pace?: number
  botAfter?: number
}

export interface DuelServer {
  port: number
  rooms: ReadonlyMap<string, DuelRoom>
  lobby: Matchmaker
  close(): Promise<void>
}

const PATH = /^\/(?:parties\/(main|lobby)|party)\/([A-Za-z0-9]{1,32})\/?$/

export async function startDuelServer(o: DuelServerOptions = {}): Promise<DuelServer> {
  const clock = o.clock ?? wallClock
  const rooms = new Map<string, DuelRoom>()
  const lobby = new Matchmaker({ clock, rand: secureBelow, botAfter: o.botAfter })
  // base sieges on the same port: /parties/siegelobby and /parties/siege
  const siege = new SiegeHost({ clock, origins: o.origins, aiAfter: o.botAfter, pace: o.pace, makeSim: swapSim, onError: (e) => console.error(e) })
  // visits to each other's bases: /parties/social, /parties/base and /parties/voice
  const social = new SocialRooms({ clock, rand: secureBelow })
  const visitors = new WebSocketServer({ noServer: true, maxPayload: SOCIAL_MAX_MESSAGE, perMessageDeflate: false })
  const maxRooms = o.maxRooms ?? 300
  const maxConnections = o.maxConnections ?? 1000

  const http: Server = createServer((req, res) => {
    const ok = req.url === '/' || req.url === '/health'
    res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(ok ? { ok: true, rooms: rooms.size, waiting: lobby.waiting } : { ok: false }))
  })
  const wss = new WebSocketServer({ noServer: true, maxPayload: NET.maxMessage, perMessageDeflate: false })

  http.on('upgrade', (req, socket, head) => {
    if (siege.upgrade(req, socket, head)) return
    const refuse = (status: string): void => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    }
    socket.on('error', () => socket.destroy())
    const at = PATH.exec((req.url ?? '').split('?')[0])
    const elsewhere = !!o.origins?.length && !o.origins.includes(req.headers.origin ?? '')
    const visit = at || elsewhere ? null : social.at(req.url)
    if (visit) {
      // (three connections a visitor)
      if (visit === 'full' || visitors.clients.size >= maxConnections * 3) return refuse('503 Service Unavailable')
      return visitors.handleUpgrade(req, socket, head, (ws) => join(ws, visit))
    }
    if (!at) return refuse('404 Not Found')
    if (elsewhere) return refuse('403 Forbidden')
    const code = at[2].toUpperCase()
    const queue = at[1] === 'lobby'
    if (wss.clients.size >= maxConnections || (!queue && !rooms.has(code) && rooms.size >= maxRooms)) return refuse('503 Service Unavailable')
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, queue ? lobby : roomFor(code)))
  })

  const roomFor = (code: string): DuelRoom => {
    let r = rooms.get(code)
    if (!r) {
      const made: DuelRoom = new DuelRoom(code, { clock, rand: secureBelow, pace: o.pace, onDone: () => void (rooms.get(code) === made && rooms.delete(code)) })
      rooms.set(code, (r = made))
    }
    return r
  }

  const join = (ws: WebSocket, to: Pick<DuelRoom, 'open' | 'message' | 'closed'>): void => {
    const peer: Peer = {
      send: (text) => {
        if (ws.readyState === ws.OPEN) ws.send(text)
      },
      close: (c, reason) => ws.close(c, reason),
    }
    to.open(peer)
    ws.on('message', (data, binary) => to.message(peer, binary ? null : data.toString()))
    ws.on('close', () => to.closed(peer))
    ws.on('error', () => ws.terminate())
  }

  await new Promise<void>((done, fail) => {
    http.once('error', fail)
    http.listen(o.port ?? 47322, o.host ?? '0.0.0.0', done)
  })
  return {
    port: (http.address() as AddressInfo).port,
    rooms,
    lobby,
    async close() {
      siege.close()
      social.close()
      for (const r of [...rooms.values()]) r.finish()
      for (const ws of [...wss.clients, ...visitors.clients]) ws.terminate()
      await new Promise<void>((done) => http.close(() => done()))
    },
  }
}
