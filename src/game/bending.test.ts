import { isFireAir } from './bending-fireair-moves.ts'
import { isSignature } from './bending-signature-moves.ts'
import assert from 'node:assert/strict'
import {
  BEND_MOVES, BEND_ORDER, FAMILY_ORDER, FPS, choosePlan, cleanClipName, clipAt, defaultPlan, familyMoves, fitPlan, frameAt, frameTime,
  looksLike, markDelay, markFrame, pathAt, planTime, type BendMark, type BendMoveId, type ClipInfo,
} from './bending-moves.ts'
import {
  BENDING, armoured, chillBy, cooldownShare, denies, hudState, isHeld, newBend, planBook, press, released, resetBend, rooted, stepBend, struck,
  thaw, untouchable, type BendCtx, type BendState, type BendStep,
} from './bending.ts'

const ALL = (Object.keys(BEND_MOVES) as BendMoveId[]).filter((id) => !isFireAir(id) && !isSignature(id)) // (theirs: bending-fireair.test.ts, bending-signature.test.ts)

// ---- the table: eighteen moves, the Seismic Slam and the Break-Free ------------------------------------------------
{
  assert.equal(BEND_ORDER.length, 19)
  assert.equal(new Set(BEND_ORDER).size, 19)
  assert.equal(ALL.length, 20)
  assert.deepEqual(FAMILY_ORDER.map((f) => familyMoves(f).length), [5, 5, 5, 4])
  assert.ok(!BEND_ORDER.includes('break-free'))
  for (const id of ALL) {
    const m = BEND_MOVES[id]
    assert.equal(m.id, id)
    assert.ok(m.plans.length >= 1)
    assert.ok(m.cost >= 0 && m.cost <= 32, `${id}: cost`)
    assert.ok(m.cooldown > 0)
    const marks = new Set(m.plans[0].marks.map(([k]) => k))
    for (const p of m.plans) {
      let last = 0
      for (const [mark, f] of p.marks) {
        assert.ok(f > last && f <= p.frames, `${id} ${p.clip}: ${mark} on frame ${f} is in order`)
        last = f
      }
      // every plan of a move does the same things, only on its own frames
      if (id !== 'ice-spikes') for (const k of marks) assert.ok(markFrame(p, k) > 0 || k === 'plant', `${id} ${p.clip}: has ${k}`)
      assert.ok(p.cancel >= last || last - p.cancel < 1, `${id} ${p.clip}: nothing is left to fire once the fighter is let go`)
      assert.ok(p.cancel <= p.frames && p.aim <= p.frames)
      assert.ok(markFrame(p, m.kata.on) > 0, `${id}: the fallback clip lands on a real mark`)
      if (m.armour) assert.ok(markFrame(p, m.armour.from) > 0 && markFrame(p, m.armour.to) > 0, `${id}: armour marks`)
      // no move holds the fighter for longer than two seconds, and the first blow comes within one
      assert.ok(frameTime(p.cancel) / p.rate < 2.0, `${id} ${p.clip}: held ${(frameTime(p.cancel) / p.rate).toFixed(2)} s`)
      if (p.path) {
        assert.equal(p.path[0][0], 1)
        assert.ok(p.path[p.path.length - 1][0] >= p.frames)
      }
    }
  }
  // the frames the animators marked (30 a second)
  assert.equal(markFrame(defaultPlan('splitstone'), 'split'), 20)
  assert.equal(markFrame(defaultPlan('stone-wall'), 'rise'), 22)
  assert.equal(markFrame(defaultPlan('slab-shot'), 'launch'), 20)
  assert.equal(markFrame(defaultPlan('rock-gauntlets'), 'uppercut'), 25)
  assert.equal(markFrame(defaultPlan('rock-gauntlets'), 'hammer'), 41)
  assert.equal(markFrame(defaultPlan('water-jet'), 'jet'), 21)
  assert.equal(markFrame(defaultPlan('tidal-rush'), 'surge'), 27)
  assert.equal(frameTime(1), 0)
  assert.equal(Math.round(frameAt(frameTime(20))), 20)
  assert.ok(Math.abs(planTime(defaultPlan('splitstone')) - 45 / 30 / defaultPlan('splitstone').rate) < 1e-9)
}

