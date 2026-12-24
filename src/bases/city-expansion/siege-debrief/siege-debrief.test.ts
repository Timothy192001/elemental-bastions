// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/siege-debrief/siege-debrief.test.ts
// Whole sieges on the real rules: the tracker's guesses against who really struck; then the pay and the words.
import assert from 'node:assert/strict'
import * as YUKA from 'yuka'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { endSiege, siegeFight } from '../../integration/stage2/fights.ts'
import { normalizeProfile } from '../../integration/stage2/profile.ts'
import { SiegeMatch } from '../../integration/stage3/match.ts'
import type { MatchOptions, SiegeSide } from '../../integration/stage3/types.ts'
import { yukaSteering, type YukaLib } from '../../siege/squads/index.ts'
import { buildDebrief, siegeRewards, type SiegeRewards } from './debrief.ts'
import { SiegeStatsTracker, type SiegeStats } from './siegeStatsTracker.ts'

const VERBOSE = !!(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.VERBOSE
const men = (id: string): MatchOptions['attackers'][number] => ({ id, troops: [{ role: 'vanguard', tier: 1, count: 3 }, { role: 'ranged', tier: 1, count: 2 }, { role: 'breacher', tier: 1, count: 1 }] })

interface Truth { cannon: number; foes: number }

/** Plays a siege to its end. `truth` is read off the match's own insides, which the tracker never sees. */
function play(side: SiegeSide, attacker: FactionId, defender: FactionId, seed: number, act: (m: SiegeMatch, t: SiegeStatsTracker, time: number) => void = () => {}, limit = 600): { s: SiegeStats; truth: Truth; m: SiegeMatch } {
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f', 'g', 'h'].map(men), wallLevel: 2, turretLevel: 4,
    player: side, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const truth: Truth = { cannon: 0, foes: 0 }
  const inside = m as unknown as { shoot(dt: number): void; wound(...a: unknown[]): boolean }
  const { shoot, wound } = inside
  let shooting = false
  inside.shoot = function (dt) { shooting = true; shoot.call(m, dt); shooting = false }
  inside.wound = function (...a) {
    const fell = wound.apply(m, a)
    if (fell && shooting) truth.cannon++
    return fell
  }
  const t = new SiegeStatsTracker(side)
  m.begin()
  for (let time = 0; time < limit && !m.result; time += 1 / 30) {
    act(m, t, time)
    m.step(1 / 30)
    t.update(m)
    m.events.length = 0
  }
  if (!m.result) m.retreat()
  t.update(m)
  const s = t.finish(m)
  assert.ok(s)
  truth.foes = m.own(side === 'attacker' ? 'defender' : 'attacker').total - m.own(side === 'attacker' ? 'defender' : 'attacker').left
  return { s: s as SiegeStats, truth, m }
}

// ---- cannon kills are the cannons' (Stage 1, where the truth can be read) ----
{
  let guessed = 0
  let real = 0
  let off = 0
  for (const [i, d] of FACTION_IDS.entries()) for (const seed of [3, 8]) {
    const { s, truth } = play('defender', FACTION_IDS[(i + 1) % 4], d, seed, (m) => { if (m.stage === 'inner') m.retreat() })
    if (VERBOSE) console.log(d, seed, 'cannon kills', s.cannons.kills, 'really', truth.cannon, 'others', s.others)
    guessed += s.cannons.kills
    real += truth.cannon
    off += Math.abs(s.cannons.kills - truth.cannon)
    assert.equal(s.cannons.kills + s.hero.ability + s.hero.blows + s.others >= truth.cannon, true)
  }
  assert.ok(real > 20, `the cannons fell too few to tell: ${real}`)
  assert.ok(off <= real * 0.15, `cannon kills ${guessed}, really ${real}, off by ${off}`)
}

// ---- the hero's kills are exact, by how they were made, and never counted twice ----
{
  let ability = 0
  let blows = 0
  const { s, truth } = play('defender', 'gale', 'stone', 5, (m, t, time) => {
    if (Math.floor(time * 30) % 20) return
    const at = m.heroTargets('defender').find((q) => !q.thing)
    if (!at) return
    const before = m.own('attacker').left
    m.strikeAt('defender', at.id, 60, 2, at.x, at.z + 1)
    const n = before - m.own('attacker').left
    const move = ability <= blows
    t.strike(n, move)
    if (move) ability += n
    else blows += n
  })
  assert.ok(ability > 0 && blows > 0, `the hero felled ${ability} and ${blows}`)
  assert.deepEqual([s.hero.ability, s.hero.blows], [ability, blows])
  if (!s.sections.some((x) => x.share <= 0)) assert.equal(ability + blows + s.cannons.kills + s.others, truth.foes, 'every fall has one cause')
}

// ---- an attacker's orders ----
{
  const { s } = play('attacker', 'flame', 'stone', 3, (m, t, time) => {
    if (time !== 0) return
    const r = m.command({ command: 'attack-wall', squads: ['a1', 'a2'] })
    assert.ok(r.ok)
    if (r.ok) t.ordered('attack-wall', r.squads, m.stage)
  })
  assert.equal(s.orders.done + s.orders.failed, 2, 'both squads arrived or fell')
  assert.ok(s.orders.done > 0, 'a squad reaches the wall')
  assert.equal(s.side, 'attacker')
  assert.ok(s.cannons.kills > 0 && s.soldiers.lost <= s.soldiers.deployed)
}
{
  // (one order on top of another before anybody got there is one order)
  const { s } = play('attacker', 'gale', 'tide', 3, (m, t, time) => {
    if (time > 0.1) return
    const r = m.command({ command: time === 0 ? 'flank-left' : 'flank-right', squads: ['a1'] })
    if (r.ok) t.ordered(time === 0 ? 'flank-left' : 'flank-right', r.squads, m.stage)
  }, 90)
  assert.ok(s.orders.done + s.orders.failed <= 1)
  assert.equal(s.reason, 'retreat')
}

// ---- a defender's ----
{
  const { s } = play('defender', 'flame', 'stone', 3, (m, t, time) => {
    if (time !== 0) return
    assert.equal(m.send('d1', 'left'), null)
    t.deployed('d1')
  })
  assert.deepEqual(s.orders, { done: 1, failed: 0 })
}

// ---- what it paid ----
const none: SiegeRewards = { gold: 0, skillPoints: 0, trophies: 0, notes: [] }
{
  const p0 = normalizeProfile(null, { resources: { gold: 0, essence: 0, shards: 0 }, hero: { level: 1, xp: 0 } } as unknown as Parameters<typeof normalizeProfile>[1], 0)
  const p = { ...p0, wallet: { ...p0.wallet, gold: 400 }, rating: { rating: 390, lossStreak: 0 } }
  const f = siegeFight(p, 'flame', 'attacker', { name: 'Test', rating: 400, seed: 4, faction: 'stone', skill: 'samurai' })
  let shards = 0
  const purse = { shards: () => shards, change: (by: number) => { shards += by; return true } }
  const won = endSiege(p, f, { outcome: 'win', damage: 0, destroyed: 1 }, 1, purse, makeRng(1))
  const r = siegeRewards(p, won.profile, won.lines)
  assert.equal(r.gold, won.profile.wallet.gold - 400)
  assert.ok(r.gold > 0 && r.trophies >= 20 && r.skillPoints >= 0)
  assert.ok(r.notes.includes('Up to Silver Stronghold'), r.notes.join())
  assert.ok(!r.notes.some((n) => /Trophies|gold$|Skill Point/.test(n)), r.notes.join())
  const lost = endSiege(p, f, { outcome: 'loss', damage: 0, destroyed: 0.2 }, 1, purse, makeRng(1))
  assert.ok(siegeRewards(p, lost.profile, lost.lines).trophies < 0)
}

// ---- the words ----
const base: SiegeStats = {
  side: 'defender', won: true, reason: 'troops-lost', seconds: 125, wall: 0.8, sections: [{ id: 'l', share: 1 }, { id: 'g', share: 0.4 }, { id: 'r', share: 1 }],
  cannons: { kills: 9, destroyed: 1, total: 4 }, hero: { ability: 5, blows: 2 }, others: 3, orders: { done: 3, failed: 1 }, soldiers: { lost: 4, deployed: 20 },
}
{
  const d = buildDebrief(base, none)
  assert.equal(d.kicker, 'City defense, 2:05')
  assert.equal(d.next, 'attack')
  assert.deepEqual(d.rows.map((r) => [r.id, r.value]), [['wall', '80%'], ['cannons', '9'], ['abilities', '5'], ['orders', '75%'], ['soldiers', '4']])
  assert.match(d.line, /cannons/)
  assert.equal(buildDebrief({ ...base, wall: 0.3 }, none).next, 'upgrade', 'a held but battered wall wants mending')
  assert.equal(buildDebrief({ ...base, won: false }, none).next, 'upgrade')
  assert.equal(buildDebrief({ ...base, won: false, side: 'attacker' }, none).next, 'base')
  assert.equal(buildDebrief(base, none, { attack: 'No soldiers left' }).next, 'base', 'a shut button is never the lit one')
  assert.equal(buildDebrief({ ...base, orders: { done: 0, failed: 0 } }, none).rows[3].value, 'None')
}
console.log('siege-debrief: ok')
