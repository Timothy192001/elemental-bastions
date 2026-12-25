// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/npc-citizen-natural-gait/npc-citizen-natural-gait.test.ts
import assert from 'node:assert/strict'
import { CITIZEN_ROLES, createLivingCitizensSystem, outfitFor, type CitizenRole, type CitizenWaypoint } from '../../bases/city-details/living-citizens/index.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { WALK, poseOf } from '../../bases/city-details/living-citizens/poses.ts'
import { ARM, P, RigSolver, newCloth, newPose } from '../../bases/city-details/living-citizens/rig.ts'
import { GAIT, advance, carries, newStride, strideAt, walkOver, type Walker } from './gait.ts'
import { clearanceOf } from './lab/clearance.ts'
import { wearGait } from './live.ts'

const DT = 1 / 60
const STILL = { state: 'idle', attending: false, speed: 0, walked: 0, along: 1, across: 0 } as const

/** Somebody walking at `v`, a frame at a time; `see` from the second second on. */
function stroll(role: CitizenRole, manner: number, basket: boolean, v: number, seconds: number, see: (rig: RigSolver, phase: number) => void, along = 1): void {
  const rig = new RigSolver(), p = newPose(), s = newStride(manner), cloth = newCloth(role === 'merchant')
  for (let i = 0; i < seconds / DT; i++) {
    const clock = i * DT
    poseOf(p, { role, t: clock, clock, manner, speaking: false, basket }, STILL)
    const w: Walker = { role, manner, basket, clock, speed: v }
    advance(s, v, DT, along)
    walkOver(p, w, s)
    assert.ok(p.every(Number.isFinite))
    rig.solve(p, cloth, v * Math.max(0, along), DT)
    if (clock > 1) see(rig, s.phase)
  }
}

// --- arms never go through the body, the clothes or the cloak: the real meshes, every trade, every outfit, slow and brisk
for (const role of CITIZEN_ROLES) {
  const seen = new Set<string>()
  for (let id = 0; id < 24; id++) {
    const { shown } = outfitFor('tide', 3, role, id)
    const basket = shown[SLOT.basket]
    // (the same clothes in other colours need no second look)
    const key = [SLOT.basket, SLOT.longRobe].map((i) => shown[i]).join()
    if (seen.has(key)) continue
    seen.add(key)
    const measure = clearanceOf(role, shown)
    for (const manner of [0, 1]) for (const v of [0.4, 1.12, 1.5]) {
      let n = 0
      stroll(role, manner, basket, v, 3, (rig) => {
        if (n++ % 6) return
        const c = measure(rig)
        for (const side of [0, 1]) {
          assert.ok(c.deep[side] < 0.012, `${role} at ${v} m/s: arm ${side} is ${(c.deep[side] * 100).toFixed(1)} cm inside the clothes`)
          assert.ok(c.poke[side] < 0.03, `${role} at ${v} m/s: arm ${side} is ${(c.poke[side] * 100).toFixed(1)} cm out through the cloak`)
        }
      })
    }
  }
}

// --- a free arm swings, against the leg of its own side; elbows are never locked; a carried thing stays in hand
for (const role of ['villager', 'guard', 'recruit', 'merchant'] as const) for (const [side, name] of [[1, 'L'], [-1, 'R']] as const) {
  if (carries(role, side, false)) continue
  let lo = 9, hi = -9, against = 0
  stroll(role, 0.5, false, 1.12, 4, (rig) => {
    const hand = rig.point(`hand${name}`, 0, 0, 0)[2] - rig.point(`arm${name}`, 0, 0, 0)[2]
    lo = Math.min(lo, hand)
    hi = Math.max(hi, hand)
    against += (hand - 0.12) * rig.point(`foot${name}`, 0, 0, 0)[2]
    const elbow = rig.jointAngle(`arm${name}`, `fore${name}`, `hand${name}`)
    assert.ok(elbow > 135 && elbow < 160, `${role}: the elbow is at ${elbow.toFixed(0)} degrees`)
  })
  assert.ok(hi - lo > 0.15 && hi - lo < 0.45, `${role} ${name}: swings ${(hi - lo).toFixed(2)} m`)
  assert.ok(against < 0, `${role} ${name}: the arm goes with the other leg`)
}
stroll('guard', 0.4, false, 1.2, 3, (rig) => {
  const [x, y, z] = [0, 1, 2].map((i) => rig.point('propR', 0, 1, 0)[i] - rig.point('propR', 0, 0, 0)[i])
  assert.ok(y > 0.98 && Math.hypot(x, z) < 0.2, 'the weapon is carried upright')
  assert.ok(rig.point('propR', 0, -1.145, 0)[1] > 0.02, 'and clear of the ground')
})

