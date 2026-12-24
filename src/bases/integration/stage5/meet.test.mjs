// Players through the real server (server/node.ts) with the page's own code: an open base, a visit, walking about in it,
// voice's door, friend news, an arena message, a trade, and what a block does.
import assert from 'node:assert/strict'
import { startDuelServer } from '../../../../server/node.ts'
import { PresenceClient } from '../../social/presence/index.ts'
import { VOICE_PROTOCOL } from '../../social/voice/index.ts'
import { createVisitSession, takeBaseSnapshot } from '../../social/visits/index.ts'
import { SocialClient } from './client.ts'
import { makeSecret } from './identity.ts'

const server = await startDuelServer({ port: 0, host: '127.0.0.1' })
const url = `ws://127.0.0.1:${server.port}`
const until = async (what, f, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 15))) {
    const v = f()
    if (v) return v
  }
  assert.fail(`never: ${what}`)
}

const all = []
function player(name, faction) {
  const p = { name, blocked: [], open: false, siege: false, news: [], asks: [], no: [], out: [], owed: [], link: null, hold: false }
  const secret = makeSecret()
  p.client = new SocialClient({
    server: url, secret, who: () => ({ name, faction, level: 7 }), blocked: () => p.blocked,
    mine: () => (p.open ? takeBaseSnapshot({ version: 1, faction, hero: { level: 7, outfit: 'x' }, base: { level: 4 } }, { id: p.client.id, owner: name, seed: 1, underSiege: p.siege }) : null),
    onFriend: (from, news) => p.news.push([from.name, news]), onAsk: (v) => p.asks.push(v.id), onNoTrade: (from, why) => p.no.push(why), onOut: (why) => p.out.push(why),
    onTrade: (l) => (p.link = l), onOwed: (t) => (p.owed.push(...t), p.hold ? [] : t.map((x) => x.id)),
  })
  p.secret = secret
  p.id = p.client.id
  all.push(p)
  p.client.connect()
  return p
}

