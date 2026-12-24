import assert from 'node:assert/strict'
import { newAccount } from '../../../game/account.ts'
import {
  SAFETY, SAFETY_KEY, acceptFriend, blockPlayer, contactRefusal, createSafety, fileReport, friendState, isBlocked, isOffensive, maskText,
  nameIssue, newSafety, normalizeSafety, pairMayMeet, receiveFriend, removeFriend, requestFriend, safeName, unblockPlayer,
  type Contact, type Report, type Result, type SafetyState,
} from './index.ts'

const ME = 'eb-me'
const ANN = { id: 'eb-ann', name: 'Ann' }
const BEN = { id: 'eb-ben', name: 'Ben' }
const CONTACTS: Contact[] = ['voice', 'trade', 'challenge', 'message', 'friend']

function ok(r: Result): SafetyState {
  if (!r.ok) throw new Error(`refused: ${r.why}`)
  return r.state
}
const why = (r: Result): string | null => (r.ok ? null : r.why)

// --- Names
for (const good of [
  'Yoshitaka', 'Matsushita', 'Takeshita', 'Ashitaka', 'Fukuda', 'Fukuoka', 'Shiitake', 'Cassandra', 'Assassin', 'Dickens', 'Hancock',
  'Scunthorpe', 'Therapist', 'Nigel', 'Nigeria', 'Grape', 'Class 4', 'Modest', 'Siriporn', 'Anna Lee', 'Peniston', 'Ann-Marie', 'José',
  'Иван', 'さくら', 'MissHit', 'Iwao', 'Homura', 'Mizuki', 'Hayate', 'Kanade', 'Ronin1664', 'Ronin 1455',
]) assert.equal(nameIssue(good), null, good)
for (const bad of [
  'fuck', 'FuCkEr', 'f u c k', 'f.u.c.k', 'fu_ck', 'fuuuuck', 'xXfuckXx', 'fück', 'fuсk' /* Cyrillic с */, 'sh1t', 'S H I T', 'Big Shit',
  'BigDick', 'dick69', '5hits', 'a55hole', 'n1gg3r', 'NIGGA', 'Hitler88', 'naz1',
]) assert.equal(nameIssue(bad), 'Please choose a different name.', bad)
for (const team of ['Admin', 'Adm1n', 'The Moderator', 'Mod_Tim', 'Elemental Bases']) assert.ok(nameIssue(team)?.includes('game team'), team)
assert.ok(nameIssue('A'), 'the account\'s own rules count too')
for (let i = 0; i < 9000; i++) {
  const { name } = newAccount(() => (i + 0.5) / 9000)
  assert.equal(nameIssue(name), null, `${name} is a name the game itself gives`)
}
assert.equal(safeName('  Ann   Lee '), 'Ann Lee')
assert.equal(safeName('fuck you'), 'Player')
assert.equal(safeName('<b>x</b>', 'Rival'), 'Rival')

// --- Chat
assert.equal(maskText('well played, see you at 14:55'), 'well played, see you at 14:55')
assert.equal(maskText('what the fuck, man'), 'what the ***** man')
assert.equal(maskText('you s h i t head'), 'you * * * * head')
assert.equal(maskText('f u c k'), '* * * *')
assert.equal(maskText('I am a big fan'), 'I am a big fan')
assert.equal(maskText('ass! ok'), '**** ok')
assert.equal(maskText('fu\u200bck'), '*****')
assert.equal(maskText('a'.repeat(5000)).length, 300)
assert.equal(maskText(''), '')
const t0 = performance.now()
for (const c of ['s', '1', 'i1', '!', 'g ']) maskText(c.repeat(300))
assert.ok(performance.now() - t0 < 200, 'no message makes the filter hang')
assert.equal(isOffensive('455'), false, 'plain numbers are numbers')

