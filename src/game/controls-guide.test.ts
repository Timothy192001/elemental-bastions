import assert from 'node:assert/strict'
import { guideSections, type GuideKind } from './controls-guide.ts'

const names = { goal: 'Break the rival cores.', art: 'Cinder Burst', attack: 'Fire Blast', skill: 'Fire Wall' }
for (const kind of ['simple', 'classic', 'keys'] as GuideKind[]) {
  for (const pad of [false, true]) {
    const s = guideSections(kind, pad, names)
    const text = s.flatMap((x) => x.lines).join(' ')
    // the goal first, switching moves stands out and names the wheel
    assert.equal(s[0].title, 'Goal')
    assert.equal(s[0].lines[0], names.goal)
    const sw = s.find((x) => x.title === 'Switching moves')
    assert.ok(sw?.key, `${kind}: switching moves is the highlighted section`)
    assert.ok(/wheel/i.test(sw!.lines.join(' ')), `${kind}: the wheel is explained`)
    // the moves held now are named
    assert.ok(text.includes('Fire Blast') && text.includes('Fire Wall') && text.includes('Cinder Burst'))
    assert.equal(s.some((x) => x.title === 'Controller'), pad)
    // no stale lines (ore and summons left the game in 8.1)
    assert.ok(!/\bore\b|summon/i.test(text), `${kind}: stale line`)
  }
}
assert.ok(guideSections('simple', false, names).find((x) => x.title === 'Switching moves')!.lines[0].includes('Swipe up'))
assert.ok(guideSections('keys', false, names).find((x) => x.title === 'Switching moves')!.lines.join(' ').includes('hold V'))
console.log('controls-guide ok')
