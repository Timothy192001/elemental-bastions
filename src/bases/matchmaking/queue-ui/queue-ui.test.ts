// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/matchmaking/queue-ui/queue-ui.test.ts
import assert from 'node:assert/strict'
import {
  FLOW, QueueFlow, aiButtonText, clockText, hearQueue, queueText, usualWait,
  type QueueVisit, type SearchLink, type SiegeMatch,
} from './index.ts'

const VISIT: QueueVisit = {
  me: { name: 'Tamsin', faction: 'flame', trophies: 1200 },
  ai: { name: 'Mossback Hold', faction: 'stone', trophies: 1180 },
}
const RIVAL = { name: 'Orrin', faction: 'tide', trophies: 1240, ai: false } as const

/** A flow with a clock moved by hand and a host that writes down what it is told. */
function rig(battle: (m: SiegeMatch) => unknown = () => {}, onSearch: (l: SearchLink) => void = () => {}) {
  const r = {
    t: 5000, log: [] as string[], links: [] as SearchLink[], match: null as SiegeMatch | null,
    /** seconds, in the steps the screen takes */
    pass(s: number) { for (let i = 0; i < Math.round(s * 10); i++) { r.t += 100; r.flow.step() } },
    get link() { return r.links[r.links.length - 1] },
    flow: null as unknown as QueueFlow,
  }
  r.flow = new QueueFlow({
    search(l) {
      r.links.push(l)
      r.log.push('search')
      onSearch(l)
      return () => {
        r.log.push('stop')
        l.lost() // as a socket that says it closed while it is being closed
      }
    },
    onBattle(m) { r.match = m; r.log.push('battle'); return battle(m) },
    onCancel() { r.log.push('cancel') },
  }, () => r.t)
  return r
}
const settle = () => new Promise<void>((done) => setTimeout(done, 0))

// ---- the estimate is shown from the first moment, and stays true ------------------------------------------------
{
  const r = rig()
  assert.ok(r.flow.open({ ...VISIT, expected: 20, aiAfter: 45 }))
  assert.ok(!r.flow.open(VISIT), 'open only once')
  assert.equal(r.flow.link, 'connecting')
  assert.equal(r.flow.wait, 'About 20 s')
  r.link.news({ band: 100, searching: 3 })
  assert.equal(r.flow.link, 'online')
  assert.equal(queueText(r.flow)[1], 'Looking up to 100 trophies from yours. 3 others are searching.')
  r.pass(31)
  assert.equal(clockText(r.flow.elapsed), '0:31')
  assert.equal(r.flow.wait, 'Up to 15 s', 'overdue: how long it can still take')
  r.pass(10)
  assert.equal(r.flow.wait, 'Up to 5 s')
  // nobody came, and the server said nothing: the AI base all the same
  r.pass(4 + FLOW.grace)
  assert.equal(r.flow.phase, 'found')
  assert.equal(r.flow.match?.opponent.ai, true)
}
{
  const r = rig()
  r.flow.open(VISIT)
  assert.equal(r.flow.wait, 'Checking')
  r.link.news()
  assert.equal(r.flow.wait, 'No estimate yet')
  r.link.news({ expected: 90 })
  assert.equal(r.flow.wait, 'About 2 min')
  r.link.news({ aiIn: 30 })
  assert.equal(r.flow.wait, 'Up to 30 s', 'the AI base comes sooner than a rival')
  r.link.news({ aiIn: 70 })
  assert.equal(r.flow.wait, 'Up to 2 min', 'rounded up, never short of the truth')
  r.link.news({ expected: 10, aiIn: Number.NaN })
  assert.equal(r.flow.wait, 'About 10 s')
}
{
  const r = rig()
  r.flow.open({ ...VISIT, expected: 10 })
  r.link.news()
  r.pass(16)
  assert.equal(r.flow.wait, 'Longer than usual')
  assert.equal(r.flow.phase, 'searching', 'without a time for the AI base the player decides')
}

