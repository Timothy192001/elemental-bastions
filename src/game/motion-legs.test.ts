import assert from 'node:assert/strict'
import { framePose, type PoseClip } from './motion-clip.ts'
import { readMotion } from './motion-glb.ts'
import { AIR, CLIP, FEET_SIZE, footPath, GAIT, LEG_BONES, Legs, LEGS, legsWant, phaseTime, sampleFeet, solveLeg, STAND, standPace } from './motion-legs.ts'
import { buildLibrary } from './motion-library.ts'
import { quatApart, quatInvMul, wrap } from './motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, restPose, type Pose } from './motion-pose.ts'
import { FINGER_START, restPoint } from './motion-rig.ts'
import type { RoleId } from './motion-roles.ts'
import type { MotionPlace } from './motion-types.ts'

// the game's own clips, on the body they were made for
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
const bytes = fs.readFileSync(new URL('../../public/models/rigged/captain_anims.glb', import.meta.url))
const file = readMotion(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
const lib = buildLibrary(file.rest!, [{ from: 'game', rest: file.rest!, scale: file.scale, clips: file.clips }])
const { rest } = lib
const clip = (id: RoleId): PoseClip => lib.get(id).clip

const p = makePose()
const was = makePose()
const j = makeJoints()
const k = makeJoints()
const at = (o: Float32Array, i: number) => [o[i * 3], o[i * 3 + 1], o[i * 3 + 2]]
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

// ---- an ankle goes where it is told, the knee stays in its plane, the foot keeps its turn ----
{
  const near = new Float32Array(4)
  const some: RoleId[] = ['idle.earth', 'walk.f', 'jog.l', 'jog.b', 'sprint', 'earth.wall', 'water.whip.3']
  for (const id of some) {
    const c = clip(id)
    for (let f = 0; f < c.frames; f += 5)
      for (const side of [0, 1] as const) {
        const b = LEG_BONES[side]
        framePose(p, c, f)
        copyPose(was, p)
        placeJoints(j, p, rest, FINGER_START)
        // told to stay: nothing changes
        const home = new Float32Array(at(j.pos, b.foot))
        solveLeg(p, j, rest, side, home)
        for (const bone of [b.thigh, b.calf, b.foot]) assert.ok(quatApart(p.rot, bone * 4, was.rot, bone * 4) < 0.02, `${id} ${f}: a leg told to stay turned ${quatApart(p.rot, bone * 4, was.rot, bone * 4)}`)
        // told to go: it is there, or as near as the leg is long
        for (const [dx, dy, dz] of [[0.06, 0.03, 0], [-0.05, 0.05, 0.08], [0.02, 0.1, -0.1], [0, -0.3, 0]]) {
          copyPose(p, was)
          placeJoints(j, p, rest, FINGER_START)
          const knee = at(j.pos, b.calf)
          const to = [home[0] + dx, home[1] + dy, home[2] + dz]
          const hip = at(j.pos, b.thigh)
          const short = solveLeg(p, j, rest, side, new Float32Array(to))
          placeJoints(k, p, rest, FINGER_START)
          const got = at(k.pos, b.foot)
          const far = apart(to, hip) / rest.leg
          if (far < 0.94 && far > 0.35) assert.ok(apart(got, to) < 0.004, `${id} ${f}: ankle ${apart(got, to)} m off`)
          assert.ok(Math.abs(apart(got, to) - short) < 0.002, 'how far it falls short is told')
          assert.ok(apart(got, at(j.pos, b.foot)) < 1e-4 && apart(at(k.pos, b.ball), at(j.pos, b.ball)) < 1e-4, 'the joints handed in are kept true')
          quatInvMul(near, 0, j.turn, b.foot * 4, k.turn, b.foot * 4)
          assert.ok(Math.abs(near[3]) > 0.99999)
          if (dy > -0.2) assert.ok(apart(at(k.pos, b.calf), knee) < 0.3, `${id} ${f}: the knee went to the other side`)
        }
      }
  }
}

// ---- at full stretch the knee eases straight: no pop, and never past its length ----
{
  framePose(was, clip('idle.earth'), 0)
  const b = LEG_BONES[0]
  let last = -1
  let step = 0
  for (let n = 0; n <= 200; n++) {
    copyPose(p, was)
    placeJoints(j, p, rest, FINGER_START)
    const hip = at(j.pos, b.thigh)
    const d = rest.leg * (0.8 + n * 0.0015) // 0.8 to 1.1 of its length
    solveLeg(p, j, rest, 0, new Float32Array([hip[0] + 0.1 * d, hip[1] - 0.995 * d, hip[2]]))
    const now = apart(at(j.pos, b.foot), hip) / rest.leg
    assert.ok(now < 1 && now >= last - 1e-6, 'longer and longer, never longer than it is')
    if (last > 0) step = Math.max(step, Math.abs(quatApart(p.rot, b.calf * 4, was.rot, b.calf * 4) - quatApart(was.rot, b.calf * 4, was.rot, b.calf * 4)))
    last = now
  }
  assert.ok(last > 0.985 && step > 0)
}

// ---- what a clip's feet do: when they stand, how fast the ground passes under a run ----
{
  const f = new Float32Array(FEET_SIZE)
  const gaits: [RoleId, number, number, number, number][] = [['walk.f', 0, 1, 0.7, 1.8], ['jog.f', 0, 1, 3, 8], ['jog.l', 1, 0, 3, 8], ['jog.r', -1, 0, 3, 8], ['jog.b', 0, -1, 3, 8], ['sprint', 0, 1, 6, 11]]
  for (const [id, x, z, slow, fast] of gaits) {
    const q = footPath(clip(id), rest, true)
    assert.ok(q.speed > slow && q.speed < fast, `${id} goes ${q.speed} m/s`)
    assert.ok((q.vx * x + q.vz * z) / q.speed > 0.97, `${id} goes its own way`)
    const half = wrap((q.lands[1] - q.lands[0]) * Math.PI * 2) / (Math.PI * 2)
    assert.ok(q.lands[0] >= 0 && Math.abs(Math.abs(half) - 0.5) < 0.12, `${id}: one foot after the other, not ${q.lands}`)
    assert.ok(q === footPath(clip(id), rest, true), 'measured once')
    // the stride's clock: from 0 to 1 through every moment of the clip once, the left foot landing at 0, the right at 1/2
    for (const duty of [0, 0.2, 0.28, 0.35]) {
      let sum = 0
      let t = phaseTime(q, 0, duty)
      let most = 0
      for (let n = 1; n <= 400; n++) {
        const u = phaseTime(q, n / 400, duty)
        let d = u - t
        if (d < -q.seconds / 2) d += q.seconds
        assert.ok(d > 0, `${id}: the clock runs forward`)
        most = Math.max(most, d)
        sum += d
        t = u
      }
      assert.ok(Math.abs(sum - q.seconds) < 1e-6)
      assert.ok(most < (q.seconds / 400) * 3, `${id}: and never races (${(most * 400) / q.seconds})`)
      sampleFeet(f, q, phaseTime(q, 0.06, duty))
      assert.ok(f[12] > 0.5, `${id}: left stands after its landing`)
      sampleFeet(f, q, phaseTime(q, 0.56, duty))
      assert.ok(f[13] > 0.5, `${id}: right stands after its landing`)
      // told to stand longer, it does
      let up = 0
      for (let n = 0; n < 400; n++) {
        sampleFeet(f, q, phaseTime(q, n / 400, duty))
        if (f[12] > 0.5) up++
      }
      assert.ok(up / 400 > Math.min(duty, q.stands[0] * 1.7) - 0.03, `${id}: stands for ${up / 400} of the stride, asked for ${duty}`)
      assert.ok(standPace(q, duty) <= 1.02 && standPace(q, duty) > 0.4)
    }
  }
  const still: RoleId[] = ['idle.earth', 'idle.fire', 'guard.water']
  for (const id of still) {
    const q = footPath(clip(id), rest)
    sampleFeet(f, q, 0.3)
    assert.ok(f[12] > 0.9 && f[13] > 0.9, `${id} stands on both feet`)
  }
}

// ---- feet in the world ----

const place: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: () => 0 }
const put = (x: number, z: number, yaw: number, ground: (x: number, z: number) => number = () => 0) => {
  place.x = x
  place.z = z
  place.yaw = yaw
  place.ground = ground
  place.y = ground(x, z)
}
const stand = (id: RoleId): Pose => framePose(makePose(), clip(id), 0)
/** Balls of the feet in the world. */
const balls = (q: Pose): number[][] => {
  placeJoints(j, q, rest, FINGER_START)
  const c = Math.cos(place.yaw)
  const s = Math.sin(place.yaw)
  return LEG_BONES.map((b) => {
    const [x, y, z] = at(j.pos, b.ball)
    return [x * c + z * s + place.x, y + place.y, -x * s + z * c + place.z]
  })
}
const goal = (w: ReturnType<typeof legsWant>, id: RoleId) => {
  const f = new Float32Array(FEET_SIZE)
  sampleFeet(f, footPath(clip(id), rest), 0)
  for (let i = 0; i < 2; i++) {
    w.goal[i * 3] = f[i * 6 + 3]
    w.goal[i * 3 + 1] = f[i * 6 + 5]
    w.goal[i * 3 + 2] = f[15 + i]
    w.down[i] = 1
  }
}

