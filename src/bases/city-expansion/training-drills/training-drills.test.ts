// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/training-drills/training-drills.test.ts
import assert from 'node:assert/strict'
import { COMBOS, blowGap } from '../../../game/combo.ts'
import type { ElementId } from '../../../game/elements.ts'
import { makeMoveState, stepMove } from '../../../game/move.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout, isWalkable } from '../../layout/index.ts'
import { gradeOf, meterFill, meterTake, newMeter, resultOf, timesFor } from './comboMeter.ts'
import { DRILL_PAY, allowance, bestKey, dayOf, drillPay, keepBest, loadLog, newLog, normalizeLog, onDay, payable, saveLog, usePay } from './drillRewards.ts'
import { DRILL, DRILL_IDS, DRILL_LEVELS, drillBeats, flipOrder, isHit, pressRun, runOver, startRun, stepRun, type Ask, type DrillRun, type DrillSetup, type Press } from './drillSequence.ts'
import { payIntoBase } from './baseResources.ts'
import { DRILL_ZONE, withDrillPoint, yardSpots } from './yardSpots.ts'

const ELS: readonly ElementId[] = ['earth', 'water', 'fire', 'air']
const right = (ask: Ask): Press => (ask.kind === 'punch' ? { kind: 'punch' } : ask.kind === 'move' ? { kind: 'move', slot: ask.slot } : { kind: 'jump', dir: ask.kind === 'flip' ? ask.dir : 'front' })

/** Plays a whole drill at `hz`, each press `off` seconds from its beat, timed inside the frame like a real key. */
function play(setup: DrillSetup, off = 0, hz = 60) {
  const r = startRun(setup)
  const m = newMeter()
  const dt = 1 / hz
  for (let i = 0; !runOver(r); i++) {
    assert.ok(i < 60 * 60 * 5, 'a drill ends')
    for (let beat = r.beats[r.next]; beat && beat.at + off < r.t + dt; beat = r.beats[r.next]) {
      const n = r.next
      for (const j of pressRun(r, right(beat.ask), beat.at + off - r.t)) meterTake(m, j)
      if (r.next === n) break
    }
    for (const j of stepRun(r, dt)) meterTake(m, j)
  }
  return { r, m, res: resultOf(m, r.beats.length) }
}

// every drill, level and element: beats in order, far enough apart that no press could mean two of them
for (const drill of DRILL_IDS) for (const level of DRILL_LEVELS) for (const element of ELS) {
  const setup: DrillSetup = { drill, level, element, seed: 7 }
  const beats = drillBeats(setup)
  const { good, perfect } = DRILL.levels[level]
  assert.ok(perfect < good && good < DRILL.early)
  assert.ok(beats[0].at >= DRILL.lead)
  // (a flip's presses follow each other as they really come: there one window is enough)
  for (let i = 1; i < beats.length; i++) assert.ok(beats[i].at - beats[i - 1].at > (beats[i].needs && beats[i].group === beats[i - 1].group ? 1 : 2) * good, `${drill} ${level} ${element} ${i}: ${beats[i].at - beats[i - 1].at}`)
  for (const hz of [30, 60, 144]) {
    const best = play(setup, 0, hz)
    assert.equal(best.res.grade, 'S')
    assert.equal(best.res.perfect, beats.length)
    assert.equal(best.res.best, beats.length)
  }
  assert.equal(play(setup, good - 0.005).res.perfect, 0)
  assert.equal(play(setup, good - 0.005).res.good, beats.length)
  assert.ok(play(setup, good - 0.005).res.off > 0)
  // nobody there: everything missed, nothing paid
  const idle = startRun(setup)
  let late = 0
  while (!runOver(idle)) late += stepRun(idle, 1 / 30).length
  assert.equal(late, beats.length)
  assert.deepEqual(idle.verdicts.filter((v) => v && isHit(v.verdict)), [])
}

// the combo is the game's own chain, at the level's pace
{
  const beats = drillBeats({ drill: 'combo', level: 'master', element: 'earth', seed: 1 })
  assert.equal(beats.length, COMBOS.earth.length * DRILL.levels.master.chains)
  assert.ok(Math.abs(beats[1].at - beats[0].at - blowGap('earth', 0)) < 1e-9)
}

