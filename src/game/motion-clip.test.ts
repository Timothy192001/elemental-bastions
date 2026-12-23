// Tests for the core of the motion system: motion-math, motion-pose, motion-clip, motion-glb and motion-rig, with the
// game's own clip files.
// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-clip.test.ts
import assert from 'node:assert/strict'
import { align, blankClip, clipFeet, closeLoop, cutClip, editClip, FPS, framePose, mirrorClip, putPose, reachAt, rootStep, samplePose, sampleRoot, toPoseClip, travels, type PoseClip } from './motion-clip.ts'
import { readMotion, splitGlb } from './motion-glb.ts'
import { mix, quatApart, quatAxis, quatBetween, quatInvMul, quatMix, quatMul, quatMulInv, quatTurn, quatYaw, ramp, smooth, springTo, wrap } from './motion-math.ts'
import { chestTurn, copyPose, diffPose, addPose, Inertia, layerPose, makeJoints, makePose, mirrorPose, mixPose, placeJoints, restPose, turnBone, type Pose } from './motion-pose.ts'
import { BONE, BONE_COUNT, BONES, canonBone, CLOTH_START, FINGER_START, MASK, PARENT, restPoint, TWIN } from './motion-rig.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed++
  console.log('  ok', name)
}
const near = (a: number, b: number, e: number, what = ''): void => assert.ok(Math.abs(a - b) <= e, `${what} ${a.toFixed(5)} is not ${b.toFixed(5)}`)