// --- Friends
let s = ok(requestFriend(newSafety(), ME, ANN, 1))
assert.equal(friendState(s, ANN.id), 'out')
assert.equal(why(requestFriend(s, ME, ANN, 2)), 'already')
assert.equal(why(requestFriend(s, ME, { id: ME, name: 'Me' }, 2)), 'player')
assert.equal(why(acceptFriend(s, ANN.id, 2)), 'player', 'you cannot accept your own request')
s = receiveFriend(s, ME, ANN, 'accept', 2)
assert.equal(friendState(s, ANN.id), 'friends')
assert.equal(friendState(receiveFriend(s, ME, BEN, 'accept', 3), BEN.id), null, 'an accept nobody asked for is nothing')
s = receiveFriend(s, ME, BEN, 'request', 3)
assert.equal(friendState(s, BEN.id), 'in')
assert.equal(friendState(ok(acceptFriend(s, BEN.id, 4)), BEN.id), 'friends')
assert.equal(friendState(ok(requestFriend(s, ME, BEN, 4)), BEN.id), 'friends', 'both asked')
assert.equal(friendState(ok(removeFriend(s, ANN.id)), ANN.id), null)
assert.equal(friendState(receiveFriend(s, ME, ANN, 'remove', 4), ANN.id), null)
let flood = newSafety()
for (let i = 0; i < 500; i++) flood = receiveFriend(flood, ME, { id: `x${i}`, name: 'X' }, 'request', i)
assert.equal(flood.friends.length, SAFETY.requests)
assert.equal(friendState(ok(requestFriend(flood, ME, ANN, 1)), ANN.id), 'out', 'a flood does not take your own room')
for (let i = 0; i < SAFETY.friends; i++) flood = ok(requestFriend(flood, ME, { id: `y${i}`, name: 'Y' }, i))
assert.equal(why(requestFriend(flood, ME, ANN, 1)), 'full')
assert.deepEqual(normalizeSafety(JSON.parse(JSON.stringify(flood))), flood, 'full lists come back whole')

// --- Blocks: no voice, trade or challenge, whichever side begins
for (const c of CONTACTS) assert.equal(contactRefusal(s, ANN.id, c), null)
const before = JSON.stringify(s)
const b = ok(blockPlayer(s, ME, ANN, 5))
assert.equal(JSON.stringify(s), before, 'the state given is left alone')
for (const c of CONTACTS) assert.ok(contactRefusal(b, ANN.id, c), `${c} with a blocked player`)
assert.equal(contactRefusal(b, BEN.id, 'voice'), null, 'only the one who is blocked')
assert.equal(friendState(b, ANN.id), null, 'a block ends the friendship')
assert.equal(why(requestFriend(b, ME, ANN, 6)), 'blocked')
for (const news of ['request', 'accept', 'remove'] as const) assert.equal(receiveFriend(b, ME, ANN, news, 6), b)
assert.equal(why(blockPlayer(b, ME, ANN, 6)), 'already')
assert.equal(why(blockPlayer(b, ME, { id: ME, name: '' }, 6)), 'player')
const u = ok(unblockPlayer(b, ANN.id))
assert.equal(contactRefusal(u, ANN.id, 'trade'), null)
assert.equal(friendState(u, ANN.id), null, 'unblocking does not make friends again')
for (const c of CONTACTS) {
  assert.equal(contactRefusal(s, ANN.id, c, true), 'This player is not available.', 'they blocked you, and you are not told')
  assert.ok(contactRefusal(s, '', c), 'nobody without an id')
}
assert.ok(pairMayMeet({ id: 'a', blocked: [] }, { id: 'b', blocked: ['c'] }))
assert.equal(pairMayMeet({ id: 'a', blocked: ['b'] }, { id: 'b', blocked: [] }), false)
assert.equal(pairMayMeet({ id: 'a', blocked: [] }, { id: 'b', blocked: ['a'] }), false)

// --- Reports
const DAY = SAFETY.day
let r = ok(fileReport(newSafety(), ME, { player: ANN, reason: 'chat', note: ' said\n bad  things ' }, 10))
assert.equal(r.reports[0].note, 'said bad things')
assert.equal(why(fileReport(r, ME, { player: ANN, reason: 'chat' }, 20)), 'already')
assert.equal(why(fileReport(r, ME, { player: ANN, reason: 'other', note: '  ' }, 20)), 'note')
assert.equal(why(fileReport(r, ME, { player: { id: ME, name: '' }, reason: 'chat' }, 20)), 'player')
assert.equal(ok(fileReport(r, ME, { player: ANN, reason: 'chat' }, 10 + DAY)).reports.length, 2, 'an unsent one is kept')
for (let i = 1; i < SAFETY.reports; i++) r = ok(fileReport(r, ME, { player: { id: `z${i}`, name: 'Z' }, reason: 'name' }, 30))
assert.equal(why(fileReport(r, ME, { player: BEN, reason: 'name' }, 40)), 'full')
assert.equal(new Set(r.reports.map((x) => x.id)).size, SAFETY.reports)

