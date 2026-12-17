import assert from 'node:assert/strict'
import { TRIAL_CINE, barsTarget, introRadius, introShot, momentCamera, momentShot, momentDepth, momentScale, NO_CINE_GRADE, pickMoment, stepBars, trialGrade, twoShotYaw, type CineKind } from './trial-cine.ts'

const none = { parry: false, stagger: false, down: false, weight: 0, ko: false }
const near = (a: number, b: number, e = 1e-6): boolean => Math.abs(a - b) <= e

// nothing happened: no moment
assert.equal(pickMoment(none, 10, -99), null)
// each event on its own
assert.equal(pickMoment({ ...none, parry: true }, 10, -99), 'parry')
assert.equal(pickMoment({ ...none, stagger: true }, 10, -99), 'stagger')
assert.equal(pickMoment({ ...none, down: true }, 10, -99), 'down')
assert.equal(pickMoment({ ...none, weight: TRIAL_CINE.heavyWeight }, 10, -99), 'heavy')
assert.equal(pickMoment({ ...none, weight: TRIAL_CINE.heavyWeight - 0.01 }, 10, -99), null, 'a light hit is no moment')
// the strongest wins
assert.equal(pickMoment({ ...none, parry: true, stagger: true, weight: 1 }, 10, -99), 'parry')
assert.equal(pickMoment({ ...none, parry: true, down: true }, 10, -99), 'down')
// the cool-down keeps it rare ...
assert.equal(pickMoment({ ...none, parry: true }, 10, 10 - TRIAL_CINE.gap + 0.1), null)
assert.equal(pickMoment({ ...none, parry: true }, 10, 10 - TRIAL_CINE.gap), 'parry')
// ... but the round-ending blow always plays
assert.equal(pickMoment({ ...none, ko: true }, 10, 9.9), 'ko')

for (const kind of Object.keys(TRIAL_CINE.moments) as CineKind[]) {
  const m = TRIAL_CINE.moments[kind]
  // depth: 0 before and after, 1 held in the middle, never above 1
  assert.equal(momentDepth(kind, -0.01), 0)
  assert.equal(momentDepth(kind, m.time), 0)
  assert.ok(near(momentDepth(kind, m.time * 0.4), 1), `${kind} holds at full`)
  for (let t = 0; t < m.time; t += 0.01) {
    const k = momentDepth(kind, t)
    assert.ok(k >= 0 && k <= 1)
  }
  // no jump at the end: nearly 0 just before it finishes
  assert.ok(momentDepth(kind, m.time - 0.005) < 0.01, `${kind} fades out`)
  // slow motion: 1 outside, the moment's own at the deepest, never below calm with Reduce Motion
  assert.equal(momentScale(kind, -1, false), 1)
  assert.ok(near(momentScale(kind, m.time * 0.4, false), m.slow))
  assert.ok(momentScale(kind, m.time * 0.4, true) >= TRIAL_CINE.calmSlow - 1e-9)
  assert.ok(m.slow > 0 && m.slow < 1)
  // camera: none with Reduce Motion, the moment's own at the deepest
  assert.deepEqual(momentCamera(kind, m.time * 0.4, true), { punch: 0, fov: 0 })
  const c = momentCamera(kind, m.time * 0.4, false)
  assert.ok(near(c.punch, m.punch) && near(c.fov, m.fov))
  assert.ok(m.punch > 0 && m.punch <= 1)
}
// the round's end is the biggest moment
const ko = TRIAL_CINE.moments.ko
for (const m of Object.values(TRIAL_CINE.moments)) assert.ok(ko.slow <= m.slow && ko.time >= m.time)

// bars: up for a moment and outside the fight, down in it; easing never overshoots and settles
assert.equal(barsTarget('fight', false), TRIAL_CINE.bars.fight)
assert.equal(barsTarget('fight', true), TRIAL_CINE.bars.cine)
assert.equal(barsTarget('intro', false), TRIAL_CINE.bars.cine)
assert.equal(barsTarget('outro', false), TRIAL_CINE.bars.cine)
{
  let b = 0
  let prev = 0
  for (let i = 0; i < 120; i++) {
    b = stepBars(b, 1, 1 / 60)
    assert.ok(b >= prev && b <= 1)
    prev = b
  }
  assert.equal(b, 1, 'settles on the target')
  assert.ok(stepBars(0, 1, 1 / 60) < 0.2, 'no snap in one frame')
}

