import assert from 'node:assert/strict'
import { arenaConfig, type ArenaModeId } from '../../bases/arena-gate/index.ts'
import { troopTotal } from '../../bases/army/roster/index.ts'
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { chooseFaction, loadBasesSave } from '../../bases/factions/save/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { arenaFight, endArena, endSiege, siegeFight, type BaseFight, type FightEnd } from '../../bases/integration/stage2/fights.ts'
import { HOUSING, PROFILE_KEY, PROFILE_VERSION, baseLevel, extraRoom, loadProfile, normalizeProfile, saveProfile, type Profile } from '../../bases/integration/stage2/profile.ts'
import { campOf, fromHub, openRanks, rosterOf, settleTime, toHub, upgrade } from '../../bases/integration/stage2/rules.ts'
import { freshProfile, heal, mirror } from '../../bases/integration/stage4/keep.ts'
import { queueTraining, soldiersOf } from '../../bases/training/index.ts'
import { Loop, Whereabouts, titleOf, type Stage } from './loop.ts'
import { STONE, bring, buildWing, change, changeWords, extraFor, holdings, payRaid, wingCost } from './rules.ts'
import { REPORT_KEY, changeProfile, heroMark, keepReport, loadReport, readReport } from './save.ts'
import { WayBack } from './way-back.ts'

const store = new Map<string, string>()
let full = false
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new Error('full'); store.set(k, v) },
  removeItem: (k: string) => void store.delete(k),
} })

const now = (): number => Date.now()
const load = (): Profile => settleTime(loadProfile(now()), now())
const purse = { shards: () => 0, change: () => true }
const end = (outcome: FightEnd['outcome'], destroyed = outcome === 'win' ? 1 : 0.4): FightEnd => ({ outcome, damage: 300, destroyed })
const FOE = { rating: 1000, seed: 7, faction: 'flame' as FactionId, name: 'Ashgate', skill: 'samurai' as const }
type Drawn = Parameters<typeof siegeFight>[3]
const siege = (p: Profile, side: 'attacker' | 'defender', f: FactionId = 'stone') => siegeFight(p, f, side, FOE as unknown as Drawn)
const arena = (mode: ArenaModeId, d: 'recruit' | 'master' = 'recruit') => arenaFight(arenaConfig(mode, d, 'stone'), makeRng(3))
const newGame = (f: FactionId = 'stone'): Profile => {
  store.clear()
  chooseFaction(f)
  return load()
}

// ---- what fights pay ----
{
  const p = newGame()
  const stone = (f: BaseFight, e: FightEnd) => extraFor(f, e, p, now()).stone
  assert.equal(stone(arena('1v1'), end('win')), STONE.arena)
  assert.ok(stone(arena('1v1'), end('win')) < stone(arena('2v2'), end('win')) && stone(arena('2v2'), end('win')) < stone(arena('3v3'), end('win')), 'bigger teams pay more')
  assert.ok(stone(arena('1v1', 'master'), end('win')) > stone(arena('1v1'), end('win')), 'and harder foes')
  assert.equal(stone(arena('1v1'), end('loss')), Math.round(STONE.arena * STONE.loss))
  assert.equal(stone(arena('training'), end('win')), 0, 'practice pays no stone')
  for (const f of [arena('1v1'), arena('3v3'), siege(p, 'attacker'), siege(p, 'defender')]) assert.deepEqual(extraFor(f, end('left'), p, now()), { stone: 0, beds: 0 }, 'leaving pays nothing')

  const at = (level: number, e: FightEnd) => extraFor({ ...siege(p, 'attacker'), level }, e, p, now())
  assert.deepEqual(at(1, end('win')), { stone: STONE.siege, beds: 1 })
  for (let l = 2; l <= 10; l++) assert.ok(at(l, end('win')).stone > at(l - 1, end('win')).stone, `level ${l} pays more`)
  assert.ok(at(3, end('win', 0.2)).stone < at(3, end('win', 1)).stone)
  assert.equal(at(3, end('loss')).beds, 0)
  assert.ok(at(3, end('loss', 0.9)).stone < at(3, end('win', 0)).stone, 'losing never pays better')
  assert.ok(at(NaN, end('win', NaN)).stone > 0)

  // the same duel over and over wears off, as its gold does
  let q = p
  for (let i = 0; i < 12; i++) q = endArena(q, arena('1v1'), end('win'), now(), purse).profile
  assert.ok(extraFor(arena('1v1'), end('win'), q, now()).stone < STONE.arena, 'grinding pays less')
  assert.equal(bring(p, { stone: 1e9, beds: 99 }).stone, HOUSING.mostStone)
  assert.equal(bring(p, { stone: 0, beds: 99 }).housing.beds, HOUSING.mostBeds)
  assert.equal(bring(p, { stone: 0, beds: 0 }), p)
}

