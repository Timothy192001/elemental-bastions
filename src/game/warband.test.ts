// Tests for warband.ts (Fortress Siege 10.3: the war band you design).
import assert from 'node:assert/strict'
import { ORDER } from './elements.ts'
import { apart } from './palette.ts'
import { RANKS, xpForLevel, levelFor } from './account.ts'
import {
  CRESTS, DYES, SQUAD_CLASSES, WARBAND, decodeWarband, defaultWarband, encodeWarband, fieldShares, newSquad, normalizeStore,
  normalizeWarband, squadCost, tidyBandName, warbandCost, warbandPoints, warbandProblem, warbandSize, type Warband,
} from './warband.ts'

// ---- points: 30, +2 a rank above Ashigaru, never past 40 ----
{
  assert.equal(warbandPoints(1), 30)
  assert.equal(warbandPoints(4), 30)
  assert.equal(warbandPoints(5), 32, 'Samurai rank')
  assert.equal(warbandPoints(RANKS[RANKS.length - 1].from), 30 + 2 * (RANKS.length - 1))
  assert.ok(warbandPoints(999) <= WARBAND.maxPoints)
  assert.equal(warbandPoints(NaN), 30)
  assert.equal(levelFor(xpForLevel(10)).rank, 'Hatamoto')
  assert.equal(warbandPoints(10), 34)
}

// ---- costs ----
{
  const s = { ...newSquad('fire', 0), cls: 'samurai' as const, size: 6, champion: false, taisho: false }
  assert.equal(squadCost(s), 6)
  assert.equal(squadCost({ ...s, cls: 'vanguard' }), 12)
  assert.equal(squadCost({ ...s, cls: 'shinobi', champion: true }), 10)
  // a Taishō replaces one soldier: 5 samurai + 3
  assert.equal(squadCost({ ...s, taisho: true }), 8)
  assert.equal(squadCost({ ...s, cls: 'vanguard', taisho: true, champion: true }), 5 * 2 + 3 + 4)
}

// ---- the default war band: valid for every element and rank, four squads, led by the player's element ----
{
  for (const el of ORDER) {
    for (const r of RANKS) {
      const w = defaultWarband(el, r.from)
      assert.equal(warbandProblem(w, warbandPoints(r.from)), null, `${el} rank ${r.title}: ${warbandProblem(w, warbandPoints(r.from))}`)
      assert.equal(w.squads.length, 4)
      assert.equal(w.squads[0].element, el)
      assert.equal(new Set(w.squads.map((s) => s.element)).size, 4, 'one squad of each element')
      assert.ok(warbandSize(w) <= WARBAND.cap.desktop)
    }
    const lo = defaultWarband(el, 1), hi = defaultWarband(el, 20)
    assert.ok(warbandCost(lo) <= 30 && warbandCost(lo) >= 26, 'the first rank spends most of its points')
    assert.ok(warbandSize(hi) > warbandSize(lo), 'a higher rank fields more soldiers')
  }
}

// ---- problems: every limit ----
{
  const w = defaultWarband('fire')
  assert.equal(warbandProblem(w, 30), null)
  assert.match(warbandProblem({ ...w, squads: [] }, 30)!, /at least one squad/)
  assert.match(warbandProblem({ ...w, name: '  ' }, 30)!, /name/)
  assert.match(warbandProblem({ ...w, squads: [...w.squads, newSquad('air', 4)] }, 30)!, /At most 4/)
  assert.match(warbandProblem(w, 20)!, /over/)
  const big = { ...w, squads: w.squads.map((s) => ({ ...s, size: 7 })) }
  assert.match(warbandProblem(big, 99)!, /2-6/)
  const one = { ...w, squads: [{ ...w.squads[0], name: '' }] }
  assert.match(warbandProblem(one, 99)!, /squad needs a name/)
}

