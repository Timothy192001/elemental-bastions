import assert from 'node:assert/strict'
import { FLIP, FLIP_ENDS, FLIP_LIMBS, flipHold, flipPose, flipPush, flipSpin, flipWay, makeFlipPose, type FlipDir } from './flip-arc.ts'

const near = (a: number, b: number, by: number, why = ''): void => assert.ok(Math.abs(a - b) <= by, `${why} ${a} against ${b}`)
const N = 600

// once round exactly, always onward, gathering and settling without a jerk
{
  near(flipSpin(0), 0, 1e-12)
  near(flipSpin(1), 1, 1e-12)
  near(flipSpin(-1), 0, 0)
  near(flipSpin(2), 1, 0)
  let was = 0
  let speed = 0
  let top = 0
  for (let i = 1; i <= N; i++) {
    const at = flipSpin(i / N)
    const v = (at - was) * N
    assert.ok(v >= -1e-9, 'never back')
    assert.ok(Math.abs(v - speed) * N < 8, `no jerk at ${i / N}`)
    top = Math.max(top, v)
    was = at
    speed = v
  }
  assert.ok((flipSpin(1 / N) - 0) * N < 0.02 && (1 - flipSpin(1 - 1 / N)) * N < 0.02, 'still at both ends')
  assert.ok(top < 1.55, `an even turn: never much faster than the whole of it (${top.toFixed(2)})`)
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

// the open body
{
  assert.equal(flipHold(0), 0)
  assert.equal(flipHold(1), 0)
  assert.equal(flipHold(0.5), 1)
  assert.equal(FLIP_LIMBS.length, FLIP_ENDS.length)
  const p = makeFlipPose()
  const q = makeFlipPose()
  const limb = (o: typeof p, name: (typeof FLIP_LIMBS)[number]): number[] => [...o.limbs.slice(FLIP_LIMBS.indexOf(name) * 3, FLIP_LIMBS.indexOf(name) * 3 + 3)]
  const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  for (const dir of ['front', 'back', 'left', 'right'] as const) {
    let was: number[] | null = null
    for (let i = 0; i <= N; i++) {
      flipPose(dir, i / N, p)
      for (let k = 0; k < FLIP_LIMBS.length; k++) near(Math.hypot(...p.limbs.slice(k * 3, k * 3 + 3)), 1, 1e-9, 'a way')
      if (was) for (let k = 0; k < was.length; k++) assert.ok(Math.abs(p.limbs[k] - was[k]) * N < 9, `${dir}: no snap at ${i / N}`)
      was = [...p.limbs]
      // no knee or elbow bends the wrong way, or folds up: this is no tuck
      for (const s of ['l', 'r'] as const) {
        const bend = dot(limb(p, `thigh_${s}`), limb(p, `calf_${s}`))
        assert.ok(bend > 0.6, `${dir}: the leg stays long (${bend.toFixed(2)})`)
        assert.ok(dot(limb(p, `upperarm_${s}`), limb(p, `lowerarm_${s}`)) > 0.7, `${dir}: the arm too`)
      }
    }
    // wide over the top: the legs far apart, the hands further apart than the shoulders are
    flipPose(dir, 0.46, p)
    const apart = (Math.acos(dot(limb(p, 'calf_l'), limb(p, 'calf_r'))) * 180) / Math.PI
    assert.ok(apart > 80, `${dir}: the legs open (${apart.toFixed(0)} deg)`)
    assert.ok(limb(p, 'upperarm_l')[0] > 0.7 && limb(p, 'upperarm_r')[0] < -0.7, `${dir}: the arms too`)
  }
  // one side is the other's mirror
  for (const u of [0, 0.2, 0.46, 0.7, 1]) {
    flipPose('left', u, p)
    flipPose('right', u, q)
    near(p.lean, -q.lean, 1e-12)
    for (const part of ['upperarm', 'lowerarm', 'thigh', 'calf'] as const) {
      const [a, b] = [limb(p, `${part}_l`), limb(q, `${part}_r`)]
      near(a[0], -b[0], 1e-12)
      near(a[1], b[1], 1e-12)
      near(a[2], b[2], 1e-12)
    }
  }
}
console.log('flip-arc: all good')
