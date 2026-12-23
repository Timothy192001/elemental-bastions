import assert from 'node:assert/strict'
import { encodeAccount, newAccount } from '../game/account.ts'
import type { KeyStore } from '../telemetry/ring.ts'
import { httpLeaderboard, localLeaderboard, storefrontLeaderboard, withFallback, LOCAL, type LeaderboardAdapter } from './adapters.ts'
import { cleanEntry, entryOf, MAX_SCORE, place, ratingAfter, RATING, standScore, BOARD_KIND, type Entry } from './boards.ts'
import { cleanName, profileOf, publicKey, publicNameProblem } from './profile.ts'
import { applySave, readSave, SAVE, saveText, syncSave, takeSave, type CloudSave, type SaveAdapter, type SaveFile } from './save.ts'

class Mem implements KeyStore {
  m = new Map<string, string>()
  /** refuses this key once */
  refuse = ''
  getItem(k: string): string | null { return this.m.get(k) ?? null }
  setItem(k: string, v: string): void {
    if (k === this.refuse) {
      this.refuse = ''
      throw new Error('full')
    }
    this.m.set(k, v)
  }
  removeItem(k: string): void { this.m.delete(k) }
}
let seed = 1
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const device = (name = 'Kaede') => {
  const s = new Mem()
  s.setItem('eb_account', JSON.stringify({ ...newAccount(rand, 'water'), name }))
  s.setItem('eb_loadouts', '{"earth":[]}')
  s.setItem('eb_handfit', 'device only')
  return s
}

// ---- profile ----
{
  assert.equal(cleanName('  Ｋａｅｄｅ\u200b \n 7 '), 'Kaede 7')
  assert.equal(cleanName('Z\u0351\u0352alg\u0353o'), 'Zalgo')
  assert.equal(cleanName('José Ōta 影'), 'José Ōta 影')
  for (const ok of ['Kaede', 'Scunthorpe', 'Ronin 1055', 'Assassin']) assert.equal(publicNameProblem(ok), null, ok)
  for (const no of ['sh1t', 'F.u.c.k', 'Admin', 'Big Shit', 'ab', 'x'.repeat(17), '<b>hi</b>']) assert(publicNameProblem(no) !== null, no)
  const a = newAccount(rand, 'earth')
  const p = profileOf({ ...a, name: 'Admin' })
  assert.match(p.name, /^Ronin [0-9A-Z]{4}$/)
  assert.equal(p.crest, 'stone')
  assert.equal(p.key, publicKey(a.id))
  assert(!JSON.stringify(p).includes(a.id), 'the account id stays private')
  const keys = new Set(Array.from({ length: 2000 }, () => publicKey(newAccount(rand).id)))
  assert.equal(keys.size, 2000)
}

// ---- the save as a file ----
{
  const from = device()
  const text = saveText(takeSave(from))
  assert(!text.includes('device only'))
  const read = readSave(text)
  assert('save' in read)
  const to = device('Other')
  to.setItem('eb_warband', 'old')
  if ('save' in read) assert.equal(applySave(to, read.save), true)
  assert.equal(to.getItem('eb_account'), from.getItem('eb_account'))
  assert.equal(to.getItem('eb_warband'), null, 'a part the save does not have goes')
  assert.equal(to.getItem('eb_handfit'), 'device only')
  const bad = (s: string) => assert('error' in readSave(s), s.slice(0, 60))
  bad('')
  bad('null')
  bad(text.slice(0, -4))
  bad(text.replace('Kaede', 'Kaedf'))
  bad(text.replace('"version":1', '"version":2'))
  bad(encodeAccount(newAccount(rand)))
  bad(' '.repeat(SAVE.maxChars + 1))
  bad(saveText(takeSave(new Mem())))
  // a key that is not ours is never written
  const more = JSON.parse(text) as { data: Record<string, string> }
  more.data.other_site = 'x'
  const r = readSave(JSON.stringify(more))
  assert.ok('save' in r && !('other_site' in r.save.data))
  // storage that refuses half way: everything as it was
  const full = device('Before')
  const was = JSON.stringify(takeSave(full).data)
  full.refuse = 'eb_loadouts'
  if ('save' in read) assert.equal(applySave(full, read.save), false)
  assert.equal(JSON.stringify(takeSave(full).data), was)
}