// a standing figure turned on the spot steps round, one foot at a time, and never slides
for (const hz of [60, 30]) {
  const legs = new Legs(rest)
  const w = legsWant()
  w.kind = STAND
  goal(w, 'idle.earth')
  const still = stand('idle.earth')
  let steps = 0
  let slid = 0
  const spot: (number[] | null)[] = [null, null]
  for (let n = 0; n < hz * 3; n++) {
    const t = n / hz
    put(0, 0, Math.min(Math.PI / 2, Math.max(0, t - 0.3) * 3))
    copyPose(p, still)
    legs.update(p, 1 / hz, place, w)
    const b = balls(p)
    assert.ok(legs.stands(0) || legs.stands(1), 'one foot always carries it')
    for (let i = 0; i < 2; i++) {
      if (legs.stands(i as 0 | 1)) {
        const s = (spot[i] ??= b[i])
        slid = Math.max(slid, Math.hypot(b[i][0] - s[0], b[i][2] - s[2]))
        assert.ok(Math.abs(b[i][1] - rest.ball) < 0.012, `a standing foot is on the ground (${b[i][1] - rest.ball})`)
      } else if (spot[i]) {
        spot[i] = null
        steps++
      }
    }
  }
  assert.ok(slid < 0.004, `standing feet stay put (${slid})`)
  assert.ok(steps >= 2 && steps <= 6, `a quarter turn in a few steps (${steps})`)
  // and stand as the stance has them in the end
  const c = Math.cos(place.yaw)
  const s = Math.sin(place.yaw)
  balls(p).forEach((b, i) => {
    const x = w.goal[i * 3] * c + w.goal[i * 3 + 1] * s
    const z = -w.goal[i * 3] * s + w.goal[i * 3 + 1] * c
    assert.ok(Math.hypot(b[0] - x, b[2] - z) < LEGS.stand.fine + 0.01, 'back in its stance')
  })
}

