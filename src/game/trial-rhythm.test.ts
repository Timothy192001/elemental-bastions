import assert from 'node:assert/strict'
import {
  TRIAL_MOVES, TRIAL_RHYTHM, beatElement, beatOrder, beatSwings, beatWant, callEta, elementThrown, newBeat, stepBeat, trialMovePick,
  type BeatSense, type TrialBeat,
} from './trial-rhythm.ts'

let seed = 7
const roll = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const DT = 1 / 60
const sense = (o: Partial<BeatSense>): BeatSense => ({ dt: DT, dist: 3, reach: 1.6, skill: 'samurai', swung: false, blocked: false, whiffed: false, ...o })
const R = TRIAL_RHYTHM

// ---- the close stance: the old beat ----
{
  const b = newBeat(1.6, 'samurai', roll, 'close')
  assert.equal(b.stance, 'close')
  assert.equal(b.phase, 'measure')
  assert.equal(beatSwings(b), false)
  assert.ok(b.hold > 1.6 + 0.8 && b.hold < 1.6 + 1.9)
  // measuring ends within the skill's time and steps in
  let t = 0
  while (b.phase === 'measure' && t < 5) {
    stepBeat(b, sense({}), roll)
    t += DT
  }
  assert.equal(b.phase as string, 'enter')
  assert.ok(t <= R.measureTime.samurai[1] + 0.05)
  assert.ok(beatSwings(b))
  assert.ok(b.blows >= 1 && b.blows <= 3)
  // the chain spends its blows, then steps out
  const n = b.blows
  for (let i = 0; i < n; i++) stepBeat(b, sense({ swung: true }), roll)
  assert.equal(b.phase as string, 'exit')
  assert.equal(beatSwings(b), false)
}
{
  // a blocked blow ends the exchange at once
  const c = newBeat(1.6, 'shogun', roll, 'close')
  c.phase = 'enter'
  c.blows = 3
  c.t = 0
  stepBeat(c, sense({ swung: true, blocked: true }), roll)
  assert.equal(c.phase as string, 'exit')
  // after the exit: mostly back to range, else measure close again
  let toRange = 0
  for (let i = 0; i < 200; i++) {
    const e = newBeat(1.6, 'samurai', roll, 'close')
    e.phase = 'exit'
    e.t = 0.01
    stepBeat(e, sense({}), roll)
    assert.equal(e.phase === 'exit' || e.phase === 'measure', true)
    if (e.stance === 'range') toRange++
  }
  assert.ok(toRange > 200 * (R.rangeAfterChain - 0.12) && toRange < 200 * (R.rangeAfterChain + 0.12), `${toRange} of 200 back to range`)
}
{
  // a whiff close by is punished at once; far away it is not
  const w = newBeat(1.6, 'samurai', roll)
  stepBeat(w, sense({ whiffed: true, dist: 6 }), roll)
  assert.notEqual(w.phase, 'enter')
  stepBeat(w, sense({ whiffed: true, dist: 2.5 }), roll)
  assert.equal(w.phase as string, 'enter')
}

