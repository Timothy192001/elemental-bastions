// The duel server of `npm run server` on a free port, for run.cjs. It goes when the runner does.
import { startDuelServer } from '../../../server/node.ts'

const server = await startDuelServer({ port: 0, host: '127.0.0.1' })
console.log(`port ${server.port}`)
process.stdin.resume()
process.stdin.on('end', () => process.exit(0))