// Node's types are not in this project: the import is made so the compiler does not look it up
const fs = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array }
const file = (name: string): ArrayBuffer => {
  const b = fs.readFileSync(new URL(`../../public/models/rigged/${name}`, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
const game = readMotion(file('captain_anims.glb'))
const rest = game.rest!
const clips = new Map<string, PoseClip>()
const clip = (name: string): PoseClip => {
  let c = clips.get(name)
  if (!c) clips.set(name, (c = toPoseClip(game.clips.find((x) => x.name === name)!, { rest, scale: game.scale })))
  return c
}
/** The furthest any bone of two poses is apart (degrees). */
const apart = (a: Pose, b: Pose): number => {
  let m = 0
  for (let i = 1; i < BONE_COUNT; i++) m = Math.max(m, quatApart(a.rot, i * 4, b.rot, i * 4))
  return (m * 180) / Math.PI
}
const pose = (name: string, t: number): Pose => samplePose(makePose(), clip(name), t)

console.log('motion core')

test('quaternions: product, its undoing, mixing the short way, turning a point', () => {
  const q = new Float32Array(20)
  quatAxis(q, 0, 0, 1, 0, 0.7)
  quatAxis(q, 4, 1, 0, 0, -0.4)
  quatMul(q, 8, q, 0, q, 4)
  quatInvMul(q, 12, q, 0, q, 8) // a^-1 (a b) = b
  near(quatApart(q, 12, q, 4), 0, 1e-3)
  quatMulInv(q, 12, q, 8, q, 4) // (a b) b^-1 = a
  near(quatApart(q, 12, q, 0), 0, 1e-3)
  near(quatYaw(q, 0), 0.7, 1e-3)
  // the same turn written with the other sign is no distance away, and mixing does not go the long way round
  for (let k = 0; k < 4; k++) q[16 + k] = -q[k]
  near(quatApart(q, 16, q, 0), 0, 1e-3)
  quatMix(q, 12, q, 0, q, 16, 0.5)
  near(quatApart(q, 12, q, 0), 0, 1e-3)
  const v = [0, 0, 0]
  quatAxis(q, 0, 0, 1, 0, Math.PI / 2)
  quatTurn(v, 0, q, 0, 0, 0, 1)
  near(v[0], 1, 1e-6) // + yaw goes from ahead (z) to the left (x)
  quatBetween(q, 0, 0, 1, 0, 0, -1, 0) // straight back: any way round, but a whole half turn
  quatTurn(v, 0, q, 0, 0, 1, 0)
  near(v[1], -1, 1e-4)
})

test('eases: smooth starts and ends flat, ramp stays inside, a spring settles without passing', () => {
  assert.equal(smooth(-1), 0)
  assert.equal(smooth(2), 1)
  assert.ok(smooth(0.01) < 0.001 && smooth(0.99) > 0.999)
  assert.equal(ramp(3, 1, 2), 1)
  near(wrap(3.5), 3.5 - Math.PI * 2, 1e-6)
  const s = { x: 0, v: 0 }
  let top = 0
  for (let i = 0; i < 120; i++) top = Math.max(top, springTo(s, 1, 0.1, 1 / 60))
  near(top, 1, 0.01)
  assert.ok(top <= 1.001)
})

test('the bones: every parent before its child, left and right in pairs, names from other files understood', () => {
  PARENT.forEach((p, i) => assert.ok(p < i, BONES[i]))
  TWIN.forEach((t, i) => assert.equal(TWIN[t], i))
  assert.equal(BONES[TWIN[BONE.footL]], BONES[BONE.footR])
  assert.equal(canonBone('foot_l'), 'foot_l')
  near(MASK.upper[BONE.thighL], 0, 0)
  near(MASK.upper[BONE.handR], 1, 0)
})

test('the rig at rest: hips .93 m up, feet flat under them, left on its left', () => {
  near(rest.hip, 0.927, 0.02)
  const a = restPoint(rest, BONE.footL)
  assert.ok(a[0] > 0.05 && a[0] < 0.15)
  near(a[1], rest.ankle, 1e-4)
  assert.ok(restPoint(rest, BONE.ballL)[2] > a[2] + 0.1, 'the toes are ahead')
  // the joints of the resting pose are the same points
  const j = placeJoints(makeJoints(), restPose(makePose(), rest), rest)
  for (const b of [BONE.footL, BONE.handR, BONE.head]) restPoint(rest, b).forEach((x, k) => near(j.pos[b * 3 + k], x, 2e-3, BONES[b]))
})

test('a pose mirrored twice is the same pose, and once swaps left and right', () => {
  const p = pose('Punch_Cross', 0.4)
  const m = mirrorPose(makePose(), p)
  assert.ok(apart(mirrorPose(makePose(), m), p) < 0.2)
  const a = placeJoints(makeJoints(), p, rest)
  const b = placeJoints(makeJoints(), m, rest)
  near(b.pos[BONE.handL * 3], -a.pos[BONE.handR * 3], 0.02)
  near(b.pos[BONE.handL * 3 + 2], a.pos[BONE.handR * 3 + 2], 0.02)
  near(b.pos[BONE.footR * 3 + 1], a.pos[BONE.footL * 3 + 1], 0.02)
})

test('mixing: the ends are the poses themselves, a mask keeps the legs out of it', () => {
  const a = pose('Idle_Loop', 0)
  const b = pose('Punch_Cross', 0.4)
  assert.ok(apart(mixPose(makePose(), a, b, 0), a) < 0.1)
  assert.ok(apart(mixPose(makePose(), a, b, 1), b) < 0.1)
  const m = mixPose(makePose(), a, b, 1, MASK.arms)
  near(quatApart(m.rot, BONE.thighL * 4, a.rot, BONE.thighL * 4), 0, 1e-3)
  near(quatApart(m.rot, BONE.foreR * 4, b.rot, BONE.foreR * 4), 0, 1e-3)
  // a difference put back gives the pose it was taken from
  const d = diffPose(makePose(), b, a)
  assert.ok(apart(addPose(copyPose(makePose(), a), d, 1), b) < 0.2)
})

test('a strike over running legs: the legs stay the run\'s, the chest points where the strike wants it', () => {
  const run = pose('Jog_Fwd_Loop', 0.2)
  const hit = pose('Punch_Cross', 0.4)
  const p = layerPose(makePose(), run, hit, 1)
  for (const b of [BONE.pelvis, BONE.thighL, BONE.calfR, BONE.footL]) near(quatApart(p.rot, b * 4, run.rot, b * 4), 0, 1e-3, BONES[b])
  const q = new Float32Array(8)
  chestTurn(q, 0, p)
  chestTurn(q, 4, hit)
  assert.ok(quatApart(q, 0, q, 4) < 0.12, `the chest is ${((quatApart(q, 0, q, 4) * 180) / Math.PI).toFixed(1)} degrees off`)
})

test('turning a bone by figure axes: a turn about up moves the hands round, not up', () => {
  const p = restPose(makePose(), rest)
  const a = placeJoints(makeJoints(), p, rest)
  turnBone(p, BONE.pelvis, 0, 1, 0, Math.PI / 2)
  const b = placeJoints(makeJoints(), p, rest)
  const h = BONE.handL * 3
  near(b.pos[h + 1], a.pos[h + 1], 1e-3)
  near(b.pos[h + 2], -a.pos[h] , 0.06) // what was on its left is now behind it
})

test('inertia: the new clip starts exactly where the old one was, keeps its swing, and is gone at the end', () => {
  const dt = 1 / 60
  const run = clip('Jog_Fwd_Loop')
  const to = clip('Punch_Cross')
  const now = samplePose(makePose(), run, 0.3)
  const was = samplePose(makePose(), run, 0.3 - dt)
  const i = new Inertia()
  i.start(now, was, samplePose(makePose(), to, 0), samplePose(makePose(), to, 0), dt, 0.3)
  const p = samplePose(makePose(), to, 0)
  i.apply(p, 0)
  assert.ok(apart(p, now) < 1, `starts ${apart(p, now).toFixed(2)} degrees off`)
  let last = copyPose(makePose(), p)
  let most = 0
  for (let t = dt; t < 0.5; t += dt) {
    samplePose(p, to, 0)
    i.apply(p, dt)
    most = Math.max(most, apart(p, last))
    last = copyPose(makePose(), p)
  }
  assert.ok(most < 25, `a step of ${most.toFixed(1)} degrees`)
  assert.equal(i.live, false)
  assert.ok(apart(p, samplePose(makePose(), to, 0)) < 0.1)
})

test('the GLB reader: 67 clips on the shared skeleton, damaged files refused with words', () => {
  assert.equal(game.clips.length, 67)
  assert.equal(game.missing.length, 0)
  near(game.scale, 1, 0.2)
  assert.throws(() => splitGlb(new ArrayBuffer(4)))
  assert.throws(() => splitGlb(new TextEncoder().encode('<!doctype html><title>404</title>').buffer as ArrayBuffer))
  // only what is asked for
  assert.deepEqual(readMotion(file('captain_anims.glb'), { want: (n) => n === 'Roll' }).clips.map((c) => c.name), ['Roll'])
})

test('the GLB reader: an exporter\'s slips cost a track or a clip, never the body', () => {
  /** A tiny pack written here: the real skeleton's nodes, one clip per entry, each track with the keys given for it. */
  const write = (list: Record<string, Record<string, readonly (readonly [number, number])[]>>, nodes = game.json.nodes!): ArrayBuffer => {
    const data: number[] = []
    const accessors: object[] = []
    const views: object[] = []
    const put = (v: readonly number[], type: string, wide: number): number => {
      views.push({ buffer: 0, byteOffset: data.length * 4, byteLength: v.length * 4 })
      data.push(...v)
      return accessors.push({ bufferView: views.length - 1, componentType: 5126, count: v.length / wide, type }) - 1
    }
    const animations = Object.entries(list).map(([name, tracks]) => {
      const samplers = Object.values(tracks).map((keys) => ({
        input: put(keys.map(([t]) => t), 'SCALAR', 1),
        output: put(keys.flatMap(([, a]) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]), 'VEC4', 4),
      }))
      return { name, samplers, channels: Object.keys(tracks).map((bone, i) => ({ sampler: i, target: { node: nodes.findIndex((n) => n.name === bone), path: 'rotation' } })) }
    })
    const js = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: game.json.scenes, nodes, accessors, bufferViews: views, buffers: [{ byteLength: data.length * 4 }], animations }))
    const wide = (n: number) => Math.ceil(n / 4) * 4
    const out = new Uint8Array(12 + 8 + wide(js.length) + 8 + data.length * 4).fill(0x20)
    const v = new DataView(out.buffer)
    ;[0x46546c67, 2, out.length, wide(js.length), 0x4e4f534a].forEach((n, i) => v.setUint32(i * 4, n, true))
    out.set(js, 20)
    const at = 20 + wide(js.length)
    v.setUint32(at, data.length * 4, true)
    v.setUint32(at + 4, 0x004e4942, true)
    data.forEach((x, i) => v.setFloat32(at + 8 + i * 4, x, true))
    return out.buffer
  }
  const good = [[0, 0], [0.5, 0.4], [1, 0]] as const
  const bad = {
    fine: { spine_01: good, Head: good },
    'a stray key an hour on': { spine_01: good, Head: [[0, 0], [1, 0.3], [3600, 0]] as const },
    'a track without keys': { spine_01: good, Head: [] },
    'a hole in the numbers': { spine_01: good, Head: [[0, 0], [0.5, NaN], [1, 0]] as const },
    'starts on frame 1': { spine_01: [[1 / 30, 0.2], [1, 0]] as const },
    'nothing in it': { spine_01: [], Head: [] },
  }
  const got = readMotion(write(bad))
  assert.equal(got.missing.length, 0)
  assert.deepEqual(got.clips.map((c) => [c.name, c.tracks.map((t) => t.bone).join(' '), Math.round(c.duration * 1000)]), [
    ['fine', 'spine_01 Head', 1000], ['a stray key an hour on', 'spine_01', 1000], ['a track without keys', 'spine_01', 1000],
    ['a hole in the numbers', 'spine_01', 1000], ['starts on frame 1', 'spine_01', 967],
  ])
  assert.equal(got.clips[4].tracks[0].times[0], 0)
  for (const c of got.clips) for (const x of toPoseClip(c, { rest: got.rest!, scale: got.scale }).rot) assert.ok(Number.isFinite(x), c.name)
  // a mesh may carry a bone's name: neither the rig nor a track is taken from it
  const nodes = [...game.json.nodes!]
  nodes.unshift({ name: 'Head', mesh: 0, translation: [9, 9, 9] } as (typeof nodes)[number])
  const moved = nodes.map((n) => (n.children ? { ...n, children: n.children.map((c) => c + 1) } : n))
  const own = readMotion(write({ fine: bad.fine }, moved))
  assert.equal(own.missing.length, 0)
  assert.deepEqual(own.clips[0].tracks.map((t) => t.bone), ['spine_01'])
  near(own.rest!.offset[BONE.head * 3 + 1], got.rest!.offset[BONE.head * 3 + 1], 1e-5, 'the head')
})

