import assert from 'node:assert/strict'
import { FLIP, FLIP_END, FLIP_ENDS, FLIP_LIMBS, FLIP_TURN, flipHold, flipLegs, flipPose, flipPush, flipRate, flipSpin, flipWay, makeFlipPose, type FlipDir } from './flip-arc.ts'

const near = (a: number, b: number, by: number, why = ''): void => assert.ok(Math.abs(a - b) <= by, `${why} ${a} against ${b}`)
const N = 600

const WAYS = ['front', 'back', 'left', 'right'] as const

// once round exactly, always onward: nothing while the knees load, quickest in the ball, slowing as it opens, no jerk
for (const dir of WAYS) {
  near(flipSpin(0, dir), 0, 1e-12)
  near(flipSpin(1, dir), 1, 1e-12)
  near(flipSpin(-1, dir), 0, 0)
  near(flipSpin(2, dir), 1, 0)
  let was = 0
  let speed = 0
  let top = 0
  let quickest = 0
  for (let i = 1; i <= N; i++) {
    const at = flipSpin(i / N, dir)
    const v = (at - was) * N
    assert.ok(v >= -1e-9, 'never back')
    assert.ok(Math.abs(v - speed) * N < 16, `no jerk at ${i / N}`)
    near(v, flipRate((i - 0.5) / N, dir), 1e-3, 'the turn is all of its speed')
    if (v > top) quickest = i / N
    top = Math.max(top, v)
    was = at
    speed = v
  }
  const load = FLIP_TURN[dir].load * FLIP.time
  assert.ok(load >= 0.075 && load <= 0.12, `${dir}: loaded for ${load.toFixed(3)} s`)
  assert.equal(flipSpin(FLIP_TURN[dir].load, dir), 0, 'no turn before the push')
  assert.ok((1 - flipSpin(1 - 1 / N, dir)) * N < 0.02, 'still at the end')
  assert.ok(quickest > 0.34 && quickest < 0.5, `${dir}: quickest as the ball closes (${quickest.toFixed(2)})`)
  assert.ok(top > 1.9 && top / FLIP.time < 3.1, `... but no blur (${top.toFixed(2)})`)
  // it lets go and spots the ground about three quarters round, and floats from there
  const deg = flipSpin(0.67, dir) * 360
  assert.ok(deg > 270 && deg < 310, `${dir}: opens at ${deg.toFixed(0)} deg`)
  assert.ok(flipRate(0.75, dir) < top * 0.62, 'an open body floats')
  assert.ok(flipSpin(0.87, dir) > 0.95, 'nearly upright in time to see the ground')
}

// the push carries exactly as far as it says
for (const reach of [FLIP.reach, FLIP.drift]) {
  let d = 0
  for (let i = 0; i < N; i++) d += flipPush(((i + 0.5) / N) * FLIP.time, reach) * (FLIP.time / N)
  near(d, reach, 1e-3, 'reach')
  assert.equal(flipPush(0, reach), 0)
  assert.equal(flipPush(FLIP.time, reach), 0)
}
assert.ok(FLIP.reach > FLIP.drift && FLIP.drift > 1, 'wide even from a standing jump')

// the way it goes: along the run, else by the way they face
{
  assert.deepEqual(flipWay('back', 0, 4, 1, 0), { x: 0, z: 1, pushed: true })
  const by = (dir: FlipDir): number[] => {
    const w = flipWay(dir, 0, 0, 0, 2)
    assert.equal(w.pushed, false)
    return [w.x + 0, w.z + 0]
  }
  assert.deepEqual([by('front'), by('back'), by('left'), by('right')], [[0, 1], [0, -1], [1, 0], [-1, 0]])
}

