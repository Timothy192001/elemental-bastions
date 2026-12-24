// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/shield-march/shield-march.test.ts
import assert from 'node:assert/strict'
import { samplePose } from '../../../game/motion-clip.ts'
import { readMotion } from '../../../game/motion-glb.ts'
import { buildLibrary } from '../../../game/motion-library.ts'
import { makeJoints, makePose, placeJoints } from '../../../game/motion-pose.ts'
import { BONE, FINGER_START } from '../../../game/motion-rig.ts'
import { idleRole } from '../../../game/motion-roles.ts'
import { TOWERS } from '../../../game/towers.ts'
import { FACTION_IDS, toElement } from '../../core/index.ts'
import { MARCHES, SHIELD_MARCH, ShieldMarch, absorbShare, channelers, marchSpeed, pushed, shieldHalf, slotAt, wallAt } from './march.ts'
import { CHANNEL, footLift, poseChannel, shuffleAt } from './stance.ts'

const RUN = 6
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`)
const raised = (f: (typeof FACTION_IDS)[number], n: number, yaw = 0): ShieldMarch => {
  const m = new ShieldMarch(f)
  assert.ok(m.raise(0, 0, yaw, n))
  for (let i = 0; i < 120; i++) m.step(1 / 60, n, RUN, null)
  assert.ok(m.level === 1 && m.phase === 'hold')
  return m
}

// ---- absorption: all four, more with every soldier, never everything
assert.equal(new Set(FACTION_IDS.map((f) => MARCHES[f].name)).size, 4)
for (const f of FACTION_IDS) {
  assert.equal(absorbShare(f, 0), 0)
  assert.equal(absorbShare(f, SHIELD_MARCH.minSquad - 1), 0, 'too few for a shield')
  for (let n = SHIELD_MARCH.minSquad; n < SHIELD_MARCH.maxSquad; n++) assert.ok(absorbShare(f, n + 1) > absorbShare(f, n), `${f}: ${n + 1} take more than ${n}`)
  near(absorbShare(f, SHIELD_MARCH.minSquad), MARCHES[f].absorb[0], 1e-9, 'smallest squad')
  near(absorbShare(f, SHIELD_MARCH.maxSquad), MARCHES[f].absorb[1], 1e-9, 'full squad')
  assert.equal(absorbShare(f, 40), absorbShare(f, SHIELD_MARCH.maxSquad), 'no more than a full squad')
  assert.ok(absorbShare(f, 99) < 0.9, 'a turret always gets something through')
}
assert.equal(channelers(2.9), 0)
assert.equal(channelers(50), SHIELD_MARCH.maxSquad)

// every turret's shot, from ahead, on every soldier of every squad
for (const f of FACTION_IDS)
  for (const n of [3, 6, 7, 12]) {
    const m = raised(f, n, 0.7)
    const [tx, tz] = [Math.sin(0.7) * 15, Math.cos(0.7) * 15]
    const at = { x: 0, z: 0 }
    let sum = 0
    for (const t of Object.values(TOWERS))
      for (let i = 0; i < n; i++) {
        assert.ok(m.slot(i, at))
        const left = m.take(t.damage, tx, tz, at.x, at.z)
        near(left, t.damage * (1 - absorbShare(f, n)), 1e-9, `${f} ${n}: soldier ${i} is behind it`)
        sum += t.damage - left
      }
    near(m.absorbed, sum, 1e-6, 'it counts what it took')
    assert.ok(m.hitAgo === 0 && !m.slot(n, at))
  }

// a wall is open behind and at its sides, a dome is not; nobody outside is covered, nor from inside
for (const f of FACTION_IDS) {
  const m = raised(f, 8)
  const dome = MARCHES[f].shape === 'dome'
  assert.equal(m.take(20, 0, -15, 0, 0) < 20, dome, `${f}: from behind`)
  assert.equal(m.take(20, 15, 0, 0, 0) < 20, dome, `${f}: from the side`)
  assert.equal(m.take(20, 0, 15, 0, 6), 20, `${f}: in front of it`)
  assert.equal(m.take(20, 0, 15, m.half + 1, 0), 20, `${f}: beside it`)
  assert.equal(m.take(20, 0, 15, 0, -9), 20, `${f}: far behind it`)
  assert.equal(m.take(20, 0, 0.5, 0, 0), 20, `${f}: a turret inside it`)
  assert.equal(m.take(0, 0, 15, 0, 0), 0)
  if (!dome) {
    m.take(20, m.half, 1.4, m.half * 0.9, 0)
    assert.ok(m.hitAt > 0.8 && m.hitAt <= 1, 'where it was struck')
  }
}
// half up, half as good; down, nothing
{
  const m = new ShieldMarch('stone')
  assert.equal(m.take(10, 0, 15, 0, 0), 10)
  assert.equal(m.raise(0, 0, 0, 2), false)
  assert.ok(!m.up)
  m.raise(0, 0, 0, 12)
  m.step(SHIELD_MARCH.raise / 2, 12, RUN, null)
  near(m.take(10, 0, 15, 0, 0), 10 - 5 * absorbShare('stone', 12), 1e-9, 'half raised')
}

// ---- speed: much slower than a run, Stone the slowest, Gale the quickest, the same at every frame rate
for (const f of FACTION_IDS) {
  const per = [20, 60, 144].map((fps) => {
    const m = raised(f, 8)
    const goal = { x: 0, z: 500 }
    let most = 0
    let last = 0
    for (let i = 0; i < fps * 20; i++) {
      m.step(1 / fps, 8, RUN, goal)
      assert.ok(m.dist >= last, 'never back')
      near(m.z, m.dist, 1e-6, 'straight on')
      last = m.dist
      most = Math.max(most, m.speed)
    }
    assert.ok(most < RUN * 0.6, `${f}: not even its lunge is a run (${most})`)
    return m.dist / 20
  })
  for (const v of per) near(v, marchSpeed(f, RUN), 0.04, `${f}: its average speed`)
  assert.ok(marchSpeed(f, RUN) < RUN * 0.25 && marchSpeed(f, RUN) > 0.4)
  near(pushed(f, 0), 0, 0, f)
  near(pushed(f, 1), 1, 1e-9, f)
}
assert.ok(FACTION_IDS.every((f) => f === 'stone' || MARCHES[f].slow > MARCHES.stone.slow))
assert.ok(FACTION_IDS.every((f) => f === 'gale' || MARCHES[f].slow < MARCHES.gale.slow))
{
  // Stone inches: it stands still for a good part of every step
  const m = raised('stone', 8)
  let still = 0
  for (let i = 0; i < 1200; i++) {
    m.step(1 / 60, 8, RUN, { x: 0, z: 500 })
    if (m.speed < 0.01) still++
  }
  assert.ok(still > 1200 * 0.4, `holds between lunges (${still})`)
}

// ---- a march from start to end: raised standing, turned toward the goal, there, broken up
for (const f of FACTION_IDS)
  for (const [gx, gz] of [[0, 12], [9, -7], [-1.5, 0.5], [0.3, -3]]) {
    const m = new ShieldMarch(f)
    m.raise(0, 0, 0, 6)
    const goal = { x: gx, z: gz }
    const seen: string[] = []
    let yaw = 0
    for (let i = 0; i < 60 * 40 && m.phase !== 'hold'; i++) {
      m.step(1 / 60, 6, RUN, goal)
      if (m.level < SHIELD_MARCH.goAt) assert.equal(m.dist, 0, 'nobody walks before it stands')
      assert.ok(Math.abs(m.yaw - yaw) <= SHIELD_MARCH.turn / 60 + 1e-9, 'it swings round slowly')
      yaw = m.yaw
      if (seen[seen.length - 1] !== m.phase) seen.push(m.phase)
    }
    assert.deepEqual(seen, ['raise', 'march', 'hold'], `${f} to ${gx}, ${gz}`)
    assert.ok(Math.hypot(m.x - gx, m.z - gz) <= SHIELD_MARCH.arrive)
    // soldiers fall: smaller, and at last none
    const wide = m.half
    for (let i = 0; i < 120; i++) m.step(1 / 60, 3, RUN, null)
    assert.ok(m.half <= wide && m.count === 3)
    near(m.half, shieldHalf(f, 3), 0.03, 'as wide as they are many')
    for (let i = 0; i < 60; i++) m.step(1 / 60, 2, RUN, goal)
    assert.ok(!m.up && m.level === 0 && m.count === 0)
    assert.equal(m.take(10, 0, 50, m.x, m.z), 10)
  }
{
  const m = raised('tide', 6)
  const x = m.x
  for (const dt of [0, -1, NaN]) m.step(dt, 6, RUN, { x: 9, z: 9 })
  assert.ok(m.x === x && m.level === 1)
  m.lower()
  m.step(0.1, 6, RUN, null)
  assert.ok(m.level < 1)
  assert.ok(m.raise(50, 50, 1, 6) && m.x === x, 'called up again as it falls: where it is')
}

// ---- places: apart, behind the wall or under the dome
for (const f of FACTION_IDS)
  for (let n = SHIELD_MARCH.minSquad; n <= SHIELD_MARCH.maxSquad; n++) {
    const spots = Array.from({ length: n }, (_, i) => {
      const o = { x: 0, z: 0 }
      assert.ok(slotAt(f, i, n, o))
      return o
    })
    const half = shieldHalf(f, n)
    spots.forEach((a, i) => {
      for (const b of spots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.85, `${f} ${n}: elbow room`)
      if (MARCHES[f].shape === 'dome') assert.ok(Math.hypot(a.x, a.z) < half - 0.9, `${f} ${n}: under it`)
      else assert.ok(Math.abs(a.x) < half && a.z < wallAt(a.x, half) - 0.45, `${f} ${n}: behind it`)
    })
  }

// ---- the stances, on the skeleton the game's clips were made for
{
  const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
  const bytes = fs.readFileSync(new URL('../../../../public/models/rigged/captain_anims.glb', import.meta.url))
  const file = readMotion(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const lib = buildLibrary(file.rest!, [{ from: 'game', rest: file.rest!, scale: file.scale, clips: file.clips }])
  const [base, p, was, j] = [makePose(), makePose(), makePose(), makeJoints()]
  const at = (b: number): number[] => [j.pos[b * 3], j.pos[b * 3 + 1], j.pos[b * 3 + 2]]
  const fold = (a: number, b: number, c: number): number => {
    const [x, y, z] = [at(a), at(b), at(c)]
    const u = y.map((v, i) => v - x[i])
    const w = z.map((v, i) => v - y[i])
    return (Math.acos(Math.min(1, u.reduce((s, v, i) => s + v * w[i], 0) / Math.hypot(...u) / Math.hypot(...w))) * 180) / Math.PI
  }
  const hips: Record<string, number> = {}
  for (const f of FACTION_IDS)
    for (const rear of [false, true]) {
      const tag = `${CHANNEL[f].name}${rear ? ', rear' : ''}`
      const m = raised(f, 6)
      samplePose(base, lib.get(idleRole(toElement(f))).clip, 0)
      placeJoints(j, base, lib.rest, FINGER_START)
      const ankle = Math.min(at(BONE.footL)[1], at(BONE.footR)[1])
      let last: number[][] | null = null
      const stood = [false, false]
      let lifts = 0
      for (let i = 0; i < 60 * 6; i++) {
        m.step(1 / 60, 6, RUN, { x: 0, z: 500 })
        poseChannel(p, f, i / 60, m.dist, rear, base, lib.rest)
        assert.ok(p.rot.every(Number.isFinite) && p.hips.every(Number.isFinite), tag)
        placeJoints(j, p, lib.rest, FINGER_START)
        const now = [at(BONE.footL), at(BONE.footR)].map(([x, y, z]) => [x, y, z + m.dist])
        const down = now.map((q) => q[1] < ankle + 0.02)
        assert.ok(down[0] || down[1], `${tag}: one foot is always down`)
        now.forEach((q, s) => {
          assert.ok(q[1] > ankle - 0.03, `${tag}: no foot in the ground`)
          const planted = footLift(s === 1, shuffleAt(m.dist, MARCHES[f].stride)) === 0
          if (last && planted && stood[s]) assert.ok(Math.hypot(q[0] - last[s][0], q[1] - last[s][1], q[2] - last[s][2]) < 0.001, `${tag}: a planted foot stays`)
          stood[s] = planted
          if (last && q[1] > ankle + 0.02 && last[s][1] <= ankle + 0.02) lifts++
        })
        last = now
        for (const [a, b, c] of [[BONE.thighL, BONE.calfL, BONE.footL], [BONE.thighR, BONE.calfR, BONE.footR]]) assert.ok(fold(a, b, c) > 8, `${tag}: no locked knee (${fold(a, b, c)})`)
        for (const [a, b, c] of [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]]) {
          const e = fold(a, b, c)
          assert.ok(e > 25 && e < 135, `${tag}: a living elbow (${e.toFixed(0)})`)
        }
        for (const h of [BONE.handL, BONE.handR]) assert.ok(at(h)[2] > 0.15 && at(h)[2] < 0.85, `${tag}: hands on the element (${at(h)[2]})`)
        if (i)
          for (let k = 4; k < p.rot.length; k += 4) {
            const d = Math.abs(p.rot[k] * was.rot[k] + p.rot[k + 1] * was.rot[k + 1] + p.rot[k + 2] * was.rot[k + 2] + p.rot[k + 3] * was.rot[k + 3])
            const turn = 2 * Math.acos(Math.min(1, d))
            assert.ok(turn < 0.35, `${tag}: flows (bone ${k / 4} turns ${turn.toFixed(2)} in tick ${i})`)
          }
        was.rot.set(p.rot)
      }
      assert.ok(lifts >= 8, `${tag}: they step (${lifts})`)
      hips[f] = at(BONE.pelvis)[1]
    }
  for (const f of FACTION_IDS) if (f !== 'stone') assert.ok(hips.stone < hips[f], `Stone stands lower than ${f}`)
}
console.log('shield march: ok')
