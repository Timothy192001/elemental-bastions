import { FLIP } from './flip-arc.ts'
import assert from 'node:assert/strict'
import {
  type FlipAim,
  stepFlipAim,
  flipLift,
  FLIGHT,
  MOVE,
  PILLAR,
  flightLeft,
  type MoveIntent,
  type MoveState,
  isDashing,
  isDodging,
  isInvulnerable,
  launchUp,
  leaveGround,
  makeMoveState,
  resetMove,
  stepMove,
} from './move.ts'

const DT = 1 / 60

function intent(over: Partial<MoveIntent> = {}): MoveIntent {
  return { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1, ...over }
}

// Press Jump once; a ground jump crouches for MOVE.jumpCrouch first, so step through the crouch.
function press(s: MoveState, dt = DT): void {
  stepMove(s, intent({ jump: true }), dt)
  for (let i = 0; i < 20 && s.crouchT >= 0; i++) stepMove(s, intent(), dt)
}

// Run until grounded again (or a time limit), returning the highest point and the airtime.
function flight(s: MoveState, dt = DT, extra?: (t: number) => Partial<MoveIntent>): { peak: number; time: number } {
  let peak = s.y
  let t = 0
  while (!s.grounded && t < 5) {
    stepMove(s, intent(extra ? extra(t) : {}), dt)
    t += dt
    peak = Math.max(peak, s.y)
  }
  return { peak, time: t }
}

// --- Jump ---
{
  const s = makeMoveState()
  press(s, DT)
  assert.ok(s.jumped, 'jump fires from the ground')
  assert.ok(!s.grounded && s.vy > 0, 'leaves the ground going up')
  const { peak, time } = flight(s)
  assert.ok(peak > 1.1 && peak < 1.5, `jump height ~1.3 m (got ${peak.toFixed(2)})`)
  assert.ok(time > 0.45 && time < 0.75, `airtime feels snappy (got ${time.toFixed(2)})`)
  assert.ok(s.grounded && s.y === 0 && s.vy === 0, 'lands back on the ground')
}

// Jump height barely depends on frame rate.
{
  const peaks = [1 / 30, 1 / 60, 1 / 144].map((dt) => {
    const s = makeMoveState()
    press(s, dt)
    return flight(s, dt).peak
  })
  assert.ok(Math.max(...peaks) - Math.min(...peaks) < 0.12, `frame-rate independent jump (${peaks.map((p) => p.toFixed(2))})`)
}

// Holding the button is not a new press: no jump without the edge.
{
  const s = makeMoveState()
  for (let i = 0; i < 30; i++) stepMove(s, intent(), DT)
  assert.ok(s.grounded && s.y === 0, 'no input, no jump')
}

// --- Double jump ---
{
  const s = makeMoveState()
  press(s, DT)
  for (let i = 0; i < 15; i++) stepMove(s, intent(), DT)
  const before = s.y
  press(s, DT)
  assert.ok(s.doubleJumped && !s.jumped, 'second press in the air is a double jump')
  const { peak } = flight(s)
  assert.ok(peak > before + 0.7, 'double jump gains real height')
  assert.ok(s.landed || s.grounded, 'lands')
}

// Three stages: up, higher, over; a fourth press does nothing.
{
  const s = makeMoveState()
  press(s, DT)
  for (let i = 0; i < 10; i++) stepMove(s, intent(), DT)
  press(s, DT)
  assert.ok(s.doubleJumped)
  for (let i = 0; i < 20; i++) stepMove(s, intent(), DT)
  press(s, DT)
  assert.ok(s.flipped && !s.doubleJumped && !s.jumped && s.vy > 0, 'the third press is the flip')
  for (let i = 0; i < 6; i++) stepMove(s, intent(), DT)
  const vy = s.vy
  press(s, DT)
  assert.ok(!s.doubleJumped && !s.jumped && !s.flipped && s.vy < vy, 'a fourth press does nothing')
  flight(s)
  press(s, DT)
  assert.ok(s.jumped, 'landing restores the jumps')
}

// --- Landing weight ---
{
  const s = makeMoveState()
  press(s, DT)
  let landedImpact = -1
  flight(s, DT)
  landedImpact = s.landImpact
  const light = landedImpact

  const h = makeMoveState()
  press(h, DT)
  for (let i = 0; i < 18; i++) stepMove(h, intent(), DT)
  press(h, DT)
  flight(h)
  assert.ok(h.landImpact > light, 'a double-jump landing hits harder than a single jump')
  assert.equal(h.landImpact, 1, 'falling from a double jump is a heavy landing')
  // Heavy landing slows you for a moment.
  const v = intent({ wantX: 7 })
  stepMove(h, v, DT)
  assert.ok(h.vx < 7 * 0.5, 'heavy landing slows the run')
  for (let i = 0; i < 40; i++) stepMove(h, v, DT)
  assert.ok(Math.abs(h.vx - 7) < 1e-6, 'full speed again after recovery')
}

