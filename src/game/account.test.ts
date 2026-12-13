import assert from 'node:assert/strict'
import {
  beatRival,
  ACCOUNT,
  ASSAULT_BANDS,
  assaultBestLine,
  afterMatch,
  decodeAccount,
  encodeAccount,
  levelFor,
  nameProblem,
  newAccount,
  normalizeAccount,
  standBestLine,
  tidyName,
  xpForLevel,
  xpForMatch,
  type Account,
} from './account.ts'

// a fixed random stream so ids and names repeat
function seq(start = 0.123): () => number {
  let x = start
  return () => {
    x = (x * 9301 + 0.49297) % 1
    return x
  }
}

// New accounts: a valid id and name, nothing earned yet.
{
  const a = newAccount(seq(), 'water', new Date('2026-12-09T10:00:00Z'))
  assert.ok(/^eb-[0-9a-z]{12}$/.test(a.id), a.id)
  assert.equal(nameProblem(a.name), null, a.name)
  assert.equal(a.crest, 'water')
  assert.equal(a.created, '2026-12-09')
  assert.equal(a.xp + a.matches + a.wins + a.kills, 0)
  assert.notEqual(newAccount(seq(0.5)).id, a.id, 'different random streams, different ids')
}

// Names.
{
  assert.equal(tidyName('  Kenji   the  Bold '), 'Kenji the Bold')
  assert.equal(nameProblem('Kenji'), null)
  assert.equal(nameProblem('Ōkami-7'), null, 'letters from other languages are fine')
  assert.equal(nameProblem("O'Neil_2.0"), null)
  assert.ok(nameProblem('Al'), 'too short')
  assert.ok(nameProblem('A'.repeat(ACCOUNT.name.max + 1)), 'too long')
  assert.ok(nameProblem('<script>'), 'no markup characters')
  assert.ok(nameProblem('---'), 'needs a letter or digit')
}

// Stored data is made safe.
{
  assert.equal(normalizeAccount(null), null)
  assert.equal(normalizeAccount({ id: 'nope' }), null, 'a bad id is not an account')
  const a = normalizeAccount({ id: 'eb-abcdefgh1234', name: '<b>', crest: 'lava', xp: -5, matches: 2, wins: 9, kills: 3.7 })!
  assert.equal(a.name, 'Ronin')
  assert.equal(a.crest, 'fire')
  assert.equal(a.xp, 0)
  assert.equal(a.wins, 2, 'never more wins than matches')
  assert.equal(a.kills, 3)
}

// Levels and ranks: each level costs more than the last, and ranks follow.
{
  assert.equal(xpForLevel(1), 0)
  assert.equal(levelFor(0).level, 1)
  assert.equal(levelFor(0).rank, 'Ashigaru')
  assert.equal(levelFor(xpForLevel(2) - 1).level, 1)
  assert.equal(levelFor(xpForLevel(2)).level, 2)
  for (let l = 2; l < 30; l++) assert.ok(xpForLevel(l + 1) - xpForLevel(l) > xpForLevel(l) - xpForLevel(l - 1))
  assert.equal(levelFor(xpForLevel(5)).rank, 'Samurai')
  assert.equal(levelFor(xpForLevel(20)).rank, 'Shōgun')
  const p = levelFor(xpForLevel(3) + 10)
  assert.equal(p.into, 10)
  assert.equal(p.need, xpForLevel(4) - xpForLevel(3))
}

// Experience per match: a loss still earns, a win earns more, kills and time are capped.
{
  const base = { won: false, kills: 0, seconds: 0, cores: 0, posts: 0 }
  assert.ok(xpForMatch(base) > 0)
  assert.ok(xpForMatch({ ...base, won: true }) > xpForMatch(base))
  assert.equal(xpForMatch({ ...base, kills: 500 }), xpForMatch({ ...base, kills: ACCOUNT.xp.killCap }))
  assert.equal(xpForMatch({ ...base, seconds: 99999 }), xpForMatch({ ...base, seconds: ACCOUNT.xp.minuteCap * 60 }))
  // a typical 10-minute win levels you up within a few matches, not in one
  const typical = xpForMatch({ won: true, kills: 12, seconds: 600, cores: 2, posts: 0 })
  assert.ok(typical > xpForLevel(2) / 2 && typical < xpForLevel(4), `typical win ${typical}`)
}

// After a match: totals add up and a level-up is reported.
{
  const a: Account = { ...newAccount(seq()), xp: xpForLevel(2) - 5 }
  const r = afterMatch(a, { won: true, kills: 3, seconds: 400, cores: 1, posts: 0 })
  assert.equal(r.account.matches, 1)
  assert.equal(r.account.wins, 1)
  assert.equal(r.account.kills, 3)
  assert.equal(r.account.xp, a.xp + r.gained)
  assert.equal(r.levelUp, true)
  assert.equal(afterMatch({ ...a, xp: 0 }, { won: false, kills: 0, seconds: 10, cores: 0, posts: 0 }).levelUp, false)
}

// Transfer codes: round trip, and typos or other text are refused.
{
  const a: Account = { ...newAccount(seq()), name: 'Ōkami Kenji', xp: 1234, matches: 9, wins: 4, kills: 77, crest: 'air' }
  const code = encodeAccount(a)
  assert.ok(code.startsWith('EB1-'))
  const back = decodeAccount(code)
  assert.ok('account' in back)
  if ('account' in back) assert.deepEqual(back.account, a)
  const spaced = decodeAccount(` ${code.slice(0, 20)}\n${code.slice(20)} `)
  assert.ok('account' in spaced, 'spaces and line breaks from copying are ignored')
  const typo = code.slice(0, 10) + (code[10] === 'A' ? 'B' : 'A') + code.slice(11)
  assert.ok('error' in decodeAccount(typo), 'a typo is caught')
  assert.ok('error' in decodeAccount(code.slice(0, -6)), 'a cut-short code is caught')
  assert.ok('error' in decodeAccount('hello'), 'other text is refused')
}

