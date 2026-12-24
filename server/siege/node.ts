// Online sieges on plain node. `SiegeHost` takes the siege's addresses on a server that is already there (the duel
// server's); `startSiegeServer` is one of its own. The addresses are PartyKit's:
// /parties/siegelobby/<any> is the queue, /parties/siege/<CODE> a room.

import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import { NET, secureBelow } from '../../src/net/protocol.ts'
import { wallClock, type Clock, type Peer } from '../link.ts'
import { SiegeQueue } from './siege-queue.ts'
import { SiegeRoom, type SiegeRoomOptions } from './siege-room.ts'

export interface SiegeHostOptions extends Pick<SiegeRoomOptions, 'makeSim' | 'onResult' | 'onError' | 'pace'> {
  /** pages from these origins only; empty = anybody's */
  origins?: readonly string[]
  maxRooms?: number
  maxConnections?: number
  clock?: Clock
  aiAfter?: number
}

const PATH = /^\/parties\/(siege|siegelobby)\/([A-Za-z0-9]{1,32})\/?$/

export class SiegeHost {
  readonly rooms = new Map<string, SiegeRoom>()
  readonly queue: SiegeQueue
  private readonly o: SiegeHostOptions
  private readonly clock: Clock
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: NET.maxMessage, perMessageDeflate: false })

  constructor(o: SiegeHostOptions = {}) {
    this.o = o
    this.clock = o.clock ?? wallClock
    this.queue = new SiegeQueue({ clock: this.clock, rand: secureBelow, aiAfter: o.aiAfter })
  }

  /** An http server's 'upgrade'. False: not a siege address, and nothing was done with it. */
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean {
    const at = PATH.exec((req.url ?? '').split('?')[0])
    if (!at) return false
    socket.on('error', () => socket.destroy())
    const refuse = (status: string): true => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
      return true
    }
    if (this.o.origins?.length && !this.o.origins.includes(req.headers.origin ?? '')) return refuse('403 Forbidden')
    const code = at[2].toUpperCase()
    const queue = at[1] === 'siegelobby'
    const full = !queue && !this.rooms.has(code) && this.rooms.size >= (this.o.maxRooms ?? 300)
    if (full || this.wss.clients.size >= (this.o.maxConnections ?? 1000)) return refuse('503 Service Unavailable')
    this.wss.handleUpgrade(req, socket, head, (ws) => this.join(ws, queue ? this.queue : this.room(code)))
    return true
  }

  close(): void {
    for (const r of [...this.rooms.values()]) r.finish()
    this.queue.close()
    for (const ws of this.wss.clients) ws.terminate()
  }

  private room(code: string): SiegeRoom {
    const there = this.rooms.get(code)
    if (there) return there
    const { makeSim, onResult, onError, pace } = this.o
    const made: SiegeRoom = new SiegeRoom(code, {
      clock: this.clock, rand: secureBelow, makeSim, onResult, onError, pace,
      onDone: () => void (this.rooms.get(code) === made && this.rooms.delete(code)),
    })
    this.rooms.set(code, made)
    return made
  }

  private join(ws: WebSocket, to: Pick<SiegeRoom, 'open' | 'message' | 'closed'>): void {
    const peer: Peer = {
      send: (text) => {
        if (ws.readyState === ws.OPEN) ws.send(text)
      },
      close: (code, reason) => ws.close(code, reason),
    }
    to.open(peer)
    ws.on('message', (data, binary) => to.message(peer, binary ? null : data.toString()))
    ws.on('close', () => to.closed(peer))
    ws.on('error', () => ws.terminate())
  }
}

export async function startSiegeServer(o: SiegeHostOptions & { port?: number; host?: string } = {}): Promise<{ port: number; host: SiegeHost; close(): Promise<void> }> {
  const host = new SiegeHost(o)
  const http = createServer((_req, res) => void res.writeHead(404).end())
  http.on('upgrade', (req, socket, head) => {
    if (!host.upgrade(req, socket, head)) socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
  await new Promise<void>((done, fail) => {
    http.once('error', fail)
    http.listen(o.port ?? 47323, o.host ?? '0.0.0.0', done)
  })
  return {
    port: (http.address() as AddressInfo).port,
    host,
    async close() {
      host.close()
      await new Promise<void>((done) => http.close(() => done()))
    },
  }
}