// the intro: the camera stays at the radius round the pair's middle, at the height, looking at the middle
{
  const px = -3
  const pz = 2
  const fx = 3
  const fz = 2
  let prevX = NaN
  for (let u = 0; u <= 1.0001; u += 0.05) {
    const { shot, blend } = introShot(u, px, pz, fx, fz, 0.5)
    assert.ok(near(Math.hypot(shot.x - 0, shot.z - 2), introRadius(6), 1e-9))
    assert.ok(near(shot.y, 0.5 + TRIAL_CINE.intro.height))
    assert.deepEqual([shot.lx, shot.ly, shot.lz], [0, 0.5 + TRIAL_CINE.intro.look, 2])
    assert.ok(blend >= 0 && blend <= 1)
    if (u < 1 - TRIAL_CINE.intro.settle) assert.equal(blend, 0, 'no hand-over before the settle')
    const ang = Math.atan2(shot.x - 0, shot.z - 2)
    if (!Number.isNaN(prevX)) assert.ok(Math.sin(ang - prevX) <= 1e-9, 'one way round')
    prevX = ang
  }
  assert.equal(introShot(1, px, pz, fx, fz, 0).blend, 1)
  // ends toward the player's back: nearer the player than the foe
  const end = introShot(1, px, pz, fx, fz, 0).shot
  assert.ok(Math.hypot(end.x - px, end.z - pz) < Math.hypot(end.x - fx, end.z - fz))
  // far enough out for both: the Duel's 9 m apart puts it past 8 m; never closer than the radius
  assert.ok(introRadius(9) > 8 && introRadius(0) === TRIAL_CINE.intro.radius)
  // the player on the left of the picture: looking from the camera to the middle, the player is to the left
  {
    const s = introShot(0.5, px, pz, fx, fz, 0).shot
    const vx = s.lx - s.x
    const vz = s.lz - s.z
    // screen right is the view turned clockwise seen from above: (-vz, vx) in x/z
    const right = (x: number, z: number): number => (x - s.x) * -vz + (z - s.z) * vx
    assert.ok(right(px, pz) < 0 && right(fx, fz) > 0, 'player left, foe right')
  }
  // side on in the middle of the arc: as far from both fighters
  const mid = introShot(0.5, px, pz, fx, fz, 0).shot
  assert.ok(near(Math.hypot(mid.x - px, mid.z - pz), Math.hypot(mid.x - fx, mid.z - fz), 1e-6))
}

// the moment's two-shot: side on, on the camera's side, at the distance, both fighters as far from it
{
  const a = momentShot(-2, 0, 2, 0, 1, 6, 0.3)
  assert.ok(near(a.x, 0) && a.z > 0, 'side on, camera side')
  assert.ok(near(a.z, Math.max(TRIAL_CINE.shot.near, 4 * TRIAL_CINE.shot.spread + TRIAL_CINE.shot.pad)))
  assert.ok(near(a.y, 0.3 + TRIAL_CINE.shot.height) && near(a.ly, 0.3 + TRIAL_CINE.shot.look))
  const b = momentShot(-2, 0, 2, 0, 1, -6, 0)
  assert.ok(b.z < 0, 'the other side when the camera is there')
  const c = momentShot(1, 1, 1, 1, 0, 0, 0)
  assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z), 'one spot: still a shot')
  // the ko is the closest swing
  for (const m of Object.values(TRIAL_CINE.moments)) assert.ok(m.punch <= TRIAL_CINE.moments.ko.punch)
}

// the grade: always a little more, more at a moment's deepest, the grain on; no layer elsewhere
{
  const g0 = trialGrade(0)
  const g1 = trialGrade(1)
  assert.ok(g0.vignette > 0 && g0.contrast > 1)
  assert.ok(g1.vignette > g0.vignette && g1.contrast > g0.contrast && g1.saturation < g0.saturation)
  assert.ok(g0.grain > 0 && g0.grain < 0.08)
  assert.ok(g1.vignette < 0.4 && g1.contrast < 1.2 && g1.saturation > 0.7, 'never a tunnel or a black and white film')
  assert.deepEqual(trialGrade(5), g1, 'depth clamps')
  assert.deepEqual(NO_CINE_GRADE, { vignette: 0, contrast: 1, saturation: 1, grain: 0 })
}

// the two-shot: a fixed point, on the camera's side of the line, the share of the way to side on
{
  const toFoe = 0.4
  const share = TRIAL_CINE.twoShot
  const a = twoShotYaw(toFoe + 0.05, toFoe)
  assert.ok(near(a, toFoe + share * Math.PI / 2))
  assert.ok(near(twoShotYaw(a, toFoe), a), 'feeding it back keeps it')
  const b = twoShotYaw(toFoe - 0.05, toFoe)
  assert.ok(near(b, toFoe - share * Math.PI / 2))
  // across the wrap
  const c = twoShotYaw(Math.PI - 0.01, -Math.PI + 0.05)
  assert.ok(Math.abs(Math.sin(c - (-Math.PI + 0.05))) < 0.5)
}

console.log('trial-cine tests passed')
