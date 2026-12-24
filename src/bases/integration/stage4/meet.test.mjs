// Two players through the real server (server/node.ts) with the page's own code: queue, room, loadouts, and nobody there.
import assert from 'node:assert/strict'
import { startDuelServer } from '../../../../server/node.ts'
import { SIEGE_PROTOCOL } from '../../online/index.ts'
import { QueueFlow, hearQueue } from '../../matchmaking/queue-ui/index.ts'
import { readLoadout } from './loadout.ts'
import { meetRival } from './wire.ts'

const server = await startDuelServer({ port: 0, host: '127.0.0.1', botAfter: 1 })
const url = `ws://127.0.0.1:${server.port}`
const dial = (u) => new WebSocket(u)
const player = (name, role, faction) => ({ name, role, faction, trophies: 100 })

/** Search until the queue answers. */
const find = (me) => new Promise((done) => {
  const ws = dial(`${url}/parties/siegelobby/all`)
  const end = (v) => (ws.close(), done(v))
  const link = { news() {}, matched: (room, rival) => (end({ room, rival }), true), ai: () => end('ai'), lost: (why) => end(why ?? 'lost') }
  ws.onopen = () => ws.send(JSON.stringify({ t: 'queue', v: SIEGE_PROTOCOL, ...me }))
  ws.onmessage = (e) => hearQueue(link, JSON.parse(e.data))
})

try {
  const [a, d] = [player('Aki', 'attack', 'flame'), player('Bo', 'defend', 'tide')]
  const [x, y] = await Promise.all([find(a), find(d)])
  assert.equal(x.room, y.room)
  assert.deepEqual([x.rival.name, y.rival.name], ['Bo', 'Aki'])

  const [la, ld] = [readLoadout({ walls: 2, squads: [[16, 113]] }), readLoadout({ walls: 7, turrets: 5, stance: 'sally', squads: [[236]] })]
  const room = `${url}/parties/siege/${x.room}`
  const [seenByA, seenByD] = await Promise.all([meetRival(room, { ...a, loadout: la }, dial), meetRival(room, { ...d, loadout: ld }, dial)])
  assert.deepEqual(seenByA, ld)
  assert.deepEqual(seenByD, la)

  // a quiet queue ends with the computer; a rival who never comes, and no server at all, with nobody
  assert.equal(await find(a), 'ai')
  const [alone, nowhere] = await Promise.all([
    meetRival(`${url}/parties/siege/NOBODY`, { ...a, loadout: la }, dial),
    meetRival('ws://127.0.0.1:1/parties/siege/X', { ...a, loadout: la }, dial, 2000),
  ])
  assert.deepEqual([alone, nowhere], [null, null])

  // the screen's own search ends the same way when there is no server
  const flow = new QueueFlow({ search: (link) => (link.lost('no-server'), () => {}), onBattle() {}, onCancel() {} }, () => 0)
  flow.open({ me: a, ai: { name: 'Cinder Hold', faction: 'gale', trophies: 90 } })
  assert.deepEqual([flow.phase, flow.trouble], ['stopped', 'no-server'])
} finally {
  await server.close()
}
console.log('stage4 meet: ok')
