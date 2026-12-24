import assert from 'node:assert/strict'
import {
  MASTERY, addXp, award, challenge, earnedPoints, freshness, heatNow, levelPoints, levelProgress, newMastery,
  normalizeMastery, resetPoints, skillPoints, spendPoints, streakBonus, xpToNext,
  type Mastery, type MasteryActivity, type MasteryGain,
} from './index.ts'

const VERBOSE = !!(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.VERBOSE
const MAX = MASTERY.maxLevel
const MIN = 60_000
const T0 = 1_000_000_000
const duel = (foeLevel: number, won = true, size: '1v1' | '2v2' | '3v3' = '1v1'): MasteryActivity => ({ kind: 'duel', size, foeLevel, won })
const siege = (tier: number, won = true, side: 'attack' | 'defense' = 'attack'): MasteryActivity => ({ kind: 'siege', side, tier, won })
const drill = (difficulty: number, score = 1): MasteryActivity => ({ kind: 'training', difficulty, score })
const gain = (level: number, a: MasteryActivity): MasteryGain => award(newMastery(level), a, T0).gain
/** The same thing `n` times, `every` ms apart; the level is held so only the guard changes the reward. */
const repeat = (level: number, a: MasteryActivity, n: number, every: number): { m: Mastery; gains: MasteryGain[] } => {
  let m = newMastery(level)
  const gains: MasteryGain[] = []
  for (let i = 0; i < n; i++) {
    const r = award(m, a, T0 + i * every)
    gains.push(r.gain)
    m = { ...r.mastery, level, xp: 0 }
  }
  return { m, gains }
}

// The curve: every level costs more than the last, and the top one nothing.
for (let l = 2; l < MAX; l++) assert.ok(xpToNext(l) > xpToNext(l - 1), `level ${l} costs more`)
assert.equal(xpToNext(1), 100)
assert.equal(xpToNext(MAX), 0)

// One level, exactly and one short of it.
assert.equal(addXp(newMastery(), xpToNext(1) - 1).level, 1)
{
  const m = addXp(newMastery(), xpToNext(1))
  assert.deepEqual([m.level, m.xp, skillPoints(m)], [2, 0, 1])
}

// Many levels at once, the rest carried over, and the same as in small steps.
{
  const big = xpToNext(1) + xpToNext(2) + xpToNext(3) + 7
  const m = addXp(newMastery(), big)
  assert.deepEqual([m.level, m.xp, skillPoints(m)], [4, 7, 3])
  let small = newMastery()
  for (let i = 0; i < big; i++) small = addXp(small, 1)
  assert.deepEqual(small, m)
  // Through an award too: one siege takes a new hero up more than one level.
  const r = award(newMastery(), siege(3), T0)
  assert.ok(r.gain.levels >= 2, `${r.gain.levels} levels`)
  assert.equal(r.mastery.level, 1 + r.gain.levels)
  assert.equal(r.gain.skillPoints, skillPoints(r.mastery))
  assert.deepEqual(addXp(newMastery(), r.gain.xp).xp, r.mastery.xp, 'the XP told is the XP put in')
}

// Skill Points by level: one each, two more at every tenth.
assert.equal(levelPoints(1), 0)
assert.equal(levelPoints(9), 8)
assert.equal(levelPoints(10), 11)
assert.equal(levelPoints(MAX), 59)

// The top level: XP stops, never past 50, but insight still gives points until its own limit.
{
  const m = addXp(newMastery(), 1e9)
  assert.deepEqual([m.level, m.xp, levelProgress(m), skillPoints(m)], [MAX, 0, 1, 59])
  assert.deepEqual(addXp(m, 5000), m)
  const edge = { ...newMastery(MAX - 1), xp: xpToNext(MAX - 1) - 1 }
  const up = award(edge, siege(10), T0)
  assert.deepEqual([up.mastery.level, up.mastery.xp, up.gain.xp, up.gain.levels], [MAX, 0, 1, 1])
  const r = award(m, siege(10), T0)
  assert.equal(r.gain.xp, 0)
  assert.ok(r.gain.insight > 0)
  let long = m
  for (let i = 0; i < 1000; i++) long = award(long, siege(10), T0 + i * 1440 * MIN).mastery
  assert.equal(long.level, MAX)
  assert.equal(earnedPoints(long), 59 + MASTERY.insight.mostPoints)
}

// Insight turns into a Skill Point the moment it is full, with no level gained.
{
  const m = { ...newMastery(40), insight: MASTERY.insight.perPoint - 1 }
  const r = award(m, duel(40), T0)
  assert.deepEqual([r.gain.levels, r.gain.skillPoints], [0, 1])
}

// Spending: only what is there, only whole points, and the hero passed in is left alone.
{
  const m = newMastery(5)
  assert.equal(skillPoints(m), 4)
  const a = spendPoints(m, 3)
  if (!a) throw new Error('3 of 4 points can be spent')
  assert.equal(skillPoints(a), 1)
  assert.equal(skillPoints(m), 4)
  assert.equal(spendPoints(a, 2), null)
  for (const bad of [0, -1, 0.5, NaN, Infinity]) assert.equal(spendPoints(m, bad), null, `cost ${bad}`)
  assert.equal(spendPoints(newMastery()), null)
  // Earning goes on from there, and a reset gives everything back.
  const later = addXp(a, xpToNext(5))
  assert.equal(skillPoints(later), 2)
  assert.equal(skillPoints(resetPoints(later)), 5)
}

// Rewards: bigger duels, harder drills and better scores pay more; a loss pays some; an attack more than a defense.
assert.equal(gain(20, duel(20)).xp, 100)
assert.ok(gain(20, duel(20, true, '2v2')).xp > gain(20, duel(20)).xp)
assert.ok(gain(20, duel(20, true, '3v3')).xp > gain(20, duel(20, true, '2v2')).xp)
assert.ok(gain(20, duel(20, false)).xp > 0 && gain(20, duel(20, false)).xp < gain(20, duel(20)).xp)
assert.ok(gain(20, drill(5)).xp > gain(20, drill(1)).xp)
assert.ok(gain(20, drill(3, 0.5)).xp < gain(20, drill(3)).xp)
assert.equal(gain(20, drill(3, 0)).xp, 0)
assert.ok(gain(20, siege(4)).xp > gain(20, siege(4, true, 'defense')).xp)
assert.ok(gain(20, siege(4, true, 'defense')).xp > gain(20, duel(20, true, '3v3')).xp, 'an even siege beats any even duel')

// A higher tier always pays more, whatever the hero's level, for winners and losers.
for (const level of [1, 10, 25, 49])
  for (const won of [true, false])
    for (let t = 2; t <= MASTERY.siege.topTier; t++) {
      const [lo, hi] = [gain(level, siege(t - 1, won)), gain(level, siege(t, won))]
      assert.ok(hi.xp > lo.xp && hi.insight > lo.insight, `level ${level} tier ${t} won ${won}`)
    }

// Challenge: 1 for an equal, rising all the way, and even the weakest foe pays something.
assert.ok(Math.abs(challenge(20, 20) - 1) < 1e-9)
assert.ok(gain(49, duel(1)).xp > 0 && gain(49, siege(1, false)).insight > 0)
for (let f = 2; f <= MAX; f++) assert.ok(challenge(20, f) > challenge(20, f - 1) && challenge(20, f) < 2)

// Repeated easy duels: less each time, in small steps, never nothing.
{
  const { m, gains } = repeat(30, duel(15), 60, 3 * MIN)
  assert.equal(gains[0].freshness, 1)
  for (let i = 1; i < gains.length; i++) {
    const step = gains[i - 1].freshness - gains[i].freshness
    assert.ok(step > -1e-9 && step < 0.15, `step ${i}: ${step}`)
    assert.ok(gains[i].xp > 0)
  }
  assert.ok(gains[59].freshness < 0.25, `${gains[59].freshness}`)
  assert.equal(m.streak, 0, 'easy wins make no streak')
  // Even duels at the same pace stay well above them, and strong foes hardly tire.
  const even = repeat(30, duel(30), 60, 3 * MIN).gains[59].freshness
  const hard = repeat(30, duel(45), 60, 3 * MIN).gains[59].freshness
  assert.ok(even > 2 * gains[59].freshness, `${even}`)
  assert.ok(hard > 0.95, `${hard}`)
  // A break brings it back, and the other tracks never tired.
  const at = T0 + 59 * 3 * MIN
  assert.ok(award(m, duel(15), at + 6 * 60 * MIN).gain.freshness > 0.98)
  assert.equal(award(m, siege(6), at).gain.freshness, 1)
}

// High tiers against low ones, siege after siege.
{
  const low = repeat(30, siege(1), 20, 8 * MIN).gains[19]
  const high = repeat(30, siege(8), 20, 8 * MIN).gains[19]
  assert.ok(high.freshness > 0.95 && low.freshness < 0.6, `${high.freshness} ${low.freshness}`)
  assert.ok(high.xp > 10 * low.xp)
}

// Drills tire too.
assert.ok(repeat(10, drill(1), 60, MIN).gains[59].freshness < 0.2)

// Losing on purpose to strong foes never pays better than an honest even loss, and tires the same.
{
  const thrown = repeat(20, duel(50, false), 20, MIN).gains
  const even = repeat(20, duel(20, false), 20, MIN).gains
  assert.deepEqual(thrown, even)
}

// Streaks: grow with each worthy win toward the limit, unbothered by drills, gone at a loss.
{
  assert.equal(streakBonus(0), 0)
  assert.equal(streakBonus(1), 0)
  for (let s = 2; s < 30; s++) assert.ok(streakBonus(s) > streakBonus(s - 1) && streakBonus(s) < MASTERY.streak.most)
  let m = newMastery(30)
  let last = 0
  for (let i = 0; i < 5; i++) {
    const r = award(m, siege(8), T0 + i * 1440 * MIN)
    assert.ok(r.gain.xp > last, 'each win in a row pays more')
    last = r.gain.xp
    m = { ...r.mastery, level: 30, xp: 0 }
  }
  assert.equal(m.streak, 5)
  m = award(m, drill(2), T0).mastery
  m = award(m, duel(5), T0).mastery
  assert.equal(m.streak, 5, 'kept by an easy win, not made longer')
  const lost = award(m, siege(8, false), T0)
  assert.deepEqual([lost.mastery.streak, lost.gain.streakBonus], [0, 0])
}

// Heat halves over its half-life; a clock set back changes nothing.
{
  const h = { value: 10, at: T0 }
  assert.equal(heatNow(h, T0 + MASTERY.grind.halfLifeMs), 5)
  assert.equal(heatNow(h, T0 - 1e9), 10)
  assert.equal(freshness(0), 1)
  assert.ok(freshness(1e6) >= MASTERY.grind.floor)
}

// Awarding leaves the hero passed in alone.
{
  const m = newMastery(7)
  const before = JSON.stringify(m)
  award(m, siege(5), T0)
  assert.equal(JSON.stringify(m), before)
}

// Stored values: a real one comes back whole, a broken one is made safe.
{
  const { m } = repeat(12, duel(12), 5, MIN)
  assert.deepEqual(normalizeMastery(JSON.parse(JSON.stringify(m))), m)
  for (const bad of [null, undefined, 'x', 5, [], {}]) assert.deepEqual(normalizeMastery(bad), newMastery())
  const n = normalizeMastery({ level: 999, xp: 50, insight: 1e12, spent: 1e9, streak: -3, heat: { duel: { value: NaN, at: 'x' } } })
  assert.deepEqual([n.level, n.xp, n.streak, skillPoints(n)], [MAX, 0, 0, 0])
  assert.deepEqual(n.heat.duel, { value: 0, at: 0 })
  assert.ok(normalizeMastery({ level: 3, xp: 1e9 }).xp < xpToNext(3))
  const odd = award(newMastery(5), duel(NaN), T0).mastery
  assert.ok(Number.isFinite(odd.xp) && Number.isFinite(odd.heat.duel.value))
}

// The whole way: even play to 50 takes a few hundred activities, not dozens or thousands.
{
  let m = newMastery()
  let n = 0
  while (m.level < MAX && n < 5000) {
    const tier = Math.max(1, Math.round(m.level / MASTERY.siege.levelsPerTier))
    const a = n % 3 === 0 ? siege(tier, n % 2 === 0) : duel(m.level, n % 2 === 0)
    m = award(m, a, T0 + n * 8 * MIN).mastery
    n++
  }
  if (VERBOSE) console.log(`level ${MAX} after ${n} activities, ${earnedPoints(m)} points`)
  assert.ok(n > 200 && n < 1500, `${n} activities`)
}
console.log('hero mastery: ok')
