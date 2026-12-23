import assert from 'node:assert/strict'
import { ARM_BEND, easeArms, softElbow } from './arm-bend.ts'
import { framePose } from './motion-clip.ts'
import { readMotion } from './motion-glb.ts'
import { buildLibrary } from './motion-library.ts'
import { quatApart } from './motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints } from './motion-pose.ts'
import { BONE, FINGER_START } from './motion-rig.ts'
import type { RoleId } from './motion-roles.ts'

const RAD = Math.PI / 180

// the soft limit: never under it, never back on itself, no corner, and a bent arm is left alone
{
  let was = softElbow(0)
  let speed = NaN
  for (let d = 0; d <= 160; d += 0.25) {
    const f = softElbow(d * RAD) / RAD
    assert.ok(f > ARM_BEND.least && f > d - 1e-9, `${d} -> ${f}`)
    const v = (f - was / RAD) / 0.25
    if (d > 0) {
      assert.ok(v > 0 && v < 1.6, `${d}: ${v}`)
      if (speed === speed) assert.ok(Math.abs(v - speed) < 0.03, `a corner at ${d}`)
      speed = v
    }
    was = f * RAD
  }
  assert.ok(Math.abs(softElbow(120 * RAD) - 120 * RAD) < 1e-9)
}

const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] } } }).process.getBuiltinModule('node:fs')
const open = (path: string): ReturnType<typeof readMotion> => {
  const b = fs.readFileSync(new URL(`../../public/models/${path}`, import.meta.url))
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
// the clips the game ships with
const packs = fs.readdirSync(new URL('../../public/models/forge/packs/', import.meta.url)).filter((n) => /\.glb$/.test(n)).map((n) => open(`forge/packs/${n}`))
const rest = packs[0].rest!
const lib = buildLibrary(rest, packs.map((m) => ({ from: 'pack' as const, rest: m.rest!, scale: m.scale, clips: m.clips })))

const p = makePose()
const q = makePose()
const a = makeJoints()
const b = makeJoints()
type V = [number, number, number]
const at = (o: Float32Array, i: number): V => [o[i * 3], o[i * 3 + 1], o[i * 3 + 2]]
const sub = (x: V, y: V): V => [x[0] - y[0], x[1] - y[1], x[2] - y[2]]
const angle = (x: V, y: V): number => Math.acos(Math.max(-1, Math.min(1, (x[0] * y[0] + x[1] * y[1] + x[2] * y[2]) / (Math.hypot(...x) * Math.hypot(...y))))) / RAD
const SIDES = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]] as const

let stiff = 0
let seen = 0
const moves: RoleId[] = ['idle.earth', 'jog.f', 'earth.wall', 'earth.slab', 'fire.ball', 'air.cyclone', 'air.slam', 'air.leap', 'water.jet']
for (const id of moves) {
  const c = lib.get(id).clip
  const last = [NaN, NaN]
  for (let f = 0; f < c.frames; f++) {
    framePose(p, c, f)
    copyPose(q, p)
    easeArms(q.rot, rest)
    placeJoints(a, p, rest, FINGER_START)
    placeJoints(b, q, rest, FINGER_START)
    SIDES.forEach(([arm, fore, hand], s) => {
      const flex = (o: Float32Array): number => angle(sub(at(o, fore), at(o, arm)), sub(at(o, hand), at(o, fore)))
      const [was, is] = [flex(a.pos), flex(b.pos)]
      seen++
      if (was < 20) stiff++
      assert.ok(is > ARM_BEND.least - 0.5, `${id} ${f}: an elbow at ${is.toFixed(0)}`)
      assert.ok(Math.abs(is - softElbow(was * RAD) / RAD) < 1.5, `${id} ${f}: ${was} -> ${is}`)
      // the hand is on the same line from the shoulder, two fingers nearer at most, and points the same way
      const [to, now] = [sub(at(a.pos, hand), at(a.pos, arm)), sub(at(b.pos, hand), at(b.pos, arm))]
      assert.ok(angle(to, now) < 0.6, `${id} ${f}: the hand went ${angle(to, now)} deg off its line`)
      assert.ok(Math.hypot(...to) - Math.hypot(...now) < 0.045 && Math.hypot(...now) <= Math.hypot(...to) + 1e-4)
      assert.ok(quatApart(a.turn, hand * 4, b.turn, hand * 4) < 0.01, `${id} ${f}: the palm turned`)
      // nothing jumps that did not jump before
      if (last[s] === last[s]) assert.ok(Math.abs(is - last[s]) < 75)
      last[s] = is
      // a shoulder only ever comes up
      assert.ok(at(b.pos, arm)[1] - at(a.pos, arm)[1] > -0.03 && Math.hypot(...sub(at(b.pos, arm), at(a.pos, arm))) < 0.06)
    })
    // nothing but the arms
    for (const i of [BONE.pelvis, BONE.spine3, BONE.head, BONE.thighL, BONE.footR]) for (let k = 0; k < 4; k++) assert.equal(p.rot[i * 4 + k], q.rot[i * 4 + k])
  }
}
assert.ok(stiff / seen > 0.1, `the clips as they come are stiff (${((stiff / seen) * 100).toFixed(0)}% of arms)`)

// an arm hanging down leaves its shoulder alone, one straight up takes it along
{
  const c = lib.get('idle.earth').clip
  framePose(p, c, 0)
  copyPose(q, p)
  easeArms(q.rot, rest)
  assert.ok(quatApart(p.rot, BONE.clavL * 4, q.rot, BONE.clavL * 4) < 0.02)
  let most = 0
  for (const id of moves) {
    const k = lib.get(id).clip
    for (let f = 0; f < k.frames; f++) {
      framePose(p, k, f)
      copyPose(q, p)
      easeArms(q.rot, rest)
      placeJoints(a, p, rest, FINGER_START)
      placeJoints(b, q, rest, FINGER_START)
      most = Math.max(most, at(b.pos, BONE.armL)[1] - at(a.pos, BONE.armL)[1])
    }
  }
  assert.ok(most > 0.015 && most < 0.06, `the left shoulder comes up ${(most * 100).toFixed(1)} cm`)
}
console.log('arm-bend: all good')