// ability targets: every button comes up, never the same button or place twice running; the same seed is the same drill
for (let seed = 0; seed < 40; seed++) {
  const setup: DrillSetup = { drill: 'abilities', level: 'novice', element: 'air', seed, slots: 5 }
  const asks = drillBeats(setup).map((b) => b.ask as Extract<Ask, { kind: 'move' }>)
  assert.equal(new Set(asks.map((a) => a.slot)).size, 5)
  for (let i = 1; i < asks.length; i++) assert.ok(asks[i].slot !== asks[i - 1].slot && asks[i].lane !== asks[i - 1].lane)
  assert.ok(asks.every((a) => a.lane >= 0 && a.lane < DRILL.lanes))
  assert.deepEqual(drillBeats(setup), drillBeats(setup))
}
assert.ok(drillBeats({ drill: 'abilities', level: 'novice', element: 'air', seed: 1, slots: 1 }).every((b) => (b.ask as { slot: number }).slot === 0))

// flips: only back and side flips, each as often as the others
for (const level of DRILL_LEVELS) for (let seed = 0; seed < 20; seed++) {
  const order = flipOrder(6, level, seed)
  for (const d of ['back', 'left', 'right']) assert.equal(order.filter((o) => o === d).length, 2)
}

const toBeat = (r: DrillRun, off: number): void => void stepRun(r, r.beats[r.next].at + off - r.t)
// a press long before its beat means nothing; a little before spoils it; the wrong button is wrong
{
  const r = startRun({ drill: 'combo', level: 'adept', element: 'fire', seed: 1 })
  assert.deepEqual(pressRun(r, { kind: 'punch' }), [])
  toBeat(r, -0.3)
  assert.equal(pressRun(r, { kind: 'punch' })[0].verdict, 'early')
  toBeat(r, 0)
  assert.equal(pressRun(r, { kind: 'move', slot: 0 })[0].verdict, 'wrong')
}
// a flip follows its own jump: late by 0.1, the boost and flip are late with it; a missed jump loses the other two
{
  const r = startRun({ drill: 'flips', level: 'novice', element: 'fire', seed: 1 })
  const was = r.beats.map((b) => b.at)
  toBeat(r, 0.1)
  assert.equal(pressRun(r, { kind: 'jump', dir: 'front' })[0].verdict, 'good')
  assert.ok(Math.abs(r.beats[1].at - was[1] - 0.1) < 1e-9 && Math.abs(r.beats[2].at - was[2] - 0.1) < 1e-9)
  assert.equal(r.beats[3].at, was[3])
  toBeat(r, 0)
  assert.equal(pressRun(r, { kind: 'jump', dir: 'left' })[0].verdict, 'perfect')
  toBeat(r, 0)
  assert.equal(pressRun(r, { kind: 'jump', dir: 'front' })[0].verdict, 'wrong')
  toBeat(r, -0.3)
  assert.deepEqual(pressRun(r, { kind: 'jump', dir: 'front' }).map((j) => j.verdict), ['early', 'lost', 'lost'])
  assert.equal(r.next, 6)
}
// pressed on the beats, the game's own three-stage jump really flips, and is down again before the next one starts
for (const level of DRILL_LEVELS) for (const dir of ['back', 'left', 'right'] as const) {
  const mv = makeMoveState()
  const at = [0, DRILL.boost, DRILL.boost + DRILL.flip]
  const seen: string[] = []
  let down = 0
  for (let t = 0, n = 0; t < DRILL.levels[level].rest - DRILL.early; t += 1 / 60) {
    const jump = n < 3 && t >= at[n]
    if (jump) n++
    stepMove(mv, { wantX: 0, wantZ: 0, jump, dodge: false, faceX: 0, faceZ: 1, flip: dir, flight: null }, 1 / 60)
    if (mv.jumped) seen.push('jump')
    if (mv.doubleJumped) seen.push('boost')
    if (mv.flipped) seen.push(mv.flipDir)
    if (mv.landed) down = t
  }
  assert.deepEqual(seen, ['jump', 'boost', dir])
  assert.ok(down > 0 && mv.grounded, `${level}: down after ${down}`)
}

// the meter: five in a row double, ten triple; a miss starts over but keeps the score
{
  const m = newMeter()
  const hit = { beat: 0, verdict: 'perfect', off: 0 } as const
  for (let i = 0; i < 5; i++) meterTake(m, hit)
  assert.equal(m.score, 4 * 100 + 200)
  assert.equal(meterTake(m, { beat: 5, verdict: 'late', off: 0 }), 0)
  assert.equal(m.streak, 0)
  assert.equal(m.best, 5)
  assert.equal(meterTake(m, hit), 100)
  assert.deepEqual([0, 4, 5, 10, 15, 99].map(timesFor), [1, 1, 2, 3, 4, 4])
  assert.equal(meterFill(0), 0)
  assert.equal(meterFill(40), 1)
  assert.deepEqual([1, 0.9, 0.75, 0.6, 0.3, 0].map(gradeOf), ['S', 'S', 'A', 'B', 'C', 'D'])
  assert.equal(resultOf(newMeter(), 10).grade, 'D')
}

