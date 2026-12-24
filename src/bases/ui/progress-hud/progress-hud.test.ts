// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/ui/progress-hud/progress-hud.test.ts
import assert from 'node:assert/strict'
import {
  LEAGUE_COLORS,
  PLAIN_LEAGUE_COLOR,
  PROGRESS_ITEMS,
  exactNumber,
  leagueColor,
  pointsBadge,
  progressCells,
  shortNumber,
  type ProgressHudState,
} from './index.ts'

// Short numbers: in full up to 9,999, then rounded down and never wider than five characters.
const SHORT: [number, string][] = [
  [0, '0'],
  [250, '250'],
  [9_999, '9,999'],
  [10_000, '10K'],
  [12_399, '12.3K'],
  [99_999, '99.9K'],
  [100_000, '100K'],
  [999_999, '999K'],
  [1_000_000, '1M'],
  [1_290_000, '1.2M'],
  [4_500_000_000, '4.5B'],
  [2_000_000_000_000, '2T'],
  [Number.MAX_SAFE_INTEGER, '999T+'],
  [12.9, '12'],
  [-5, '0'],
  [NaN, '0'],
  [Infinity, '0'],
]
for (const [n, text] of SHORT) {
  assert.equal(shortNumber(n), text, `${n}`)
  assert.ok(text.length <= 5, `${text} is short`)
}
assert.equal(exactNumber(1_234_567), '1,234,567')

// The Skill Points badge.
assert.equal(pointsBadge(0), '')
assert.equal(pointsBadge(-3), '')
assert.equal(pointsBadge(1), '+1')
assert.equal(pointsBadge(99), '+99')
assert.equal(pointsBadge(100), '99+')

// League colours: all different, and a league it does not know gets the plain one.
const colors = Object.values(LEAGUE_COLORS)
assert.equal(new Set([...colors, PLAIN_LEAGUE_COLOR]).size, colors.length + 1)
assert.equal(leagueColor('diamond'), LEAGUE_COLORS.diamond)
assert.equal(leagueColor('toString'), PLAIN_LEAGUE_COLOR)

// Every cell.
const state: ProgressHudState = {
  gold: 12_345,
  essence: 640,
  shards: 80,
  trophies: 1_420,
  league: { id: 'platinum', name: 'Platinum Palisade' },
  heroLevel: 12,
  skillPoints: 3,
  army: { ready: 18, capacity: 24 },
}
const cells = progressCells(state)
assert.deepEqual(Object.keys(cells), [...PROGRESS_ITEMS])
assert.deepEqual(PROGRESS_ITEMS.map((i) => cells[i].value), ['12.3K', '640', '80', '1,420', 'Lv 12', '18/24'])
assert.deepEqual(PROGRESS_ITEMS.map((i) => cells[i].spoken), [
  'Base Gold: 12,345',
  'Elemental Essence: 640',
  'Cosmetic Shards: 80',
  'Trophies: 1,420, Platinum Palisade',
  'Hero Level 12, 3 Skill Points to spend',
  'Ready Army: 18 of 24 soldiers',
])
assert.equal(progressCells({ ...state, skillPoints: 1 }).hero.spoken, 'Hero Level 12, 1 Skill Point to spend')
assert.equal(progressCells({ ...state, skillPoints: 0 }).hero.spoken, 'Hero Level 12')
assert.equal(progressCells({ ...state, heroLevel: NaN }).hero.value, 'Lv 1')
// A barracks can shrink under the army it holds.
assert.equal(progressCells({ ...state, army: { ready: 30, capacity: 12 } }).army.value, '30/12')

console.log('bases progress hud: ok')
