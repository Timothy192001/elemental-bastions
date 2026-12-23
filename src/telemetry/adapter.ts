// Where events go when a player shares them. Give the tracker any object with `send`; `httpAdapter` is the plain one.

import type { PlayEvent } from './events.ts'

export interface Batch {
  v: 1
  events: PlayEvent[]
}

export interface TelemetryAdapter {
  /** True once the events are safely there; false or a throw keeps them for the next try. `closing`: the page is going away. */
  send(batch: Batch, closing: boolean): Promise<boolean>
}

/**
 * Posts batches as JSON to an https address (http only on this machine). No cookies and no referrer go with it. It is sent
 * as text/plain so that the browser needs no extra permission request first, which would be lost as the page closes.
 */
export function httpAdapter(url: string, get: typeof fetch = (...a) => fetch(...a)): TelemetryAdapter {
  const u = new URL(url)
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) throw new Error('The telemetry address must be https.')
  return {
    async send(batch, closing) {
      const res = await get(u.href, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(batch),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: closing,
        signal: AbortSignal.timeout(10_000),
      })
      return res.ok
    },
  }
}
