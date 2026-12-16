import assert from 'node:assert/strict'
import { LIFE, breathDepth, breathRate, headLead, postureSway, stepExertion, windedHunch } from './life-motion.ts'

const dt = 1 / 30
const idle = { speed: 0, grounded: true, fighting: false, hurt: false }
const sprint = { speed: 7.6, grounded: true, fighting: false, hurt: false }

// walking or jogging easily never winds you
let e = 0
for (let i = 0; i < 30 * 60; i++) e = stepExertion(e, dt, { ...idle, speed: 4.5 })
assert.equal(e, 0)

// a 15 s sprint winds you fully; recovery standing takes over 10 s but under 16 s
e = 0
for (let i = 0; i < 30 * 15; i++) e = stepExertion(e, dt, sprint)
assert.ok(e > 0.95, `winded after a long sprint: ${e}`)
let t = 0
while (e > 0.02) {
  e = stepExertion(e, dt, idle)
  t += dt
}
assert.ok(t > 10 && t < 16, `recovery ${t.toFixed(1)} s`)

// fighting winds you too, more slowly
e = 0
for (let i = 0; i < 30 * 5; i++) e = stepExertion(e, dt, { ...idle, fighting: true })
assert.ok(e > 0.2 && e < 0.3, `5 s of fighting: ${e}`)

// in the air nothing builds from speed
assert.equal(stepExertion(0, 1, { ...sprint, grounded: false }), 0)

// breath: calm untouched, winded quicker and deeper, within bounds
assert.equal(breathRate(0), 1)
assert.equal(breathDepth(0), 1)
assert.ok(Math.abs(3.2 / breathRate(1) - 3.2 * LIFE.breath.fastest) < 1e-9)
assert.ok(breathDepth(1) > 2 && breathDepth(1) < 3)
assert.equal(breathRate(5), breathRate(1))

// the hunch only past the threshold, rising smoothly to its max
assert.equal(windedHunch(0.2), 0)
assert.ok(windedHunch(0.6) > 0 && windedHunch(0.6) < windedHunch(1))
assert.ok(Math.abs(windedHunch(1) - LIFE.breath.hunch) < 1e-9)

// head lead: none standing, into the turn, capped
assert.ok(headLead(1, 0) > 0 && headLead(1, 0) < headLead(1, 5), 'standing turns lead less')
assert.ok(headLead(1, 5) > 0 && headLead(-1, 5) < 0)
assert.equal(headLead(50, 5), LIFE.lead.max)

// sway: small, not the same for two captains, and moving
let maxF = 0
let maxS = 0
for (let s = 0; s < 60; s += 0.1) {
  const [f, sd] = postureSway(s, 1.2)
  maxF = Math.max(maxF, Math.abs(f))
  maxS = Math.max(maxS, Math.abs(sd))
}
assert.ok(maxF <= LIFE.sway.fore + 1e-9 && maxF > LIFE.sway.fore * 0.5, `fore ${maxF}`)
assert.ok(maxS <= LIFE.sway.side + 1e-9 && maxS > LIFE.sway.side * 0.5, `side ${maxS}`)
assert.ok(postureSway(3, 0)[0] !== postureSway(3, 2)[0])

console.log('life-motion ok')

// persona: deterministic, inside its bounds, and captains differ
{
  const { PERSONA, persona } = await import('./life-motion.ts')
  assert.deepEqual(persona(3.7), persona(3.7))
  const seen = new Set<string>()
  for (let i = 0; i < 200; i++) {
    const p = persona(i * 0.731 + 0.1)
    assert.ok(Math.abs(p.lean) <= PERSONA.lean && Math.abs(p.tilt) <= PERSONA.tilt)
    assert.ok(p.pump >= PERSONA.pump[0] && p.pump <= PERSONA.pump[1])
    assert.ok(p.breath >= PERSONA.breath[0] && p.breath <= PERSONA.breath[1])
    assert.ok(p.sway >= PERSONA.sway[0] && p.sway <= PERSONA.sway[1])
    seen.add(p.lean.toFixed(4))
  }
  assert.ok(seen.size > 190, 'captains differ')
  console.log('persona ok')
}

// tired run: nothing fresh or standing; full when winded at a run; arms looser
{
  const { tiredRun, blinkGap, LIFE: L } = await import('./life-motion.ts')
  assert.deepEqual(tiredRun(0, 7), { head: 0, shoulders: 0, lean: 0, pump: 1 })
  assert.equal(tiredRun(1, 0).head, 0)
  const t = tiredRun(1, 7)
  assert.ok(Math.abs(t.head - L.tired.head) < 1e-9 && t.pump < 1 && t.pump > 0.7)
  // blinks: calm 3-6 s, quicker winded and fighting
  assert.equal(blinkGap(0, false, 0), 3)
  assert.equal(blinkGap(0, false, 1), 6)
  assert.ok(blinkGap(1, true, 0.5) < blinkGap(0, false, 0.5) / 2)
  console.log('tired / blink ok')
}
