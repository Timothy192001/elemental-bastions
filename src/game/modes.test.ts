import { CAP, ORDER, STAT, type ElementId } from './elements.ts'
import { matchStatus, rivalTarget } from './sim.ts'
import {
  DEFAULT_MODE,
  MODES,
  MODE_ORDER,
  TEAM_ORDER,
  TEAM_SETUPS,
  bastionOut,
  canReinforce,
  canRespawn,
  enemiesOf,
  enemyBastion,
  freshView,
  getMode,
  hostile,
  isModeId,
  modeStatus,
  neighbours,
  BEND_RIVAL,
  normalizeSetup,
  objectiveLine,
  reinforceEvery,
  teamsFor,
  type MatchSetup,
  type MatchView,
  type TeamSetup,
  armyCaps,
  armyScale,
  armySizesFor,
  FIELD_MAX,
  normalizeArmy,
  scaledBots,
  sideCount,
  sidesLocked,
  modeOnMap,
  isDuelMode,
  usesDepth,
  lastChoices,
} from './modes.ts'
import { endScreen } from './flow.ts'
import { xpForMatch } from './account.ts'

function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg || 'assertion failed')
}
function equal<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) throw new Error(`${msg ?? 'equal'}: expected ${String(expected)} but got ${String(actual)}`)
}

const siege = MODES.siege
const setup = (teams: TeamSetup, ally: ElementId = 'earth'): MatchSetup => ({ mode: 'siege', teams, ally })
/** A view with some cores broken and (optionally) some bastions' troops wiped out. */
const view = (player: ElementId, broken: ElementId[] = [], s: MatchSetup = setup('ffa'), wiped: ElementId[] = []): MatchView => {
  const v = freshView(siege, normalizeSetup(s, player), player)
  for (const id of broken) v.cores[id] = { hp: 0, alive: false }
  for (const id of wiped) {
    v.troops[id] = 0
    v.fielded[id] = 0
  }
  return v
}

// every listed mode exists, ids match their keys, names are unique, each allows some team setup
{
  assert(MODE_ORDER.includes(DEFAULT_MODE), 'default mode is listed')
  const names = new Set<string>()
  for (const id of MODE_ORDER) {
    equal(MODES[id].id, id, 'mode id matches its key')
    assert(MODES[id].name.length > 0 && MODES[id].blurb.length > 0, `${id} has a name and blurb`)
    assert(!names.has(MODES[id].name), `${id} name is unique`)
    names.add(MODES[id].name)
    assert(MODES[id].teams.length > 0, `${id} allows a team setup`)
  }
  equal(Object.keys(MODES).length, MODE_ORDER.length, 'every mode is in the picker order')
  equal(TEAM_ORDER.length, Object.keys(TEAM_SETUPS).length, 'every team setup is in the picker order')
}

// unknown or old saved ids fall back to the default mode
{
  equal(getMode('siege'), siege, 'known id')
  equal(getMode('conquest-old'), MODES[DEFAULT_MODE], 'unknown id')
  equal(getMode(undefined), MODES[DEFAULT_MODE], 'missing id')
  equal(getMode(42), MODES[DEFAULT_MODE], 'wrong type')
  assert(!isModeId('toString'), 'prototype keys are not modes')
}

// Bastion Siege numbers: the pre-modes game, plus a 40-troop pool per bastion
{
  equal(siege.name, 'Bastion Siege', 'name')
  equal(siege.respawnDelay, STAT.respawn, 'respawn delay')
  equal(siege.timeLimit, null, 'no time limit')
  equal(siege.bots.cap, CAP.soldiers, 'soldier cap')
  equal(siege.bots.start, 4, 'starting soldiers')
  equal(siege.bots.pool, 40, 'troop pool')
  equal(siege.bots.firstWave, 11, 'first wave')
  equal(siege.bots.playerEvery, 14, 'player reinforcements')
  equal(siege.bots.rivalEvery, 10, 'rival reinforcements')
  const s = siege.systems
  assert(s.cores && s.building && s.summon && s.ore, 'siege keeps cores, building, summon, ore')
  assert(!s.posts && !s.tickets, 'siege has no posts or tickets')
  equal(siege.teams.join(), 'ffa,duo,solo', 'siege offers every team setup')
}

