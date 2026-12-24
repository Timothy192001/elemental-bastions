import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import { newTrainingGround } from '../training/index.ts'
import {
  AWAY, DEFENSE_KEY, LANE_IDS, PLAN, TRAP_KINDS, TRAP_SLOTS, agoText, awayLine, comeBack, currentDefense,
  defaultLayout, fitLayout, garrisonOf, loadDefense, markSeen, moveTroops, newDefenseState, normalizeAttack, posted,
  raidsWhileAway, readDefenseState, reserveOf, resolveAttacks, resolveDefense, saveSnapshot, setTrap, siegeResultOf,
  storeDefense, takeSnapshot, total, trapCount, trapLimit, unseen,
  type Attack, type DefenseLayout, type DefenseSnapshot, type LaneId, type TrapKind, type TrapSlot,
} from './index.ts'

const HOUR = 3_600_000
const NOW = 1_800_000_000_000
const troops = { guards: 16, callers: 8 }
const attack = (id: string, k = 1, over: Partial<Attack> = {}): Attack => {
  const each = { guards: Math.round(5 * k), callers: Math.round(3 * k) }
  return { id, at: NOW, attacker: 'Rival', by: 'player', faction: 'tide', lanes: { left: each, center: each, right: each }, ...over }
}

// ---- the layout ----
const camp = { ...newTrainingGround('flame'), troops: { 'flame-guard': 4, 'flame-caller': 2, 'tide-guard': 9 } }
assert.deepEqual(garrisonOf(null), { ...PLAN.watch })
assert.deepEqual(garrisonOf(camp), { guards: PLAN.watch.guards + 4, callers: PLAN.watch.callers + 2 }, 'its own soldiers only')

for (const level of [1, 4, 10]) {
  const l = defaultLayout(troops, level)
  assert.deepEqual(posted(l), troops, 'everybody has a place')
  assert.ok(trapCount(l) <= trapLimit(level))
  assert.deepEqual(fitLayout(l, troops, level), l, 'a good layout is left as it is')
}
assert.equal(trapLimit(1), 3)
assert.equal(trapLimit(10), 7)
assert.equal(trapLimit(Number.NaN), 3)

let l: DefenseLayout = defaultLayout(troops, 1)
const before = JSON.stringify(l)
assert.equal(setTrap(l, 'left-far', 'sinkpit', 1), l, 'no fourth trap at level 1')
assert.equal(setTrap(l, 'left-near', 'sinkpit', 1).traps['left-near'], 'sinkpit', 'a laid one can be changed')
assert.equal(trapCount(setTrap(l, 'left-far', 'sinkpit', 3)), 4)
assert.equal(trapCount(setTrap(l, 'left-near', null, 1)), 2)
assert.equal(moveTroops(l, 'left', 'guards', 1, troops), l, 'nobody left to send')
l = moveTroops(l, 'left', 'guards', -99, troops)
assert.equal(l.lanes.left.guards, 0)
assert.equal(reserveOf(l, troops).guards, 5)
l = moveTroops(l, 'center', 'guards', 99, troops)
assert.equal(reserveOf(l, troops).guards, 0)
assert.deepEqual(posted(l), troops)
assert.equal(JSON.stringify(defaultLayout(troops, 1)), before)

// Whatever comes out of storage is made to fit.
const wild = fitLayout({
  stance: 'nap', traps: { ...Object.fromEntries(TRAP_SLOTS.map((s) => [s, 'sinkpit'])), moon: 'sinkpit', 'left-far': 'bomb' },
  lanes: { left: { guards: 50, callers: -3 }, center: { guards: 'x' }, right: { guards: 10, callers: 1e9 } },
}, troops, 1)
assert.equal(wild.stance, 'lockdown')
assert.equal(trapCount(wild), 3)
assert.ok(!('moon' in wild.traps) && !wild.traps['left-far'])
assert.deepEqual(posted(wild), { guards: 16, callers: 8 })
for (const junk of [null, 7, 'x', [], {}]) assert.equal(total(posted(fitLayout(junk, troops, 1))), 0)

// ---- the fight ----
const base = takeSnapshot('stone', 3, troops)
const once = resolveDefense(base, attack('a1'))
assert.deepEqual(resolveDefense(base, attack('a1')), once, 'the same attack always ends the same')
assert.deepEqual(resolveDefense(JSON.parse(JSON.stringify(base)), JSON.parse(JSON.stringify(attack('a1')))), once, 'also after a trip as JSON')
assert.equal(once.seen, false)

const weak = resolveDefense(base, attack('w', 0.4))
assert.ok(weak.held && weak.destructionPct < 10 && weak.beaten === weak.attackers)
const strong = resolveDefense(base, attack('s', 4))
assert.ok(!strong.held && strong.destructionPct >= 60)
assert.equal(strong.events.at(-1)?.kind, 'fell')
assert.deepEqual(siegeResultOf(strong), { winner: 'attacker', defenderLevel: 3, destructionPct: strong.destructionPct })
assert.equal(siegeResultOf(weak).winner, 'defender')

