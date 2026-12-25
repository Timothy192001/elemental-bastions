// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hold-charge/hold-charge.test.ts
// The bar's numbers, and the stance on the game's own skeleton and guard.
import assert from 'node:assert/strict'
import { CHARGE_ELEMENTS, HOLD, chargeNow, showCharge, tellThrown } from '../../game/hold-charge.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { copyPose, makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START } from '../../game/motion-rig.ts'
import { BAR, GLOW, GLOW_COLORS, barLook, seeds } from './rules.ts'
import { ChargeStance, SHAPES, STANCE, layCharge } from './stance.ts'

// ---- the bar: nothing at all unless something charges ---------------------------------------------------------------
assert.equal(barLook(false, 0, Infinity, 0).show, false)
assert.deepEqual(barLook(true, 0, 0, 0), { show: true, percent: 0, full: false })
assert.equal(barLook(true, 0.505, 0, 0).percent, 50)
assert.deepEqual(barLook(true, 0.999, 0, 0), { show: true, percent: 99, full: false }, 'only a full charge says 100')
assert.deepEqual(barLook(true, 1, 0, 0), { show: true, percent: 100, full: true })
assert.deepEqual(barLook(false, 0, BAR.linger / 2, 0.8), { show: true, percent: 80, full: false }, 'what was thrown, for a moment')
assert.equal(barLook(false, 0, BAR.linger, 0.8).show, false)
{
  const a = seeds(GLOW.motes.high)
  assert.ok(a.length === GLOW.motes.high * 4 && a.every((v) => v >= 0 && v < 1))
  assert.deepEqual(a.slice(0, 8), seeds(2))
  for (const el of CHARGE_ELEMENTS) assert.equal(GLOW_COLORS[el].length, 2)
}

// ---- the stance --------------------------------------------------------------------------------------------------------
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
const b = fs.readFileSync(new URL('../../../public/models/rigged/captain_anims.glb', import.meta.url))
const game = readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
const lib = buildLibrary(game.rest!, [{ from: 'game', rest: game.rest!, scale: game.scale, clips: game.clips }])
const { rest } = lib
const guard = samplePose(makePose(), lib.get('guard.fire').clip, 0.4)
const was = placeJoints(makeJoints(), guard, rest, FINGER_START)
const at = (j: typeof was, bone: number): [number, number, number] => [j.pos[bone * 3], j.pos[bone * 3 + 1], j.pos[bone * 3 + 2]]
const FEET = [BONE.footL, BONE.footR]
const DT = 1 / 60

for (const el of CHARGE_ELEMENTS) {
  const v = chargeNow.match
  const s = new ChargeStance()
  s.update(DT, v)
  assert.equal(s.shows, false, 'nothing is laid on a body that does not charge')
  const same = copyPose(makePose(), guard)
  layCharge(same, rest, s)
  assert.deepEqual(same, guard)

  const now = makeJoints()
  let before = at(was, BONE.handL)
  const frame = (): void => {
    s.update(DT, v)
    const p = copyPose(makePose(), guard)
    layCharge(p, rest, s)
    placeJoints(now, p, rest, FINGER_START)
    assert.ok(p.rot.every(Number.isFinite))
    // the boots stand on the ground all the while
    for (const f of FEET) assert.ok(Math.abs(at(now, f)[1] - at(was, f)[1]) < 0.02, `${el}: a boot is ${(at(now, f)[1] - at(was, f)[1]).toFixed(3)} m off the ground`)
    const h = at(now, BONE.handL)
    assert.ok(Math.hypot(h[0] - before[0], h[1] - before[1], h[2] - before[2]) < 0.4, `${el}: no hand jumps`)
    before = h
  }
  for (let t = 0; t < HOLD.full; t += DT) {
    showCharge(v, true, el, t / HOLD.full)
    frame()
  }
  assert.ok(s.weight > 0.98)
  const sunk = at(was, BONE.pelvis)[1] - at(now, BONE.pelvis)[1]
  assert.ok(sunk > SHAPES[el].sink * 0.85, `${el} is grounded: ${sunk.toFixed(2)} m lower`)
  assert.ok(at(now, BONE.footL)[0] - at(now, BONE.footR)[0] > at(was, BONE.footL)[0] - at(was, BONE.footR)[0] + SHAPES[el].wide, `${el} stands wide`)
  if (el === 'stone') for (const h of [BONE.handL, BONE.handR]) assert.ok(at(now, h)[1] > at(now, BONE.head)[1], 'the rock is held up high')
  if (el === 'flame') assert.ok(at(now, BONE.handL)[2] > at(now, BONE.handR)[2] + 0.3, 'one palm ahead, one fist drawn back')

  // let go: the slam comes with the blow and not before it, and then the body is its own again
  tellThrown(v, el, 1)
  showCharge(v, false)
  for (let i = 0; i < 24; i++) frame()
  assert.equal(s.slam, 0)
  v.blows++
  let low = Infinity
  let deep = 0
  for (let i = 0; i < 60; i++) {
    frame()
    low = Math.min(low, at(now, BONE.pelvis)[1])
    deep = Math.max(deep, s.slam)
  }
  assert.ok(Math.abs(deep - SHAPES[el].slam) < 1e-9 && low < at(was, BONE.pelvis)[1] - 0.25 * SHAPES[el].slam, `${el}: the blow takes the body down`)
  assert.equal(s.shows, false)
  // a blow nobody charged for shows nothing
  v.blows++
  s.update(DT, v)
  assert.equal(s.slam, 0)
}
assert.ok(SHAPES.stone.slam > Math.max(SHAPES.flame.slam, SHAPES.tide.slam, SHAPES.gale.slam) && STANCE.slam.down < 0.1)
console.log('hold-charge looks: ok')