// ---- the cloud ----
{
  let held: CloudSave | null = null
  let up = true
  const cloud: SaveAdapter = {
    pull: async () => {
      if (!up) throw new Error('offline')
      return held
    },
    push: async (save: SaveFile, rev: string | null) => {
      if ((held?.rev ?? null) !== rev) return null
      held = { rev: String(Number(rev ?? 0) + 1), save }
      return held.rev
    },
  }
  const state = async (s: Mem, keep?: 'local' | 'cloud') => (await syncSave(s, cloud, keep)).state
  const a = device('One')
  const b = device('Two')
  assert.equal(await state(a), 'pushed')
  assert.equal(await state(a), 'same')
  assert.equal(await state(b), 'conflict', 'a device with its own player is asked first')
  assert.equal(await state(b, 'cloud'), 'pulled')
  assert.equal(b.getItem('eb_account'), a.getItem('eb_account'))
  b.setItem('eb_loadouts', '{"earth":[1]}')
  assert.equal(await state(b), 'pushed')
  assert.equal(await state(a), 'pulled', 'nothing new here: the cloud wins quietly')
  assert.equal(a.getItem('eb_loadouts'), '{"earth":[1]}')
  a.setItem('eb_loadouts', 'a')
  b.setItem('eb_loadouts', 'b')
  assert.equal(await state(a), 'pushed')
  assert.equal(await state(b), 'conflict')
  assert.equal(b.getItem('eb_loadouts'), 'b', 'a conflict changes nothing')
  assert.equal(await state(b, 'local'), 'pushed')
  assert.equal(await state(a), 'pulled')
  up = false
  assert.equal(await state(a), 'failed')
  up = true
  held = { rev: '9', save: { ...held!.save, check: 'x' } }
  assert.equal(await state(a), 'failed', 'a damaged cloud save touches nothing')
  assert.equal(a.getItem('eb_loadouts'), 'b')
}

// ---- scores ----
{
  assert.equal(ratingAfter(1000, 1000, 1), 1016)
  assert.equal(ratingAfter(1000, 1000, 0.5), 1000)
  assert(ratingAfter(1000, 1400, 1) > ratingAfter(1000, 600, 1))
  assert.equal(ratingAfter(RATING.floor, 100, 0), RATING.floor)
  assert(standScore(5, 0) > standScore(4, 99_999))
  assert(standScore(5, 3) > standScore(5, 2))
  assert(standScore(1e9, 1e9) <= MAX_SCORE)
  assert.equal(standScore(NaN, -4), 0)
}
function entry(key: string, score: number, at = 1): Entry {
  return { key, name: 'Kaede', element: 'gale', score, at }
}
{
  assert.equal(BOARD_KIND['city-stand'], 'best')
  assert.deepEqual(place('city-stand', [entry('a', 5)], entry('a', 3)).map((e) => e.score), [5])
  assert.deepEqual(place('arena-1v1', [entry('a', 5)], entry('a', 3)).map((e) => e.score), [3])
  assert.deepEqual(place('arena-1v1', [entry('a', 5, 2)], entry('b', 5, 1)).map((e) => e.key), ['b', 'a'])
  assert.equal(cleanEntry({ ...entry('a', 1.5) }), null)
  assert.equal(cleanEntry({ ...entry('<img>', 1) }), null)
  assert.equal(cleanEntry({ ...entry('a', 1), name: '<img src=x>' })?.name, 'Ronin')
  assert.equal(entryOf(profileOf(newAccount(rand)), 'flame', 7, 1).score, 7)
}