try {
  const [aki, bo, cy] = [player('Aki', 'flame'), player('Boro', 'tide'), player('Cyra', 'gale')]
  await until('all are on', () => all.every((p) => p.client.state === 'on'))

  // ---- a base is open, and is found, loaded and visited ----
  aki.open = true
  aki.client.publish()
  const listed = async (p) => {
    p.client.bases = null
    p.client.list()
    return (await until('a list', () => p.client.bases)).map((b) => b.base.owner)
  }
  assert.deepEqual(await listed(bo), ['Aki'])
  assert.deepEqual(await listed(aki), [], 'nobody is shown their own base')
  const trip = createVisitSession({ source: bo.client.source })
  assert.equal(await trip.visit(aki.id), true)
  assert.deepEqual([trip.state.base.owner, trip.state.base.faction, trip.state.base.level], ['Aki', 'flame', 4])
  assert.equal(await createVisitSession({ source: bo.client.source }).visit(cy.id), false, 'a shut base is not to be had')

  bo.client.enter(aki.id)
  aki.client.enter(aki.id)
  await until('they are in the same base', () => aki.client.here.length === 1 && bo.client.here.length === 1)
  assert.deepEqual([bo.client.here[0].name, bo.client.here[0].host, aki.client.here[0].host], ['Aki', true, false])

  // ---- each sees the other walk, and knows whose figure it is ----
  const walk = (p, f, key) => {
    const pid = {}
    const c = new PresenceClient({
      server: url, base: aki.id, name: p.name, faction: f, key,
      socket: (u) => {
        const ws = new WebSocket(u)
        ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') p.client.known((pid.me = m.id)) })
        return ws
      },
    })
    c.enter({ x: 0, z: 0, yaw: 0, speed: 0 })
    return c
  }
  const [wa, wb] = [walk(aki, 'flame', aki.secret), walk(bo, 'tide', bo.secret)]
  await until('two figures', () => wa.visitors.length === 1 && wb.visitors.length === 1)
  assert.equal(wb.visitors[0].host, true, 'the owner is known by their key')
  assert.equal(wa.visitors[0].host, false, 'and a visitor\'s own key opens nothing')
  await until('the hub knows whose they are', () => bo.client.here[0].pid === wb.visitors[0].id && aki.client.here[0].pid === wa.visitors[0].id)
  wa.leave()
  wb.leave()

  // ---- voice lets nobody speak as somebody else ----
  const voice = (who, pass) => new Promise((done) => {
    const ws = new WebSocket(`${url}/parties/voice/${aki.id.toUpperCase()}`)
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', v: VOICE_PROTOCOL, who, name: 'x', key: 'k'.repeat(16), pass, blocked: [] }))
    ws.onmessage = (e) => (ws.close(), done(JSON.parse(e.data).t))
  })
  assert.equal(await voice(bo.id, bo.secret), 'welcome')
  assert.equal(await voice(aki.id, bo.secret), 'refused')

  // ---- friend news, also for somebody who comes later; arena messages say truly who sent them ----
  bo.client.friend(aki.id, 'request')
  await until('a request', () => aki.news.length)
  assert.deepEqual(aki.news, [['Boro', 'request']])
  const heard = []
  aki.client.arenaListen((from, m) => heard.push([from, m.t]))
  bo.client.arenaSend(null, { t: 'hi', from: aki.id })
  bo.client.arenaSend(aki.id, { t: 'x', big: 'y'.repeat(9000) })
  await until('two messages', () => heard.length === 2)
  assert.deepEqual(heard, [[bo.id, 'hi'], [bo.id, 'x']])

  // ---- a trade: asked for, agreed to, both ready, both confirm; the receipts come to both, and again until they are kept ----
  const { CATALOG } = await import('../../../shop/catalog.ts')
  const looks = CATALOG.map((i) => i.id)
  bo.hold = true
  bo.client.ask(aki.id, [looks[0], looks[1]])
  await until('Aki is asked', () => aki.asks.length)
  aki.client.agree(bo.id, [looks[2]])
  await until('both are at the table', () => aki.link && bo.link)
  bo.link.send({ do: 'put', look: looks[0] })
  aki.link.send({ do: 'put', look: looks[2] })
  const both = (f) => f(aki.link.view()) && f(bo.link.view())
  await until('both offers are there', () => both((v) => v.me.offer.looks.length && v.them.offer.looks.length))
  for (const p of [aki, bo]) p.link.send({ do: 'ready', rev: p.link.view().rev })
  await until('the review', () => both((v) => v.phase === 'review'))
  aki.link.send({ do: 'confirm', rev: aki.link.view().rev, risk: true })
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(aki.link.view().me.confirmed, false, 'a confirm before its time does not count')
  await new Promise((r) => setTimeout(r, 5000))
  aki.link.send({ do: 'confirm', rev: aki.link.view().rev, risk: true })
  await until('one has confirmed', () => bo.link.view().them.confirmed)
  assert.equal(aki.owed.length + bo.owed.length, 0, 'one confirm changes nothing')
  bo.link.send({ do: 'confirm', rev: bo.link.view().rev, risk: true })
  await until('it is done', () => aki.owed.length && bo.owed.length)
  assert.deepEqual([aki.owed[0].gave, aki.owed[0].got, bo.owed[0].gave, bo.owed[0].got], [[looks[2]], [looks[0]], [looks[0]], [looks[2]]])
  bo.no.length = 0
  bo.client.ask(aki.id, [])
  await until('no new trade before the last one is put down', () => bo.no.includes('busy'))
  bo.client.close()
  await until('Bo is out', () => !aki.client.here.length)
  bo.hold = false
  bo.client.connect()
  await until('the receipt comes again', () => bo.owed.length === 2)
  assert.equal(bo.owed[1].id, bo.owed[0].id)

  // ---- a trade that is walked out of is off ----
  bo.client.enter(aki.id)
  await until('Bo is back', () => aki.client.here.length)
  aki.link = bo.link = null
  aki.client.ask(bo.id, [looks[0]])
  await until('Bo is asked', () => bo.asks.length)
  bo.client.agree(aki.id, [])
  await until('a table', () => aki.link && bo.link)
  bo.client.leave()
  await until('it is off', () => aki.link.view().end === 'left')
  assert.equal(aki.owed.length, 1)

  // ---- a block: out of the base, no way back in, not in the list, no friend news ----
  bo.client.enter(aki.id)
  await until('Bo is back again', () => aki.client.here.length)
  aki.blocked.push(bo.id)
  aki.client.block([bo.id], true)
  await until('Bo is shown out', () => bo.out.length)
  assert.deepEqual(bo.out, ['closed'])
  bo.client.enter(aki.id)
  await until('and stays out', () => bo.out.length === 2)
  assert.deepEqual(await listed(bo), [])
  aki.news.length = 0
  bo.client.friend(aki.id, 'request')
  cy.client.friend(aki.id, 'request')
  await until('only Cy is heard', () => aki.news.length)
  assert.deepEqual(aki.news, [['Cyra', 'request']])

  // ---- a siege sends visitors out; a second window takes over ----
  cy.client.enter(aki.id)
  await until('Cy is in', () => aki.client.here.length)
  aki.siege = true
  aki.client.publish()
  await until('the siege shows Cy out', () => cy.out.length)
  assert.deepEqual(cy.out, ['siege'])
  const twin = new SocialClient({ server: url, secret: cy.secret, who: () => ({ name: 'Cyra', faction: 'gale', level: 1 }), blocked: () => [], mine: () => null })
  twin.connect()
  await until('the first window lets go', () => cy.client.trouble === 'replaced')
  twin.close()
} finally {
  for (const p of all) p.client.close()
  await server.close()
}
console.log('stage5 meet: ok')