// Last Stand records per hero (9.7): the first match sets them quietly, later ones say what they beat
{
  const a = newAccount(seq(), 'fire')
  assert.deepEqual(a.stand, {})
  const stand = (waves: number, kills: number) => ({ won: false, kills, seconds: 300, cores: 0, posts: 0, waves, hero: 'earth' as const })
  const one = afterMatch(a, stand(4, 20))
  assert.deepEqual(one.account.stand.earth, { wave: 4, kills: 20 })
  assert.deepEqual(one.record, { wave: false, kills: false, before: null })
  assert.equal(standBestLine(one.record, 'Iwao', 4, 20), '')
  const two = afterMatch(one.account, stand(6, 15))
  assert.deepEqual(two.account.stand.earth, { wave: 6, kills: 20 }, 'each record keeps its own best')
  assert.equal(two.record?.wave, true)
  assert.equal(two.record?.kills, false)
  assert.equal(standBestLine(two.record, 'Iwao', 6, 15), 'New best for Iwao: wave 6.')
  const three = afterMatch(two.account, stand(7, 40))
  assert.equal(standBestLine(three.record, 'Iwao', 7, 40), 'New bests for Iwao: wave 7 and 40 foes.')
  assert.equal(afterMatch(a, { won: true, kills: 3, seconds: 400, cores: 1, posts: 0 }).record, null, 'not Last Stand: no record')
  assert.deepEqual(a.stand, {}, 'the old account is left as it was')
  // records survive the transfer code and junk is dropped
  const back = decodeAccount(encodeAccount(three.account))
  assert.ok('account' in back)
  if ('account' in back) assert.deepEqual(back.account.stand, { earth: { wave: 7, kills: 40 } })
  assert.deepEqual(normalizeAccount({ ...a, stand: { earth: { wave: -3, kills: 'x' }, moon: { wave: 9 } } })?.stand, { earth: { wave: 0, kills: 0 } })
  assert.deepEqual(normalizeAccount({ ...a, stand: undefined })?.stand, {}, 'old accounts load with no records')
}

// Fortress Siege records per war band (10.12): the fastest win and the most lines; old accounts load with none
{
  const a = newAccount(seq(), 'water')
  assert.deepEqual(a.assault, {})
  const siege = (won: boolean, seconds: number, lines: number, band = 'Red Lanterns') => ({ won, kills: 30, seconds, cores: 0, posts: 0, lines, band })
  const one = afterMatch(a, siege(false, 900, 2))
  assert.deepEqual(one.account.assault['Red Lanterns'], { seconds: 0, lines: 2 })
  assert.deepEqual(one.fort, { time: false, lines: false, before: null })
  assert.ok(one.gained > afterMatch(a, siege(false, 900, 0)).gained, 'lines earn experience')
  const two = afterMatch(one.account, siege(true, 1200, 5))
  assert.deepEqual(two.account.assault['Red Lanterns'], { seconds: 1200, lines: 5 })
  assert.equal(two.fort?.time, true, 'the first win beats no win')
  assert.equal(assaultBestLine(two.fort, 'Red Lanterns', 1200, 5), 'New best for Red Lanterns: the Throne broken in 20:00.')
  const three = afterMatch(two.account, siege(true, 1500, 5))
  assert.deepEqual(three.account.assault['Red Lanterns'], { seconds: 1200, lines: 5 }, 'a slower win keeps the best time')
  assert.equal(assaultBestLine(three.fort, 'Red Lanterns', 1500, 5), '')
  assert.equal(afterMatch(a, { won: true, kills: 3, seconds: 400, cores: 1, posts: 0 }).fort, null, 'not a siege: no record')
  // at most ASSAULT_BANDS bands are kept, the oldest dropped
  let acc = a
  for (let i = 0; i < ASSAULT_BANDS + 3; i++) acc = afterMatch(acc, siege(false, 100, 1, `Band ${i}`)).account
  assert.equal(Object.keys(acc.assault).length, ASSAULT_BANDS)
  assert.ok(!('Band 0' in acc.assault) && `Band ${ASSAULT_BANDS + 2}` in acc.assault)
  const back = decodeAccount(encodeAccount(two.account))
  if ('account' in back) assert.deepEqual(back.account.assault, { 'Red Lanterns': { seconds: 1200, lines: 5 } })
  else assert.ok(false, 'the code loads')
  assert.deepEqual(normalizeAccount({ ...a, assault: undefined })?.assault, {}, 'old accounts load with no siege records')
  assert.deepEqual(normalizeAccount({ ...a, assault: { X: { seconds: -1, lines: 'y' } } })?.assault, { X: { seconds: 0, lines: 0 } })
}

// combat-depth 32: rivals beaten
{
  const a = newAccount(seq(), 'fire', new Date('2026-12-12T10:00:00Z'))
  const b = beatRival(beatRival(a, 'water'), 'water')
  assert.deepEqual(b.rivals, ['water'])
  assert.deepEqual(normalizeAccount({ ...b })?.rivals, ['water'])
  assert.deepEqual(normalizeAccount({ ...a, rivals: ['x', 'air'] })?.rivals, ['air'])
  assert.equal(normalizeAccount({ ...a, rivals: undefined })?.rivals, undefined)
}

console.log('account tests passed')
