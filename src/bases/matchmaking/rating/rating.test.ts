import assert from 'node:assert/strict'
import { makeRng } from '../../core/index.ts'
import {
  LEAGUES, RATING, applyResult, expectedScore, getMatchBand, leagueFor, matchOffset, nextLeague, normalizeRating,
  ratingDelta, type RatingState,
} from './index.ts'

// Expected score: even is a coin toss, and the two sides add up to 1.
assert.equal(expectedScore(1000, 1000), 0.5)
assert.ok(Math.abs(expectedScore(1000, 1250) + expectedScore(1250, 1000) - 1) < 1e-9)
assert.ok(Math.abs(expectedScore(1400, 1000) - 10 / 11) < 1e-9)

// Wins: strong, and stronger against a stronger base.
assert.equal(ratingDelta(1000, 1000, true), 30)
assert.ok(ratingDelta(1000, 1150, true) > 30)
assert.ok(ratingDelta(1000, 850, true) < 30)
assert.equal(ratingDelta(3000, 0, true), RATING.win.min)
assert.equal(ratingDelta(0, 3000, true), RATING.win.max)

// Losses: a small part of a win, whoever it was against.
assert.equal(ratingDelta(1000, 1000, false), -8)
assert.equal(ratingDelta(3000, 0, false), -RATING.loss.max)
assert.equal(ratingDelta(0, 3000, false), -RATING.loss.min)
for (let opponent = 0; opponent <= 3000; opponent += 50) {
  const win = ratingDelta(1500, opponent, true)
  const loss = -ratingDelta(1500, opponent, false)
  assert.ok(loss > 0 && loss <= win * 0.6, `v ${opponent}: a loss of ${loss} is well under a win of ${win}`)
}

// The floor, with the real change reported.
assert.deepEqual(applyResult({ rating: 3, lossStreak: 0 }, 3, false), {
  rating: 0, lossStreak: 1, delta: -3, league: LEAGUES[0], promoted: false, demoted: false,
})
assert.equal(applyResult({ rating: 0, lossStreak: 4 }, 0, false).delta, 0)
assert.equal(applyResult({ rating: 0, lossStreak: 4 }, 0, true).rating > 0, true)

// The hidden offset: not for one loss, then a gentle step each, then no further.
assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 50].map(matchOffset), [0, 0, 40, 80, 120, 160, 200, 200, 200])

// The band: round the player, sliding down with the streak, never below the floor or empty.
assert.deepEqual(getMatchBand(1000, 0), { min: 850, max: 1150, target: 1000 })
assert.deepEqual(getMatchBand(1000), getMatchBand(1000, 1))
assert.deepEqual(getMatchBand(1000, 3), { min: 770, max: 1070, target: 920 })
assert.deepEqual(getMatchBand(0, 9), { min: 0, max: 150, target: 0 })
for (let rating = 0; rating <= 4000; rating += 75)
  for (let streak = 0; streak < 10; streak++) {
    const band = getMatchBand(rating, streak)
    const next = getMatchBand(rating, streak + 1)
    assert.ok(band.min >= RATING.floor && band.min <= band.target && band.target < band.max)
    assert.ok(next.target <= band.target && next.max <= band.max, 'one more loss never means a harder match')
  }

// An easier match given for a streak pays and costs what an even one does.
for (const streak of [2, 4, 8]) {
  const { target } = getMatchBand(1500, streak)
  assert.equal(ratingDelta(1500, target, true, streak), 30)
  assert.equal(ratingDelta(1500, target, false, streak), -8)
}

// The streak counts losses in a row, and a win clears it. The state handed in stays as it was.
const start: RatingState = { rating: 1000, lossStreak: 0 }
let s: RatingState = start
for (let i = 1; i <= 3; i++) {
  s = applyResult(s, s.rating, false)
  assert.equal(s.lossStreak, i)
}
assert.ok(s.rating >= 1000 - 3 * RATING.loss.max)
const back = applyResult(s, getMatchBand(s.rating, s.lossStreak).target, true)
assert.equal(back.lossStreak, 0)
assert.ok(back.rating > 1000, 'one win makes good three losses')
assert.deepEqual(start, { rating: 1000, lossStreak: 0 })

// Leagues: in order, each beginning exactly at its threshold.
assert.equal(LEAGUES[0].name, 'Bronze Bastion')
assert.equal(LEAGUES[0].min, RATING.floor)
assert.equal(LEAGUES[LEAGUES.length - 1].name, 'Grandmaster Citadel')
assert.equal(new Set(LEAGUES.map((l) => l.id)).size, LEAGUES.length)
LEAGUES.forEach((league, i) => {
  assert.equal(leagueFor(league.min), league)
  assert.equal(nextLeague(league.min), LEAGUES[i + 1] ?? null)
  if (i === 0) return
  assert.ok(league.min > LEAGUES[i - 1].min)
  assert.equal(leagueFor(league.min - 1), LEAGUES[i - 1])
  const up = applyResult({ rating: league.min - 1, lossStreak: 0 }, league.min, true)
  assert.ok(up.promoted && !up.demoted && up.league === league, `promoted to ${league.name}`)
  const down = applyResult({ rating: league.min, lossStreak: 0 }, league.min, false)
  assert.ok(down.demoted && !down.promoted && down.league === LEAGUES[i - 1], `down from ${league.name}`)
})
assert.equal(leagueFor(99999).id, 'grandmaster')

// A damaged save does no harm.
assert.equal(normalizeRating(NaN), 0)
assert.equal(normalizeRating(-50), 0)
assert.equal(normalizeRating(12.4), 12)
assert.deepEqual(getMatchBand(NaN, NaN), getMatchBand(0, 0))
assert.equal(applyResult({ rating: NaN, lossStreak: -3 }, NaN, false).lossStreak, 1)

// Nobody stalls: winning only 3 in 10 still climbs.
const rng = makeRng(28)
let climber: RatingState = { rating: 0, lossStreak: 0 }
for (let i = 0; i < 400; i++)
  climber = applyResult(climber, getMatchBand(climber.rating, climber.lossStreak).target, rng() < 0.3)
assert.ok(climber.rating > LEAGUES[1].min, `climbed to ${climber.rating}`)

console.log('bases rating: ok')