// ---- the AI base: at any moment, searching or not, and the whole way to the siege ---------------------------------
{
  const r = rig()
  r.flow.open(VISIT)
  assert.ok(r.flow.fightAi())
  assert.ok(!r.flow.fightAi() && !r.flow.cancel(), 'settled once')
  assert.equal(r.link.matched('ROOM', RIVAL), false, 'a rival who comes now is told no')
  assert.deepEqual(r.log, ['search', 'stop'])
  r.pass(FLOW.ai)
  assert.equal(r.flow.phase, 'closing')
  assert.ok(!r.log.includes('battle'), 'the siege goes up behind a closed curtain')
  r.pass(FLOW.close + 0.1)
  assert.deepEqual(r.match, { role: 'attack', opponent: { ...VISIT.ai, ai: true }, room: null })
  await settle()
  assert.equal(r.flow.phase, 'opening')
  r.pass(FLOW.open + 0.1)
  assert.equal(r.flow.phase, 'closed')
  assert.deepEqual(r.log, ['search', 'stop', 'battle'])
  assert.ok(r.flow.open(VISIT), 'and it opens again')
}
for (const net of [false, true]) {
  const r = rig()
  r.flow.open(VISIT, net)
  if (net) r.link.lost()
  assert.equal(r.flow.link, 'offline')
  assert.ok(r.flow.fightAi(), 'also offline')
}
{
  const r = rig()
  r.flow.open({ ...VISIT, role: 'defend' })
  r.link.ai()
  assert.equal(r.flow.match?.role, 'defend')
}

// ---- a rival: the curtain waits for the siege -------------------------------------------------------------------
{
  let up = (): void => {}
  const r = rig(() => new Promise<void>((done) => { up = done }))
  r.flow.open(VISIT)
  assert.equal(r.link.matched('ROOM', RIVAL), true)
  assert.equal(r.link.matched('OTHER', RIVAL), false)
  r.pass(FLOW.found + FLOW.close + 0.2)
  assert.deepEqual(r.match, { role: 'attack', opponent: RIVAL, room: 'ROOM' })
  r.pass(20)
  await settle()
  assert.equal(r.flow.phase, 'loading')
  up()
  await settle()
  assert.equal(r.flow.phase, 'opening')
}
// a siege that cannot start: back to a page with ways on
{
  const say = console.error
  console.error = () => {}
  for (const fail of [() => { throw new Error('x') }, () => Promise.reject(new Error('x'))]) {
    const r = rig(fail)
    r.flow.open(VISIT)
    r.flow.fightAi()
    r.pass(FLOW.ai + FLOW.close + 0.2)
    await settle()
    assert.equal(r.flow.trouble, 'failed')
    assert.ok(r.flow.canRetry && r.flow.cancel())
    assert.deepEqual(r.log, ['search', 'stop', 'battle', 'cancel'])
  }
  console.error = say
}
// taken down by the host while the siege loads: what finishes later opens nothing
{
  let up = (): void => {}
  const r = rig(() => new Promise<void>((done) => { up = done }))
  r.flow.open(VISIT)
  r.flow.fightAi()
  r.pass(FLOW.ai + FLOW.close + 0.2)
  r.flow.close()
  up()
  await settle()
  assert.equal(r.flow.phase, 'closed')
  assert.ok(!r.log.includes('cancel'))
}