// pay: by grade and level, never past the day's allowance; a clock set back gives no second one
{
  assert.deepEqual(drillPay('D', 'master'), { gold: 0, essence: 0 })
  assert.ok(drillPay('S', 'master').gold > drillPay('S', 'novice').gold)
  let log = onDay(newLog(), '2026-05-02')
  let gold = 0
  for (let i = 0; i < 30; i++) {
    const p = payable(log, 'S', 'master')
    gold += p.gold
    log = usePay(log, p)
  }
  assert.equal(gold, DRILL_PAY.day.gold)
  assert.deepEqual(allowance(log), { gold: 0, essence: 0 })
  assert.deepEqual(allowance(onDay(log, '2026-05-01')), { gold: 0, essence: 0 })
  assert.deepEqual(allowance(onDay(log, '2026-05-03')), DRILL_PAY.day)
  assert.equal(dayOf(new Date(2026, 0, 5)), '2026-01-05')
  const key = bestKey('gale', 'flips', 'adept')
  const a = keepBest(log, key, { score: 900, grade: 'A' })
  assert.ok(a.record && !keepBest(a.log, key, { score: 900, grade: 'S' }).record)
  assert.deepEqual(normalizeLog(JSON.parse(JSON.stringify(a.log))), a.log)
  for (const junk of [null, 3, 'x', [], { best: [], paid: { gold: -4, essence: 'a' }, day: 5 }, { best: { 'gale.flips.adept': { score: NaN } } }]) assert.deepEqual(normalizeLog(junk), newLog())
}

// the base's own purse gets it, up to its vault; the log is kept, also on a device that will not store it
{
  const store = new Map<string, string>()
  let full = false
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full')
      store.set(k, v)
    },
    removeItem: (k: string) => store.delete(k),
  }
  const first = payIntoBase({ gold: 10, essence: 2 })
  assert.deepEqual(first, { gold: 10, essence: 2 })
  const purse = (): string => store.get('elemental-bases-progress-v1') ?? ''
  assert.ok(purse().length > 0)
  const before = purse()
  assert.deepEqual(payIntoBase({ gold: 0, essence: 0 }), { gold: 0, essence: 0 })
  assert.equal(purse(), before)
  assert.ok(payIntoBase({ gold: 1e9, essence: 0 }).gold < 1e9)
  assert.deepEqual(payIntoBase({ gold: 5, essence: 0 }), { gold: 0, essence: 0 })
  const log = usePay(newLog('2026-05-02'), { gold: 9, essence: 1 })
  assert.ok(saveLog(log))
  assert.deepEqual(loadLog(), log)
  full = true
  const more = usePay(log, { gold: 1, essence: 0 })
  assert.ok(!saveLog(more))
  assert.deepEqual(loadLog(), more)
}

// every base has the yard: the door is one of its own spots, the hero's places are free ground facing the dummies
for (const faction of FACTION_IDS) for (const seed of [1, 7, 42]) {
  const layout = starterBaseLayout(faction, seed)
  const s = yardSpots(layout)
  assert.ok(s)
  assert.equal(s!.dummies.length, DRILL.lanes)
  const mid = s!.dummies[1]
  for (const [name, p] of [['door', s!.door], ['combo', s!.combo], ['abilities', s!.abilities], ['flips', s!.flips]] as const) {
    assert.ok(isWalkable(layout, p.x, p.z), `${faction} ${seed} ${name}`)
    assert.ok(Math.sin(p.yaw) * (mid.x - p.x) + Math.cos(p.yaw) * (mid.z - p.z) > 1, `${faction} ${seed} ${name} faces them`)
  }
  // left to right as the hero sees them
  const { yaw } = s!.combo
  const side = (d: { x: number; z: number }): number => (d.x - mid.x) * Math.cos(yaw) - (d.z - mid.z) * Math.sin(yaw)
  assert.ok(side(s!.dummies[0]) > 0 && side(s!.dummies[2]) < 0)
  const points = layout.interactions.map((i) => ({ zoneId: i.zone, label: 'Train Army', x: i.x, z: i.z }))
  const with_ = withDrillPoint(points, layout)
  assert.equal(with_.length, points.length)
  assert.equal(with_.filter((p) => p.zoneId === DRILL_ZONE).length, 1)
  assert.equal(with_.filter((p) => p.zoneId === 'training-ground').length, points.filter((p) => p.zoneId === 'training-ground').length - 1)
}

console.log('training drills: all tests passed')
