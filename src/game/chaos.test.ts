// Tests for chaos.ts (Chaos Siege on Mars Hill) and the mode / map rules it adds.
import assert from 'node:assert/strict'
import { CHAOS, chaosLane, evenCaptain, evenSoldier, bendersFor, bloodSize, bloodSpread, chaosCap, chaosLine, fallenCap, lineSpot, nextIsBender, ringSlot, sideStrength } from './chaos.ts'
import { MODES, MODE_ORDER, modeOnMap, modeStatus, normalizeSetup, objectiveLine, sidesLocked, freshView } from './modes.ts'
import { MARS_HILL, MAP_DEFS } from './map-defs.ts'
import { mapProblem } from './maps.ts'
import { ELEMENTS, ORDER } from './elements.ts'
import { FIELD_MAX } from './modes.ts'

// the battle line: spots are apart, in front of the camp, and the two blocks of a side close in toward each other
{
  const yaw = 0
  const spots = Array.from({ length: CHAOS.start }, (_, i) => lineSpot(i, -42, -150, yaw, -1))
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      assert.ok(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z) > 2, 'soldiers stand apart')
    }
  }
  const front = spots.slice(0, CHAOS.line.perRank)
  assert.ok(front.every((p) => p.z > -150), 'the front rank stands before the camp, toward the hill')
  const midA = spots.reduce((a, p) => a + p.x, 0) / spots.length
  const other = Array.from({ length: CHAOS.start }, (_, i) => lineSpot(i, 42, -150, yaw, 1))
  const midB = other.reduce((a, p) => a + p.x, 0) / other.length
  assert.ok(midB - midA < 84, 'the two blocks close in toward each other')
  assert.ok(midA < midB, 'each block keeps its own flank')
}

// plain soldiers of every element end up alike
{
  for (const id of ORDER) {
    const e = ELEMENTS[id]
    const k = evenSoldier(e)
    assert.ok(Math.abs(e.soldierHp * k.hp - CHAOS.soldier.hp) < 1e-9)
    assert.ok(Math.abs(e.soldierSpeed * k.speed - CHAOS.soldier.speed) < 1e-9)
    assert.ok(Math.abs(e.soldierDamage * k.damage - CHAOS.soldier.damage) < 1e-9)
    const c = evenCaptain(e)
    assert.ok(Math.abs(e.playerHp * c.hp - CHAOS.captain.hp) < 1e-9)
    assert.ok(Math.abs(e.attackPeriod * c.period - CHAOS.captain.period) < 1e-9)
  }
}

// lanes spread over the front
{
  const lanes = Array.from({ length: 200 }, (_, i) => chaosLane(i))
  assert.ok(lanes.every((l) => l >= 0 && l < 1))
  assert.ok(lanes.filter((l) => l < 0.25).length > 35 && lanes.filter((l) => l > 0.75).length > 35, 'both flanks get soldiers')
}

// benders: a few per bastion, fewer on a phone; the next soldier is a bender only while short of them
assert.ok(bendersFor(true) < bendersFor(false))
assert.equal(nextIsBender(0, 3), true)
assert.equal(nextIsBender(3, 3), false)
assert.ok(chaosCap(true) < chaosCap(false))

// the fallen: caps by device; blood spreads from nothing to full and stays; sizes in range
assert.ok(fallenCap(true).bodies < fallenCap(false).bodies)
assert.equal(bloodSpread(0), 0)
assert.equal(bloodSpread(CHAOS.blood.grow * 2), 1)
assert.ok(bloodSpread(1) > 0 && bloodSpread(1) < 1)
assert.ok(bloodSpread(2) > bloodSpread(1))
assert.equal(bloodSize(0), CHAOS.blood.size[0])
assert.equal(bloodSize(1), CHAOS.blood.size[1])
assert.equal(ringSlot(5, 3), 2)
assert.equal(sideStrength([10, 5], [3, -1]), 18)
assert.match(chaosLine(100, 80), /100 of yours to their 80/)
assert.match(chaosLine(10, 0), /yours/)

// the mode: in the picker, only on a battlefield, sides locked, army fixed
assert.ok(MODE_ORDER.includes('chaos'))
assert.equal(MODES.chaos.win, 'rout')
assert.ok(MAP_DEFS.includes(MARS_HILL))
assert.equal(mapProblem(MARS_HILL), null)
assert.equal(modeOnMap('chaos', 'mars-hill'), true)
assert.equal(modeOnMap('chaos', 'bastions'), false)
assert.equal(modeOnMap('siege', 'mars-hill'), false)
assert.equal(sidesLocked('chaos', 'mars-hill'), true)
const setup = normalizeSetup({ mode: 'chaos', map: 'mars-hill', army: 50, teams: 'ffa' }, 'earth')
assert.equal(setup.mode, 'chaos')
assert.equal(setup.teams, 'duo')
assert.equal(setup.ally, 'fire', 'the camp beside yours is your ally')
assert.equal(setup.army, 'standard')
// chaos picked on a map without a battlefield falls back
assert.notEqual(normalizeSetup({ mode: 'chaos', map: 'bastions' }, 'earth').mode, 'chaos')
// hundreds a side, within the field's limit
assert.ok(MODES.chaos.bots.cap * 4 <= FIELD_MAX)
assert.ok(MODES.chaos.bots.pool >= 200)

// the rout: a side out of troops with nobody standing loses; both still in plays on
{
  const v = freshView(MODES.chaos, setup, 'earth')
  assert.equal(modeStatus(MODES.chaos, v), 'play')
  assert.match(objectiveLine(MODES.chaos, v), /Rout them/)
  v.troops.air = v.troops.water = 0
  v.fielded.air = v.fielded.water = 0
  assert.equal(modeStatus(MODES.chaos, v), 'win')
  const w = freshView(MODES.chaos, setup, 'earth')
  w.troops.air = w.fielded.air = 0
  assert.equal(modeStatus(MODES.chaos, w), 'play', 'one enemy bastion left still fights')
  w.troops.earth = w.fielded.earth = w.troops.fire = w.fielded.fire = 0
  assert.equal(modeStatus(MODES.chaos, w), 'lose')
}

console.log('chaos tests passed')