// neighbours: the two bastions beside you, never the one across the middle
{
  equal(neighbours('earth').join(), 'fire,air', 'earth')
  equal(neighbours('fire').join(), 'earth,water', 'fire')
  equal(neighbours('air').join(), 'earth,water', 'air')
  equal(neighbours('water').join(), 'fire,air', 'water')
}

// setups: saved junk becomes a valid setup; an ally that is not a neighbour becomes the first neighbour
{
  const d = normalizeSetup(null, 'earth')
  equal(d.mode, 'siege', 'default mode')
  equal(d.teams, 'ffa', 'default teams')
  equal(d.ally, 'fire', 'default ally')
  equal(normalizeSetup({ teams: 'duo', ally: 'air' }, 'earth').ally, 'air', 'neighbour ally kept')
  equal(normalizeSetup({ teams: 'duo', ally: 'water' }, 'earth').ally, 'fire', 'far ally replaced')
  equal(normalizeSetup({ teams: 'duo', ally: 'earth' }, 'earth').ally, 'fire', 'self ally replaced')
  equal(normalizeSetup({ teams: 'teams-of-3' }, 'earth').teams, 'ffa', 'unknown teams')
  equal(normalizeSetup({ mode: 'gone', teams: 'solo' }, 'fire').teams, 'solo', 'teams kept when mode falls back')
  equal(d.weather, 'clear', 'default weather')
  equal(normalizeSetup({ weather: 'rain' }, 'earth').weather, 'rain', 'weather kept')
  equal(normalizeSetup({ weather: 'snow' }, 'earth').weather, 'clear', 'unknown weather')
}

// teams: who is on whose side
{
  const ffa = teamsFor(setup('ffa'), 'fire')
  equal(new Set(ORDER.map((id) => ffa[id])).size, 4, 'ffa: four teams')
  equal(ffa.fire, 0, 'player team is 0')
  const duo = teamsFor(setup('duo', 'water'), 'fire')
  assert(!hostile(duo, 'fire', 'water'), 'duo: ally')
  assert(hostile(duo, 'fire', 'earth') && hostile(duo, 'fire', 'air'), 'duo: enemies')
  assert(!hostile(duo, 'earth', 'air'), 'duo: the enemies are allies of each other')
  const solo = teamsFor(setup('solo'), 'fire')
  for (const id of ORDER) if (id !== 'fire') assert(hostile(solo, 'fire', id), `solo: ${id} is an enemy`)
  assert(!hostile(solo, 'earth', 'water') && !hostile(solo, 'air', 'water'), 'solo: the three are allied')
  equal(enemiesOf(view('fire', [], setup('duo', 'water'))).join(), 'earth,air', 'enemiesOf duo')
}

// free-for-all win / lose agrees with sim.matchStatus in every core combination while troops last
{
  for (const player of ORDER) {
    for (let mask = 0; mask < 16; mask++) {
      const broken = ORDER.filter((_, i) => mask & (1 << i))
      const v = view(player, broken)
      const expected = matchStatus(ORDER.map((id) => ({ faction: id, hp: v.cores[id].hp, player: id === player })))
      equal(modeStatus(siege, v), expected, `${player} with ${broken.join(',') || 'none'} broken`)
    }
  }
}

// troops: a bastion is out once its troops are spent AND its last soldier is down
{
  const v = view('fire')
  v.troops.earth = 0
  assert(!bastionOut(v, 'earth'), 'troops spent but soldiers still standing')
  v.fielded.earth = 0
  assert(bastionOut(v, 'earth'), 'troops spent and nobody standing')
  equal(modeStatus(siege, view('fire', ['earth'], setup('ffa'), ['air', 'water'])), 'win', 'mix of broken cores and wiped troops wins')
  equal(modeStatus(siege, view('fire', [], setup('ffa'), ['fire'])), 'play', 'your own troops running out never loses')
  equal(modeStatus(siege, view('fire', ['fire'], setup('ffa'), ['earth', 'air', 'water'])), 'lose', 'your core falling loses')
}