// --- Jump buffer and coyote time ---
{
  // Press just before touching down: jumps again on landing.
  const s = makeMoveState()
  press(s, DT)
  while (!(s.vy < 0 && s.y < 0.15)) stepMove(s, intent(), DT)
  press(s, DT) // still in the air; uses the double jump
  assert.ok(s.doubleJumped, 'press near the ground in the air is still a double jump')

  const b = makeMoveState()
  press(b, DT)
  for (let i = 0; i < 12; i++) stepMove(b, intent(), DT)
  press(b, DT) // double jump
  stepMove(b, intent(), DT)
  press(b, DT) // flip
  while (!(b.vy < 0 && b.y < 0.35)) stepMove(b, intent(), DT)
  press(b, DT) // no jumps left, gets buffered
  assert.ok(!b.doubleJumped && !b.flipped, 'no fourth jump in the air')
  let rejumped = b.jumped // may land and fire on this same tick
  assert.ok(rejumped || !b.grounded, 'if it landed this tick, the buffered jump fired')
  for (let i = 0; i < 6 && !rejumped; i++) {
    stepMove(b, intent(), DT)
    rejumped = b.jumped
  }
  assert.ok(rejumped, 'buffered press fires on touchdown')

  const late = makeMoveState()
  late.bufferT = 0
  press(late, DT)
  flight(late)
  for (let i = 0; i < 20; i++) stepMove(late, intent(), DT)
  assert.ok(late.grounded, 'an old press is not remembered')
}
{
  const s = makeMoveState()
  leaveGround(s, 0.5)
  stepMove(s, intent(), DT)
  press(s, DT)
  assert.ok(s.jumped && !s.doubleJumped, 'coyote time: just off a ledge is still a ground jump')
  assert.equal(s.airJumpsUsed, 0, 'double jump still available after a coyote jump')
}

// --- Air control ---
{
  const s = makeMoveState()
  press(s, DT)
  stepMove(s, intent({ wantX: 7 }), DT)
  assert.ok(s.vx > 0 && s.vx < 1, 'turning in the air is gradual')
  const g = makeMoveState()
  for (let i = 0; i < 3; i++) stepMove(g, intent({ wantX: 7 }), DT)
  assert.ok(g.vx > 1.4, 'on the ground it responds much faster than in the air')
  for (let i = 0; i < 9; i++) stepMove(g, intent({ wantX: 7 }), DT)
  assert.ok(g.vx > 5.5 && g.vx < 7, `builds up to a run like a person, not instantly (got ${g.vx.toFixed(2)})`)
  for (let i = 0; i < 8; i++) stepMove(g, intent({ wantX: 7 }), DT)
  assert.equal(g.vx, 7, 'reaches the wanted speed in about a quarter second')
  // A stop skids a little (look plan Step 34: about a quarter second from a run, 0.3-0.4 s from a sprint).
  let stopT = 0
  while (g.vx > 0 && stopT < 1) {
    stepMove(g, intent(), DT)
    stopT += DT
  }
  assert.ok(stopT > 0.18 && stopT < 0.3, `stops a run with a short skid (${stopT.toFixed(2)} s)`)
  const c = makeMoveState()
  for (let i = 0; i < 30; i++) stepMove(c, intent({ wantX: 7 }), DT)
  for (let i = 0; i < 6; i++) stepMove(c, intent({ wantZ: 7 }), DT)
  assert.ok(c.vz > 2 && c.vx < 6, 'cutting to the side redirects quickly')
  // a right-angle turn is run as an arc: the speed is kept, and it is over in about a quarter second
  const arc = makeMoveState()
  for (let i = 0; i < 30; i++) stepMove(arc, intent({ wantX: 7 }), DT)
  let slowest = 7
  let turned = 0
  while (arc.vx > 0.05 && turned < 1) {
    stepMove(arc, intent({ wantZ: 7 }), DT)
    slowest = Math.min(slowest, Math.hypot(arc.vx, arc.vz))
    turned += DT
  }
  assert.ok(slowest > 5.9, `keeps its speed round a corner (${slowest.toFixed(2)})`)
  assert.ok(turned < 0.3, `and is as quick about it as ever (${turned.toFixed(2)} s)`)
  // turning back is a plant: down to nothing, never round in a circle
  const back = makeMoveState()
  for (let i = 0; i < 30; i++) stepMove(back, intent({ wantX: 7 }), DT)
  let low = 7
  for (let i = 0; i < 24; i++) {
    stepMove(back, intent({ wantX: -7 }), DT)
    low = Math.min(low, Math.hypot(back.vx, back.vz))
    assert.ok(Math.abs(back.vz) < 1e-6, 'straight back')
  }
  assert.ok(low < 1 && back.vx < -6.9)
  // the push is hardest off the mark, the brake bites first and lets go softly
  const go = makeMoveState()
  const v: number[] = [0]
  for (let i = 0; i < 8; i++) v.push((stepMove(go, intent({ wantX: 7 }), DT), go.vx))
  assert.ok(v[1] - v[0] > (v[8] - v[7]) * 1.3, 'eases into its speed')
  for (let i = 0; i < 20; i++) stepMove(go, intent({ wantX: 7 }), DT)
  const b: number[] = [go.vx]
  while (go.vx > 0.8) b.push((stepMove(go, intent(), DT), go.vx))
  const n = b.length - 1
  assert.ok(b[0] - b[1] > (b[n - 1] - b[n]) * 1.2, 'and out of it')
}

