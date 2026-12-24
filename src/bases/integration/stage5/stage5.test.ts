// The pure parts of Stage 5: proving who one is, reading what a page sends, and putting finished trades down once.
import assert from 'node:assert/strict'
import { CATALOG } from '../../../shop/catalog.ts'
import { normalizeShop } from '../../../shop/economy.ts'
import { takeBaseSnapshot, isBaseId } from '../../social/visits/index.ts'
import { isPublicId, isSecret, makeSecret, proves, publicId, sha256 } from './identity.ts'
import { bookTrades, normalizeSocial, storedShop } from './keep.ts'
import { SOCIAL, parseSocial } from './protocol.ts'
import { SocialRooms, maySpeak, ownsBase } from './server.ts'

// ---- identity: the published test values of SHA-256, and lengths around a block's end ----
assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
assert.equal(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1')
for (const n of [55, 56, 63, 64, 65, 200]) {
  const text = 'é'.repeat(n)
  const real = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  assert.equal(sha256(text), Array.from(real, (b) => b.toString(16).padStart(2, '0')).join(''), `${n}`)
}
const [mine, other] = [makeSecret(), makeSecret()]
const id = publicId(mine)
assert.ok(isSecret(mine) && isPublicId(id) && isBaseId(id) && mine !== other)
assert.ok(!mine.includes(id), 'the id gives nothing of the secret away')
assert.ok(proves(mine, id) && proves(mine, id.toUpperCase()) && !proves(other, id) && !proves('', id) && !proves(id, id))
assert.ok(ownsBase(id.toUpperCase(), mine) && !ownsBase(id, other) && maySpeak(id, mine) && !maySpeak(id, other))

// ---- what a page sends ----
const read = (o: unknown) => parseSocial(JSON.stringify(o))
const b = publicId(other)
const hello = read({ t: 'hello', v: 1, key: mine, name: ' <b>Aki</b> ', f: 'flame', level: 900 })
assert.ok(hello?.t === 'hello' && hello.level === 50 && !/[<>]/.test(hello.name))
const base = takeBaseSnapshot({ version: 1, faction: 'gale', resources: { gold: 9, essence: 9 }, hero: { level: 3, outfit: 'x' }, base: { level: 2 } }, { id, owner: 'Aki', seed: 1 })
const open = read({ t: 'open', base })
assert.ok(open?.t === 'open' && open.base?.faction === 'gale' && !JSON.stringify(open).includes('gold'))
assert.equal(read({ t: 'open', base: null })?.t, 'open')
for (const bad of [
  'x', 7, null, [], { t: 'nope' }, { t: 'hello', v: 1, key: 'short', name: 'a', f: 'flame' }, { t: 'hello', v: 1, key: mine, name: 'a', f: 'fire' },
  { t: 'blocks', on: true, ids: ['nobody'] }, { t: 'blocks', on: true, ids: Array(SOCIAL.blocks + 1).fill(b) }, { t: 'open', base: { faction: 'gale' } }, { t: 'open' },
  { t: 'enter', id: '../x' }, { t: 'pid', pid: -1 }, { t: 'friend', to: b, news: 'poke' }, { t: 'arena', to: 'x', msg: {} }, { t: 'arena', to: null, msg: 'hi' },
  { t: 'ask', to: b }, { t: 'ask', to: b, looks: [1] }, { t: 'act', id: 'a b', action: {} }, { t: 'act', id: 'ab', action: null }, { t: 'ack', ids: [{}] },
]) assert.equal(read(bad), null, JSON.stringify(bad))
assert.equal(parseSocial(`{"t":"list","x":"${'y'.repeat(SOCIAL.maxMessage)}"}`), null, 'too long')
assert.equal(parseSocial('{'), null)

// ---- addresses ----
const rooms = new SocialRooms({ clock: { now: () => 0, every: () => () => {} }, rand: () => 0 })
assert.equal(rooms.at('/parties/social/all'), rooms.hub)
assert.ok(rooms.at(`/parties/base/${id}`) && rooms.at(`/parties/voice/${id}?x=1`))
for (const url of [undefined, '/', '/parties/main/ABCD', '/parties/base/', '/parties/base/a-b', '/parties/siege/ABC']) assert.equal(rooms.at(url), null, String(url))

// ---- trades are put down once, and only where they fit ----
const [x, y] = CATALOG.map((i) => i.id)
const shop = normalizeShop({ owned: [x], coins: 5 })
const receipt = { id: 'T1', gave: [x], got: [y] }
const one = bookTrades(shop, [], [receipt])
assert.deepEqual([one.shop.owned, one.done], [[y], ['T1']])
assert.deepEqual(bookTrades(one.shop, one.done, [receipt]), one, 'the same receipt again changes nothing')
assert.deepEqual(bookTrades(one.shop, [], [receipt]).shop.owned, [y], 'not even if the list was lost')
const back = bookTrades(one.shop, one.done, [receipt, { id: 'T2', gave: [y], got: [x] }])
assert.deepEqual([back.shop.owned, back.done], [[x], ['T1', 'T2']])

// ---- what is kept ----
const fresh = normalizeSocial(null)
assert.ok(isSecret(fresh.secret) && !fresh.trades.length)
assert.equal(normalizeSocial({ ...fresh, trades: 'x' }).secret, fresh.secret)
assert.deepEqual(normalizeSocial({ ...fresh, trades: ['a', 3, 'b'] }).trades, ['a', 'b'])
assert.deepEqual(storedShop('{"own').owned, normalizeShop(null).owned)
console.log('stage5: ok')