// team setups: only enemies need to be knocked out; an ally falling does not lose you the match
{
  const duo = setup('duo', 'water')
  equal(modeStatus(siege, view('fire', ['earth', 'air'], duo)), 'win', 'duo: both enemies broken')
  equal(modeStatus(siege, view('fire', ['earth'], duo, ['air'])), 'win', 'duo: one broken, one wiped')
  equal(modeStatus(siege, view('fire', ['water'], duo)), 'play', 'duo: ally down, match goes on')
  equal(modeStatus(siege, view('fire', ['earth', 'water'], duo)), 'play', 'duo: one enemy left')
  const solo = setup('solo')
  equal(modeStatus(siege, view('fire', ['earth', 'air'], solo)), 'play', 'solo: one enemy left')
  equal(modeStatus(siege, view('fire', ['earth', 'air', 'water'], solo)), 'win', 'solo: all three out')
}

// objective line
{
  equal(objectiveLine(siege, view('fire')), 'Break the rival cores. Ashmark must stand.', 'ffa start (unchanged)')
  equal(objectiveLine(siege, view('fire', ['earth'])), 'Stoneward fallen. 2 still stand.', 'ffa one down (unchanged)')
  equal(objectiveLine(siege, view('fire', ['earth', 'water'])), 'Stoneward and Tidecrest fallen. 1 still stands.', 'ffa two down')
  equal(objectiveLine(siege, view('fire', [], setup('ffa'), ['air'])), 'Galehorn fallen. 2 still stand.', 'wiped troops count as fallen')
  equal(objectiveLine(siege, view('fire', ['earth', 'air', 'water'])), 'Ashmark holds the field.', 'all down')
  equal(objectiveLine(siege, view('fire', ['fire'])), 'Ashmark has fallen.', 'own core')
  equal(objectiveLine(siege, view('fire', [], setup('duo', 'water'))), 'With Tidecrest, break Stoneward and Galehorn. Ashmark must stand.', 'duo start')
  equal(objectiveLine(siege, view('fire', [], setup('solo'))), 'Alone against three. Break the rival cores. Ashmark must stand.', 'solo start')
  equal(objectiveLine(siege, view('fire', ['water'], setup('duo', 'water'))), 'With Tidecrest, break Stoneward and Galehorn. Ashmark must stand.', 'duo ally down')
}

// enemyBastion: matches sim.rivalTarget in a free-for-all; never picks an ally
{
  for (const f of ORDER) {
    for (let mask = 0; mask < 16; mask++) {
      const broken = ORDER.filter((_, i) => mask & (1 << i))
      const v = view('earth', broken)
      const living = Object.fromEntries(ORDER.map((id) => [id, v.cores[id].alive])) as Record<ElementId, boolean>
      equal(enemyBastion(f, v), rivalTarget(f, living), `ffa ${f} with ${broken.join(',') || 'none'} broken`)
    }
  }
  for (const player of ORDER) {
    for (const ally of neighbours(player)) {
      const v = view(player, [], setup('duo', ally))
      for (const f of ORDER) {
        const t = enemyBastion(f, v)
        assert(t !== null && hostile(v.teams, f, t), `duo ${player}+${ally}: ${f} marches on an enemy`)
      }
    }
  }
  const solo = view('fire', [], setup('solo'))
  for (const f of ORDER) if (f !== 'fire') equal(enemyBastion(f, solo), 'fire', `solo: ${f} marches on the player`)
  equal(enemyBastion('fire', view('fire', ['earth', 'air', 'water'], setup('solo'))), null, 'nobody left')
}

// respawn: after the delay, only while the home core stands
{
  equal(canRespawn(siege, view('air'), 'air', STAT.respawn - 0.01), false, 'too early')
  equal(canRespawn(siege, view('air'), 'air', STAT.respawn), true, 'on time')
  equal(canRespawn(siege, view('air', ['air']), 'air', 99), false, 'core gone')
  equal(canRespawn(siege, view('air', [], setup('ffa'), ['air']), 'air', 99), true, 'troops spent: the captain still comes back')
}

