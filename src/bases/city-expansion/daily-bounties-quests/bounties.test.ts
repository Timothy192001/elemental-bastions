// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/daily-bounties-quests/bounties.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, FACTION_NAMES } from '../../core/index.ts'
import { planCityDetails } from '../../integration/city-details/plan.ts'
import * as YUKA from 'yuka'
import { distanceToPolygon, polygonsOverlap } from '../../layout/index.ts'
import { SiegeMatch } from '../../integration/stage3/match.ts'
import { generateAiBase } from '../../matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../siege/squads/index.ts'
import { createBountyBoardProp, findBoardSpot } from './boardProp.ts'
import { waitText } from './bountyBoardModal.ts'
import { BOUNTY_KINDS, BOUNTY_POOLS, bountiesFor, bountyById, dayKey, untilNextDay, type BountyDef } from './bountyGenerator.ts'
import { BOARD, addProgress, boardViews, claimable, entryKey, markClaimed, normalizeBoard, rollBoard, EMPTY_BOARD, type BountyReport, type BountyState } from './bountyRules.ts'
import { BOUNTIES_KEY, claimBounty, onBounties, readBounties, reportBounties, type BountyPurse } from './bountyStore.ts'
import { FLIP_COUNTER, MatchBountyWatch, SiegeBountyWatch } from './bountyWatch.ts'

const VERBOSE = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VERBOSE
const dayAt = (i: number): string => dayKey(new Date(2026, 0, 1 + i))
const finish = (b: BountyDef): BountyReport => ({ metric: b.metric, n: b.goal, factions: b.faction && [b.faction] })

// ---- the day's three ------------------------------------------------------------------------------------------------
{
  const all = BOUNTY_KINDS.flatMap((k) => BOUNTY_POOLS[k])
  assert.equal(new Set(all.map((b) => b.id)).size, all.length)
  for (const b of all) assert.ok(b.goal > 0 && b.reward.gold > 0 && b.reward.shards > 0, b.id)
  assert.deepEqual(bountiesFor('2026-12-24'), bountiesFor('2026-12-24'))
  const seen = new Set<string>()
  let before: string[] = []
  for (let i = 0; i < 800; i++) {
    const ids = bountiesFor(dayAt(i)).map((b) => b.id)
    assert.deepEqual(bountiesFor(dayAt(i)).map((b) => b.kind), [...BOUNTY_KINDS])
    for (const id of ids) {
      assert.ok(!before.includes(id), `${id} two days running, ${dayAt(i)}`)
      seen.add(id)
    }
    before = ids
  }
  assert.equal(seen.size, all.length, 'every bounty comes up')
  assert.equal(untilNextDay(new Date(2026, 4, 5, 23, 59, 0)), 60_000)
  assert.equal(waitText(59_000), 'less than a minute')
  assert.equal(waitText(312 * 60_000), '5 h 12 min')
}

// ---- progress, a new day, what is owed ------------------------------------------------------------------------------
{
  const s = rollBoard(EMPTY_BOARD, dayAt(0))
  const [def] = bountiesFor(dayAt(0))
  const none = addProgress(s, [{ ...finish(def), n: Number.NaN }])
  assert.equal(none.state, s, 'nothing counted, nothing changed')
  const a = addProgress(s, [{ ...finish(def), n: def.goal + 50 }])
  assert.equal(a.state.today[0].n, def.goal, 'never past the goal')
  assert.deepEqual(a.met.map((b) => b.id), [def.id])
  assert.deepEqual(addProgress(a.state, [finish(def)]).met, [], 'met once')

  assert.equal(rollBoard(a.state, dayAt(0)), a.state)
  const next = rollBoard(a.state, dayAt(1))
  assert.deepEqual(next.owed.map((e) => e.id), [def.id], 'a finished bounty waits past midnight')
  assert.ok(next.today.every((e) => e.n === 0))
  assert.equal(rollBoard(next, dayAt(0)), next, 'a clock set back deals no day twice')
  assert.equal(rollBoard({ ...next, day: '2031-01-01' }, dayAt(1)).day, dayAt(1), 'a clock that was years ahead heals')

  const key = entryKey(next.owed[0])
  const got = markClaimed(next, key)
  assert.equal(got.owed.length, 0)
  assert.equal(markClaimed(got, key), got)
  assert.equal(markClaimed(s, entryKey(s.today[0])), s, 'unfinished: nothing to collect')

  let many: BountyState = s
  for (let i = 0; i < 9; i++) many = rollBoard(addProgress(many, bountiesFor(dayAt(i)).map(finish)).state, dayAt(i + 1))
  assert.equal(many.owed.length, BOARD.owed)
  assert.deepEqual(normalizeBoard(JSON.parse(JSON.stringify(many))), many, 'survives storage')

  for (const bad of [null, 7, 'x', [], { day: 'soon' }, { day: '2026-13-45' }]) assert.equal(normalizeBoard(bad), EMPTY_BOARD)
  const mended = normalizeBoard({ day: dayAt(0), today: [{ day: dayAt(0), id: def.id, n: 1e9 }, { id: 'nope' }, null], owed: [{ day: dayAt(0), id: def.id, n: 0 }] })
  assert.equal(mended.today.length, 3)
  assert.equal(mended.today[0].n, def.goal)
  assert.deepEqual(mended.owed, [])
  assert.equal(boardViews(mended)[0].state, 'done')
}

