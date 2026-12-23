// `npm run server`. PORT (47322), HOST (0.0.0.0) and ORIGINS (comma-separated page origins that may connect) from the
// environment.

import { startDuelServer } from './node.ts'

const origins = (process.env.ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
const server = await startDuelServer({ port: Number(process.env.PORT) || 47322, host: process.env.HOST || '0.0.0.0', origins })
console.log(`Duel server on port ${server.port}${origins.length ? `, for pages from ${origins.join(', ')}` : ''}`)

const stop = (): void => void server.close().then(() => process.exit(0))
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