// ---- finding clips in a character file ------------------------------------------------------------------------
{
  const clip = (name: string, frames: number): ClipInfo => ({ name, seconds: (frames - 1) / FPS })
  assert.equal(cleanClipName('Armature|Bend_E01_Splitstone_v01.001'), 'Bend_E01_Splitstone_v01')
  assert.ok(looksLike('V68_StoneWall', 'stone-wall'))
  assert.ok(looksLike('Armature|Bend_E02_StoneWall_v03', 'stone-wall'))
  assert.ok(looksLike('E02', 'stone-wall'))
  assert.ok(!looksLike('Bend_E02E04_WallGauntlets_Chain_v01', 'stone-wall'))
  assert.ok(!looksLike('Bend_E02E04_WallGauntlets_Chain_v01', 'rock-gauntlets'))
  assert.ok(!looksLike('Jog_Fwd_Loop', 'dodge'))
  assert.ok(looksLike('Bend_R01_BreakFree_v01', 'break-free'))
  // the newer kit wins where both are there
  const both = [clip('Bend_W01_WaterJet_v01', 43), clip('BendWS_W01_WaterJet_v02', 43)]
  assert.equal(choosePlan('water-jet', both)!.clip, 'BendWS_W01_WaterJet_v02')
  assert.equal(choosePlan('water-jet', both.slice(0, 1))!.clip, 'Bend_W01_WaterJet_v01')
  // each kit's own frames
  assert.equal(markFrame(choosePlan('ice-spikes', [clip('BendWS_W03_IceSpikes_v02', 46)])!, 'wave3'), 26)
  assert.equal(markFrame(choosePlan('ice-spikes', [clip('Bend_W03_IceSpikes_v01', 46)])!, 'wave3'), 29)
  // an exporter's prefix is kept, so the clip can still be looked up
  assert.equal(choosePlan('splitstone', [clip('Armature|Bend_E01_Splitstone_v01', 46)])!.clip, 'Armature|Bend_E01_Splitstone_v01')
  // the two gauntlet clips are joined; one alone falls back to the plain clip
  const two = choosePlan('rock-gauntlets', [clip('Bend_E04_RockGauntlets_v01', 58), clip('Bend_E04_RockGauntlets_Uppercut_v01', 58), clip('Bend_E04_RockGauntlets_Hammer_v01', 58)])!
  assert.ok(two.splice)
  assert.deepEqual(clipAt(two, 25), { clip: 'Bend_E04_RockGauntlets_Uppercut_v01', frame: 25 })
  assert.deepEqual(clipAt(two, 41), { clip: 'Bend_E04_RockGauntlets_Hammer_v01', frame: 25 })
  assert.equal(choosePlan('rock-gauntlets', [clip('Bend_E04_RockGauntlets_v01', 58), clip('Bend_E04_RockGauntlets_Uppercut_v01', 58)])!.clip, 'Bend_E04_RockGauntlets_v01')
  // a clip with another name and length still plays, its marks stretched to it, the move as long as ever
  const odd = choosePlan('stone-wall', [clip('V68_StoneWall', 97)])!
  assert.equal(odd.clip, 'V68_StoneWall')
  assert.equal(odd.frames, 97)
  assert.ok(Math.abs(markFrame(odd, 'rise') - (1 + 21 * 2)) < 1e-9)
  assert.ok(Math.abs(markDelay(odd, 'rise') - markDelay(defaultPlan('stone-wall'), 'rise')) < 1e-9)
  assert.equal(choosePlan('stone-wall', [clip('Idle_Loop', 60)]), null)
  assert.equal(fitPlan(defaultPlan('dodge'), 37 / 30), defaultPlan('dodge'))
  // the dodge's two sides
  const d = choosePlan('dodge', [clip('BendWS_S04_DodgeSpin_v02', 38), clip('BendWS_S04_DodgeSpinMirror_v02', 38)])!
  assert.equal(clipAt(d, 10, false).clip, 'BendWS_S04_DodgeSpin_v02')
  assert.equal(clipAt(d, 10, true).clip, 'BendWS_S04_DodgeSpinMirror_v02')
  assert.ok(pathAt(d, 38, false).left < -0.3)
  assert.ok(pathAt(d, 38, true).left > 0.3)
  // the ride turns once right round and ends where it began to face
  const ride = defaultPlan('stone-ride')
  assert.ok(pathAt(ride, 40).turn > 90 && pathAt(ride, 40).turn < 260)
  assert.equal(pathAt(ride, 73).turn, 360)
  // a book always has every move
  const book = planBook([])
  for (const id of ALL) assert.ok(book[id].marks.length > 0)
}

