// Tactical non-spam combat: the five rules.
import assert from 'node:assert/strict'
import {
  TACTICAL, blowResult, canDodge, canStart, guardTriangle, makeTactical, noteAction, onDeflect, onGuardBreak,
  perfectDeflect, stepTactical,
} from './tactical-combat.ts'

const DT = 1 / 60
const run = (s: ReturnType<typeof makeTactical>, secs: number, grounded = true, moving = false) => {
  for (let t = 0; t < secs; t += DT) stepTactical(s, DT, grounded, moving)
}
const settle = (s: ReturnType<typeof makeTactical>) => run(s, 0.8)

// 1. stamina: costs, regen fastest when grounded and paused, winded stall at 0, parry gives back
{
  const s = makeTactical()
  noteAction(s, 'light')
  assert.equal(s.stamina, 100 - TACTICAL.stamina.cost.light, 'a light costs stamina')
  settle(s)
  noteAction(s, 'heavy')
  assert.equal(s.stamina, 100 - TACTICAL.stamina.cost.heavy, "a heavy costs more"); assert.ok(TACTICAL.stamina.cost.heavy > TACTICAL.stamina.cost.light)
  const before = s.stamina
  run(s, 0.3)
  assert.equal(s.stamina, before, 'no regen right after spending')
  const a = makeTactical(); a.stamina = 40; a.sinceSpend = 9
  const b = makeTactical(); b.stamina = 40; b.sinceSpend = 9
  const c = makeTactical(); c.stamina = 40; c.sinceSpend = 9
  run(a, 0.8, true, false)
  run(b, 0.8, true, true)
  run(c, 0.8, false, false)
  assert.ok(a.stamina > b.stamina && b.stamina > c.stamina, 'paused grounded > moving > airborne regen')
  const w = makeTactical()
  for (let i = 0; i < 6; i++) { noteAction(w, 'heavy'); settle(w) }
  // drain to 0 by mashing heavies without resting
  const m = makeTactical()
  for (let i = 0; i < 5; i++) { m.phase = 'idle'; m.attack = null; noteAction(m, 'heavy') }
  assert.equal(m.stamina, 0, 'mashing drains to 0')
  assert.ok(m.windedT > 0, 'winded')
  run(m, TACTICAL.stamina.winded * 0.6)
  assert.equal(m.stamina, 0, 'winded: regen stalls')
  run(m, TACTICAL.stamina.winded + 1)
  assert.ok(m.stamina > 0, 'regen resumes after winded')
  const p = makeTactical(); p.stamina = 30
  onDeflect(p)
  assert.equal(p.stamina, 30 + TACTICAL.stamina.parryBack, 'a clean parry restores stamina')
}

// 2. wind-up / active / recovery commitment
{
  const s = makeTactical()
  noteAction(s, 'heavy')
  assert.equal(s.phase, 'windup')
  assert.equal(noteAction(s, 'heavy'), false, 'mashing cannot restart a heavy in its wind-up')
  assert.equal(noteAction(s, 'light'), false, 'nor cancel it with a light')
  assert.equal(canDodge(s), false, 'no dodge out of a wind-up')
  run(s, TACTICAL.phases.heavy.windup + 0.02)
  assert.equal(s.phase, 'active')
  run(s, TACTICAL.phases.heavy.active + 0.02)
  assert.equal(s.phase, 'recovery')
  assert.equal(canStart(s, 'light'), false, 'a heavy recovery is committed')
  assert.equal(canDodge(s), true, 'dodge opens in recovery')
  run(s, TACTICAL.phases.heavy.recovery + 0.05)
  assert.equal(s.phase, 'idle')
  assert.equal(noteAction(s, 'light'), true, 'free again after recovery')
  run(s, TACTICAL.phases.light.windup + TACTICAL.phases.light.active + 0.02)
  assert.equal(s.phase, 'recovery')
  assert.equal(noteAction(s, 'light'), true, 'a light chains out of a light recovery')
}

// 3. timed parry / perfect deflect
{
  assert.equal(perfectDeflect(0.1, true), true, 'block 100 ms before the hit: perfect deflect')
  assert.equal(perfectDeflect(0.2, true), true, '200 ms edge')
  assert.equal(perfectDeflect(0.3, true), false, 'too early')
  assert.equal(perfectDeflect(0.05, false), false, 'not a parry')
  assert.ok(TACTICAL.parry.window >= 0.18 && TACTICAL.parry.window <= 0.22, 'window 180-220 ms')
  const s = makeTactical(); s.stamina = 10; s.windedT = 1
  assert.equal(onDeflect(s), TACTICAL.parry.stagger, 'attacker staggered')
  assert.equal(s.windedT, 0, 'deflect clears winded')
}

// 4. guard-break triangle
{
  assert.equal(guardTriangle('light', 'guard'), 'blocked')
  assert.equal(guardTriangle('cast', 'guard'), 'blocked')
  assert.equal(guardTriangle('heavy', 'guard'), 'guardBreak')
  assert.equal(guardTriangle('heavy', 'dodge'), 'evaded')
  assert.equal(guardTriangle('heavy', 'flip'), 'evaded')
  assert.equal(guardTriangle('heavy', 'dodge', false), 'hit', 'outside the i-frames it lands')
  assert.equal(guardTriangle('heavy', 'none'), 'hit')
  const s = makeTactical()
  assert.equal(onGuardBreak(s), TACTICAL.guardBreak.stagger)
  assert.equal(s.stamina, 100 - TACTICAL.guardBreak.stamina)
}

// 5. flow chains vs spam
{
  const f = makeTactical()
  noteAction(f, 'light'); settle(f)
  noteAction(f, 'light'); settle(f)
  noteAction(f, 'heavy')
  const r = blowResult(f)
  assert.equal(r.flow, true, 'Light Light Heavy is a flow chain')
  assert.equal(r.k, TACTICAL.flow.bonus)
  assert.ok(r.k >= 1.2 && r.k <= 1.35)

  const c = makeTactical()
  noteAction(c, 'dodge')
  noteAction(c, 'light')
  assert.equal(blowResult(c).flow, true, 'Dodge then Counter')
  const q = makeTactical()
  onDeflect(q)
  noteAction(q, 'heavy')
  assert.equal(blowResult(q).flow, true, 'Parry then Riposte')

  const m = makeTactical()
  const ks: number[] = []
  for (let i = 0; i < 4; i++) { m.phase = 'idle'; m.attack = null; noteAction(m, 'light'); ks.push(blowResult(m).k) }
  assert.equal(ks[0], 1)
  assert.equal(ks[1], 1)
  assert.ok(ks[2] < 1 && ks[3] < ks[2], 'third and later repeats of one button fall off')
  assert.ok(blowResult(m).speed < 1, 'spam is slower too')
  assert.ok(ks[3] < TACTICAL.flow.bonus, 'spam loses to flow')
  run(m, TACTICAL.flow.gap + 0.1)
  m.phase = 'idle'
  noteAction(m, 'light')
  assert.equal(blowResult(m).k, 1, 'a pause resets the repeat count')
}
console.log('tactical-combat: all 5 mechanics ok')