// --- Dodge roll ---
function rollDistance(dt: number, over: Partial<MoveIntent>): { x: number; z: number; s: MoveState } {
  const s = makeMoveState()
  let x = 0
  let z = 0
  stepMove(s, intent({ dodge: true, ...over }), dt)
  x += s.vx * dt
  z += s.vz * dt
  while (isDodging(s)) {
    stepMove(s, intent(over), dt)
    x += s.vx * dt
    z += s.vz * dt
  }
  return { x, z, s }
}
{
  const { x, z } = rollDistance(DT, { wantX: 7 })
  assert.ok(Math.abs(x - MOVE.dodgeDistance) < 0.25, `roll covers ~${MOVE.dodgeDistance} m (got ${x.toFixed(2)})`)
  assert.ok(Math.abs(z) < 1e-9, 'roll goes the way the stick points')
  // Fast out of the start, slow at the finish.
  const r = makeMoveState()
  stepMove(r, intent({ dodge: true, wantX: 7 }), DT)
  const first = r.vx
  let last = first
  while (isDodging(r)) {
    last = r.vx
    stepMove(r, intent({ wantX: 7 }), DT)
  }
  assert.ok(first > last * 2, 'roll bursts out and eases to a stop')
  const slow = rollDistance(1 / 20, { wantX: 7 }).x
  const fast = rollDistance(1 / 144, { wantX: 7 }).x
  assert.ok(Math.abs(slow - fast) < 0.35, 'roll distance does not depend on frame rate')
}
{
  const { z } = rollDistance(DT, { faceX: 0, faceZ: 1 })
  assert.ok(z < -3, 'stick centred: backstep away from facing')
}
{
  const s = makeMoveState()
  stepMove(s, intent({ dodge: true, wantX: 7 }), DT)
  assert.ok(s.dodged && isDodging(s), 'dodge starts')
  assert.ok(isInvulnerable(s), 'invulnerable early in the roll')
  stepMove(s, intent({ dodge: true, wantX: 7 }), DT)
  assert.ok(!s.dodged, 'pressing again mid-roll does not restart it')
  while (isDodging(s)) {
    if (s.dodgeT > MOVE.dodgeITo) assert.ok(!isInvulnerable(s), 'vulnerable at the end of the roll')
    stepMove(s, intent({ wantX: 7 }), DT)
  }
  stepMove(s, intent({ dodge: true, wantX: 7 }), DT)
  assert.ok(!s.dodged, 'cooldown blocks an instant second roll')
  for (let i = 0; i < 40; i++) stepMove(s, intent({ wantX: 7 }), DT)
  stepMove(s, intent({ dodge: true, wantX: 7 }), DT)
  assert.ok(s.dodged, 'can roll again after the cooldown')
}
{
  // Jump early in a roll is ignored; late in a roll it cancels into a jump.
  const s = makeMoveState()
  stepMove(s, intent({ dodge: true, wantX: 7 }), DT)
  stepMove(s, intent({ jump: true, wantX: 7 }), DT)
  assert.ok(!s.jumped && s.grounded, 'no jump at the start of a roll')
  while (s.dodgeT < MOVE.dodgeJumpCancel) stepMove(s, intent({ wantX: 7 }), DT)
  // The early press was remembered only briefly; press again now.
  stepMove(s, intent({ jump: true, wantX: 7 }), DT)
  assert.ok(s.jumped && !isDodging(s), 'late in a roll, jump cancels it')
  assert.ok(s.vx > 0, 'keeps forward momentum out of the cancel')
}

// --- Air dash ---
{
  const s = makeMoveState()
  press(s, DT)
  for (let i = 0; i < 8; i++) stepMove(s, intent(), DT)
  const y = s.y
  stepMove(s, intent({ dodge: true, wantZ: 7 }), DT)
  assert.ok(s.dodged && s.dodgeAir, 'dodge in the air is an air dash')
  let z = s.vz * DT
  while (isDodging(s)) {
    stepMove(s, intent({ wantZ: 7 }), DT)
    z += s.vz * DT
    assert.ok(Math.abs(s.y - y) < 1e-9 || !isDodging(s), 'height holds during the dash')
  }
  assert.ok(Math.abs(z - MOVE.airDashDistance) < 0.4, `air dash ~${MOVE.airDashDistance} m (got ${z.toFixed(2)})`)
  assert.ok(!s.grounded, 'still in the air after the dash')
  s.dodgeCd = 0 // even with the cooldown over...
  stepMove(s, intent({ dodge: true, wantZ: 7 }), DT)
  assert.ok(!s.dodged && !isDodging(s), 'only one air dash per jump')
  flight(s)
  assert.ok(s.grounded && !s.airDashUsed, 'landing gives the air dash back')
}

// --- Launch (Air finisher) ---
{
  const s = makeMoveState()
  launchUp(s, 7.5)
  assert.ok(!s.grounded && s.vy === 7.5, 'launch throws you up')
  while (s.vy > 0) stepMove(s, intent(), DT)
  press(s, DT)
  assert.ok(s.doubleJumped, 'double jump still available at the top of a launch')
  const { peak } = flight(s)
  assert.ok(peak > 1.5, 'launch then double jump goes high')
}

// --- Reset ---
{
  const s = makeMoveState()
  stepMove(s, intent({ jump: true, wantX: 5 }), DT)
  resetMove(s)
  assert.deepEqual(s, makeMoveState(), 'reset returns to standing')
}

// --- Bend-flight ---
// Jump, hold, and fly with the given element; returns the state after `secs` of holding.
function fly(el: keyof typeof FLIGHT, secs: number, want = { wantX: 0, wantZ: 0 }): { s: MoveState; peak: number } {
  const s = makeMoveState()
  const f = FLIGHT[el]
  stepMove(s, intent({ jump: true, jumpHeld: true, flight: f, ...want }), DT)
  let peak = 0
  for (let t = 0; t < secs; t += DT) {
    stepMove(s, intent({ jumpHeld: true, flight: f, ...want }), DT)
    peak = Math.max(peak, s.y)
  }
  return { s, peak }
}

{
  // A tap is still a normal jump: no flight without holding.
  const s = makeMoveState()
  stepMove(s, intent({ jump: true, jumpHeld: true, flight: FLIGHT.fire }), DT)
  const { peak } = flight(s, DT, () => ({ flight: FLIGHT.fire }))
  assert.ok(peak < 1.5, 'tap jump does not fly')
  // No flight profile (bots): holding does nothing extra.
  const b = makeMoveState()
  stepMove(b, intent({ jump: true, jumpHeld: true }), DT)
  for (let i = 0; i < 60; i++) stepMove(b, intent({ jumpHeld: true }), DT)
  assert.ok(!b.flying, 'no profile, no flight')
}

{
  const { s, peak } = fly('fire', 1.6)
  assert.ok(s.flying, 'fire is still flying after 1.6 s')
  assert.ok(peak > 5 && peak < 7.5, `fire jets climb toward ~7 m (got ${peak.toFixed(2)})`)
  const { s: s2 } = fly('fire', 3)
  assert.ok(!s2.flying && s2.flightMeter < 0.1, 'fire fuel runs out (~2.2 s)')
}