// reinforcements: player's bastion every 14 s, others every 10 s; none once the core breaks or troops run out
{
  equal(reinforceEvery(siege, 'water', 'water'), 14, 'player bastion')
  equal(reinforceEvery(siege, 'earth', 'water'), 10, 'other bastion')
  equal(canReinforce(siege, view('water'), 'earth'), true, 'standing core')
  equal(canReinforce(siege, view('water', ['earth']), 'earth'), false, 'broken core')
  const v = view('water')
  equal(v.troops.earth, 36, 'starting army comes out of the pool')
  v.troops.earth = 0
  equal(canReinforce(siege, v, 'earth'), false, 'troops spent')
}

// Army size (step 3): fighters per side, shared by a side's bastions, the player's captain counted.
{
  const siege = MODES.siege
  equal(normalizeSetup(null, 'earth').army, 'standard', 'standard by default')
  equal(normalizeSetup({ army: 25 }, 'earth').army, 25)
  equal(normalizeSetup({ army: 99 }, 'earth').army, 'standard', 'unknown size')
  // never more than FIELD_MAX on the field
  for (const t of ['ffa', 'duo', 'solo'] as const) {
    for (const a of armySizesFor(t)) if (a !== 'standard') assert(a * sideCount(t) <= FIELD_MAX, `${t} ${a}`)
    equal(normalizeArmy(1000, t), 'standard')
  }
  // standard keeps the old numbers exactly
  const std = armyCaps(siege, normalizeSetup({ teams: 'solo' }, 'earth'), 'earth')
  for (const id of ORDER) equal(std[id], CAP.soldiers, `standard cap ${id}`)
  assert(scaledBots(siege, armyScale(std, siege)) === siege.bots, 'standard bots unchanged')
  const total = (caps: Record<ElementId, number>, player: ElementId, ids: readonly ElementId[]) =>
    ids.reduce((n, id) => n + caps[id] + (id === player ? 1 : 0), 0)
  // free-for-all at 25: each bastion is a side of 25
  const ffa = armyCaps(siege, normalizeSetup({ teams: 'ffa', army: 25 }, 'fire'), 'fire')
  for (const id of ORDER) equal(total(ffa, 'fire', [id]), 25, `ffa side ${id}`)
  // 1 v 3 at 25: 25 against 25
  if (armySizesFor('solo').includes(25)) {
    const solo = armyCaps(siege, normalizeSetup({ teams: 'solo', army: 25 }, 'fire'), 'fire')
    equal(total(solo, 'fire', ['fire']), 25, 'your side')
    equal(total(solo, 'fire', ORDER.filter((o) => o !== 'fire')), 25, 'their side')
  }
  // 2 v 2 at 50 (if allowed): each side 50, split over its two bastions
  if (armySizesFor('duo').includes(50)) {
    const setup = normalizeSetup({ teams: 'duo', army: 50 }, 'earth')
    const duo = armyCaps(siege, setup, 'earth')
    equal(total(duo, 'earth', ['earth', setup.ally]), 50, 'your side')
    equal(total(duo, 'earth', ORDER.filter((o) => o !== 'earth' && o !== setup.ally)), 50, 'their side')
  }
  // bigger armies: more troops, faster (but not frantic) reinforcements, a bigger opening
  const big = scaledBots(siege, armyScale(ffa, siege))
  assert(big.cap >= 24 && big.pool > siege.bots.pool && big.start > siege.bots.start)
  assert(big.rivalEvery < siege.bots.rivalEvery && big.rivalEvery >= 0.7)
  equal(scaledBots(MODES.conquest, 5).pool, MODES.conquest.bots.pool, 'Conquest troops stay unlimited')
  // a duel has no soldiers: 0 of them, not NaN
  for (const mode of Object.values(MODES)) {
    const k = armyScale(armyCaps(mode, normalizeSetup({ mode: mode.id }, 'earth'), 'earth'), mode)
    assert(Number.isFinite(k) && Object.values(scaledBots(mode, k)).every(Number.isFinite), `${mode.id}: every number of its army is one`)
  }
}