// on a slope both feet stand on the ground under them, the hips low enough for the lower one
{
  const legs = new Legs(rest)
  const w = legsWant()
  w.kind = STAND
  goal(w, 'idle.earth')
  const still = stand('idle.earth')
  const hill = (x: number, z: number) => 0.3 * x + 0.12 * z
  put(1, 2, 0.6, hill)
  for (let n = 0; n < 90; n++) {
    copyPose(p, still)
    legs.update(p, 1 / 60, place, w)
  }
  balls(p).forEach((b) => assert.ok(Math.abs(b[1] - hill(b[0], b[2]) - rest.ball) < 0.02, `a foot on the slope (${b[1] - hill(b[0], b[2]) - rest.ball})`))
  assert.ok(p.hips[1] <= still.hips[1] + 1e-6, 'the hips do not float')
}

// a planted move: its feet stand exactly where the clip has them, whatever the body did before
{
  const legs = new Legs(rest)
  const w = legsWant()
  const from = stand('idle.fire')
  const to = stand('earth.wall')
  w.kind = STAND
  goal(w, 'idle.fire')
  put(0, 0, 0)
  for (let n = 0; n < 20; n++) legs.update(copyPose(p, from), 1 / 60, place, w)
  w.kind = CLIP
  goal(w, 'earth.wall')
  for (let n = 0; n < 50; n++) legs.update(copyPose(p, to), 1 / 60, place, w)
  placeJoints(j, p, rest, FINGER_START)
  placeJoints(k, to, rest, FINGER_START)
  for (const b of LEG_BONES) assert.ok(apart(at(j.pos, b.ball), at(k.pos, b.ball)) < 0.012, `off by ${apart(at(j.pos, b.ball), at(k.pos, b.ball))}`)
}