// ---- the base and the army grow ----
for (const f of FACTION_IDS) {
  let p = newGame(f)
  const cap = openRanks(p, f).capacity
  assert.equal(cap, 20)
  assert.equal(buildWing(p), p, 'no stone, no wing')
  p = bring(p, { stone: wingCost(p)!, beds: 1 })
  p = buildWing(p)
  assert.equal(p.stone, 0)
  assert.equal(p.housing.wings, 1)
  assert.equal(openRanks(p, f).capacity, cap + HOUSING.perWing + 1, `${f}: the army has the room`)
  assert.equal(campOf(p, f).cap, openRanks(p, f).capacity, 'and the Training Ground trains up to it')
  while (wingCost(p) !== null) p = buildWing({ ...p, stone: HOUSING.mostStone })
  assert.equal(p.housing.wings, HOUSING.mostWings)
  assert.equal(buildWing(p), p)
  assert.equal(openRanks(bring(p, { stone: 0, beds: 99 }), f).capacity, cap + HOUSING.mostWings * HOUSING.perWing + HOUSING.mostBeds)
}
{
  let total = 0
  for (let i = 0; i < HOUSING.mostWings; i++) total += STONE.wing * STONE.wingGrowth ** i
  assert.ok(STONE.wing * STONE.wingGrowth ** (HOUSING.mostWings - 1) <= HOUSING.mostStone && total < 3000, 'every wing can be paid for')
}

// ---- the raid on the walkable city ----
{
  const p = newGame()
  const won = payRaid(p, 'stone', { held: true, waves: 1, gate: 1 }, now())
  const d = change(holdings(p, 'stone'), holdings(won, 'stone'))
  assert.ok(d.gold > 0 && d.essence > 0 && d.stone > 0 && d.cap === 1, JSON.stringify(d))
  assert.deepEqual(won.rating, p.rating, 'no trophies: nobody was matched')
  const lost = change(holdings(p, 'stone'), holdings(payRaid(p, 'stone', { held: false, waves: 0.4, gate: 0 }, now()), 'stone'))
  assert.deepEqual([lost.gold, lost.essence, lost.cap], [0, 0, 0])
  assert.ok(lost.stone > 0 && lost.stone < d.stone)
  assert.equal(payRaid(p, 'stone', { held: false, waves: 0, gate: 0 }, now()).stone, 0)
  let q = p
  for (let i = 0; i < 20; i++) q = payRaid({ ...q, wallet: p.wallet }, 'stone', { held: true, waves: 1, gate: 1 }, now())
  assert.ok(q.wallet.gold - p.wallet.gold < d.gold, 'raid after raid pays less')
}

