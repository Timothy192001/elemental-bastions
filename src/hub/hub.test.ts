// The main menu's rules: run with `npm run test:menu`.
import assert from 'node:assert/strict'
import { normalizeSetup } from '../game/modes.ts'
import { HUB_KEY, HUB_ORDER, hubMode, launchOf, normalizeChoice, pickElement, pickMode, pickWay, playHubModeWith, readChoice, saveChoice } from './modes.ts'

const start = normalizeChoice(null)
assert.deepEqual(start, { mode: 'arena1', way: 'ai', el: 'fire' })

// four modes, with the teams they are meant for
assert.deepEqual(HUB_ORDER.map((m) => hubMode(m).name), ['1v1 Arena', '3v3 Arena', '3v3 Large-Scale Battle', 'City Last Stand'])
assert.deepEqual(HUB_ORDER.map((m) => hubMode(m).team), [1, 3, 3, 3])

// picking: online is only for the mode that has it, and does not stay behind
const net = pickWay(start, 'online')
assert.equal(net.way, 'online')
assert.equal(pickMode(net, 'city').way, 'ai')
assert.equal(pickWay(pickMode(start, 'arena3'), 'online').way, 'ai')
assert.equal(pickElement(net, 'air').el, 'air')
assert.deepEqual(normalizeChoice({ mode: 'nonsense', way: 7, el: 'gold' }), start)

// Play: every mode opens a setup that the game takes as it is, for every element
for (const mode of HUB_ORDER)
  for (const el of ['fire', 'water', 'earth', 'air'] as const)
    for (const last of [null, { mode: 'trial2', duel: { foe: el, rounds: 3, standoff: false, dojo: null } }, { mode: 'duel', duel: { foe: el, rounds: 5, standoff: true, dojo: null } }]) {
      const go = launchOf({ mode, way: 'ai', el }, last, false)
      assert(go.kind === 'match')
      if (go.kind !== 'match') continue
      const s = normalizeSetup(go.setup, go.el)
      assert.equal(s.mode, go.mode, `${mode} opens its own mode`)
      if (mode === 'arena1') assert.notEqual(s.duel?.foe, el, 'never against yourself')
      else assert.equal(s.teams, 'duo', `${mode} has two sides`)
      if (mode === 'battle3') assert.equal(s.army, 50)
      if (mode === 'arena3') assert.equal(s.army, 'standard')
    }
// what was chosen before is kept
const kept = launchOf({ mode: 'arena1', way: 'ai', el: 'water' }, { mode: 'duel', difficulty: 'master', duel: { foe: 'air', rounds: 5, standoff: false, dojo: null } }, false)
assert(kept.kind === 'match' && kept.setup.difficulty === 'master' && kept.setup.duel?.foe === 'air' && kept.setup.duel.rounds === 5)
// online only with a duel server; without one the computer plays
assert.equal(launchOf(net, null, true).kind, 'online')
assert.equal(launchOf(net, null, false).kind, 'match')

// a mode without its own rules says so, until they are there
assert.equal(hubMode('arena1').preview, null)
for (const m of ['arena3', 'battle3', 'city'] as const) assert.match(hubMode(m).preview ?? '', /^Preview/)
playHubModeWith('city', { mode: 'siege', setup: { army: 25 } })
assert.equal(hubMode('city').preview, null)
const city = launchOf(pickMode(start, 'city'), null, false)
assert(city.kind === 'match' && city.mode === 'siege' && city.setup.army === 25)
playHubModeWith('city', null)
assert.equal(hubMode('city').play.mode, 'stand')

// kept on the device; without storage, or with rubbish in it, the start again
assert.deepEqual(readChoice(), start)
const box = new Map<string, string>()
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) } })
saveChoice({ mode: 'battle3', way: 'ai', el: 'earth' })
assert.deepEqual(readChoice(), { mode: 'battle3', way: 'ai', el: 'earth' })
box.set(HUB_KEY, '{')
assert.deepEqual(readChoice(), start)

console.log('hub: ok')

// on a phone held sideways the elements stand on top of the row under them, however tall it gets ("Gale" lay over "Your
// Base" while they stood a fixed way up from the page's edge); measured in the built game by tools/shots/menu-overlap.cjs
const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL, how: string): string }
const low = readFileSync(new URL('./hub.ts', import.meta.url), 'utf8').split('@media (max-height:500px){')[1].split('\n}')[0]
assert.match(low, /\.ebhub-foot\{position:relative\}/)
assert.match(low, /\.ebhub-els\{position:absolute;[^}]*bottom:calc\(100% \+ \d+px\)/)