// ---- Two-sided maps and Last Stand (8.8 / 9.2) ----
{
  // the Ruined Plain is an arena for Last Stand only: any mode asked for there is Last Stand, 2 v 2
  equal(sidesLocked('siege', 'ruined-plain'), true)
  equal(sidesLocked('siege', 'bastions'), false)
  equal(sidesLocked('stand', 'bastions'), true)
  for (const id of ORDER) {
    for (const teams of TEAM_ORDER) {
      const s = normalizeSetup({ mode: 'conquest', teams, ally: 'water', map: 'ruined-plain' }, id)
      equal(s.mode, 'stand', `${id} ${teams}: the arena plays Last Stand`)
      equal(s.teams, 'duo', `${id} ${teams}: 2 v 2 in the arena`)
      assert(s.ally !== id, `${id}: an ally that is not you`)
      const t = teamsFor(s, id)
      equal(ORDER.filter((o) => t[o] === 0).length, 2, `${id}: two cities on your side`)
    }
  }
  // the first map keeps every team setup
  equal(normalizeSetup({ mode: 'siege', teams: 'ffa', map: 'bastions' }, 'earth').teams, 'ffa')

  // Last Stand: 2 v 2, standard army, the horde goes for the Heartstone (the player's city)
  const setup = normalizeSetup({ mode: 'stand', teams: 'ffa', army: 100, map: 'ruined-plain' }, 'air')
  equal(setup.mode, 'stand')
  equal(setup.teams, 'duo')
  assert(setup.ally !== 'air')
  equal(setup.army, 'standard')
  const mode = getMode('stand')
  const view = freshView(mode, setup, 'air')
  view.stand = { status: 'break', line: 'Hold the Heartstone. First wave in 12' }
  for (const foe of ORDER.filter((o) => o !== 'air' && o !== setup.ally)) equal(enemyBastion(foe, view), 'air', 'the horde marches on the Heartstone')
  equal(modeStatus(mode, view), 'play')
  equal(objectiveLine(mode, view), 'Hold the Heartstone. First wave in 12')
  equal(canRespawn(mode, view, 'air', 99), false, 'heroes come back by revive, not by timer')
  view.stand.status = 'won'
  equal(modeStatus(mode, view), 'win')
  view.stand.status = 'wave'
  view.cores.air = { hp: 0, alive: false }
  equal(modeStatus(mode, view), 'lose', 'the Heartstone broken')
  view.cores.air = { hp: 100, alive: true }
  view.stand.status = 'lost'
  equal(modeStatus(mode, view), 'lose')
  // no reinforcements for the heroes
  equal(canReinforce(mode, freshView(mode, setup, 'air'), 'air'), false)

  // end screen and experience
  const rec = { mode: 'stand' as const, win: false, seconds: 300, kills: 20, deaths: 2, damage: 900, cores: 0, postsTaken: 0, ticketsLeft: 0, ticketsStart: 0, bastion: 'Galehorn', className: 'Samurai', waves: 4, revives: 3 }
  const end = endScreen(rec, '')
  equal(end.title, '4 waves held')
  assert(end.rows.some((r) => r.label === 'Waves held' && r.value === '4 / 10'))
  assert(end.rows.some((r) => r.label === 'Teammates revived' && r.value === '3'))
  equal(xpForMatch({ won: false, kills: 20, seconds: 300, cores: 0, posts: 0, waves: 4 }), 40 + 4 * 30 + 20 * 2)
}