{
  const { s, peak } = fly('air', 2.5, { wantX: 0, wantZ: 6 })
  assert.ok(s.flying, 'air glide lasts')
  assert.ok(peak > 2 && peak < 4.5, `glide rides an updraft but does not keep climbing (got ${peak.toFixed(2)})`)
  assert.ok(s.vz > 11, `glide is fast (got ${s.vz.toFixed(1)})`)
  assert.ok(s.vy < 0 && s.vy > -1.05, `glide sinks slowly (vy ${s.vy.toFixed(2)})`)
  // its speed carries it: hanging still it sinks faster, and it answers the stick at once
  const still = fly('air', 2.5).s
  assert.ok(still.flying && still.vy < s.vy - 0.4, `less lift without speed (vy ${still.vy.toFixed(2)})`)
  for (let i = 0; i < 0.35 / DT; i++) stepMove(still, intent({ jumpHeld: true, flight: FLIGHT.air, wantX: 6 }), DT)
  assert.ok(still.vx > 7, `a third of a second to get going (${still.vx.toFixed(1)})`)
}

{
  const { s } = fly('water', 2.4)
  assert.ok(s.flying && Math.abs(s.y - FLIGHT.water.ceiling) < 0.6, `water spout hovers near ${FLIGHT.water.ceiling} m (got ${s.y.toFixed(2)})`)
  const { s: e } = fly('earth', 2.2, { wantX: 6, wantZ: 0 })
  assert.ok(e.flying && Math.abs(e.y - FLIGHT.earth.ceiling) < 0.5, `earth surfs low (got ${e.y.toFixed(2)})`)
  assert.ok(e.vx > 9, 'earth surf is quick')
}

{
  // Letting go drops you; landing refills the meter over time; a press with no double jump left re-flies.
  const { s } = fly('water', 1)
  const used = s.flightMeter
  stepMove(s, intent({ flight: FLIGHT.water }), DT)
  assert.ok(!s.flying && s.flightEnded, 'release ends flight')
  flight(s, DT, () => ({ flight: FLIGHT.water }))
  assert.ok(s.grounded, 'falls back to the ground')
  for (let i = 0; i < 30; i++) stepMove(s, intent({ flight: FLIGHT.water }), DT)
  assert.ok(s.flightMeter > used, 'meter refills on the ground')
  for (let i = 0; i < 240; i++) stepMove(s, intent({ flight: FLIGHT.water }), DT)
  assert.equal(s.flightMeter, 1, 'meter refills fully')
  assert.ok(Math.abs(flightLeft(s, FLIGHT.water) - FLIGHT.water.duration) < 1e-9, 'flightLeft in seconds')

  // Jump, boost, flip, then a fourth press flies straight away (once the body is round).
  const t = makeMoveState()
  const f = FLIGHT.air
  stepMove(t, intent({ jump: true, jumpHeld: true, flight: f }), DT)
  while (t.crouchT >= 0) stepMove(t, intent({ flight: f }), DT)
  stepMove(t, intent({ flight: f }), DT)
  stepMove(t, intent({ jump: true, jumpHeld: true, flight: f }), DT)
  assert.ok(t.doubleJumped && !t.flying, 'second press is the double jump')
  stepMove(t, intent({ flight: f }), DT)
  stepMove(t, intent({ jump: true, jumpHeld: true, flight: f }), DT)
  assert.ok(t.flipped && !t.flying, 'third press is the flip')
  for (let i = 0; i < Math.ceil(MOVE.flipTime / DT) + 1; i++) stepMove(t, intent({ flight: f }), DT)
  stepMove(t, intent({ flight: f }), DT)
  stepMove(t, intent({ jump: true, jumpHeld: true, flight: f }), DT)
  assert.ok(t.flying && t.flightStarted, 'fourth press flies')
  // A dodge in flight ends it (air dash).
  stepMove(t, intent({ dodge: true, jumpHeld: true, flight: f, wantX: 5 }), DT)
  assert.ok(!t.flying && t.dodged, 'air dash cancels flight')
}

// --- Crouch before a ground jump (MASTER_PLAN 2.4) ---
{
  const s = makeMoveState()
  stepMove(s, intent({ jump: true }), DT)
  assert.ok(s.crouched && s.grounded && !s.jumped, 'a ground jump starts with a crouch')
  let t = DT
  while (!s.jumped && t < 1) {
    stepMove(s, intent(), DT)
    t += DT
    if (!s.jumped) assert.ok(s.grounded && s.y === 0, 'still on the ground while crouching')
  }
  assert.ok(Math.abs(t - DT - MOVE.jumpCrouch) < DT + 1e-9, `pushes off after ${MOVE.jumpCrouch} s (got ${(t - DT).toFixed(3)})`)
  // a dodge during the crouch wins
  const d = makeMoveState()
  stepMove(d, intent({ jump: true }), DT)
  stepMove(d, intent({ dodge: true, wantX: 7 }), DT)
  for (let i = 0; i < 10; i++) stepMove(d, intent({ wantX: 7 }), DT)
  assert.ok(d.grounded && isDodging(d), 'dodge cancels the crouch')
  // coyote jumps push off at once
  const c = makeMoveState()
  leaveGround(c, 0.5)
  stepMove(c, intent(), DT)
  stepMove(c, intent({ jump: true }), DT)
  assert.ok(c.jumped && !c.crouched)
}