// ---- the range stance ----
{
  const b = newBeat(1.6, 'samurai', roll)
  assert.equal(b.stance, 'range')
  assert.equal(b.phase, 'exit', 'opens by backing out to its distance')
  assert.ok(b.hold >= R.range.hold[0] && b.hold <= R.range.hold[1])
  assert.equal(beatSwings(b), false)
  // movement: backs off from 6 m and circles, closes from 20 m at full pace, never stands still at its distance
  b.phase = 'measure'
  const back = beatWant(b, 6, 1, 0, 5)!
  assert.ok(back.x > 0, 'backs away')
  assert.ok(Math.abs(back.z) > 0, 'circles')
  const far = beatWant(b, 20, 1, 0, 5)!
  assert.ok(far.x <= -5 + 1e-9, 'runs back in')
  const at = beatWant(b, b.hold, 1, 0, 5)!
  assert.ok(Math.hypot(at.x, at.z) >= 5 * R.range.pace - 1e-9, 'circling at its distance')
  // near the rope a backing-off foe is not pushed outward
  const edge = { x: 21, z: 0, r: 22 }
  const v = beatWant(b, 6, 1, 0, 5, edge)!
  assert.ok(v.x <= 1e-9, 'no outward part near the rope')
  // the side swaps every so often while measuring
  let swaps = 0
  let side = b.side
  for (let i = 0; i < 60 * 30; i++) {
    b.phase = 'measure'
    b.t = 99
    stepBeat(b, sense({ dist: 11 }), roll)
    if (b.side !== side) swaps++
    side = b.side
  }
  assert.ok(swaps >= 30 / R.range.shift[1] - 1 && swaps <= 30 / R.range.shift[0] + 1, `${swaps} side swaps in 30 s`)
}
{
  // the player comes close: accepted (a short melee exchange) or refused (a side-step, back out to range)
  let accept = 0
  let refuse = 0
  for (let i = 0; i < 300; i++) {
    const b = newBeat(1.6, 'samurai', roll)
    b.phase = 'measure'
    b.t = 99
    for (let k = 0; k < 60 && b.stance === 'range' && !b.order; k++) stepBeat(b, sense({ dist: 4 }), roll)
    if (b.stance === 'close') {
      accept++
      assert.equal(b.phase, 'enter')
    } else {
      refuse++
      assert.equal(b.order?.kind, 'step')
      assert.equal(b.phase, 'exit')
      assert.ok(b.closeT < 0, 'cools down')
    }
  }
  const share = accept / 300
  assert.ok(Math.abs(share - R.meleeAccept.samurai) < 0.09, `accepts ${share}`)
  assert.ok(refuse > 0)
}
{
  // a ranged measure sometimes ends in a rush in, by skill
  const rushes = (skill: string): number => {
    let n = 0
    for (let i = 0; i < 400; i++) {
      const b = newBeat(1.6, skill, roll)
      b.phase = 'measure'
      b.t = 0.001
      stepBeat(b, sense({ dist: 11, skill }), roll)
      if ((b.phase as string) === 'enter') {
        assert.ok(b.rush)
        n++
      }
    }
    return n / 400
  }
  const rec = rushes('recruit')
  const sho = rushes('shogun')
  assert.ok(rec < sho, 'shogun rushes more')
  assert.ok(sho < 0.3)
}