// Fortress Siege (10.6): only on a fortress map, your side against theirs, the Throne decides it
{
  const a = MODES.assault
  equal(a.win, 'throne')
  equal(a.respawn, 'spawns')
  assert(MODE_ORDER.includes('assault'))
  assert(!modeOnMap('assault', 'bastions') && !modeOnMap('assault', 'ruined-plain'), 'no fortress, no Fortress Siege')
  assert(modeOnMap('assault', 'hollow-citadel'))
  assert(!modeOnMap('siege', 'hollow-citadel') && !modeOnMap('conquest', 'hollow-citadel'), 'the citadel only plays Fortress Siege')
  // asking for it elsewhere falls back; picking the citadel plays it
  equal(normalizeSetup({ mode: 'assault', map: 'bastions' }, 'fire').mode, DEFAULT_MODE)
  const s = normalizeSetup({ mode: 'siege', map: 'hollow-citadel', teams: 'ffa', army: 100 }, 'earth')
  equal(s.mode, 'assault')
  equal(s.teams, 'duo', 'your side v theirs')
  equal(s.army, 'standard', 'the war band sets its own numbers')
  assert(sidesLocked('assault', 'hollow-citadel'))
  const v = freshView(a, s, 'earth')
  v.tickets = [150, 9999]
  equal(modeStatus(a, v), 'play')
  v.assault = { status: 'play', line: 'Take the redoubt.' }
  equal(objectiveLine(a, v), 'Take the redoubt.')
  assert(canRespawn(a, v, 'earth', 99))
  equal(canRespawn(a, v, 'earth', 0.1), false, 'the respawn wait still counts')
  v.assault.status = 'won'
  equal(modeStatus(a, v), 'win')
  v.assault.status = 'play'
  v.tickets[0] = 0
  equal(modeStatus(a, v), 'lose', 'out of tickets')
  equal(canRespawn(a, v, 'earth', 99), false)
  v.tickets[0] = 40
  v.assault.status = 'lost'
  equal(modeStatus(a, v), 'lose', 'out of time')
  const end = endScreen({ mode: 'assault', win: true, seconds: 900, kills: 120, deaths: 3, damage: 9000, cores: 1, postsTaken: 0, ticketsLeft: 88, ticketsStart: 150, bastion: 'Fire Bastion', className: 'Samurai', lines: 5, bandLost: 30, why: 'throne' }, '')
  equal(end.title, 'The Hollow Throne is broken')
  assert(end.rows.some((r) => r.label === 'Lines taken' && r.value === '5 / 5'))
  assert(end.rows.some((r) => r.label === 'War band fallen' && r.value === '30'))
  const lost = endScreen({ mode: 'assault', win: false, seconds: 1500, kills: 50, deaths: 9, damage: 3000, cores: 0, postsTaken: 0, ticketsLeft: 20, ticketsStart: 150, bastion: 'Fire Bastion', className: 'Samurai', lines: 2, bandLost: 70, why: 'time' }, '')
  equal(lost.kicker, 'Out of time')
}

// combat-depth 35: Duel: always the Ruined Plain's courtyard, free-for-all, rounds / opponent normalized; won / lost from the view
{
  const d = normalizeSetup({ mode: 'duel', map: 'bastions', duel: { foe: 'rival-water', rounds: 5, standoff: false } }, 'fire')
  equal(d.mode, 'duel')
  equal(d.map, 'ruined-plain')
  equal(d.teams, 'ffa')
  equal(d.duel?.foe, 'rival-water')
  equal(d.duel?.rounds, 5)
  equal(d.duel?.standoff, false)
  equal(d.duel?.dojo, null)
  const bad = normalizeSetup({ mode: 'duel', duel: { foe: 'lava', rounds: 4, dojo: 'peril5s' } }, 'fire')
  equal(bad.duel?.foe, ORDER.find((e) => e !== 'fire'))
  equal(bad.duel?.rounds, 3)
  equal(bad.duel?.dojo, 'peril5s')
  const duel = getMode('duel')
  const v = freshView(duel, d, 'fire')
  equal(modeStatus(duel, v), 'play')
  equal(modeStatus(duel, { ...v, duel: { status: 'won', line: '' } }), 'win')
  equal(modeStatus(duel, { ...v, duel: { status: 'lost', line: '' } }), 'lose')
}

// Trial: the Duel's rules on its own field, always under its own clear sky (17 Dec), never the Dojo
{
  const t = normalizeSetup({ mode: 'trial', map: 'bastions', weather: 'mist', duel: { foe: 'water', rounds: 1, dojo: 'stand' } }, 'earth')
  equal(t.mode, 'trial')
  equal(t.map, 'drowned-field')
  equal(t.weather, 'clear')
  equal(t.duel?.dojo, null)
  equal(normalizeSetup({ mode: 'trial', weather: 'random' }, 'fire').weather, 'clear')
  // the Duel keeps the weather that was picked
  equal(normalizeSetup({ mode: 'duel', weather: 'mist' }, 'fire').weather, 'mist')
}