// ---- the store ------------------------------------------------------------------------------------------------------
{
  const kept = new Map<string, string>()
  let full = false
  ;(globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full')
      kept.set(k, v)
    },
  }
  const now = new Date(2026, 0, 1, 12)
  const defs = bountiesFor(dayKey(now))
  const paid: string[] = []
  let room = 1000
  let pays = true
  const purse: BountyPurse = { room: () => room, pay: (r) => pays && !!paid.push(`${r.gold}/${r.shards}`) }
  let told = 0
  const stop = onBounties(() => told++)

  readBounties(now)
  assert.equal(kept.size, 0, 'looking writes nothing')
  assert.deepEqual(reportBounties(defs.map(finish), now), defs)
  assert.equal(told, 1)
  const [one, two, three] = readBounties(now).today.map(entryKey)
  room = 0
  assert.deepEqual(claimBounty(one, purse, now), { ok: false, why: 'vault-full' })
  room = 1000
  pays = false
  assert.deepEqual(claimBounty(one, purse, now), { ok: false, why: 'not-paid' })
  assert.ok(claimable(readBounties(now), one), 'a payment that failed can be tried again')
  pays = true
  assert.ok(claimBounty(one, purse, now).ok)
  assert.deepEqual(claimBounty(one, purse, now), { ok: false, why: 'nothing' })
  assert.deepEqual(paid, [`${defs[0].reward.gold}/${defs[0].reward.shards}`])
  assert.ok(JSON.parse(kept.get(BOUNTIES_KEY)!).today[0].claimed)
  full = true
  assert.ok(claimBounty(two, purse, now).ok)
  assert.deepEqual(claimBounty(two, purse, now), { ok: false, why: 'nothing' }, 'no room on the device: still only once')
  full = false
  assert.ok(claimBounty(three, purse, now).ok)
  kept.set(BOUNTIES_KEY, '{damaged')
  assert.equal(readBounties(now).today.length, 3)
  stop()
}

