import assert from 'node:assert/strict'
import { fightGuide, GUIDE_KEYS, type GuideDevice } from './fight-guide.ts'

const devices: GuideDevice[] = ['simple', 'touch', 'keys', 'pad']
const OTHER_GAMES = /sekiro|bloodborne|souls|tekken|street fighter|for honor|ghost of tsushima|avatar|naruto|zelda/i
for (const d of devices) {
  const g = fightGuide(d)
  assert.equal(g.length, 12, `${d}: twelve lines`)
  const labels = g.map((l) => l.label)
  for (const need of ['Light:', 'Heavy:', 'Block:', 'Parry:', 'Dodge:', 'Shed Step:', 'Balance:', 'Surge:', 'Perils:', 'Challenge:']) assert.ok(labels.includes(need), `${d}: ${need}`)
  for (const l of g) {
    assert.ok(l.tryIt.startsWith('Dojo:') || l.tryIt.startsWith('Duel:'), `${d} ${l.label} has a try-it`)
    assert.ok(!OTHER_GAMES.test(l.text + l.tryIt), `${d} ${l.label}: no other game names`)
    assert.ok(!l.text.includes('undefined'), `${d} ${l.label}: filled in`)
    assert.ok(l.text.length < 260, `${d} ${l.label}: short enough for a phone card`)
  }
  // the device's own buttons are named
  assert.ok(g[1].text.includes(GUIDE_KEYS[d].heavy), `${d}: heavy key named`)
  assert.ok(g[7].text.toLowerCase().includes(GUIDE_KEYS[d].surge.toLowerCase()), `${d}: surge key named`)
}
assert.ok(fightGuide('keys')[1].text.includes('L or U'))
assert.ok(fightGuide('pad')[7].text.includes('LB and RB together'))
assert.ok(fightGuide('simple')[1].text.includes('swipe up'))
console.log('fight-guide ok')