test('clips come out at 30 frames a second with their own length, unit turns and no holes', () => {
  for (const [name, seconds] of [['Jog_Fwd_Loop', 0.93], ['Roll', 1.47], ['Punch_Cross', 0.9]] as const) {
    const c = clip(name)
    if (name !== 'Punch_Cross') near(c.duration, seconds, 0.02, name)
    assert.equal(c.frames, Math.round(c.duration * FPS) + 1)
    for (let i = 0; i < c.rot.length; i += 4) near(Math.hypot(c.rot[i], c.rot[i + 1], c.rot[i + 2], c.rot[i + 3]), 1, 1e-3, name)
  }
  // sampled between frames it never leaves the two beside it
  const c = clip('Jog_Fwd_Loop')
  const a = framePose(makePose(), c, 4)
  const b = framePose(makePose(), c, 5)
  const m = samplePose(makePose(), c, 4.5 / FPS)
  near(apart(m, a), apart(a, b) / 2, apart(a, b) * 0.2 + 0.05)
})

test('a clip that loops: the end is the start, and time runs round', () => {
  const c = clip('Jog_Fwd_Loop')
  assert.equal(c.loop, true)
  assert.ok(apart(framePose(makePose(), c, 0), framePose(makePose(), c, c.frames - 1)) < 1)
  assert.ok(apart(samplePose(makePose(), c, 0.2), samplePose(makePose(), c, 0.2 + c.duration * 3)) < 0.1)
  // a piece of something else made to loop
  const o = closeLoop(cutClip(clip('Kata_Fly_Spout_Loop'), 'x', 0.2, 1.1, 0.9, true), 0.5)
  assert.ok(apart(framePose(makePose(), o, 0), framePose(makePose(), o, o.frames - 1)) < 0.5)
})