// ---- the controller -------------------------------------------------------------------------------------------
const ok: BendCtx = { grounded: true, stun: 0, live: true }
const DT = 1 / 60

/** run the state for `sec` seconds; every mark with the time it fired */
function run(s: BendState, sec: number, ctx: BendCtx = ok, dt = DT): { t: number; id: BendMoveId; mark: BendMark }[] {
  const got: { t: number; id: BendMoveId; mark: BendMark }[] = []
  for (let t = 0; t < sec - 1e-9; t += dt) {
    const o: BendStep = stepBend(s, dt, ctx, 0)
    for (const m of o.marks) got.push({ t: t + dt, id: m.id, mark: m.mark })
  }
  return got
}

for (const id of BEND_ORDER) {
  // every mark goes off once, in order, on its own frame
  const s = newBend()
  press(s, id)
  const got = run(s, 4)
  const p = defaultPlan(id)
  assert.deepEqual(got.map((g) => g.mark), p.marks.map(([m]) => m), `${id}: marks in order`)
  for (const g of got) assert.ok(Math.abs(g.t - markDelay(p, g.mark)) < 0.035, `${id} ${g.mark}: ${g.t.toFixed(3)} against ${markDelay(p, g.mark).toFixed(3)}`)
  assert.equal(s.id, null)
  // ... and none is lost when a frame takes very long (a phone that stalls)
  const slow = newBend()
  press(slow, id)
  assert.deepEqual(run(slow, 4, ok, 0.5).map((g) => g.mark), p.marks.map(([m]) => m), `${id}: no mark is skipped`)
}

{
  // stamina is spent at the start, waits, then comes back
  const s = newBend()
  press(s, 'tidal-rush')
  stepBend(s, DT, ok, 0)
  assert.equal(s.stamina, 100 - BEND_MOVES['tidal-rush'].cost)
  assert.ok(rooted(s))
  assert.equal(cooldownShare(s, 'tidal-rush'), 1)
  run(s, 1)
  assert.equal(s.stamina, 70, 'nothing comes back during the move')
  run(s, 5)
  assert.equal(s.stamina, 100)

  // not twice within the cooldown; the press is remembered for a moment only
  const c = newBend()
  press(c, 'slab-shot')
  run(c, BEND_MOVES['slab-shot'].cooldown - 0.25)
  assert.ok(released(c))
  press(c, 'slab-shot')
  let denied = false
  for (let i = 0; i < 10; i++) denied = stepBend(c, DT, ok, 0).denied !== null || denied
  assert.ok(!denied && c.want === 'slab-shot', 'still waiting')
  run(c, 0.5)
  assert.equal(c.serial, 2, 'the cooldown ran out within the buffer: it went off')

  // too dear: said at once
  const poor = newBend()
  poor.stamina = 5
  press(poor, 'splitstone')
  assert.equal(stepBend(poor, DT, ok, 0).denied, 'stamina')
  assert.equal(poor.id, null)
  assert.equal(poor.want, null)

  // pressed a little early, the next move follows the first
  const q = newBend()
  press(q, 'water-jet')
  const cancel = frameTime(defaultPlan('water-jet').cancel) / defaultPlan('water-jet').rate
  run(q, cancel - 0.2)
  press(q, 'ice-spikes')
  run(q, 0.25)
  assert.equal(q.id, 'ice-spikes')

  // a dodge cuts a move short before its first blow, not after
  const e = newBend()
  press(e, 'mountain-spikes')
  run(e, 0.25)
  press(e, 'dodge', 1, 0)
  const cut = stepBend(e, DT, ok, 0)
  assert.equal(cut.cut, 'mountain-spikes')
  assert.equal(cut.started, 'dodge')
  const late = newBend()
  press(late, 'mountain-spikes')
  run(late, markDelay(defaultPlan('mountain-spikes'), 'wave1') + 0.05)
  press(late, 'dodge', 1, 0)
  assert.equal(stepBend(late, DT, ok, 0).started, null)
}

