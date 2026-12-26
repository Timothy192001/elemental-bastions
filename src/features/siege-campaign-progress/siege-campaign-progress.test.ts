// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-campaign-progress/siege-campaign-progress.test.ts
import assert from 'node:assert/strict'
import { CAMPAIGN_KEY, MISSIONS, STAR_IDS, loadCampaign, missionLock, missionOf, type StarId, type Stars } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { siegeFight } from '../../bases/integration/stage2/fights.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import type { MatchResult } from '../../bases/integration/stage3/types.ts'
import type { FeatureContext } from '../types.ts'
import { LANDS, PICKS, badges, pickOr, readPick, takenCount, targetIn, words } from './rules.ts'

const store = new Map<string, string>()
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } })

// ---- where an attack goes ----
assert.deepEqual([...LANDS].sort(), [...FACTION_IDS].sort(), 'all four lands')
assert.equal(PICKS.length, 5)
assert.equal(pickOr({}, null), 'gale', 'the campaign begins with its easiest bastion')
assert.equal(pickOr({}, 'rival'), 'rival')
for (const land of LANDS) assert.equal(targetIn({}, land).id, `${land}-outpost`)

// won one after the other, as named: every bastion once, never a shut one, each land harder and harder
let s: Stars = {}
const order: string[] = []
while (takenCount(s) < MISSIONS.length && order.length < 40) {
  const pick = pickOr(s, null)
  if (pick === 'rival') throw new Error('the campaign names a land')
  const m = targetIn(s, pick)
  assert.equal(missionLock(s, m), null, `${m.id} is open`)
  assert.equal(badges(s, m.faction).filter(Boolean).length, ['outpost', 'keep', 'citadel'].indexOf(m.tier))
  order.push(m.id)
  s = { ...s, [m.id]: ['win', 'swift'] as StarId[] }
}
assert.deepEqual(order, MISSIONS.map((m) => m.id), 'the whole arc, from the easiest to the hardest')
MISSIONS.reduce((a, b) => (assert.ok(b.preset.rating > a.preset.rating, `${b.id} is harder than ${a.id}`), b))
assert.match(words(s, 'stone').text, /12 of 12 bastions taken/)

// a citadel that is still shut: a star is won where one is missing, and the line says what for
s = { 'tide-outpost': ['win', 'swift', 'spared'], 'tide-keep': ['win'] }
assert.equal(targetIn(s, 'tide').id, 'tide-keep')
assert.match(words(s, 'tide').text, /For the Grand Citadel: win 6 more stars anywhere/)
assert.deepEqual(badges(s, 'tide'), [true, true, false])
s = { 'tide-outpost': [...STAR_IDS], 'tide-keep': [...STAR_IDS] }
assert.equal(targetIn(s, 'tide').id, 'tide-keep', 'nothing left to win: the hardest that is open')

// ---- the save ----
for (const p of PICKS) assert.equal(readPick(JSON.stringify({ version: 1, pick: p })), p)
for (const bad of [null, '', '{', '7', 'null', '{"version":2,"pick":"tide"}', '{"version":1,"pick":"moon"}', '{"version":1}']) assert.equal(readPick(bad), null, String(bad))

// ---- the pay (live.ts looks for the page as it is loaded only in its class) ----
const { settle } = await import('./live.ts')
const m = missionOf('gale-outpost')!
const fight = siegeFight(stage2.load(), 'flame', 'attacker', m.preset)
const result = (winner: 'attacker' | 'defender', reason: string): MatchResult => ({ winner, reason, stage1Time: 50, stage2Time: 40, destroyed: winner === 'attacker' ? 1 : 0.2, fallen: {}, survivors: {}, deployed: {} }) as unknown as MatchResult
const before = stage2.load()
settle(fight, m, result('defender', 'retreat'))
assert.equal(stage2.load().stone, before.stone, 'given up: nothing')
assert.deepEqual(loadCampaign().stars, {})
settle(fight, m, result('attacker', 'citadel-captured'))
const after = stage2.load()
assert.ok(after.stone > before.stone && after.wallet.gold > before.wallet.gold && after.housing.beds === before.housing.beds + 1, 'stone, gold and a bed')
assert.equal(after.rating.rating, before.rating.rating, 'no trophies')
assert.ok(JSON.parse(store.get(CAMPAIGN_KEY)!).stars['gale-outpost'].includes('win'), 'the badge is on the device')
assert.equal(pickOr(loadCampaign().stars, null), 'tide', 'and the next bastion is named')

// ---- the plugin ----
const heard: string[] = []
Object.assign(globalThis, { window: { addEventListener: (t: string) => heard.push(`+${t}`), removeEventListener: (t: string) => heard.push(`-${t}`) } })
const { createSiegeCampaign } = await import('./register.ts')
let made = 0
let gone = 0
const plugin = createSiegeCampaign(async () => (made++, { key() {}, update() {}, moved() {}, dispose: () => void gone++ }))
const ctx = {} as FeatureContext
const off = plugin.mount!(ctx) as () => void
plugin.onModeChange!(ctx, 'menu')
assert.equal(made, 0, 'nothing is loaded in the menu')
plugin.onModeChange!(ctx, 'city')
plugin.onModeChange!(ctx, 'base')
assert.equal(made, 1, 'loaded once')
off() // (before the load has come back)
await new Promise((r) => setTimeout(r))
assert.equal(gone, 1, 'a load nobody waits for is taken apart')
assert.deepEqual(heard, ['+keydown', '-keydown'])

console.log('siege-campaign-progress: ok')