// --- Landing roll from a big fall ---
{
  const s = makeMoveState()
  leaveGround(s, 6)
  s.coyoteT = 0
  s.vx = 6
  for (let i = 0; i < 300 && !s.landed; i++) stepMove(s, intent({ wantX: 6 }), DT)
  assert.ok(s.landed && s.landRolled && isDodging(s), 'a big fall while running rolls')
  assert.ok(!isInvulnerable(s), 'a landing roll is not a dodge: no invulnerability')
  assert.ok(s.dodgeDirX > 0.99, 'rolls the way it was going')
  const x0 = s.vx
  while (isDodging(s)) stepMove(s, intent({ wantX: 6 }), DT)
  assert.ok(x0 > 0, 'keeps moving forward')
  // the same fall standing still is a hard landing, no roll
  const h = makeMoveState()
  leaveGround(h, 6)
  h.coyoteT = 0
  for (let i = 0; i < 300 && !h.landed; i++) stepMove(h, intent(), DT)
  assert.ok(h.landed && !h.landRolled && h.landImpact === 1 && !isDodging(h))
  // a double-jump landing (about 2.2 m) never rolls
  const j = makeMoveState()
  press(j)
  for (let i = 0; i < 15; i++) stepMove(j, intent({ wantX: 7 }), DT)
  stepMove(j, intent({ jump: true, wantX: 7 }), DT)
  while (!j.landed) stepMove(j, intent({ wantX: 7 }), DT)
  assert.ok(!j.landRolled, 'a double jump lands on its feet')
}

// --- Tap = sidestep, hold = roll (MASTER_PLAN 2.5) ---
{
  const travel = (held: (t: number) => boolean, vx0 = 0) => {
    const s = makeMoveState()
    s.vx = vx0
    let t = 0
    let x = 0
    stepMove(s, intent({ dodge: true, wantX: vx0 || 1, dodgeHeld: held(0) }), DT)
    x += s.vx * DT
    let maxDv = 0
    let prev = s.vx
    let rolled = 0
    while (isDodging(s) && t < 1) {
      t += DT
      stepMove(s, intent({ wantX: vx0, dodgeHeld: held(t) }), DT)
      x += s.vx * DT
      if (s.dodgeRolled) rolled++
      if (isDodging(s)) maxDv = Math.max(maxDv, Math.abs(s.vx - prev))
      prev = s.vx
    }
    return { s, t, x, rolled, maxDv }
  }
  const tap = travel((t) => t < 0.04)
  assert.ok(!tap.s.dodgeRoll && tap.rolled === 0, 'a tap stays a sidestep')
  assert.ok(Math.abs(tap.t - MOVE.stepTime) < 2 * DT, `the sidestep is short (${tap.t.toFixed(2)} s)`)
  assert.ok(Math.abs(tap.x - MOVE.stepDistance) < 0.35, `and covers about ${MOVE.stepDistance} m (${tap.x.toFixed(2)})`)
  const hold = travel(() => true)
  assert.ok(hold.s.dodgeRoll && hold.rolled === 1, 'holding turns it into the roll')
  assert.ok(Math.abs(hold.t - MOVE.dodgeTime) < 2 * DT, `full roll time (${hold.t.toFixed(2)} s)`)
  assert.ok(hold.x > MOVE.dodgeDistance - 1.0, `nearly the full roll distance (${hold.x.toFixed(2)})`)
  assert.ok(hold.maxDv < 4, `no jolt when the sidestep becomes a roll (${hold.maxDv.toFixed(2)} m/s)`)
  // invulnerable through the whole sidestep, as for the roll's start
  const s = makeMoveState()
  stepMove(s, intent({ dodge: true, wantX: 1, dodgeHeld: false }), DT)
  while (isDodging(s)) {
    assert.ok(isInvulnerable(s), 'sidestep keeps the invulnerable window')
    stepMove(s, intent({ dodgeHeld: false }), DT)
  }
  // at a sprint a dodge is always the roll
  const sprint = makeMoveState()
  sprint.vx = 9
  stepMove(sprint, intent({ dodge: true, wantX: 9, dodgeHeld: false }), DT)
  assert.ok(sprint.dodgeRoll)
}

// --- Bending dash (MASTER_PLAN 8.1) ---
{
  // Run a dash to its end; returns the distance along +z and the time.
  const dash = (back: boolean, dt = DT) => {
    const s = makeMoveState()
    stepMove(s, intent({ dash: true, dashBack: back, faceX: 0, faceZ: 1 }), dt)
    assert.ok(s.dashed && isDashing(s), 'the press starts the dash')
    let z = s.vz * dt
    let t = dt
    while (isDashing(s) && t < 2) {
      stepMove(s, intent(), dt)
      z += s.vz * dt
      t += dt
    }
    return { s, z, t }
  }
  const fwd = dash(false)
  assert.ok(Math.abs(fwd.t - MOVE.dashTime) < 2 * DT, `dash time (${fwd.t.toFixed(2)})`)
  assert.ok(Math.abs(fwd.z - MOVE.dashDistance) < 0.4, `forward dash covers its distance (${fwd.z.toFixed(2)})`)
  const back = dash(true)
  assert.ok(Math.abs(back.z + MOVE.dashBackDistance) < 0.4, `backward dash goes the other way (${back.z.toFixed(2)})`)
  assert.ok(back.s.dashEnded || !isDashing(back.s))
  // the same distance at 30 and 120 frames a second
  for (const dt of [1 / 30, 1 / 120]) assert.ok(Math.abs(dash(false, dt).z - fwd.z) < 0.35, `frame-rate independent at ${dt}`)
  // glides out (keeps some speed), then the cool-down stops a second dash at once
  const s = fwd.s
  assert.ok(Math.hypot(s.vx, s.vz) > 3, 'keeps some speed after the dash')
  stepMove(s, intent({ dash: true }), DT)
  assert.ok(!isDashing(s), 'cool-down blocks an instant second dash')
  for (let i = 0; i < 40; i++) stepMove(s, intent(), DT)
  stepMove(s, intent({ dash: true }), DT)
  assert.ok(isDashing(s), 'dash again after the cool-down')
  // in the air: holds the height, once per time in the air
  const air = makeMoveState()
  press(air)
  for (let i = 0; i < 10; i++) stepMove(air, intent(), DT)
  const y0 = air.y
  stepMove(air, intent({ dash: true }), DT)
  assert.ok(isDashing(air), 'air dash starts')
  while (isDashing(air)) stepMove(air, intent(), DT)
  assert.ok(Math.abs(air.y - y0) < 0.05, `height held through the air dash (${(air.y - y0).toFixed(3)})`)
  for (let i = 0; i < 40; i++) stepMove(air, intent(), DT)
  if (!air.grounded) {
    stepMove(air, intent({ dash: true }), DT)
    assert.ok(!isDashing(air), 'only one dash per time in the air')
  }
  // no dash during a dodge; no dodge during a dash
  const d = makeMoveState()
  stepMove(d, intent({ dodge: true, wantX: 1 }), DT)
  stepMove(d, intent({ dash: true }), DT)
  assert.ok(!isDashing(d), 'no dash while dodging')
  const e = makeMoveState()
  stepMove(e, intent({ dash: true }), DT)
  stepMove(e, intent({ dodge: true, wantX: 1 }), DT)
  assert.ok(!isDodging(e), 'no dodge while dashing')
  // a jump late in the dash ends it and keeps the speed
  const j = makeMoveState()
  stepMove(j, intent({ dash: true }), DT)
  while (j.dashT < MOVE.dashJumpCancel) stepMove(j, intent(), DT)
  stepMove(j, intent({ jump: true }), DT)
  for (let i = 0; i < 10; i++) stepMove(j, intent(), DT)
  assert.ok(!isDashing(j) && !j.grounded && Math.hypot(j.vx, j.vz) > 4, 'dash-jump carries the speed')
}