test('root travel: added up over steps it comes out the same, round the seam of a loop too, and turns with the figure', () => {
  const c = blankClip('x', 31, true)
  const p = restPose(makePose(), rest)
  for (let f = 0; f < c.frames; f++) {
    putPose(c, f, p)
    c.root.set([0, 0, f * 0.1, 0], f * 4)
  }
  assert.ok(travels(c))
  const s = [0, 0, 0, 0]
  let z = 0
  for (let i = 0; i < 90; i++) {
    rootStep(s, c, i / 40, (i + 1) / 40)
    z += s[2]
  }
  near(z, 90 / 40 * 3, 0.02)
  sampleRoot(s, c, 0.5)
  near(s[2], 1.5, 1e-4)
  // turned a quarter to the left half way: from there on its own "ahead" is the world's left
  const t = blankClip('y', 31, false)
  for (let f = 0; f < t.frames; f++) {
    putPose(t, f, p)
    t.root.set([f > 15 ? (f - 15) * 0.1 : 0, 0, Math.min(f, 15) * 0.1, f >= 15 ? Math.PI / 2 : 0], f * 4)
  }
  rootStep(s, t, 20 / FPS, 21 / FPS)
  near(s[2], 0.1, 1e-3)
  near(s[0], 0, 1e-3)
  assert.equal(travels(clip('Idle_Loop')), false)
})