{
  // the dodge: which way, which clip, and untouchable only in its window
  const s = newBend()
  press(s, 'dodge', 1, 0) // facing +Z, +X is the fighter's left
  stepBend(s, DT, ok, 0)
  assert.equal(s.mirrored, true)
  assert.equal(s.dirX, 1)
  const right = newBend()
  press(right, 'dodge')
  stepBend(right, DT, ok, 0)
  assert.equal(right.mirrored, false)
  assert.ok(right.dirX < -0.99, 'no stick: to the right')
  const p = defaultPlan('dodge')
  let safe = 0
  for (let i = 0; i < 120; i++) {
    stepBend(s, DT, ok, 0)
    if (untouchable(s)) safe += DT
  }
  const want = (frameTime(markFrame(p, 'vulnerable')) - frameTime(markFrame(p, 'immune'))) / p.rate
  assert.ok(Math.abs(safe - want) < 0.04, `safe for ${safe.toFixed(2)} s`)
  assert.ok(want > 0.35 && want < 0.65)
  assert.equal(untouchable(s), false)
}

{
  // a hard blow breaks a move; armour and light blows do not
  const s = newBend()
  press(s, 'slab-shot')
  run(s, 0.1)
  assert.equal(struck(s, false), null)
  assert.equal(struck(s, true), 'slab-shot')
  assert.equal(s.id, null)
  const a = newBend()
  press(a, 'rock-gauntlets')
  run(a, markDelay(defaultPlan('rock-gauntlets'), 'gauntlets') + 0.05)
  assert.ok(armoured(a))
  assert.equal(struck(a, true), null)
  assert.equal(a.id, 'rock-gauntlets')
}

{
  // three chills freeze; held, only the Break-Free works, and it lets go with a moment nobody can touch
  const s = newBend()
  assert.equal(chillBy(s, 1), false)
  assert.equal(chillBy(s, 1), false)
  assert.equal(chillBy(s, 1), true)
  assert.ok(isHeld(s, ok))
  assert.equal(denies(s, 'slab-shot', ok), 'held')
  press(s, 'slab-shot')
  stepBend(s, DT, ok, 0)
  assert.equal(s.id, null)
  press(s, 'break-free')
  const stamina = s.stamina
  const got = run(s, 0.75)
  assert.ok(got.some((g) => g.mark === 'burst'))
  assert.equal(s.stamina, stamina, 'free of charge')
  thaw(s, true)
  assert.ok(untouchable(s))
  assert.equal(isHeld(s, ok), false)
  // not frozen again straight away
  for (let i = 0; i < 6; i++) assert.equal(chillBy(s, 1), false)
  // left alone, the ice melts by itself
  const m = newBend()
  chillBy(m, 3)
  run(m, BENDING.held.freeze - 0.1)
  assert.ok(isHeld(m, ok))
  run(m, 0.2)
  assert.equal(isHeld(m, ok), false)
  assert.ok(m.grace > 0)
  // chills are forgotten
  const f = newBend()
  chillBy(f, 2)
  run(f, BENDING.chill.time + 0.1)
  assert.equal(chillBy(f, 1), false)
  // free, there is nothing to break out of
  assert.equal(denies(newBend(), 'break-free', ok), 'held')
  // stunned hard enough: it works too
  assert.equal(denies(newBend(), 'break-free', { ...ok, stun: 1 }), null)
}

{
  // the round is over: the move under way is dropped and said so
  const s = newBend()
  press(s, 'tidal-rush')
  run(s, 0.4)
  assert.equal(stepBend(s, DT, { ...ok, live: false }, 0).cut, 'tidal-rush')
  resetBend(s)
  assert.equal(s.stamina, 100)
  assert.equal(s.cd['tidal-rush'], 0)
  // not in the air
  press(s, 'stone-wall')
  assert.equal(stepBend(s, DT, { ...ok, grounded: false }, 0).started, null)
  const h = hudState(s, ok)
  assert.equal(h.moves.length, 19)
  assert.ok(h.moves.every((m) => m.ready))
  s.stamina = 10
  assert.ok(hudState(s, ok).moves.find((m) => m.id === 'tidal-rush')!.dear)
}

console.log('bending: all good')