// Step 44: a dodge at a sprint slides 0.6-0.8 s on the flat, longer downhill, shorter uphill; same invulnerable window
{
  const { isSliding, isInvulnerable } = await import('./move.ts')
  const slideFor = (slope: number): { t: number; d: number; invT: number } => {
    const s = makeMoveState()
    const sprint = 6.5 * 1.32
    for (let i = 0; i < 60; i++) stepMove(s, intent({ wantZ: sprint }), DT)
    stepMove(s, intent({ wantZ: sprint, dodge: true, slide: true, slope }), DT)
    assert.ok(isSliding(s), 'sliding')
    let t = DT
    let d = 0
    let invT = isInvulnerable(s) ? DT : 0
    while (isSliding(s) && t < 3) {
      stepMove(s, intent({ wantZ: sprint, slide: true, slope }), DT)
      d += s.vz * DT
      t += DT
      if (isInvulnerable(s)) invT += DT
    }
    return { t, d, invT }
  }
  const flat = slideFor(0)
  assert.ok(flat.t >= 0.6 && flat.t <= 0.8, `flat slide ${flat.t.toFixed(2)} s`)
  const down = slideFor(-0.36)
  const up = slideFor(0.36)
  assert.ok(down.t > flat.t && down.d > flat.d, 'longer downhill')
  assert.ok(up.t < flat.t, 'shorter uphill')
  assert.ok(Math.abs(flat.invT - (MOVE.dodgeITo - MOVE.dodgeIFrom)) < 0.05, `invulnerable ${flat.invT.toFixed(2)} s, like a roll`)
  // a dodge at a run (not a sprint) is still the roll
  const r = makeMoveState()
  for (let i = 0; i < 60; i++) stepMove(r, intent({ wantZ: 5 }), DT)
  stepMove(r, intent({ wantZ: 5, dodge: true, slide: true }), DT)
  assert.ok(!isSliding(r) && isDodging(r), 'a run dodges')
  // a jump ends the slide and keeps the speed
  const j = makeMoveState()
  for (let i = 0; i < 60; i++) stepMove(j, intent({ wantZ: 8.5 }), DT)
  stepMove(j, intent({ wantZ: 8.5, dodge: true, slide: true }), DT)
  for (let i = 0; i < 10; i++) stepMove(j, intent({ wantZ: 8.5, slide: true }), DT)
  stepMove(j, intent({ wantZ: 8.5, jump: true, slide: true }), DT)
  assert.ok(!isSliding(j), 'a jump ends it')
}

// Step 46: a hang at the top, 60% air steering, the double jump turns toward the stick
{
  assert.ok(Math.abs(MOVE.airAccel / MOVE.groundAccel - 0.6) < 0.01, 'air steering is 60% of the ground')
  const s = makeMoveState()
  stepMove(s, intent({ jump: true }), DT)
  let top = 0
  let nearTop = 0
  let fastRise = 0
  for (let i = 0; i < 200 && !(s.grounded && i > 5); i++) {
    stepMove(s, intent(), DT)
    top = Math.max(top, s.y)
    if (!s.grounded && Math.abs(s.vy) < MOVE.hangV) nearTop++
    else if (!s.grounded && s.vy > MOVE.hangV) fastRise++
  }
  assert.ok(nearTop * DT > 0.1, `hangs near the top (${(nearTop * DT).toFixed(2)} s)`)
  assert.ok(fastRise * DT < 0.32, 'the rise is quick')
  // running north, double jump with the stick east: now heading east
  const d = makeMoveState()
  d.vz = 7
  stepMove(d, intent({ wantZ: 7, jump: true }), DT)
  for (let i = 0; i < 12; i++) stepMove(d, intent({ wantZ: 7 }), DT)
  assert.ok(!d.grounded)
  stepMove(d, intent({ wantX: 7, jump: true }), DT)
  assert.ok(d.doubleJumped || d.airJumpsUsed === 1, 'double jumped')
  assert.ok(d.vx > 5 && Math.abs(d.vz) < 0.5, `turned east (${d.vx.toFixed(2)}, ${d.vz.toFixed(2)})`)
}