// ---- reading a match ------------------------------------------------------------------------------------------------
{
  const zero = { hits: 0, rowOn: false, guards: 0, flips: 4, kills: 0 }
  const w = new MatchBountyWatch(zero)
  const metrics = (dt: number, s: Partial<typeof zero>): string[] => w.step(dt, { ...zero, ...s }).map((r) => `${r.metric}:${r.n}`)
  assert.deepEqual(metrics(0.1, { hits: 1, rowOn: true }), [], 'a blow without a flip')
  assert.deepEqual(metrics(0.1, { hits: 1, rowOn: true, flips: 5 }), [])
  assert.deepEqual(metrics(0.5, { hits: 2, rowOn: true, flips: 5 }), ['flip-counters:1'])
  assert.deepEqual(metrics(0.1, { hits: 3, rowOn: true, flips: 5 }), ['combos:1'], 'one counter a flip')
  assert.deepEqual(metrics(0.1, { hits: 1, flips: 6 }), [])
  assert.deepEqual(metrics(0.1, { hits: 1, rowOn: true, flips: 6 }), ['flip-counters:1'], 'a new row at the same number')
  metrics(0.1, { hits: 1, rowOn: true, flips: 7 })
  assert.deepEqual(metrics(FLIP_COUNTER + 0.1, { hits: 2, rowOn: true, flips: 7 }), [], 'too late')
  assert.deepEqual(metrics(0.1, { hits: 2, rowOn: true, flips: 7, guards: 2, kills: 3 }), ['guards:2', 'kills:3'])
}
{
  const stone = { attacker: 'flame', defender: 'stone' } as const
  const hold = new SiegeBountyWatch({ side: 'defender', ...stone })
  const storm = new SiegeBountyWatch({ side: 'attacker', ...stone })
  const cannon = { from: 'turrets', e: { type: 'hit' } }
  assert.deepEqual(hold.hear(cannon).map((r) => r.metric), ['cannon-hits'])
  assert.deepEqual(storm.hear(cannon), [], 'the enemy\'s cannons are not yours')
  assert.deepEqual(hold.hear({ from: 'champion', e: { type: 'fell', kind: 'defender' } }), [], 'your own champion')
  assert.equal(hold.hear({ from: 'champion', e: { type: 'fell', kind: 'attacker' } })[0].metric, 'champions-felled')
  const won = storm.finish(true)
  assert.deepEqual(storm.finish(true), [], 'one end a siege')
  assert.deepEqual(new SiegeBountyWatch({ side: 'attacker', ...stone }).finish(false), [])
  assert.deepEqual(hold.finish(true).map((r) => r.metric), ['sieges-won', 'sieges-held'])
  const day = Array.from({ length: 60 }, (_, i) => dayAt(i)).find((d) => bountiesFor(d).some((b) => b.id === 'win-stone'))!
  assert.deepEqual(addProgress(rollBoard(EMPTY_BOARD, day), won).met.map((b) => b.id), ['win-stone'])
  assert.deepEqual(addProgress(rollBoard(EMPTY_BOARD, day), [{ ...won[0], factions: ['flame', 'gale'] }]).met, [])
  assert.match(bountyById('win-stone')!.title, new RegExp(FACTION_NAMES.stone))
}

// ---- the siege's real events: each siege bounty can be earned, and in a few sieges at most ----------------------------
{
  const most = new Map<string, number>()
  for (const [i, attacker] of FACTION_IDS.entries()) {
    const defender = FACTION_IDS[(i + 1) % 4]
    const attack = generateAiBase(800, 90 + i, attacker)
    const base = generateAiBase(800, 11 + i, defender)
    const m = new SiegeMatch({
      seed: 11 + i, attacker, defender, attackers: attack.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
      player: null, trophies: { attack: 800, defend: 800 }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    const watch = (['attacker', 'defender'] as const).map((side) => ({ side, w: new SiegeBountyWatch({ side, attacker, defender }), got: new Map<string, number>() }))
    m.begin()
    for (let t = 0; t < 600 && !m.result; t += 1 / 30) {
      m.step(1 / 30)
      for (const x of m.events) for (const { w, got } of watch) for (const r of w.hear(x)) got.set(r.metric, (got.get(r.metric) ?? 0) + r.n)
      m.events.length = 0
    }
    for (const { side, w, got } of watch) {
      for (const r of w.finish(m.result!.winner === side)) got.set(r.metric, 1)
      for (const [k, n] of got) most.set(k, Math.max(n, most.get(k) ?? 0))
    }
  }
  for (const kind of ['defense', 'siege'] as const) for (const b of BOUNTY_POOLS[kind]) {
    assert.ok((most.get(b.metric) ?? 0) * 3 >= b.goal, `${b.id}: at best ${most.get(b.metric) ?? 0} of ${b.goal} in one siege`)
  }
  if (VERBOSE) console.log(JSON.stringify([...most]))
}

// ---- the board in every city ----------------------------------------------------------------------------------------
for (const f of FACTION_IDS) {
  const plan = planCityDetails(f)
  const spot = findBoardSpot(plan.layout, plan.taken, plan.points)
  assert.ok(spot, `${f}: no place for the board`)
  if (!spot) continue
  assert.ok(plan.taken.every((s) => !polygonsOverlap(s, spot.area)), f)
  assert.ok(distanceToPolygon(spot.area, spot.point.x, spot.point.z) > 0.5, 'the reader does not stand in it')
  const prop = createBountyBoardProp(f)
  prop.setReady(true)
  assert.equal(prop.object.children.length, 2)
  prop.dispose()
}
console.log('daily bounties: all good')