// Trial 2 (Stone and Tide): bender against bender on the open meadow; its own fight, so neither the new fighting nor a Dojo dummy
{
  equal(MODE_ORDER[MODE_ORDER.length - 1], 'trial2', 'the last tile, menu key 8')
  // every element bends, against any other; a foe of one's own element is swapped for the natural rival
  for (const id of ORDER) for (const foe of ORDER) equal(normalizeSetup({ mode: 'trial2', duel: { foe } }, id).duel?.foe, foe === id ? BEND_RIVAL[id] : foe)
  const e = normalizeSetup({ mode: 'trial2', map: 'bastions', weather: 'rain', fighterClass: 'vanguard', bender: 'harmonist', army: 100, duel: { foe: 'rival-fire', rounds: 5, standoff: true, dojo: 'peril5s' } }, 'earth')
  equal(e.mode, 'trial2')
  equal(e.map, 'tide-meadow')
  equal(e.weather, 'clear')
  equal(e.fighterClass, 'samurai')
  equal(e.bender, 'element')
  equal(e.army, 'standard')
  equal(e.duel?.foe, 'water', 'nobody (or a rival captain) picked: earth meets water')
  equal(e.duel?.rounds, 5)
  equal(e.duel?.standoff, false)
  equal(e.duel?.dojo, null, 'only practice is allowed')
  const w = normalizeSetup({ mode: 'trial2', difficulty: 'shogun', duel: { dojo: 'stand' } }, 'water')
  equal(w.duel?.foe, 'earth', 'and water meets earth')
  equal(w.duel?.rounds, 3)
  equal(w.duel?.dojo, 'stand')
  equal(w.difficulty, 'shogun')
  // saved and read again it stays the same
  equal(JSON.stringify(normalizeSetup(JSON.parse(JSON.stringify(w)), 'water')), JSON.stringify(w))
  assert(isDuelMode('trial2'), 'rounds, health bars and the ring come from the Duel')
  equal(usesDepth('trial2'), false)
  equal(usesDepth('trial'), true)
  // each trial has its own field
  assert(modeOnMap('trial2', 'tide-meadow') && !modeOnMap('trial2', 'drowned-field') && !modeOnMap('trial2', 'bastions'))
  assert(modeOnMap('trial', 'drowned-field') && !modeOnMap('trial', 'tide-meadow'))
  for (const m of MODE_ORDER) if (m !== 'trial2') equal(modeOnMap(m, 'tide-meadow'), false, `${m} is not played on the meadow`)
  const v = freshView(getMode('trial2'), e, 'earth')
  equal(modeStatus(getMode('trial2'), { ...v, duel: { status: 'won', line: '' } }), 'win')
}

// Trial 2 fixes most of the setup itself: what was picked for the other modes before it comes back after it
{
  // (each match's choices are saved and read again before the next one's)
  const next = (mode: 'duel' | 'conquest' | 'trial2', last: unknown, more: Partial<MatchSetup> = {}): MatchSetup =>
    normalizeSetup({ ...lastChoices(mode, JSON.parse(JSON.stringify(last))), ...more, mode }, 'earth')
  const duel = normalizeSetup({ mode: 'duel', weather: 'rain', fighterClass: 'vanguard', bender: 'harmonist', army: 50, difficulty: 'samurai', duel: { foe: 'rival-fire', rounds: 5, standoff: true, dojo: null } }, 'earth')
  const practice = next('trial2', duel, { difficulty: 'shogun', duel: { foe: 'water', rounds: 1, standoff: false, dojo: 'stand' } })
  equal(practice.duel?.dojo, 'stand')
  const again = next('trial2', practice)
  equal(again.duel?.dojo, 'stand', 'Trial 2 after Trial 2 is as it was left')
  equal(again.before?.mode, 'duel')
  equal(again.before?.before, undefined, 'what was before is kept once, however often Trial 2 is played')
  const back = next('duel', again)
  equal(JSON.stringify(back), JSON.stringify({ ...duel, difficulty: 'shogun' }), 'the Duel as it was: no Dojo, its standoff, class, weather; only the skill is carried over')
  equal(next('conquest', again).fighterClass, 'vanguard')
  equal(next('conquest', again).before, undefined)
  // nothing before it, or nonsense: the usual choices
  for (const last of [null, undefined, 'x', {}, { mode: 'trial2', before: 7 }, { mode: 'trial2', before: { mode: 'trial2' } }])
    equal(JSON.stringify(normalizeSetup({ ...lastChoices('duel', last), mode: 'duel' }, 'earth')), JSON.stringify(normalizeSetup({ mode: 'duel' }, 'earth')))
}

console.log('modes tests passed')