// --- Three-stage jump: up, a clean boost higher, then the flip the stick asks for (Tim 23 Dec) ---
{
  const rise = (presses: number): number => {
    const s = makeMoveState()
    let peak = 0
    for (let n = 0; n < presses; n++) {
      press(s)
      assert.deepEqual([s.jumped, s.doubleJumped, s.flipped], [n === 0, n === 1, n === 2], `press ${n + 1}`)
      while (s.vy > 0) {
        stepMove(s, intent(), DT)
        peak = Math.max(peak, s.y)
      }
    }
    flight(s)
    assert.equal(s.airJumpsUsed, 0, 'all three back on the ground')
    return peak
  }
  const [one, two, three] = [1, 2, 3].map(rise)
  assert.ok(two - one > one, `the boost lifts more than the jump did (${one.toFixed(2)}, ${two.toFixed(2)})`)
  assert.ok(three - two > 0.3 && three < 4, `the flip a little more (${three.toFixed(2)})`)
  for (const [flip, dir] of [[undefined, 'front'], ['front', 'front'], ['back', 'back'], ['left', 'left'], ['right', 'right']] as const) {
    const s = makeMoveState()
    press(s)
    for (let i = 0; i < 10; i++) stepMove(s, intent(), DT)
    stepMove(s, intent({ jump: true, flip }), DT)
    assert.ok(s.doubleJumped && s.flipT < 0, 'no flip in the boost')
    for (let i = 0; i < 10; i++) stepMove(s, intent(), DT)
    stepMove(s, intent({ jump: true, flip }), DT)
    assert.ok(s.flipped && s.flipT >= 0 && s.flipDir === dir, `${flip} -> ${s.flipDir}`)
  }

  // the way of the stick: any clear push, a push let go of just before the press, else to the front
  {
    const aim: FlipAim = { dir: 'front', t: 0 }
    const push = (f: number, r: number, sec = DT): string => {
      let d = ''
      for (let i = 0; i < Math.round(sec / DT); i++) d = stepFlipAim(aim, f, r, DT)
      return d
    }
    assert.equal(push(0, 0), 'front')
    // keys, and a thumb on the stick that is never quite straight
    for (const [f, r, d] of [[-1, 0, 'back'], [0, -1, 'left'], [0, 1, 'right'], [1, 0, 'front'], [-0.9, 0.4, 'back'], [0.3, 0.8, 'right'], [-0.35, -0.7, 'left'], [-0.14, 0.05, 'back'], [0.02, 0.12, 'right']] as const) assert.equal(push(f, r), d, `${f}, ${r}`)
    push(-1, 0)
    assert.equal(push(0, 0, 0.15), 'back', 'let go of just before')
    assert.equal(push(0, 0, 0.2), 'front', '... but not long before')
    push(0, 1)
    assert.equal(push(1, 0), 'front', 'a new push counts at once')
  }

  // it carries them over the ground: further than the run would, the same at any frame rate, and as fast as before after it
  const carried = (want: number, dt: number, dir: 'front' | 'back' | 'left' | 'right' = 'front', stop = 0): { x: number; z: number; end: number; jolt: number } => {
    const s = makeMoveState()
    const run = { wantZ: want }
    const wait = (sec: number, o: Partial<MoveIntent> = run): void => {
      for (let i = 0; i < Math.round(sec / dt); i++) stepMove(s, intent(o), dt)
    }
    wait(0.5)
    stepMove(s, intent({ ...run, jump: true }), dt)
    wait(0.3)
    stepMove(s, intent({ ...run, jump: true }), dt)
    wait(0.2)
    let x = 0
    let z = 0
    let jolt = 0
    stepMove(s, intent({ ...run, jump: true, flip: dir }), dt)
    while (s.flipT >= 0) {
      const v = [s.vx, s.vz]
      stepMove(s, intent(stop && s.flipT > stop ? {} : run), dt)
      x += s.vx * dt
      z += s.vz * dt
      jolt = Math.max(jolt, Math.hypot(s.vx - v[0], s.vz - v[1]) / dt)
    }
    assert.ok(!s.grounded, 'round before they land')
    return { x, z, end: Math.hypot(s.vx, s.vz), jolt }
  }
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const c = carried(5, dt)
    assert.ok(Math.abs(c.z - (5 * MOVE.flipTime + FLIP.reach)) < 0.35 && Math.abs(c.x) < 1e-9, `${c.z.toFixed(2)} m at ${1 / dt} Hz`)
    assert.ok(Math.abs(c.end - 5) < 0.4, `${c.end.toFixed(2)} m/s after it`)
    assert.ok(c.jolt < 40, `no jolt (${c.jolt.toFixed(0)} m/s²)`)
  }
  // from a standing jump by the way they face (+Z: their left is +X)
  for (const [dir, x, z] of [['front', 0, 1], ['back', 0, -1], ['left', 1, 0], ['right', -1, 0]] as const) {
    const c = carried(0, DT, dir)
    assert.ok(Math.hypot(c.x - x * FLIP.drift, c.z - z * FLIP.drift) < 0.1, `${dir}: ${c.x.toFixed(2)}, ${c.z.toFixed(2)}`)
    assert.ok(c.end < 0.2)
  }
  // a dash in the middle of it has the body to itself
  const d = makeMoveState()
  press(d)
  for (let i = 0; i < 10; i++) stepMove(d, intent(), DT)
  press(d)
  press(d)
  assert.ok(d.flipT >= 0)
  stepMove(d, intent({ dash: true }), DT)
  assert.ok(d.dashed && d.flipT < 0, 'a dash ends the flip')
}