test('cut, stretched, mirrored and edited clips', () => {
  const c = clip('Roll')
  const o = cutClip(c, 'cut', 0.2, 0.8, 1.2)
  near(o.duration, 1.2, 1e-6)
  assert.ok(apart(framePose(makePose(), o, 0), samplePose(makePose(), c, 0.2)) < 0.3)
  assert.ok(apart(framePose(makePose(), o, o.frames - 1), samplePose(makePose(), c, 0.8)) < 0.3)
  // run backwards
  const b = cutClip(c, 'back', 0.8, 0.2)
  assert.ok(apart(framePose(makePose(), b, 0), samplePose(makePose(), c, 0.8)) < 0.3)
  const m = mirrorClip(mirrorClip(c, 'm'), 'mm')
  assert.ok(apart(framePose(makePose(), m, 9), framePose(makePose(), c, 9)) < 0.3)
  const before = framePose(makePose(), o, 5)
  editClip(o, (p) => turnBone(p, BONE.head, 0, 1, 0, 0.3))
  near(quatApart(framePose(makePose(), o, 5).rot, BONE.head * 4, before.rot, BONE.head * 4), 0.3, 0.01)
  align(o)
})

test('where the feet are: the jog\'s speed and heading, carried or in place, and when each foot lands', () => {
  const c = clip('Jog_Fwd_Loop')
  const f = clipFeet(c, rest)
  near(f.speed, 5.65, 0.4)
  near(f.heading, 0, 0.06)
  assert.ok(f.left.lands >= 0 && f.right.lands >= 0)
  near(Math.abs(f.left.lands - f.right.lands), 0.5, 0.12)
  // the same stride with its travel in the clip is as fast
  const o = cutClip(c, 'carried', 0, c.duration, c.duration, true)
  for (let i = 0; i < o.frames; i++) o.root[i * 4 + 2] = mix(0, 5.27, i / (o.frames - 1))
  near(clipFeet(o, rest).speed, f.speed, 0.01)
})

test('when a blow lands: the cross reaches furthest in the middle, not at either end', () => {
  const r = reachAt(clip('Punch_Cross'), rest, BONE.handR)
  assert.ok(r.at > 0.2 && r.at < 0.7, `at ${r.at}`)
  assert.ok(r.far > 0.4)
})

test('fingers can be left out', () => {
  const p = pose('Kata_Punch', 0.3)
  const a = placeJoints(makeJoints(), p, rest)
  const b = placeJoints(makeJoints(), p, rest, FINGER_START)
  near(a.pos[BONE.handR * 3 + 2], b.pos[BONE.handR * 3 + 2], 1e-6)
})

test('loose cloth: kept as a turn from its rest, still without a track, with the legs or the arms it hangs on', () => {
  const at = (n: string): number => BONES.indexOf(n)
  const skirt = at('skirt_front_l')
  assert.ok(skirt >= CLOTH_START && PARENT[skirt] === BONE.thighL && PARENT[at('hood')] === BONE.head)
  // nothing cut from the game's own clips has cloth: the robe hangs as it was made
  const p = pose('Jog_Fwd_Loop', 0.2)
  for (let b = CLOTH_START; b < BONE_COUNT; b++) near(quatApart(p.rot, b * 4, [0, 0, 0, 1], 0), 0, 1e-6, BONES[b])
  // a skirt that rests the other way round (as the forge's do) and swings 0.3 about its own x and z
  const cloth = Float32Array.from(rest.cloth)
  cloth.set([1, 0, 0, 0], (skirt - CLOTH_START) * 4)
  const q = new Float32Array(16)
  quatAxis(q, 0, 0.6, 0, 0.8, 0.3)
  quatMul(q, 4, cloth, (skirt - CLOTH_START) * 4, q, 0)
  const c = toPoseClip({ name: 'swing', duration: 0, tracks: [{ bone: 'skirt_front_l', path: 'quaternion', times: [0], values: q.slice(4, 8) }] }, { rest: { ...rest, cloth } })
  near(quatApart(c.rot, skirt * 4, q, 0), 0, 1e-3)
  const other = mirrorPose(makePose(), framePose(makePose(), c, 0))
  quatAxis(q, 8, 0.6, 0, -0.8, 0.3)
  near(quatApart(other.rot, at('skirt_front_r') * 4, q, 8), 0, 1e-3)
  for (const n of ['skirt_back_l', 'hem_front_r']) near(MASK.upper[at(n)], 0, 0, n)
  for (const n of ['sleeve_l', 'cuff_r', 'hood']) near(MASK.upper[at(n)], 1, 0, n)
  near(MASK.fingers[skirt], 0, 0)
})

console.log(`motion core: ${passed} passed`)