// ---- element pacing: big every few seconds, one small between, never two inside minGap ----
function run(skill: string, secs: number): { big: number[]; small: number[] } {
  const b = newBeat(1.6, skill, roll)
  const out = { big: [] as number[], small: [] as number[] }
  for (let i = 0; i < secs * 60; i++) {
    b.phase = 'measure'
    b.t = 99
    b.closeT = 0
    stepBeat(b, sense({ dist: 11, skill }), roll)
    const size = beatElement(b, 11)
    if (size) {
      out[size].push(i / 60)
      elementThrown(b, roll, size, skill)
    }
  }
  return out
}
for (const skill of ['recruit', 'samurai', 'shogun']) {
  const r = run(skill, 120)
  const all = [...r.big, ...r.small].sort((a, b) => a - b)
  for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] >= R.minGap - 1e-6, `${skill}: two moves ${all[i] - all[i - 1]} s apart`)
  for (let i = 1; i < r.big.length; i++) assert.ok(r.big[i] - r.big[i - 1] >= R.bigGap[skill][0] - 0.02, `${skill}: bigs apart`)
  const bigPerMin = r.big.length / 2
  assert.ok(bigPerMin >= 60 / R.bigGap[skill][1] - 1 && bigPerMin <= 60 / R.bigGap[skill][0] + 1, `${skill}: ${bigPerMin} big a minute`)
  assert.ok(r.small.length <= r.big.length + 1, 'at most one small between bigs')
  assert.ok(r.small.length >= r.big.length * (R.smallChance - 0.25), 'a small move between most bigs')
  const per10 = (r.big.length + r.small.length) / 12
  assert.ok(per10 <= 10 / R.minGap && per10 >= 2, `${skill}: ${per10} element moves per 10 s`)
}
assert.ok(run('shogun', 120).big.length > run('recruit', 120).big.length, 'shogun throws more often')
{
  // no element move while stepping in, from too close, or in the close stance unless measuring from elementFrom
  const b = newBeat(1.6, 'samurai', roll)
  b.bigT = 0
  b.sinceT = 9
  b.phase = 'measure'
  assert.equal(beatElement(b, 11), 'big')
  assert.equal(beatElement(b, 3), null)
  b.phase = 'enter'
  assert.equal(beatElement(b, 11), null)
  b.stance = 'close'
  b.phase = 'measure'
  assert.equal(beatElement(b, 2), null)
  assert.equal(beatElement(b, 4), 'big')
  elementThrown(b, roll, 'big')
  assert.equal(beatElement(b, 4), null)
  // an answer keeps the spacing but leaves the schedule alone
  const a = newBeat(1.6, 'samurai', roll)
  a.phase = 'measure'
  a.bigT = 0
  a.sinceT = 9
  elementThrown(a, roll, 'answer')
  assert.equal(a.bigT, 0)
  assert.equal(beatElement(a, 11), null)
}
{
  // follow-up after its own move lands; punish after the player's big move misses
  const b = newBeat(1.6, 'samurai', roll)
  b.phase = 'measure'
  b.t = 99
  b.sinceT = 0
  b.smallT = 9
  b.smalls = 0
  b.bigT = 9
  stepBeat(b, sense({ dist: 11, landed: true }), roll)
  assert.ok(b.smallT <= R.follow[1] && b.smalls === 1)
  // a miss is punished by skill, never sooner than punishAfter after its own big move
  let punished = 0
  for (let i = 0; i < 300; i++) {
    const m = newBeat(1.6, 'shogun', roll)
    m.phase = 'measure'
    m.t = 99
    m.bigT = 9
    m.bigSince = 5
    stepBeat(m, sense({ dist: 11, skill: 'shogun', missed: true }), roll)
    if (m.bigT <= R.punish[1]) punished++
  }
  assert.ok(Math.abs(punished / 300 - R.punishChance.shogun) < 0.09, `punished ${punished} of 300`)
  const q = newBeat(1.6, 'shogun', roll)
  q.bigT = 9
  q.bigSince = 0.5
  for (let i = 0; i < 20; i++) stepBeat(q, sense({ dist: 11, skill: 'shogun', missed: true }), () => 0)
  assert.ok(q.bigT >= R.punishAfter - 0.5 - 20 * DT - 1e-6, 'not right after its own big move')
}