// ---- the whole way round, through the calls the game makes ----
function table() {
  let fight: { state: string; what: BaseFight } | null = null
  const log: string[] = []
  const pay = (e: FightEnd): void => {
    if (fight?.state !== 'running') return
    fight.state = 'over'
    const { what } = fight
    saveProfile((what.kind === 'arena' ? endArena(load(), what, e, now(), purse) : endSiege(load(), what, e, now(), purse, makeRng(5))).profile)
  }
  const stage: Stage = {
    info: () => ({ fight }),
    load,
    finish: (_end, e) => pay(e),
    home(left) {
      if (!fight) return false
      pay(left)
      fight = null
      log.push('base')
      return true
    },
    open: () => (log.push('base'), true),
    close: () => void log.push('close'),
  }
  return { stage, log, begin: (what: BaseFight) => (fight = { state: 'running', what }) }
}
const line = { hidden: false, textContent: 'Your base: +40 gold' }
const screen = { querySelector: () => line } as unknown as HTMLElement
{
  newGame()
  const { stage, log, begin } = table()
  let opens = true
  const own = stage.finish
  const loop = new Loop(stage, { toCity: (f) => (log.push(`city ${f}`), opens) })
  for (const m of ['menu', 'city', 'siege']) loop.at.moved(m)

  // train a soldier and raise the vault, attack, win
  const [guard] = soldiersOf('stone')
  const h = toHub(load(), 'stone')
  const order = queueTraining(h.camps.stone!, guard.id, h.resources)
  if (!order.ok) throw new Error(order.reason)
  saveProfile(fromHub(load(), 'stone', { ...h, resources: order.resources, camps: { stone: order.ground } }))
  assert.ok(changeProfile((p) => upgrade(p, 'citadel-vault')))
  assert.equal(changeProfile((p) => p), false)
  const before = load()
  begin(siege(before, 'attacker'))
  stage.finish(screen, end('win'))
  const after = load()
  assert.ok(after.wallet.gold > before.wallet.gold && after.stone > 0 && after.housing.beds === 1)
  assert.match(line.textContent, /^Your base: \+40 gold, \+\d+ stone, \+1 army cap$/)
  const paid = store.get(PROFILE_KEY)
  stage.finish(screen, end('win'))
  assert.equal(load().stone, after.stone, 'paid once')
  assert.ok(paid)

  // the report waits for the way home, through a reload too
  const r = loadReport()!
  assert.equal(r.title, 'Attack won')
  assert.equal(r.gained.gold, after.wallet.gold - before.wallet.gold)
  assert.equal(r.gained.stone, after.stone)
  assert.ok(stage.home(end('left')))
  assert.deepEqual(log, ['base', 'close', 'city stone'], 'who set out on foot comes back on foot')
  assert.equal(load().stone, after.stone)

  // from the base's own screen: back to that screen. And if there is no city to be had, that one too
  log.length = 0
  for (const m of ['menu', 'base', 'duel']) loop.at.moved(m)
  begin(arena('1v1'))
  stage.finish(screen, end('win'))
  stage.home(end('left'))
  assert.deepEqual(log, ['base'])
  assert.equal(loadReport()!.gained.stone, load().stone, 'two fights, one report')
  opens = false
  log.length = 0
  loop.at.moved('city')
  begin(siege(load(), 'defender'))
  stage.home(end('left'))
  assert.deepEqual(log, ['base', 'close', 'city stone', 'base'])
  assert.equal(stage.home(end('left')), false, 'a match that was not the base\'s')

  // raids: once each
  const raid = { raid: { over: true, phase: 'held', wave: 5 }, city: { walls: { parts: [{ kind: 'gate', hp: 50, maxHp: 100 }] } } } as unknown as CityDefense
  const s = load().stone
  loop.raid({ raid: { over: false } } as unknown as CityDefense, () => 'stone')
  assert.equal(load().stone, s)
  loop.raid(raid, () => 'stone')
  const held = load().stone
  assert.ok(held > s)
  loop.raid(raid, () => 'stone')
  assert.equal(load().stone, held)
  loop.dispose()
  assert.equal(stage.finish, own, 'and it takes itself off')
}
{
  const w = new Whereabouts()
  for (const m of ['menu', 'city', 'base', 'menu', 'duel']) w.moved(m)
  assert.equal(w.city, true, 'the search at the gate lies over the city')
  for (const m of ['menu', 'city', 'menu', 'base', 'duel']) w.moved(m)
  assert.equal(w.city, false)
  assert.equal(titleOf(arena('2v2'), 'loss'), 'Arena 2v2 lost')
  assert.equal(titleOf(siege(load(), 'defender'), 'win'), 'Defense held')
}