// the body
{
  assert.equal(flipHold(0), 0)
  assert.equal(flipHold(0.5), 1)
  assert.equal(flipHold(1.2), 1, 'once round it goes on reaching for the ground')
  assert.equal(flipHold(FLIP_END), 0)
  // the landing has the legs by the time the ground is there
  assert.deepEqual([flipLegs(2, 3), flipLegs(3, -8), flipLegs(0, -8)], [1, 1, 0])
  assert.ok(flipLegs(0.5, -8) > 0.3 && flipLegs(0.5, -8) < 0.7)
  assert.equal(FLIP_LIMBS.length, FLIP_ENDS.length)
  const p = makeFlipPose()
  const q = makeFlipPose()
  type Part = (typeof FLIP_LIMBS)[number]
  const limb = (o: typeof p, name: Part): number[] => [...o.limbs.slice(FLIP_LIMBS.indexOf(name) * 3, FLIP_LIMBS.indexOf(name) * 3 + 3)]
  const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const between = (a: Part, b: Part): number => (Math.acos(Math.max(-1, Math.min(1, dot(limb(p, a), limb(p, b))))) * 180) / Math.PI
  const knees = (): [number, number] => [between('thigh_l', 'calf_l'), between('thigh_r', 'calf_r')]
  const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0)
  for (const dir of WAYS) {
    let was: number[] | null = null
    let went: number[] | null = null
    for (let i = 0; i <= N * 1.5; i++) {
      const u = i / N
      flipPose(dir, u, p)
      for (let k = 0; k < FLIP_LIMBS.length; k++) near(Math.hypot(...p.limbs.slice(k * 3, k * 3 + 3)), 1, 1e-9, 'a way')
      const now = [...p.limbs]
      const speed: number[] | null = was && now.map((v, k) => (v - was![k]) * N)
      if (speed) for (const v of speed) assert.ok(Math.abs(v) < 24, `${dir}: no snap at ${u}`)
      if (speed && went) speed.forEach((v, k) => assert.ok(Math.abs(v - went![k]) < 2, `${dir}: no corner at ${u.toFixed(3)}, ${FLIP_LIMBS[Math.floor(k / 3)]}`))
      was = now
      went = speed
      // soft knees throughout: never locked, never folded further than a body can
      const [l, r] = knees()
      for (const k of [l, r]) assert.ok(k >= 26 && k <= 130, `${dir}: a soft knee at ${u.toFixed(2)} (${k.toFixed(0)} deg)`)
      // a ball while it goes over the top (hips and knees folded together), open again in time for the ground
      const hips = [limb(p, 'thigh_l'), limb(p, 'thigh_r')].map((t) => (Math.acos(-t[1]) * 180) / Math.PI)
      if (u >= 0.44 && u <= 0.54) {
        for (const k of [l, r]) assert.ok(k >= 105, `${dir}: tucked, ${k.toFixed(0)} at ${u.toFixed(2)}`)
        for (const h of hips) assert.ok(h > 95, `${dir}: the knees at the chest, ${h.toFixed(0)} at ${u.toFixed(2)}`)
        assert.ok(sum(p.bend) > 0.5, `${dir}: the back round at ${u.toFixed(2)}`)
      }
      if (u >= 0.85 && u <= 1.1) for (const k of [l, r]) assert.ok(k <= 72, `${dir}: reaching for the ground, ${k.toFixed(0)} at ${u.toFixed(2)}`)
      // no elbow is locked, none folds up
      for (const e of [between('upperarm_l', 'lowerarm_l'), between('upperarm_r', 'lowerarm_r')]) assert.ok(e > 14 && e < 100, `${dir}: elbow ${e.toFixed(0)} at ${u.toFixed(2)}`)
      // the foot trails, and never bends back over the shin
      for (const f of [between('calf_l', 'foot_l'), between('calf_r', 'foot_r')]) assert.ok(f > 18 && f < 64, `${dir}: foot ${f.toFixed(0)}`)
    }
    // the load: knees and hips down together, the hands swung below the hips
    flipPose(dir, FLIP_TURN[dir].load, p)
    assert.ok(Math.min(...knees()) > 70, `${dir}: loaded ${knees().map(Math.round)}`)
    for (const a of ['upperarm_l', 'upperarm_r'] as const) assert.ok(limb(p, a)[1] < -0.6, `${dir}: arms swung down`)
    // the take-off: an arm whipped up, a leg pushed long
    flipPose(dir, 0.29, p)
    assert.ok(Math.max(limb(p, 'upperarm_l')[1], limb(p, 'upperarm_r')[1]) > 0.75, `${dir}: the arms throw`)
    assert.ok(Math.min(...knees()) < 40, `${dir}: pushed off ${knees().map(Math.round)}`)
    // the tuck is held: elbows well bent, the hands by the shins and not through them, a little off its axis
    flipPose(dir, 0.48, p)
    for (const e of [between('upperarm_l', 'lowerarm_l'), between('upperarm_r', 'lowerarm_r')]) assert.ok(e > 50, `${dir}: held with bent arms (${e.toFixed(0)})`)
    assert.ok(limb(p, 'upperarm_l')[0] > 0.4 && limb(p, 'upperarm_r')[0] < -0.4 && limb(p, 'lowerarm_l')[0] < 0 && limb(p, 'lowerarm_r')[0] > 0, `${dir}: the elbows out, the hands in`)
    assert.ok(Math.abs(p.tilt) > 0.05, `${dir}: a little off its axis`)
    // the knees give before the ground is there
    flipPose(dir, 1, p)
    const reach = sum(knees())
    flipPose(dir, 1.4, p)
    assert.ok(sum(knees()) > reach + 20, `${dir}: they give`)
    assert.ok(sum(p.bend) > 0.25, `${dir}: the chest over them`)
    // ... in a guard: elbows down, both hands up in front of the chest
    for (const a of ['_l', '_r'] as const) assert.ok(limb(p, `upperarm${a}`)[1] < -0.6 && limb(p, `lowerarm${a}`)[1] > 0.1 && limb(p, `lowerarm${a}`)[2] > 0.8, `${dir}: the guard`)
  }
  // the chest leans the way it goes first, and counters before the landing
  const leans = (dir: FlipDir, u: number): [number, number] => {
    flipPose(dir, u, p)
    return [sum(p.bend), sum(p.lean)]
  }
  assert.ok(leans('front', 0.4)[0] > 0.6 && leans('front', 0.86)[0] < 0.12, 'front: over the knee, then up')
  assert.ok(leans('back', 0.28)[0] < -0.2 && leans('back', 0.48)[0] > 0.8, 'back: hips open and chest up, then a ball')
  assert.ok(leans('left', 0.26)[1] > 0.5 && leans('left', 0.84)[1] < -0.2, 'left: over to the left, then against it')
  // a bend runs through the back, the chest first
  flipPose('front', 0.36, p)
  assert.ok(p.bend[2] > p.bend[1] && p.bend[1] > p.bend[0])
  // the chin is in while it is a ball, the head comes up to find the ground as it opens
  flipPose('front', 0.48, p)
  assert.ok(p.nod > 0.3)
  flipPose('front', 0.67, p)
  assert.ok(p.nod < 0.05)
  flipPose('back', 0.67, p)
  assert.ok(p.nod < -0.35, 'back: the head comes back to spot the ground')
  // a side flip steps down: the right leg reaches first, the left is still on its way
  flipPose('left', 0.95, p)
  assert.ok(knees()[0] > knees()[1] + 20, `left: one foot, then the other (${knees().map(Math.round)})`)
  // one side is the other's mirror
  for (const u of [0, 0.2, 0.46, 0.7, 1]) {
    flipPose('left', u, p)
    flipPose('right', u, q)
    for (let i = 0; i < 3; i++) near(p.lean[i], -q.lean[i], 1e-12)
    near(p.twist, -q.twist, 1e-12)
    near(p.tip, -q.tip, 1e-12)
    for (const part of ['upperarm', 'lowerarm', 'thigh', 'calf', 'foot'] as const) {
      const [a, b] = [limb(p, `${part}_l`), limb(q, `${part}_r`)]
      near(a[0], -b[0], 1e-12)
      near(a[1], b[1], 1e-12)
      near(a[2], b[2], 1e-12)
    }
  }
}
console.log('flip-arc: all good')