// One road only: the others are quiet and their soldiers come to the Citadel.
const none = { guards: 0, callers: 0 }
const rush = resolveDefense(base, attack('r', 1, { lanes: { left: none, center: { guards: 15, callers: 6 }, right: none } }))
assert.equal(rush.lanes.left, 'quiet')
assert.equal(rush.lanes.center, 'broken')
assert.ok(rush.held && rush.events.some((e) => e.kind === 'citadel'))

type Change = (l: DefenseLayout) => DefenseLayout
/** How many of many mixed attacks a plan holds, and how much is ruined on average. */
function trial(change: Change, k: number, level = 1): { held: number; ruin: number } {
  let held = 0
  let ruin = 0
  let n = 0
  for (const own of FACTION_IDS) for (const faction of FACTION_IDS) for (let i = 0; i < 12; i++) {
    const s = takeSnapshot(own, level, troops)
    const snap: DefenseSnapshot = { ...s, layout: change(s.layout) }
    const share = [[1, 1, 1], [1.5, 1.5, 0], [0, 3, 0], [0.6, 1.8, 0.6]][i % 4]
    const lanes = {} as Record<LaneId, { guards: number; callers: number }>
    LANE_IDS.forEach((id, j) => { lanes[id] = { guards: Math.round(16 / 3 * k * share[j]), callers: Math.round(8 / 3 * k * share[j]) } })
    const r = resolveDefense(snap, attack(`t${i}`, 1, { faction, lanes }))
    assert.ok(r.destructionPct >= 0 && r.destructionPct <= 100 && r.seconds <= 240)
    assert.ok(r.beaten <= r.attackers && r.hurt.guards <= troops.guards && r.hurt.callers <= troops.callers)
    assert.equal(r.events.at(-1)?.kind, r.held ? 'held' : 'fell')
    held += Number(r.held)
    ruin += r.destructionPct
    n++
  }
  return { held: held / n, ruin: ruin / n }
}
const same: Change = (x) => x
const sally: Change = (x) => ({ ...x, stance: 'sally' })
assert.ok(trial(same, 1).held > 0.8, 'an even fight favours the walls')
assert.ok(trial(same, 1.6).held < 0.5, 'but numbers win')
assert.ok(trial(same, 1.3, 9).held > trial(same, 1.3, 1).held, 'a higher level holds more')
const inStance = [trial(same, 1.3).held, trial(sally, 1.3).held]
assert.ok(inStance.every((h) => h > 0.4 && h < 0.85), `both stances are worth choosing: ${inStance}`)
const noTraps: Change = (x) => ({ ...x, traps: {} })
assert.ok(trial(same, 1.3).held > trial(noTraps, 1.3).held, 'traps help')
const home: Change = (x) => ({ ...x, lanes: { left: none, center: none, right: none } })
assert.ok(trial(home, 1).ruin > trial(same, 1).ruin * 1.5, 'bare walls are ruined')
// a snare is best near the wall, where the callers reach
const allOf = (kind: TrapKind, spot: string): Change => (x) =>
  ({ ...x, traps: Object.fromEntries(LANE_IDS.map((id): [TrapSlot, TrapKind] => [`${id}-${spot}` as TrapSlot, kind])) })
assert.ok(trial(allOf('bramble-snare', 'near'), 1.3).held > trial(allOf('bramble-snare', 'far'), 1.3).held)
for (const kind of TRAP_KINDS) {
  const r = resolveDefense({ ...base, layout: allOf(kind, 'near')(base.layout) }, attack('k'))
  assert.ok(r.events.some((e) => e.kind === 'trap' && e.trap === kind))
}

// ---- attacks received ----
assert.equal(normalizeAttack(null), null)
assert.equal(normalizeAttack({ ...attack('x'), id: 'no spaces' }), null)
assert.equal(normalizeAttack({ ...attack('x'), faction: 'void' }), null)
assert.equal(normalizeAttack({ ...attack('x'), at: 'soon' }), null)
assert.equal(normalizeAttack({ ...attack('x'), lanes: {} }), null, 'nobody came')
const huge = normalizeAttack({ ...attack('x'), attacker: '  <b>Kai</b>  ', lanes: { left: { guards: 1e12, callers: 2.7 } } })
assert.equal(huge?.attacker, 'bKaib')
assert.deepEqual(huge?.lanes.left, { guards: PLAN.most, callers: 2 })

// ---- away and back ----
let s = newDefenseState(5)
assert.equal(comeBack(s, base, NOW).fresh.length, 0, 'nothing on a first visit')
s = comeBack(s, base, NOW).state
assert.equal(s.lastSeen, NOW)
assert.equal(comeBack(s, base, NOW + 60_000).fresh.length, 0, 'a minute is not away')
assert.equal(raidsWhileAway(NOW, NOW - HOUR, base, 5).length, 0, 'a clock set back brings nobody')