// ---- reload ----
{
  newGame('tide')
  changeProfile((p) => buildWing(bring(upgrade({ ...p, wallet: { ...p.wallet, gold: 900, essence: 150 } }, 'citadel-vault'), { stone: 100, beds: 3 })))
  saveProfile(endSiege(load(), siege(load(), 'attacker', 'tide'), end('win'), now(), purse, makeRng(5)).profile)
  const was = load()
  assert.ok(troopTotal(rosterOf(was, 'tide').troops) > 0, 'recruits joined')
  const again = normalizeProfile(JSON.parse(store.get(PROFILE_KEY)!), loadBasesSave(), now())
  assert.deepEqual(holdings(again, 'tide'), holdings(was, 'tide'), 'purse, stone, army and cap are back')
  assert.deepEqual([again.levels, again.housing, again.stone], [was.levels, { wings: 1, beds: 3 }, 40])
  assert.equal(loadBasesSave().faction, 'tide')
  assert.equal(loadBasesSave().base.level, baseLevel(was))
  assert.equal(JSON.parse(store.get(PROFILE_KEY)!).version, PROFILE_VERSION)

  // damaged, or gone: from the second copy
  for (const bad of ['{"stone":12', '', 'null']) {
    mirror()
    store.set(PROFILE_KEY, bad)
    assert.equal(heal(), true)
    assert.deepEqual(holdings(load(), 'tide'), holdings(was, 'tide'), `from ${JSON.stringify(bad)}`)
    saveProfile(load())
  }

  // version 1 had neither stone nor housing; nonsense is held inside its limits
  const { stone: _s, housing: _h, ...old } = was
  const v1 = normalizeProfile({ ...old, version: 1 }, loadBasesSave(), now())
  assert.deepEqual([v1.stone, extraRoom(v1), v1.levels], [0, 0, was.levels])
  for (const junk of [{ stone: -5, housing: 7 }, { stone: 'x', housing: { wings: NaN, beds: -1 } }, { stone: Infinity, housing: null }]) {
    const j = normalizeProfile({ ...was, ...junk }, loadBasesSave(), now())
    assert.deepEqual([j.stone, extraRoom(j)], [0, 0], JSON.stringify(junk))
  }
  assert.equal(extraRoom(normalizeProfile({ ...was, housing: { wings: 1e9, beds: 1e9 } }, loadBasesSave(), now())), HOUSING.mostWings * HOUSING.perWing + HOUSING.mostBeds)

  // no room on the device: it lasts until the page closes, and is stored as soon as it can be
  full = true
  assert.equal(changeProfile((p) => bring(p, { stone: 5, beds: 0 })), false)
  assert.equal(load().stone, was.stone + 5)
  full = false
  assert.equal(changeProfile((p) => bring(p, { stone: 5, beds: 0 })), true)
  assert.equal(JSON.parse(store.get(PROFILE_KEY)!).stone, was.stone + 10)

  // a new game starts from nothing
  freshProfile(load().cosmetics)
  assert.deepEqual([load().stone, extraRoom(load())], [0, 0])
}

// ---- the report ----
{
  store.clear()
  const gained = { gold: 1240, essence: -3, stone: 30, army: 1, cap: 1, level: 1 }
  assert.deepEqual(changeWords(gained), ['+1,240 gold', '\u22123 essence', '+30 stone', '+1 soldier', '+1 army cap', 'Hero level +1'])
  keepReport({ faction: 'gale', title: 'City held', gained })
  assert.deepEqual(readReport(store.get(REPORT_KEY)!), { faction: 'gale', title: 'City held', gained, hero: heroMark(load()) })
  for (const bad of [null, '', '{', '[]', '7', JSON.stringify({ version: 2, faction: 'gale', title: 'x', gained }), JSON.stringify({ version: 1, faction: 'mud', title: 'x', gained })]) assert.equal(readReport(bad), null, String(bad))
  assert.equal(readReport(JSON.stringify({ version: 1, faction: 'gale', title: 'x', gained: { gold: 'x' } }))!.gained.gold, 0)
  keepReport(null)
  assert.equal(loadReport(), null)
  full = true
  keepReport({ faction: 'gale', title: 'City held', gained })
  keepReport({ faction: 'gale', title: 'City held', gained })
  assert.equal(loadReport()!.gained.stone, 60, 'with no storage it is kept until the page closes')
  full = false
}
// ---- the city opens a second time ----
for (const usual of [undefined, (): void => {}]) {
  const proto: { onBeforeRender?: () => void } = usual ? { onBeforeRender: usual } : {}
  const way = new WayBack(proto as ConstructorParameters<typeof WayBack>[0])
  let was: (() => void) | undefined
  const guest = (): void => was?.()
  for (let visit = 0; visit < 3; visit++) {
    way.outside()
    was = proto.onBeforeRender
    proto.onBeforeRender = guest
    way.opened()
    const wrapped = proto.onBeforeRender
    proto.onBeforeRender = () => wrapped()
    proto.onBeforeRender()
    // the guest leaves first and cannot take itself off; whoever wrapped it puts it back
    was = undefined
    proto.onBeforeRender = wrapped
    way.outside()
    assert.equal(proto.onBeforeRender, usual, `visit ${visit}`)
    assert.equal(Object.hasOwn(proto, 'onBeforeRender'), !!usual)
  }
  // somebody else's stays
  const other = (): void => {}
  proto.onBeforeRender = other
  way.outside()
  way.outside()
  assert.equal(proto.onBeforeRender, other)
}
console.log('one-player-loop-rewards ok')