// --- Stored values
assert.deepEqual(normalizeSafety(null), newSafety())
assert.deepEqual(normalizeSafety('x'), newSafety())
const mended = normalizeSafety({
  blocked: [null, { id: 'a b' }, { ...ANN, since: 'x' }, ANN],
  friends: [{ ...ANN, state: 'friends' }, { ...BEN, state: 'friends', since: 3 }, { id: 'q', state: 'boss' }],
  reports: [{ id: '1', player: ANN, reason: 'toString' }, 4],
})
assert.deepEqual(mended.blocked, [{ ...ANN, since: 0 }])
assert.deepEqual(mended.friends, [{ ...BEN, state: 'friends', since: 3 }], 'a block beats a friendship')
assert.deepEqual(mended.reports, [])

// --- The game's own: kept, told, sent
const disk = new Map<string, string>()
let full = false
const storage = {
  getItem: (k: string): string | null => disk.get(k) ?? null,
  setItem: (k: string, v: string): void => {
    if (full) throw new Error('full')
    disk.set(k, v)
  },
}
const told: string[] = []
const got: Report[] = []
let online = false
let time = 1000
const make = () => createSafety({
  me: () => ME, storage, now: () => time++, tell: (to, news) => void told.push(`${news} ${to}`),
  sendReport: async (x) => {
    if (!online) throw new Error('offline')
    got.push(x)
    return true
  },
})
const safety = make()
let changes = 0
let calling = true
const stop = safety.onChange(() => {
  changes++
  if (safety.refusal(ANN.id, 'voice')) calling = false
})
assert.equal(safety.request(ANN), null)
safety.receive(ANN, 'accept')
safety.receive(BEN, 'request')
assert.equal(safety.request(BEN), null)
assert.equal(calling, true)
assert.equal(safety.block(ANN), null)
assert.equal(calling, false, 'a call ends the moment the other side is blocked')
assert.deepEqual(told, ['request eb-ann', 'accept eb-ben', 'remove eb-ann'])
assert.equal(changes, 5)
safety.receive(ANN, 'request')
assert.equal(changes, 5, 'nothing from a blocked player gets through')
assert.ok(isBlocked(make().state, ANN.id), 'still blocked after a restart')

// two pages at once: neither loses the other's block
const tab = make()
assert.equal(tab.block(BEN), null)
assert.equal(safety.block({ id: 'eb-cy', name: 'Cy' }), null)
assert.deepEqual(make().state.blocked.map((x) => x.id), ['eb-cy', BEN.id, ANN.id])

// offline: the report waits, then goes once
assert.equal(safety.report({ player: ANN, reason: 'threats', note: 'words' }), null)
await new Promise((done) => setTimeout(done, 5))
assert.equal(safety.state.reports[0].sent, false)
online = true
await Promise.all([safety.flushReports(), safety.flushReports()])
await safety.flushReports()
assert.deepEqual(got.map((x) => [x.player.id, x.reason, x.note]), [[ANN.id, 'threats', 'words']])
assert.deepEqual(safety.state.reports.map((x) => [x.sent, x.note]), [[true, '']])

// a device that stores nothing still keeps the block while the page is open
full = true
assert.equal(safety.block({ id: 'eb-di', name: 'Di' }), null)
assert.equal(safety.block({ id: 'eb-ed', name: 'Ed' }), null)
assert.ok(safety.refusal('eb-di', 'challenge') && safety.refusal('eb-ed', 'trade'))
full = false
assert.equal(safety.unblock('eb-ed'), null)
assert.ok(isBlocked(make().state, 'eb-di'), 'and stores it as soon as it can')
stop()
safety.destroy()
disk.set(SAFETY_KEY, '{broken')
assert.deepEqual(make().state, newSafety())

console.log('social safety: ok')
