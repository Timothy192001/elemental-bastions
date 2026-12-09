import assert from 'node:assert/strict'
import { ORDER } from './elements.ts'
import { apart, normalizeTeamColors, swatchHex, teamHex } from './palette.ts'

const closest = (mode: 'element' | 'safe', vision: 'none' | 'deutan' | 'protan') => {
  let min = Infinity
  for (const a of ORDER) for (const b of ORDER) if (a < b) min = Math.min(min, apart(teamHex(a, mode), teamHex(b, mode), vision))
  return min
}
for (const v of ['deutan', 'protan'] as const) {
  const el = closest('element', v)
  const safe = closest('safe', v)
  // the safe set keeps every pair of teams clearly apart for red-green colour blindness, more than the element set
  assert.ok(safe > el, `${v}: safe ${safe.toFixed(3)} vs element ${el.toFixed(3)}`)
  assert.ok(safe > 0.15, `${v}: safe pairs apart ${safe.toFixed(3)}`)
}
assert.ok(closest('safe', 'none') > 0.25)
for (const id of ORDER) assert.equal(swatchHex(id, 'safe'), teamHex(id, 'safe'))
assert.equal(normalizeTeamColors('safe'), 'safe')
assert.equal(normalizeTeamColors('rainbow'), 'element')
console.log('palette tests passed')