// in the air nothing is held, and a figure put somewhere else does not drag its feet along
{
  const legs = new Legs(rest)
  const w = legsWant()
  const still = stand('idle.earth')
  goal(w, 'idle.earth')
  put(0, 0, 0)
  legs.update(copyPose(p, still), 1 / 60, place, w)
  assert.ok(legs.stands(0) && legs.stands(1))
  w.kind = AIR
  legs.update(copyPose(p, still), 1 / 60, place, w)
  assert.ok(!legs.stands(0) && !legs.stands(1))
  w.kind = STAND
  put(20, -4, 2)
  legs.update(copyPose(p, still), 1 / 60, place, w)
  const b = balls(p)
  assert.ok(Math.hypot(b[0][0] - 20, b[0][2] + 4) < 0.6)
  for (let i = 0; i < p.rot.length; i++) assert.ok(Math.abs(p.rot[i] - still.rot[i]) < 0.02, 'and stands as it should at once')
}

// a run on the spot carried along faster and slower than it was made: planted feet still stay put
for (const [k1, k2] of [[1, 1], [0.8, 1.25], [1.25, 0.8]]) {
  const legs = new Legs(rest)
  const w = legsWant()
  w.kind = GAIT
  const c = clip('jog.l')
  const q = footPath(c, rest, true)
  const f = new Float32Array(FEET_SIZE)
  w.ux = q.vx / q.speed
  w.uz = q.vz / q.speed
  // played k1 times as fast, carried k1 k2 times as fast
  w.tx = w.ux * k2
  w.tz = w.uz * k2
  let slid = 0
  const spot: (number[] | null)[] = [null, null]
  for (let n = 0; n < 150; n++) {
    const t = n / 60
    put(q.vx * k1 * k2 * t, q.vz * k1 * k2 * t, 0)
    const u = (t * k1) % q.seconds
    framePose(p, c, 0)
    const g = Math.floor(u * 30)
    framePose(p, c, g)
    sampleFeet(f, q, g / 30)
    w.down[0] = f[12]
    w.down[1] = f[13]
    legs.update(p, 1 / 60, place, w)
    const b = balls(p)
    for (let i = 0; i < 2; i++) {
      if (legs.stands(i as 0 | 1) && b[i][1] - rest.ball < 0.03) {
        const s = (spot[i] ??= b[i])
        slid = Math.max(slid, Math.hypot(b[i][0] - s[0], b[i][2] - s[2]))
      } else spot[i] = null
      assert.ok(b[i][1] - rest.ball > -0.01, 'nothing under the ground')
    }
  }
  assert.ok(slid < 0.02, `at ${k1} x ${k2} a planted foot slides ${slid} m`)
}

// nothing breaks on a body at rest either
{
  restPose(p, rest)
  const legs = new Legs(rest)
  const w = legsWant()
  w.kind = GAIT
  put(0, 0, 0)
  legs.update(p, 1 / 60, place, w)
  for (const x of p.rot) assert.ok(Number.isFinite(x))
  assert.ok(restPoint(rest, LEG_BONES[0].foot)[1] > 0)
}

console.log('motion-legs ok')