// --- Earth's pillar: one an airtime, a cool-down between two, and a top (Tim 23 Dec) ---
{
  const f = FLIGHT.earth
  /** ten seconds of whatever `how` presses; the most pillars at once in the air, how many in all, and the highest point */
  const mash = (how: (i: number, s: MoveState) => Partial<MoveIntent>): { peak: number; pillars: number; most: number; gaps: number[] } => {
    const s = makeMoveState()
    let peak = 0
    let air = 0
    let most = 0
    const at: number[] = []
    for (let i = 0; i < 60 * 14; i++) {
      stepMove(s, intent({ flight: f, ...how(i, s) }), DT)
      if (s.flightStarted) {
        at.push(i * DT)
        most = Math.max(most, ++air)
      }
      if (s.grounded) air = 0
      peak = Math.max(peak, s.y)
    }
    return { peak, pillars: at.length, most, gaps: at.slice(1).map((t, i) => t - at[i]) }
  }
  // held for a moment, let go, held again, over and over: what used to climb for ever
  const ways = [
    mash((i) => ({ jump: i % 18 === 0, jumpHeld: i % 18 < 15 })),
    mash((i) => ({ jump: i % 7 === 0, jumpHeld: i % 7 < 4 })),
    mash((i) => ({ jump: i % 40 === 0, jumpHeld: i % 40 < 34, wantX: 6 })),
    mash((_, s) => ({ jump: s.grounded, jumpHeld: !s.grounded })),
  ]
  for (const [i, r] of ways.entries()) {
    assert.ok(r.most <= PILLAR.active, `way ${i}: one pillar until the feet are down again`)
    assert.ok(r.gaps.every((g) => g >= PILLAR.cooldown - DT), `way ${i}: ${r.gaps.map((g) => g.toFixed(1))}`)
    // (the boost and the flip may still come after it)
    assert.ok(r.peak < PILLAR.height + 2.6, `way ${i}: ${r.peak.toFixed(2)} m`)
  }
  assert.ok(ways[0].pillars >= 2 && ways[3].pillars >= 2, 'and it does come back')

  // by itself it never lifts over its top, from however high it starts
  for (const start of [0.2, 1.3, 2.6, 3.9]) {
    const s = makeMoveState()
    leaveGround(s, start)
    s.coyoteT = 0
    s.vy = 3
    let peak = 0
    for (let i = 0; i < 90; i++) {
      stepMove(s, intent({ flight: f, jumpHeld: true }), DT)
      peak = Math.max(peak, s.y)
    }
    assert.ok(peak <= PILLAR.height + 1e-9, `from ${start}: ${peak.toFixed(2)}`)
  }
  // why it does not come is said, once a hold: in the air off the last one, too soon, too high
  const held = (s: MoveState, n = 40): (string | null)[] => {
    const out: (string | null)[] = []
    for (let i = 0; i < n; i++) {
      stepMove(s, intent({ flight: f, jumpHeld: true }), DT)
      if (s.pillarDenied) out.push(s.pillarDenied)
    }
    return out
  }
  const s = makeMoveState()
  leaveGround(s, 3)
  s.coyoteT = 0
  held(s, 20)
  assert.ok(s.flying && s.pillarUsed && s.pillarCd > 3.5)
  stepMove(s, intent({ flight: f }), DT)
  assert.deepEqual(held(s, 20), ['air'])
  assert.ok(!s.flying)
  while (!s.grounded) stepMove(s, intent({ flight: f }), DT)
  leaveGround(s, 3)
  s.coyoteT = 0
  assert.deepEqual(held(s, 18), ['cooldown'])
  const high = makeMoveState()
  leaveGround(high, 7)
  high.coyoteT = 0
  assert.deepEqual(held(high, 18), ['high'])
  resetMove(high)
  assert.equal(high.pillarCd, 0)

  // the others may let go and ride on, but the ground throws them up once
  for (const el of ['fire', 'water', 'air'] as const) {
    const m = makeMoveState()
    stepMove(m, intent({ jump: true, jumpHeld: true, flight: FLIGHT[el] }), DT)
    let peak = 0
    for (let i = 0; i < 60 * 8; i++) {
      stepMove(m, intent({ flight: FLIGHT[el], jumpHeld: i % 16 < 14 }), DT)
      peak = Math.max(peak, m.y)
    }
    assert.ok(peak < Math.max(5, FLIGHT[el].ceiling + 1), `${el}: ${peak.toFixed(1)} m`)
  }
}

console.log('move tests passed')

// look plan Step 55: a held dodge starts as the sidestep and becomes the roll, but still covers the roll's length
{
  const s = makeMoveState()
  stepMove(s, intent({ dodge: true, dodgeHeld: true, wantX: 7 }), DT)
  let x = s.vx * DT
  let n = 0
  while (isDodging(s) && n++ < 400) {
    stepMove(s, intent({ dodgeHeld: true, wantX: 7 }), DT)
    x += s.vx * DT
  }
  assert.ok(x > 3.5 && x < 5, `held roll covers 3.5-5 m (got ${x.toFixed(2)})`)
}
// the flip gets all the way round, however close over the ground it is asked for
for (const dt of [1 / 30, 1 / 60, 1 / 120]) for (const y of [0.05, 0.2, 0.4, 0.7, 1, 1.6]) for (const vy of [-7, -2, 0]) {
  const s = makeMoveState()
  s.grounded = false
  s.airJumpsUsed = 1
  s.y = y
  s.vy = vy
  stepMove(s, intent({ jump: true }), dt)
  assert.ok(s.flipped)
  let t = 0
  for (; !s.grounded && t < 3; t += dt) stepMove(s, intent(), dt)
  assert.ok(t > FLIP.time * 0.96, `from ${y} m at ${vy} m/s: ${t.toFixed(2)} s in the air`)
}
assert.equal(flipLift(2), MOVE.flipSpeed)