// ---- cancel, connection -----------------------------------------------------------------------------------------
{
  const r = rig()
  r.flow.open(VISIT)
  const old = r.link
  assert.ok(r.flow.cancel() && !r.flow.cancel())
  assert.deepEqual(r.log, ['search', 'stop', 'cancel'])
  r.flow.open(VISIT)
  old.news({ band: 700 })
  old.lost()
  assert.equal(old.matched('ROOM', RIVAL), false)
  assert.deepEqual([r.flow.phase, r.flow.band, r.flow.link], ['searching', null, 'connecting'], 'an old search is not listened to')
}
{
  const r = rig()
  r.flow.open(VISIT, false)
  assert.deepEqual([r.flow.trouble, r.log.length, r.flow.wait], ['no-net', 0, 'Unknown'])
  r.flow.net(true)
  assert.equal(r.flow.phase, 'searching', 'goes on by itself')
  r.pass(4)
  r.flow.net(false)
  assert.equal(r.flow.link, 'offline')
  assert.deepEqual(r.log, ['search', 'stop'])
  r.flow.net(true)
  assert.equal(r.flow.elapsed, 0)
  r.link.lost()
  r.flow.net(true)
  assert.equal(r.flow.phase, 'stopped', 'a lost server is asked again only when the player says so')
  assert.ok(r.flow.retry() && r.flow.phase === 'searching')
}
{
  const r = rig()
  r.flow.open(VISIT)
  r.pass(FLOW.silent + 0.1)
  assert.equal(r.flow.trouble, 'silent')
}
for (const why of ['no-server', 'version'] as const) {
  // (answered before `search` has returned)
  const r = rig(undefined, (l) => l.lost(why))
  r.flow.open(VISIT)
  assert.equal(r.flow.trouble, why)
  assert.ok(!r.flow.canRetry && !r.flow.retry())
  assert.deepEqual(r.log, ['search', 'stop'])
}

// ---- the server's messages, of both kinds ------------------------------------------------------------------------
{
  const r = rig()
  r.flow.open(VISIT)
  assert.ok(hearQueue(r.link, { t: 'queued', role: 'attack', band: 200, waited: 5, aiIn: 25 }))
  assert.deepEqual([r.flow.band, r.flow.wait], [200, 'Up to 25 s'])
  assert.ok(hearQueue(r.link, { t: 'queued', v: 1001, searching: 2, waits: [30, 8, 12] }))
  assert.equal(r.flow.wait, 'About 10 s')
  for (const bad of [null, 'x', { t: 'snap' }, { t: 'matched', room: '', rival: RIVAL }, { t: 'matched', room: 'R', rival: { name: 'A', faction: 'moon' } }]) {
    assert.equal(hearQueue(r.link, bad), false)
  }
  assert.equal(r.flow.phase, 'searching')
  assert.ok(hearQueue(r.link, { t: 'matched', room: 'R', side: 'attacker', rival: { name: 'Orrin', faction: 'tide', rating: 900, level: 3, ai: false } }))
  assert.deepEqual(r.flow.match?.opponent, { name: 'Orrin', faction: 'tide', trophies: 900, ai: false })
}
{
  const r = rig()
  r.flow.open(VISIT)
  assert.ok(hearQueue(r.link, { t: 'pong', c: 1 }) && r.flow.link === 'online')
  assert.ok(hearQueue(r.link, { t: 'refused', why: 'version' }) && r.flow.trouble === 'version')
}
assert.equal(usualWait(0, [10]), null)
assert.equal(usualWait(1, []), null)
assert.equal(usualWait(1, [10, 20, Number.NaN]), 15)

// ---- words -------------------------------------------------------------------------------------------------------
assert.equal(aiButtonText('attack'), 'Fight an AI base now')
assert.deepEqual([0, 7.9, 750, -3].map(clockText), ['0:00', '0:07', '12:30', '0:00'])
const fs = (await import('node:fs' as string)) as { readFileSync(p: URL, as: 'utf8'): string; readdirSync(p: URL): string[] }
const dir = new URL('.', import.meta.url)
const banned = new RegExp(['ava' + 'tar', '\\bben' + 'd(er|ers|ing)?\\b', 'na' + 'tion'].join('|'), 'i')
for (const f of fs.readdirSync(dir)) assert.ok(!banned.test(fs.readFileSync(new URL(f, dir), 'utf8')), `${f}: original names only`)

console.log('queue-ui: ok')