// ---- this device ----
{
  const s = new Mem()
  const l = localLeaderboard(s, 3)
  for (let i = 0; i < 5; i++) await l.submit('arena-1v1', entry(`p${i}`, i * 10))
  assert.deepEqual((await l.top('arena-1v1', 10)).map((e) => [e.key, e.rank]), [['p4', 1], ['p3', 2], ['p2', 3]])
  assert.equal((await l.find('arena-1v1', 'p3'))?.rank, 2)
  assert.equal(await l.find('arena-1v1', 'p0'), null)
  assert.deepEqual(await l.top('city-stand', 10), [])
  s.setItem(LOCAL.key, '[broken')
  assert.deepEqual(await l.top('arena-1v1', 10), [])
}

// ---- a backend with this device behind it ----
{
  let up = false
  const there = localLeaderboard(new Mem())
  let submits = 0
  const online: LeaderboardAdapter = {
    submit: async (b, e) => {
      if (!up) throw new Error('offline')
      submits++
      return there.submit(b, e)
    },
    top: async (b, n) => {
      if (!up) throw new Error('offline')
      return there.top(b, n)
    },
    find: async (b, k) => there.find(b, k),
  }
  const store = new Mem()
  const f = withFallback(online, store)
  await f.submit('city-stand', entry('me', 50))
  await f.submit('city-stand', entry('me', 20))
  await f.submit('arena-1v1', entry('me', 1016))
  assert.equal((await f.top('city-stand', 5))[0].score, 50)
  assert.equal(f.source, 'device')
  assert.equal(await f.retry(), false)
  up = true
  const again = withFallback(online, store) // (the next visit)
  assert.deepEqual(await Promise.all([again.retry(), again.retry()]), [true, true])
  assert.equal(submits, 2, 'the best of one board, the newest of the other, once each')
  assert.equal((await again.top('city-stand', 5))[0].score, 50)
  assert.equal(again.source, 'online')
  const alone = withFallback(null, new Mem())
  await alone.submit('large-3v3', entry('me', 1))
  assert.equal((await alone.top('large-3v3', 5)).length, 1)
  assert.equal(alone.source, 'device')
}

// ---- http and storefront ----
{
  assert.throws(() => httpLeaderboard('http://example.com'))
  const calls: [string, RequestInit | undefined][] = []
  const h = httpLeaderboard('https://example.com/boards/', {
    token: () => 'abc',
    fetch: (async (u: string, i?: RequestInit) => {
      calls.push([u, i])
      if (i?.method === 'POST') return new Response(null, { status: 201 })
      if (u.endsWith('/gone')) return new Response(null, { status: 404 })
      if (u.includes('?')) return Response.json([entry('a', 9), { junk: 1 }, entry('b', 8)])
      return Response.json({ ...entry('b', 8), rank: 412 })
    }) as typeof fetch,
  })
  await h.submit('arena-3v3', entry('a', 9))
  assert.equal(calls[0][0], 'https://example.com/boards/arena-3v3')
  assert.equal((calls[0][1]?.headers as Record<string, string>).Authorization, 'Bearer abc')
  assert.deepEqual((await h.top('arena-3v3', 10)).map((e) => e.rank), [1, 2])
  assert.equal((await h.find('arena-3v3', 'b'))?.rank, 412)
  assert.equal(await h.find('arena-3v3', 'gone'), null)

  const sent: unknown[] = []
  const line = { id: '7656', name: 'Kaede', score: 5, rank: 3 }
  const s = storefrontLeaderboard({ upload: async (...a) => void sent.push(a), download: async () => [line], own: async () => line }, (b) => BOARD_KIND[b] === 'best')
  await s.submit('city-stand', entry('me', 5))
  await s.submit('arena-1v1', entry('me', 5))
  assert.deepEqual(sent, [['city-stand', 5, true], ['arena-1v1', 5, false]])
  assert.deepEqual([(await s.find('city-stand', ''))?.rank, (await s.top('city-stand', 1))[0].element], [3, null])
}
console.log('leaderboard: names, save file, cloud sync, scores, device, fallback, http, storefront ok')