const day = comeBack(s, base, NOW + 24 * HOUR)
assert.equal(day.fresh.length, AWAY.mostRaids)
assert.ok(day.fresh.every((r) => r.at > NOW && r.at <= NOW + 24 * HOUR && r.by === 'raiders'))
assert.ok(day.fresh[0].at > day.fresh[1].at, 'newest first')
assert.equal(unseen(day.state), 3)
assert.equal(comeBack({ ...day.state, lastSeen: NOW }, base, NOW + 24 * HOUR).fresh.length, 0, 'no raid is fought twice')
assert.equal(comeBack(s, base, NOW + 24 * HOUR, [], false).fresh.length, 0, 'raids can be off')
// going out for half a year brings no more than a day does
assert.equal(raidsWhileAway(NOW, NOW + 4000 * HOUR, base, 5).length, AWAY.mostRaids)
// a new base holds most raids, not all of them
const start = takeSnapshot('gale', 1, garrisonOf(null))
let heldRaids = 0
for (let salt = 1; salt <= 100; salt++) heldRaids += comeBack({ ...newDefenseState(salt), lastSeen: NOW }, start, NOW + 24 * HOUR).fresh.filter((r) => r.held).length
assert.ok(heldRaids > 180 && heldRaids < 290, `raids held: ${heldRaids} of 300`)

// Another player's attack, delivered twice and with junk beside it, is one report.
const got = comeBack(s, base, NOW + HOUR / 4, [attack('p1'), attack('p1'), null, { id: 3 }])
assert.equal(got.fresh.length, 1)
assert.equal(got.fresh[0].by, 'player')
assert.equal(resolveAttacks(got.state, base, [attack('p1')], NOW).fresh.length, 0)
assert.equal(resolveAttacks(s, base, [attack('f', 1, { at: NOW + 9e9 })], NOW).fresh[0].at, NOW, 'none from the future')

// Seen, one by one and all together.
const first = markSeen(day.state, day.fresh[0].id)
assert.equal(unseen(first), 2)
assert.equal(unseen(markSeen(first)), 0)
const all = markSeen(first)
assert.equal(markSeen(all), all, 'nothing left to mark')

// Many reports: the newest stay.
let many = s
for (let i = 0; i < 30; i++) many = resolveAttacks(many, base, [attack(`m${i}`, 1, { at: NOW + i })], NOW + 99).state
assert.equal(many.reports.length, AWAY.keepReports)
assert.equal(many.reports[0].id, 'm29')

// The saved layout is what is fought with, and it follows the soldiers there are.
const mine: DefenseLayout = { ...base.layout, stance: 'sally' }
s = saveSnapshot(s, takeSnapshot('stone', 3, troops, mine))
assert.equal(currentDefense(s, 'stone', 3, null, PLAN.watch).layout.stance, 'sally')
assert.deepEqual(currentDefense(s, 'stone', 3, null, PLAN.watch).garrison, troops, 'unknown camp: the saved soldiers')
assert.deepEqual(posted(currentDefense(s, 'stone', 3, { guards: 2, callers: 1 }, PLAN.watch).layout), { guards: 2, callers: 1 })
assert.deepEqual(currentDefense(s, 'gale', 1, null, PLAN.watch).garrison, { ...PLAN.watch })

// ---- the store ----
const full = saveSnapshot(day.state, takeSnapshot('stone', 3, troops, mine))
assert.deepEqual(readDefenseState(JSON.parse(JSON.stringify(full))), full, 'comes back whole')
for (const junk of [null, 3, [], { reports: [null, { id: 'x' }], done: [1], saved: { stone: 4 } }]) {
  const r = readDefenseState(junk, 9)
  assert.ok(r.reports.length === 0 && r.done.length === 0 && r.lastSeen === null && r.salt === 9)
}
assert.equal(loadDefense().lastSeen, null, 'no storage: a fresh state')
assert.equal(storeDefense(full), false)
assert.deepEqual(loadDefense(), full, 'kept until the page closes')
const shelf = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v) }
assert.equal(storeDefense(full), true)
assert.ok(shelf.has(DEFENSE_KEY))
assert.deepEqual(loadDefense(), full)

// ---- words ----
assert.equal(awayLine([{ held: true }]), 'While you were away your base was attacked and held.')
assert.equal(awayLine([{ held: true }, { held: false }, { held: true }]), 'While you were away: 3 attacks, 2 held off.')
assert.equal(agoText(5 * 60_000), '5 min ago')
assert.equal(agoText(3 * HOUR), '3 h ago')
assert.equal(agoText(72 * HOUR), '3 days ago')

console.log('bases defense-async: ok')
