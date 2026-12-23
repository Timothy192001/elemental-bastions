import assert from 'node:assert/strict'
import { REACH } from './camera.ts'
import { CONFIRM, confirmAt, confirmKind, type ConfirmKind } from './hit-confirm.ts'
import { CLASH, HIT_FEEL, HOP, KICK, addKick, hitTier, holdFor, hopFor, impulse, isClash, kickOnScreen, settle, stopSpeed, type HitTier } from './hit-feel.ts'
import { HIT_PAUSE, HIT_STOP_MAX, stopAllowed } from './assist.ts'

const TIERS: HitTier[] = ['light', 'medium', 'heavy', 'finisher']
// every tier is felt more than the one below it, in everything
for (let i = 1; i < TIERS.length; i++) {
  const a = HIT_FEEL[TIERS[i - 1]]
  const b = HIT_FEEL[TIERS[i]]
  assert.ok(b.stop > a.stop && b.kick > a.kick && b.push > a.push && b.fov >= a.fov && b.trauma >= a.trauma, TIERS[i])
  assert.ok(b.stop <= HIT_STOP_MAX && b.kick <= KICK.cap && b.push <= KICK.pushCap && b.fov <= KICK.fovCap)
}
assert.equal(hitTier(0.1), 'light')
assert.equal(hitTier(0.6), 'medium')
assert.equal(hitTier(0.1, { kick: true }), 'medium')
assert.equal(hitTier(1.2), 'heavy')
assert.equal(hitTier(0.1, { hard: true }), 'heavy')
assert.equal(hitTier(0.1, { finisher: true }), 'finisher')
assert.equal(hitTier(3, { fell: true, crowd: true }), 'medium', 'a crowd goes down without the world stopping each time')
assert.equal(hitTier(0.2, { fell: true }), 'heavy')

// the hold: deepest at contact, then it lets go without a jump, and always ends
for (const t of TIERS) {
  const total = HIT_FEEL[t].stop
  const hold = holdFor(total)
  assert.ok(hold <= HIT_PAUSE.scale + 1e-9 && hold >= 0.05)
  assert.equal(stopSpeed(total, total, hold), hold)
  let was = hold
  let lost = 0
  for (let i = 0; i <= 200; i++) {
    const s = stopSpeed(total * (1 - i / 200), total, hold)
    assert.ok(s >= was - 1e-9 && s - was < 0.05, `${t} ${i}`)
    lost += (1 - s) * (total / 200)
    was = s
  }
  assert.equal(was, 1)
  assert.ok(lost < 0.09, `${t} costs the fight ${lost} s`)
}
assert.equal(stopSpeed(0, 0.07, 0.06), 1)
// a kick right after a jab is not swallowed, another jab is
assert.equal(stopAllowed(0.025, 0.15, 0.025), false)
assert.equal(stopAllowed(HIT_FEEL.heavy.stop, 0.15, 0.025), true)
assert.equal(stopAllowed(HIT_FEEL.heavy.stop, 0.05, 0.025), false)

// a knock swings out by what was asked and comes back, the same at any frame rate; many at once stay under the cap
for (const hz of [30, 60, 120]) {
  let x = 0
  let v = impulse(0.06, KICK.smooth)
  let most = 0
  for (let i = 0; i < hz * 0.6; i++) {
    ;[x, v] = settle(x, v, KICK.smooth, 1 / hz)
    most = Math.max(most, x)
    assert.ok(x >= -1e-9)
  }
  assert.ok(most <= 0.06 + 1e-9 && most > 0.05, `${hz} Hz ${most}`)
  assert.ok(x < 0.001)
  let kx = 0, ky = 0, vx = 0, vy = 0
  for (let i = 0; i < hz; i++) {
    if (i % Math.round(hz / 10) === 0) [vx, vy] = addKick(vx, vy, impulse(0.085, KICK.smooth), impulse(0.05, KICK.smooth), KICK.cap, KICK.smooth)
    ;[kx, vx] = settle(kx, vx, KICK.smooth, 1 / hz)
    ;[ky, vy] = settle(ky, vy, KICK.smooth, 1 / hz)
    assert.ok(Math.hypot(kx, ky) < KICK.most + 0.08, 'ten hard blows a second')
  }
}
// a shaken camera cannot be shaken into a wall: there is more room round it than it is ever moved, near plane and all
assert.ok(KICK.most < KICK.reach && KICK.reach + 0.1 < REACH.pad)

// the way a blow goes on screen: the camera looks along +z at yaw 0, its right is -x
{
  const [r, u] = kickOnScreen(0, -1, 0)
  assert.ok(Math.abs(r - 1) < 1e-9 && Math.abs(u) < 1e-9)
  assert.ok(kickOnScreen(0, 0, 1)[1] < 0 && kickOnScreen(0, 0, -1)[1] > 0)
  for (let a = 0; a < 6.3; a += 0.3) assert.ok(Math.hypot(...kickOnScreen(a, 3, -2)) <= 1 + 1e-9)
}

assert.ok(isClash(0, 0.05, 9) && !isClash(0, CLASH.window + 0.01, 9) && !isClash(0, 0, 0.5))
// the arc: seen, but too low to count as launched
assert.equal(hopFor(true, true, true), 0)
assert.ok(hopFor(true, false, false) > hopFor(false, true, false) && hopFor(false, false, false) === 0)
assert.ok(HOP.floored ** 2 / (2 * HOP.rise) < 0.28)

// the marks on the page: out fast, gone soon
for (const k of Object.keys(CONFIRM.life) as ConfirmKind[]) {
  assert.ok(confirmAt(k, 0).alpha === 1 && confirmAt(k, CONFIRM.life[k]).alpha === 0)
  assert.ok(confirmAt(k, CONFIRM.life[k] * 0.3).out > CONFIRM.from[k] + CONFIRM.fly[k] * 0.6)
}
assert.equal(confirmKind('finisher', false), 'heavy')
assert.equal(confirmKind('light', true), 'fell')
console.log('hit-feel ok')
