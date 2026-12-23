import assert from 'node:assert/strict'
import { FLIP_LIMBS, makeFlipPose } from './flip-arc.ts'
import { KIT } from './kit.ts'
import { readMotion } from './motion-glb.ts'
import { buildLibrary } from './motion-library.ts'
import { samplePose } from './motion-clip.ts'
import { makeJoints, makePose, placeJoints } from './motion-pose.ts'
import { BONE } from './motion-rig.ts'
import { makeMoveState, stepMove } from './move.ts'
import { POUND, POUND_CLIP, poundPose, poundSpeed } from './pound-pose.ts'

// a beat in the air, then down with everything
{
  assert.ok(poundSpeed(0, 26) > 1 && poundSpeed(POUND.coil * 0.9, 26) >= 0, 'it hangs first')
  assert.equal(poundSpeed(POUND.coil + POUND.drop, 26), -26)
  let was = poundSpeed(0, 26)
  for (let t = 0; t < 1; t += 1 / 240) {
    const v = poundSpeed(t, 26)
    assert.ok(v <= was + 1e-9, 'only ever faster down')
    was = v
  }
  // from the top of a double jump the whole of it is quick, at any frame rate
  for (const dt of [1 / 25, 1 / 60, 1 / 120]) {
    const s = makeMoveState()
    s.grounded = false
    s.y = 2.8
    let t = 0
    let top = 0
    while (!s.grounded && t < 2) {
      t += dt
      s.vy = poundSpeed(t, KIT.pound.dive)
      stepMove(s, { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }, dt)
      top = Math.max(top, s.y)
    }
    assert.ok(t > 0.26 && t < 0.46, `down after ${t.toFixed(2)} s`)
    assert.ok(top < 3.2, 'a hang, not another jump')
  }
}

// the body in the air
{
  const p = makeFlipPose()
  type Part = (typeof FLIP_LIMBS)[number]
  const limb = (n: Part): number[] => [...p.limbs.slice(FLIP_LIMBS.indexOf(n) * 3, FLIP_LIMBS.indexOf(n) * 3 + 3)]
  const bent = (a: Part, b: Part): number => {
    const [x, y] = [limb(a), limb(b)]
    return (Math.acos(Math.max(-1, Math.min(1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2]))) * 180) / Math.PI
  }
  const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0)
  for (let t = 0; t <= 0.8; t += 1 / 120) {
    poundPose(t, p)
    for (const s of ['l', 'r'] as const) {
      const elbow = bent(`upperarm_${s}`, `lowerarm_${s}`)
      const knee = bent(`thigh_${s}`, `calf_${s}`)
      assert.ok(elbow > 30 && elbow < 140, `elbow ${elbow.toFixed(0)} at ${t.toFixed(2)}`)
      assert.ok(knee > 60 && knee < 125, `knee ${knee.toFixed(0)} at ${t.toFixed(2)}`)
    }
  }
  // coiled: the knees up, the fists behind the head, elbows well bent
  poundPose(POUND.coil, p)
  assert.ok(limb('thigh_l')[1] > 0 && bent('thigh_l', 'calf_l') > 105)
  for (const s of ['l', 'r'] as const) assert.ok(limb(`upperarm_${s}`)[1] > 0.6 && limb(`lowerarm_${s}`)[2] < -0.6 && bent(`upperarm_${s}`, `lowerarm_${s}`) > 60)
  const back = sum(p.bend)
  // driven: still tucked, the back closed over it, the fists ahead and below
  poundPose(POUND.coil + 0.3, p)
  assert.ok(sum(p.bend) > back + 0.3 && p.tilt === 1)
  for (const s of ['l', 'r'] as const) assert.ok(limb(`upperarm_${s}`)[2] > 0.6 && limb(`lowerarm_${s}`)[1] < -0.4 && bent(`thigh_${s}`, `calf_${s}`) > 85)
}

// the landing, on the body's own stance
{
  const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
  const b = fs.readFileSync(new URL('../../public/models/rigged/captain_anims.glb', import.meta.url))
  const game = readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  const rest = game.rest!
  const lib = buildLibrary(rest, [{ from: 'game', rest, scale: game.scale, clips: game.clips }])
  const m = lib.named(POUND_CLIP)!
  assert.ok(m && lib.named(POUND_CLIP) === m, 'made once')
  const j = makeJoints()
  const p = makePose()
  const at = (t: number, bone: number): number[] => {
    placeJoints(j, samplePose(p, m.clip, t), rest)
    return [...j.pos.slice(bone * 3, bone * 3 + 3)]
  }
  const hips = (t: number): number => at(t, BONE.pelvis)[1]
  const end = m.clip.duration
  const low = hips(5 / 30)
  assert.ok(low < hips(0) - 0.1 && low < hips(end) - 0.35, 'the whole body goes down into it')
  assert.ok(hips(8 / 30) > low + 0.02 && hips(14 / 30) < low + 0.12, 'a small give back up, and it is held')
  for (const h of [BONE.handL, BONE.handR]) for (const t of [0.07, 0.2, 0.45]) {
    const y = at(t, h)[1]
    assert.ok(y > 0.03 && y < 0.24, `the fist is in the ground at ${t} s (${y.toFixed(2)} m)`)
  }
  // up again: the hips before the hands are home, everything smooth, the feet on the ground all along
  let was = hips(0)
  for (let t = 1 / 60; t <= end; t += 1 / 60) {
    const h = hips(t)
    assert.ok(Math.abs(h - was) < 0.075, `the hips jump at ${t.toFixed(2)}`)
    was = h
    for (const f of [BONE.ballL, BONE.ballR]) {
      const y = at(t, f)[1]
      assert.ok(y > -0.03 && y < 0.2, `a foot at ${y.toFixed(3)} m, ${t.toFixed(2)} s`)
    }
  }
  assert.ok(end > 0.9 && end < 1.4)
}
console.log('pound-pose: all good')