// --- the foot that is down stays where it is, at every pace, and knees bend like knees
for (const v of [0.35, 0.8, 1.12, 1.45]) {
  let walked = 0, from: number | null = null, slid = 0
  stroll('recruit', 0.2, false, v, 6, (rig, phase) => {
    walked += v * DT
    assert.ok(rig.jointAngle('thighL', 'shinL', 'footL') > 60)
    if (phase < 0.12 || phase > 0.34) return void (from = null)
    const z = rig.point('footL', 0, 0, 0)[2] + walked
    from ??= z
    slid = Math.max(slid, Math.abs(z - from))
  })
  assert.ok(slid < 0.02, `at ${v} m/s the standing foot slides ${(slid * 100).toFixed(1)} cm`)
}
{
  const steps = (v: number): number => (v / (WALK.stride * strideAt(v))) * 120
  assert.ok(steps(GAIT.pace) > 98 && steps(GAIT.pace) < 116, `a stroll is ${steps(GAIT.pace).toFixed(0)} steps a minute`)
  assert.ok(steps(0.5) < steps(1.1), 'whoever dawdles takes fewer steps')
}

// --- setting off, slowing down and stopping: the legs never spin and nothing jumps
{
  const s = newStride(0.3), rig = new RigSolver(), p = newPose(), cloth = newCloth()
  let last: number[] | null = null
  for (let i = 0; i < 60 * 8; i++) {
    const t = i * DT, v = t < 1 ? 0 : t < 5 ? Math.min(1.2, (t - 1) * 2.6) : Math.max(0, 1.2 - (t - 5) * 2.6), before = s.phase
    poseOf(p, { role: 'villager', t, clock: t, manner: 0.3, speaking: false, basket: false }, STILL)
    const stood = s.weight === 0
    advance(s, v, DT)
    if (!stood) assert.ok((s.phase - before + 1) % 1 <= (v * DT) / (WALK.stride * GAIT.least) + 1e-9, 'the stride goes no faster than the ground')
    walkOver(p, { role: 'villager', manner: 0.3, basket: false, clock: t, speed: v }, s)
    rig.solve(p, cloth, v, DT)
    const at = (['handL', 'handR', 'footL', 'footR'] as const).flatMap((b) => rig.point(b, 0, 0, 0))
    if (last) at.forEach((x, k) => assert.ok(Math.abs(x - last![k]) < 0.085, `a jump of ${Math.abs(x - last![k]).toFixed(3)} m at ${t.toFixed(2)} s`))
    last = at
  }
  assert.equal(s.weight, 0, 'and they stand again')
}

// --- in the system: walkers get our walk, whoever stands is left as they are, and taking it off leaves nothing behind
{
  const ways: CitizenWaypoint[] = [
    { id: 'a', x: 0, z: 0, activity: 'idle', stay: [0.2, 0.5] }, { id: 'b', x: 14, z: 0, activity: 'idle', stay: [0.2, 0.5] },
    { id: 'g', x: 0, z: 6, role: 'guard', patrol: 'p', activity: 'idle', stay: [0.2, 0.5] }, { id: 'h', x: 14, z: 6, role: 'guard', patrol: 'p', activity: 'idle', stay: [0.2, 0.5] },
    { id: 'forge', x: 6, z: 12, yaw: 0, role: 'smith', activity: 'work' },
  ]
  const make = () => createLivingCitizensSystem({ faction: 'flame', seed: 4, waypoints: ways, maxCount: 4, quality: 'low' })
  type Inside = { figures: { mind: { role: string; speed: number }; shown: Float64Array }[] }
  const run = (gait: boolean): { smith: number[]; walk: number[]; speeds: number[] } => {
    const system = make()
    const { solve } = RigSolver.prototype, { pose } = Object.getPrototypeOf(system) as { pose: unknown }
    const undo = gait ? wearGait(system) : (): void => {}
    const { figures } = system as unknown as Inside
    const walk: number[] = [], speeds: number[] = []
    for (let i = 0; i < 60 * 12; i++) {
      system.update(DT, null)
      for (const f of figures) if (f.mind.role === 'villager') {
        speeds.push(f.mind.speed)
        walk.push(f.shown[P.aR + ARM.z])
      }
    }
    const smith = [...figures.find((f) => f.mind.role === 'smith')!.shown]
    undo()
    assert.equal(RigSolver.prototype.solve, solve)
    assert.equal((Object.getPrototypeOf(system) as { pose: unknown }).pose, pose)
    system.dispose()
    return { smith, walk, speeds }
  }
  const plain = run(false), ours = run(true)
  assert.deepEqual(ours.speeds, plain.speeds, 'where and how fast anybody goes is not ours')
  assert.ok(ours.speeds.some((v) => v > 1), 'somebody walked')
  assert.deepEqual(ours.smith, plain.smith, 'the smith at the anvil works as before')
  assert.notEqual(ours.walk.join(), plain.walk.join())
  assert.throws(() => wearGait({} as never))
}
console.log('npc-citizen-natural-gait: ok')
