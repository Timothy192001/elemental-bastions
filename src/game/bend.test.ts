import assert from 'node:assert/strict'
import {
  BENDS,
  BEND_TUNING,
  botBendChoice,
  cancelCharge,
  chargePower,
  charged,
  launchShot,
  makeStrikeButton,
  pickDir,
  stepShot,
  stepStrikeButton,
} from './bend.ts'
import { ORDER } from './elements.ts'

const DT = 1 / 60

// --- every element has all four moves, each different ---
for (const id of ORDER) {
  const set = BENDS[id]
  const names = new Set(Object.values(set).map((m) => m.name))
  assert.equal(names.size, 4, `${id}: four different moves`)
  for (const m of Object.values(set)) {
    assert.ok(m.cooldown > 0, `${m.name}: has a cooldown`)
    if (m.kind === 'projectile') assert.ok(m.speed > 0 && m.range > 0 && m.radius > 0, `${m.name}: flies`)
    if (m.kind === 'ring' || m.kind === 'slam') assert.ok(m.area > 0, `${m.name}: has an area`)
  }
}
assert.equal(BENDS.fire.neutral.name, 'Fireball')
assert.ok(BENDS.fire.neutral.burn > 0 && BENDS.fire.neutral.blast > 0, 'fireballs burn and explode')
assert.ok(BENDS.water.neutral.slow > 0 && BENDS.water.neutral.knock > 5, 'water slows and pushes')
assert.ok(BENDS.earth.neutral.windup > 0.2, 'earth lifts its rock out of the ground first')
assert.ok(BENDS.air.neutral.knock > 15 && BENDS.air.neutral.damage < 1, 'air shoves hard, hurts little')
assert.equal(BENDS.earth.back.kind, 'wall', 'earth back is a wall')
assert.equal(BENDS.air.back.kind, 'escape', 'air back is an escape')
assert.equal(BENDS.air.air.kind, 'slam', 'air in the air is a slam')
assert.ok(BENDS.water.forward.pierce && BENDS.air.forward.pierce, 'jets and blades pass through')
assert.ok(BENDS.earth.forward.ground, 'the boulder rolls on the ground')

// --- charge ---
assert.equal(chargePower(0), BEND_TUNING.minPower, 'just past a tap: weakest')
assert.equal(chargePower(BEND_TUNING.chargeFull * 2), BEND_TUNING.maxPower, 'capped at full')
assert.ok(chargePower(0.5) > chargePower(0.2), 'more charge, more power')
{
  const weak = charged(BENDS.fire.neutral, 0.6)
  const strong = charged(BENDS.fire.neutral, 1.6)
  assert.ok(strong.damage > weak.damage * 2 && strong.radius > weak.radius && strong.blast > weak.blast, 'a full charge is much bigger')
}

// --- direction ---
assert.equal(pickDir(0, true), 'neutral')
assert.equal(pickDir(0.9, true), 'forward')
assert.equal(pickDir(-0.9, true), 'back')
assert.equal(pickDir(0.3, true), 'neutral', 'a light touch is still neutral')
assert.equal(pickDir(-0.9, false), 'air', 'in the air always the air move')

// --- Strike button: tap vs hold ---
{
  const b = makeStrikeButton()
  stepStrikeButton(b, true, true, DT)
  assert.ok(b.tapped, 'a press starts a sword hit at once')
  stepStrikeButton(b, true, true, DT)
  stepStrikeButton(b, false, true, DT)
  assert.ok(!b.released, 'a quick tap does not bend')

  const h = makeStrikeButton()
  stepStrikeButton(h, true, true, DT)
  let started = false
  for (let t = 0; t < 0.8; t += DT) {
    stepStrikeButton(h, true, true, DT)
    started ||= h.chargeStarted
  }
  assert.ok(started && h.charging, 'holding past the tap time charges')
  stepStrikeButton(h, false, true, DT)
  assert.ok(h.released && h.power > BEND_TUNING.minPower, 'letting go bends with the charge built up')
  stepStrikeButton(h, false, true, DT)
  assert.ok(!h.released, 'release lasts one tick')

  const cd = makeStrikeButton()
  stepStrikeButton(cd, true, false, DT)
  for (let t = 0; t < 0.8; t += DT) stepStrikeButton(cd, true, false, DT)
  assert.ok(!cd.charging, 'no charging while the bend cools down')

  const c = makeStrikeButton()
  stepStrikeButton(c, true, true, DT)
  for (let t = 0; t < 0.5; t += DT) stepStrikeButton(c, true, true, DT)
  cancelCharge(c)
  stepStrikeButton(c, false, true, DT)
  assert.ok(!c.released, 'a cancelled charge does not fire')
}

// --- shots ---
{
  const s = launchShot(BENDS.fire.neutral, 0, 1.3, 0, 0)
  let t = 0
  while (s.alive && t < 5) {
    stepShot(s, DT)
    t += DT
  }
  assert.ok(Math.abs(s.travelled - BENDS.fire.neutral.range) < 0.5, 'a fireball flies its range')
  assert.ok(Math.abs(s.x) < 1e-9 && s.z > 0, 'yaw 0 flies along +z')

  const m = launchShot(BENDS.fire.air, 0, 3, 0, 0)
  while (m.alive) stepShot(m, DT)
  assert.ok(m.landed && m.travelled < BENDS.fire.air.range, 'a meteor comes down and lands')

  const b = launchShot(BENDS.earth.forward, 0, 1.3, 0, Math.PI / 2)
  stepShot(b, DT)
  assert.equal(b.y, 0.5, 'the boulder rolls along the ground')
  assert.ok(b.vx > 0, 'yaw pi/2 heads +x')
}

// --- bots ---
assert.equal(botBendChoice(8, 0.9, true), null, 'a high roll means not now')
assert.equal(botBendChoice(8, 0.4, false), null, 'soldiers bend less often than captains')
assert.equal(botBendChoice(2, 0.05, false)?.dir, 'back', 'close up: the defensive move')
assert.ok(botBendChoice(8, 0.1, false), 'in range with a low roll: bend')
assert.equal(botBendChoice(30, 0.01, true), null, 'too far: no')

console.log('bend tests passed')
