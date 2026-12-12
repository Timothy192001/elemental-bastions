import assert from 'node:assert/strict'
import { HEAVY, armourTakes, cancelHeavy, chargeStage, enderFor, heavyBusy, heavyHit, heavyMove, makeHeavy, startHeavy, stepHeavy } from './heavy.ts'

const DT = 1 / 30
const run = (s: ReturnType<typeof makeHeavy>, held: (t: number) => boolean, max = 4) => {
  const ev: string[] = []
  for (let t = 0; t < max && heavyBusy(s); t += DT) {
    stepHeavy(s, held(t), DT)
    if (s.released) ev.push(`released ${t.toFixed(2)} stage ${s.stage}`)
    if (s.connected) ev.push(`connected ${t.toFixed(2)}`)
    if (s.ended) ev.push(`ended ${t.toFixed(2)}`)
  }
  return ev
}

// a tap: plain heavy, Earth connects 0.5 s after release
{
  const s = makeHeavy()
  assert.ok(startHeavy(s, 'earth', 'neutral'))
  assert.ok(!startHeavy(s, 'earth', 'neutral'), 'one at a time')
  const ev = run(s, (t) => t < 0.05)
  assert.equal(ev[0].split(' ')[3], '0')
  const rel = Number(ev[0].split(' ')[1])
  const con = Number(ev[1].split(' ')[1])
  assert.ok(Math.abs(con - rel - 0.5) < 0.05, ev.join())
  assert.ok(ev[2].startsWith('ended'))
}
// charge stages
assert.equal(chargeStage(0.4), 0)
assert.equal(chargeStage(0.5), 1)
assert.equal(chargeStage(1.0), 2)
{
  const s = makeHeavy()
  startHeavy(s, 'fire', 'neutral')
  const ev = run(s, () => true)
  const t = Number(ev[0].split(' ')[1])
  assert.ok(Math.abs(t - HEAVY.autoRelease) < 0.05, 'lets go by itself at 1.4 s')
  assert.equal(s.stage, 2)
}
{
  const s = makeHeavy()
  startHeavy(s, 'water', 'neutral')
  for (let t = 0; t < 0.6; t += DT) stepHeavy(s, true, DT)
  stepHeavy(s, false, DT)
  const h = heavyHit(s)
  assert.equal(s.stage, 1)
  assert.ok(Math.abs(h.damage - HEAVY.stage1Damage) < 1e-9 && h.guardCrush === 2 && !h.unblockable)
  s.stage = 2
  assert.ok(heavyHit(s).unblockable && Math.abs(heavyHit(s).damage - HEAVY.stage2Damage) < 1e-9)
}
// Earth's armour takes one hit during startup
{
  const s = makeHeavy()
  startHeavy(s, 'earth', 'neutral')
  assert.ok(armourTakes(s))
  assert.ok(!armourTakes(s), 'only one')
  cancelHeavy(s)
  assert.ok(!heavyBusy(s))
  startHeavy(s, 'fire', 'neutral')
  assert.ok(!armourTakes(s), 'Fire has none')
}
// enders
assert.equal(enderFor(0), 'neutral')
assert.equal(enderFor(1), 'rising')
assert.equal(enderFor(2), 'breaker')
assert.equal(enderFor(3), 'ender')
for (const el of ['earth', 'fire', 'air', 'water'] as const) {
  const n = heavyMove(el, 'neutral')
  for (const k of ['rising', 'breaker', 'ender'] as const) {
    const m = heavyMove(el, k)
    assert.ok(Math.abs(m.startup - n.startup * 1.1) < 1e-9 && Math.abs(m.damage - n.damage * 1.2) < 1e-9, `${el} ${k} timing`)
  }
  assert.equal(heavyMove(el, 'rising').launch, HEAVY.risingLaunch)
  assert.equal(heavyMove(el, 'breaker').balance, 45)
}
assert.equal(heavyMove('air', 'rising').name, 'Sky Sweep')
{
  const s = makeHeavy()
  startHeavy(s, 'air', 'rising')
  assert.equal(s.phase, 'startup', 'enders do not charge')
}
console.log('heavy ok')
{
  const { lightsDone } = await import('./heavy.ts')
  assert.equal(lightsDone(-1, 0, 0, 0, -1), 0)
  assert.equal(lightsDone(0, 0.1, 0.3, 0, -1), 0, 'first light not landed yet')
  assert.equal(lightsDone(0, 0.31, 0.3, 0, -1), 1)
  assert.equal(lightsDone(-1, 0, 0, 0.2, 1), 2, 'in the grace after the 2nd light')
  assert.equal(lightsDone(-1, 0, 0, 0, 1), 0, 'grace over')
  console.log('heavy lights ok')
}