// ---- call and answer ----
function answers(skill: string, call: { kind: 'shot' | 'construct'; eta: number }, wallReady = true, el: 'earth' | 'air' = 'earth'): { n: number; kinds: Record<string, number>; delays: number[] } {
  const out = { n: 0, kinds: {} as Record<string, number>, delays: [] as number[] }
  for (let i = 0; i < 400; i++) {
    const b: TrialBeat = newBeat(1.6, skill, roll)
    b.phase = 'measure'
    b.t = 99
    b.sinceT = 5
    stepBeat(b, sense({ dist: 11, skill, el, call, wallReady }), roll)
    if (!b.order) continue
    out.n++
    out.delays.push(b.order.t)
    // carried out only once the reaction time is over
    const kind = b.order.kind
    assert.equal(beatOrder(b), null)
    let t = 0
    while (b.order && t < 2) {
      stepBeat(b, sense({ dist: 11, skill, el }), roll)
      t += DT
    }
    assert.equal(beatOrder(b), kind)
    out.kinds[kind] = (out.kinds[kind] ?? 0) + 1
  }
  return out
}
{
  const shot = { kind: 'shot' as const, eta: callEta('shot', 0.6, 11) }
  assert.ok(Math.abs(shot.eta - (0.6 + 11 / R.callSpeed)) < 1e-9)
  const rec = answers('recruit', shot)
  const sam = answers('samurai', shot)
  const sho = answers('shogun', shot)
  assert.ok(rec.n < sam.n && sam.n < sho.n, `answers ${rec.n} < ${sam.n} < ${sho.n}`)
  assert.ok(Math.abs(sam.n / 400 - R.answer.samurai) < 0.09)
  for (const d of sam.delays) assert.ok(d >= R.react.samurai[0] - 1e-9 && d <= R.react.samurai[1] + 1e-9)
  assert.ok((sam.kinds.wall ?? 0) > 0 && (sam.kinds.step ?? 0) > 0 && (sam.kinds.counter ?? 0) > 0, 'walls, steps and counters')
  // no wall when it cannot go up, nor against a construct
  assert.equal(answers('samurai', shot, false).kinds.wall ?? 0, 0)
  assert.equal(answers('samurai', { kind: 'construct', eta: 0.8 }).kinds.wall ?? 0, 0)
  // a shot faster than the reaction: no wall or side-step, only a counter
  const fast = answers('samurai', { kind: 'shot', eta: 0.15 })
  assert.equal((fast.kinds.wall ?? 0) + (fast.kinds.step ?? 0), 0)
  // Air side-steps more than Earth, Earth walls more
  const air = answers('shogun', shot, true, 'air')
  assert.ok((air.kinds.step ?? 0) > (sho.kinds.step ?? 0) && (sho.kinds.wall ?? 0) > (air.kinds.wall ?? 0))
}
{
  // one answer per answerCd; none while stepping in; an element answer too soon after a move becomes a step
  const b = newBeat(1.6, 'shogun', roll)
  b.phase = 'measure'
  b.t = 99
  b.sinceT = 5
  let got = 0
  for (let i = 0; i < 60; i++) {
    stepBeat(b, sense({ dist: 11, skill: 'shogun', call: { kind: 'shot', eta: 1 }, wallReady: true }), roll)
    if (beatOrder(b)) got++
  }
  assert.ok(got <= 1, `${got} answers in 1 s`)
  const e = newBeat(1.6, 'shogun', roll)
  e.phase = 'enter'
  e.stance = 'close'
  e.blows = 2
  stepBeat(e, sense({ dist: 2, skill: 'shogun', call: { kind: 'shot', eta: 1 } }), roll)
  assert.equal(e.order, null)
  for (let i = 0; i < 200; i++) {
    const s = newBeat(1.6, 'shogun', roll)
    s.phase = 'measure'
    s.t = 99
    s.sinceT = 0
    stepBeat(s, sense({ dist: 11, skill: 'shogun', call: { kind: 'shot', eta: 1 }, wallReady: true }), roll)
    if (s.order) assert.equal(s.order.kind, 'step')
  }
}

// ---- which move ----
for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  for (const d of [6, 11, 15]) {
    const p = trialMovePick(el, d, 'big', '', 0.3)
    assert.ok(p, `${el} has a big move at ${d} m`)
    const s = trialMovePick(el, d, 'small', '', 0.3)
    assert.ok(s, `${el} has a small move at ${d} m`)
  }
  // alternates: never the same big move twice when another fits
  let last = ''
  let repeats = 0
  for (let i = 0; i < 50; i++) {
    const p = trialMovePick(el, 11, 'big', last, roll())!
    if (p.key === last) repeats++
    last = p.key
  }
  const fits = TRIAL_MOVES[el].big.filter((r) => 11 >= r.band[0] && 11 <= r.band[1]).length
  if (fits > 1) assert.equal(repeats, 0, `${el} alternates`)
  // every big slot at range can use a wall as an answer: walls are not in the table, the order carries them
}
assert.equal(trialMovePick('earth', 30, 'big', '', 0.5), null, 'nothing past every band')

// the foe's element hits are softened in the Trial, Fire's most
for (const el of ['fire', 'water', 'earth', 'air'] as const) assert.ok(R.elementDamage[el] > 0 && R.elementDamage[el] < 1)
assert.ok(R.elementDamage.fire <= R.elementDamage.earth)

console.log('trial-rhythm tests passed')