// ---- normalize: junk in, a war band of the right shape out ----
{
  assert.equal(normalizeWarband(null), null)
  assert.equal(normalizeWarband('x'), null)
  assert.equal(normalizeWarband({ squads: 3 }), null)
  const w = normalizeWarband({ name: '<b>Red</b>  Lanterns!!', banner: 99, squads: [{}, { element: 'lava', cls: 'taisho', size: 40, dyes: [-1, 'x'], crest: 2.5, champion: 'yes', order: 'run' }, null, 5, {}, {}, {}, {}] })!
  assert.equal(w.name, 'bRedb Lanterns')
  assert.equal(w.banner, 0)
  assert.equal(w.squads.length, 4, 'at most 4 squads; junk squads skipped')
  const s = w.squads[1]
  assert.ok(ORDER.includes(s.element))
  assert.ok((SQUAD_CLASSES as readonly string[]).includes(s.cls), 'Taishō is not a squad class')
  assert.equal(s.size, 6)
  assert.ok(s.dyes.every((d) => d >= 0 && d < DYES.length))
  assert.ok(s.crest >= 0 && s.crest < CRESTS.length)
  assert.equal(s.champion, false)
  assert.equal(s.order, 'follow')
  assert.equal(tidyBandName('  a   b  '), 'a b')
  assert.equal(tidyBandName('x'.repeat(50)).length, WARBAND.name.max)
  assert.equal(tidyBandName('Daimyō\'s Own'), 'Daimyō\'s Own', 'accents and apostrophes stay')
  assert.equal(tidyBandName(12), '')
}

// ---- share codes: round trip, typos and other codes refused ----
{
  for (const el of ORDER) {
    const w: Warband = { ...defaultWarband(el, 12), name: 'Daimyō\'s Own', banner: 5 }
    w.squads[2] = { ...w.squads[2], dyes: [11, 3], crest: 7, champion: true, order: 'hold' }
    const code = encodeWarband(w)
    assert.ok(code.startsWith('EBW1-'))
    assert.ok(code.length < 260, `short enough to paste (${code.length})`)
    const back = decodeWarband(`  ${code.slice(0, 20)}\n${code.slice(20)} `)
    assert.ok('warband' in back)
    if ('warband' in back) assert.deepEqual(back.warband, w)
  }
  const code = encodeWarband(defaultWarband('fire'))
  const typo = code.slice(0, 12) + (code[12] === 'A' ? 'B' : 'A') + code.slice(13)
  assert.ok('error' in decodeWarband(typo))
  assert.ok('error' in decodeWarband(code.slice(0, code.length - 6)))
  assert.ok('error' in decodeWarband('EB1-abc.0000'), 'an account code is not a war band')
  assert.ok('error' in decodeWarband(''))
}

// ---- the dye palette: 12, told apart in normal vision and with red-green colour blindness ----
{
  assert.equal(DYES.length, 12)
  let none = 9, cb = 9
  for (let a = 0; a < DYES.length; a++)
    for (let b = a + 1; b < DYES.length; b++) {
      none = Math.min(none, apart(DYES[a].hex, DYES[b].hex, 'none'))
      cb = Math.min(cb, apart(DYES[a].hex, DYES[b].hex, 'deutan'), apart(DYES[a].hex, DYES[b].hex, 'protan'))
    }
  assert.ok(none >= 0.18, `normal vision ${none.toFixed(3)}`)
  assert.ok(cb >= 0.12, `colour blind ${cb.toFixed(3)}`)
  assert.equal(CRESTS.length, 8)
}

// ---- who is on the field at once: the cap shared round the squads ----
{
  const w = defaultWarband('fire', 20)
  const desk = fieldShares(w, WARBAND.cap.desktop)
  const phone = fieldShares(w, WARBAND.cap.phone)
  assert.ok(desk.reduce((a, b) => a + b, 0) <= WARBAND.cap.desktop)
  assert.equal(phone.reduce((a, b) => a + b, 0), Math.min(WARBAND.cap.phone, warbandSize(w)))
  desk.forEach((n, k) => assert.ok(n <= w.squads[k].size))
  assert.ok(Math.max(...phone) - Math.min(...phone) <= 1 || phone.every((n, k) => n === w.squads[k].size || n >= 3), 'shared fairly')
  assert.deepEqual(fieldShares(w, 0), [0, 0, 0, 0])
}

// ---- the device store: up to 3 designs, a default when empty, `use` in range ----
{
  const s = normalizeStore(null, 'water')
  assert.equal(s.designs.length, 1)
  assert.equal(s.designs[0].squads[0].element, 'water')
  const many = normalizeStore({ designs: [defaultWarband('fire'), defaultWarband('air'), defaultWarband('earth'), defaultWarband('water')], use: 7 })
  assert.equal(many.designs.length, 3)
  assert.equal(many.use, 0)
  assert.equal(normalizeStore({ designs: [defaultWarband('fire'), defaultWarband('air')], use: 1 }).use, 1)
}

console.log('warband.test.ts ok')
