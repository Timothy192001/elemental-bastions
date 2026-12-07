import { CAP, ORDER, STAT, type ElementId } from './elements.ts'
import { matchStatus } from './sim.ts'
import {
  DEFAULT_MODE,
  MODES,
  MODE_ORDER,
  canReinforce,
  canRespawn,
  getMode,
  isModeId,
  modeStatus,
  objectiveLine,
  reinforceEvery,
  type MatchView,
} from './modes.ts'

function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg || 'assertion failed')
}
function equal<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) throw new Error(`${msg ?? 'equal'}: expected ${String(expected)} but got ${String(actual)}`)
}

const full = (): MatchView['cores'] => ({
  earth: { hp: STAT.coreHp, alive: true },
  fire: { hp: STAT.coreHp, alive: true },
  air: { hp: STAT.coreHp, alive: true },
  water: { hp: STAT.coreHp, alive: true },
})
const view = (player: ElementId, broken: ElementId[] = []): MatchView => {
  const cores = full()
  for (const id of broken) cores[id] = { hp: 0, alive: false }
  return { player, cores }
}
const siege = MODES.siege

// every listed mode exists, ids match their keys, names are unique
{
  assert(MODE_ORDER.length >= 1, 'at least one mode')
  assert(MODE_ORDER.includes(DEFAULT_MODE), 'default mode is listed')
  const names = new Set<string>()
  for (const id of MODE_ORDER) {
    equal(MODES[id].id, id, 'mode id matches its key')
    assert(MODES[id].name.length > 0 && MODES[id].blurb.length > 0, `${id} has a name and blurb`)
    assert(!names.has(MODES[id].name), `${id} name is unique`)
    names.add(MODES[id].name)
  }
  equal(Object.keys(MODES).length, MODE_ORDER.length, 'every mode is in the picker order')
}

// unknown or old saved ids fall back to the default mode
{
  equal(getMode('siege'), siege, 'known id')
  equal(getMode('conquest-old'), MODES[DEFAULT_MODE], 'unknown id')
  equal(getMode(undefined), MODES[DEFAULT_MODE], 'missing id')
  equal(getMode(42), MODES[DEFAULT_MODE], 'wrong type')
  assert(!isModeId('toString'), 'prototype keys are not modes')
}

// Bastion Siege runs on exactly the numbers the game used before modes existed
{
  equal(siege.name, 'Bastion Siege', 'name')
  equal(siege.win, 'cores', 'win rule')
  equal(siege.respawn, 'core', 'respawn rule')
  equal(siege.respawnDelay, STAT.respawn, 'respawn delay')
  equal(siege.timeLimit, null, 'no time limit')
  equal(siege.bots.cap, CAP.soldiers, 'soldier cap')
  equal(siege.bots.start, 4, 'starting soldiers')
  equal(siege.bots.firstWave, 11, 'first wave')
  equal(siege.bots.playerEvery, 14, 'player reinforcements')
  equal(siege.bots.rivalEvery, 10, 'rival reinforcements')
  const s = siege.systems
  assert(s.cores && s.building && s.summon && s.ore, 'siege keeps cores, building, summon, ore')
  assert(!s.posts && !s.tickets, 'siege has no posts or tickets')
}

// siege win / lose agrees with sim.matchStatus in every core combination, for every bastion
{
  for (const player of ORDER) {
    for (let mask = 0; mask < 16; mask++) {
      const broken = ORDER.filter((_, i) => mask & (1 << i))
      const v = view(player, broken)
      const expected = matchStatus(ORDER.map((id) => ({ faction: id, hp: v.cores[id].hp, player: id === player })))
      equal(modeStatus(siege, v), expected, `${player} with ${broken.join(',') || 'none'} broken`)
    }
  }
  equal(modeStatus(siege, view('fire')), 'play', 'fresh match is on')
  equal(modeStatus(siege, view('fire', ['earth', 'air', 'water'])), 'win', 'all rivals broken')
  equal(modeStatus(siege, view('fire', ['fire'])), 'lose', 'own core broken')
  equal(modeStatus(siege, view('fire', ['fire', 'earth', 'air', 'water'])), 'lose', 'own core broken wins over rivals')
}

// objective line reads the same as before
{
  equal(objectiveLine(siege, view('fire')), 'Break the rival cores. Ashmark must stand.', 'start')
  equal(objectiveLine(siege, view('fire', ['earth'])), 'Stoneward fallen. 2 still stand.', 'one down')
  equal(objectiveLine(siege, view('fire', ['earth', 'water'])), 'Stoneward and Tidecrest fallen. 1 still stand.', 'two down')
  equal(objectiveLine(siege, view('fire', ['earth', 'air', 'water'])), 'Ashmark holds the field.', 'all down')
  equal(objectiveLine(siege, view('fire', ['fire'])), 'Ashmark has fallen.', 'own core')
}

// respawn: after the delay, only while the home core stands
{
  equal(canRespawn(siege, view('air'), 'air', STAT.respawn - 0.01), false, 'too early')
  equal(canRespawn(siege, view('air'), 'air', STAT.respawn), true, 'on time')
  equal(canRespawn(siege, view('air', ['air']), 'air', 99), false, 'core gone')
  equal(canRespawn(siege, view('air', ['fire']), 'air', 99), true, 'another core gone')
}

// reinforcements: player's bastion every 14 s, rivals every 10 s, none once a core is broken
{
  equal(reinforceEvery(siege, 'water', 'water'), 14, 'player bastion')
  equal(reinforceEvery(siege, 'earth', 'water'), 10, 'rival bastion')
  equal(canReinforce(siege, view('water'), 'earth'), true, 'standing core')
  equal(canReinforce(siege, view('water', ['earth']), 'earth'), false, 'broken core')
}

console.log('modes tests passed')
