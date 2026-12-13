import assert from 'node:assert/strict'
import { CAMERA, cameraFloor, frames, makeCamFeel, shakes, stepCamFeel, type CamInput } from './camera.ts'

const base: CamInput = { speed: 0, flying: false, foeX: null, foeZ: null, fwdX: 0, fwdZ: 1, reduceMotion: false }
const run = (it: CamInput, seconds: number) => {
  const st = makeCamFeel()
  for (let t = 0; t < seconds; t += 1 / 60) stepCamFeel(st, 1 / 60, it)
  return st
}

// standing still: no zoom, base field of view
{
  const st = run(base, 3)
  assert.ok(Math.abs(st.zoom) < 1e-6)
  assert.ok(Math.abs(st.fov - CAMERA.fov) < 1e-6)
}
// a jog does not zoom; a sprint zooms out a little and widens; flight zooms out more
{
  assert.ok(run({ ...base, speed: 5 }, 3).zoom < 1e-6)
  const sprint = run({ ...base, speed: 9 }, 4)
  assert.ok(sprint.zoom > CAMERA.sprintZoom * 0.95 && sprint.zoom <= CAMERA.sprintZoom + 1e-9)
  assert.ok(sprint.fov > CAMERA.fov + 2)
  const fly = run({ ...base, speed: 9, flying: true }, 4)
  assert.ok(fly.zoom > sprint.zoom + 1)
  assert.ok(fly.fov > sprint.fov)
}
// the zoom eases in: well under half of it after 0.1 s (no snap)
{
  const st = run({ ...base, flying: true }, 0.1)
  assert.ok(st.zoom > 0 && st.zoom < CAMERA.flyZoom * 0.4)
}
// Reduce Motion: the field of view never changes, the zoom still does
{
  const st = run({ ...base, speed: 9, flying: true, reduceMotion: true }, 4)
  assert.ok(Math.abs(st.fov - CAMERA.fov) < 1e-6)
  assert.ok(st.zoom > 1)
}
// fights: a foe 4 m ahead is framed (aim shifts toward it, camera backs off); one behind is not
{
  assert.ok(frames(0, 4, 0, 1))
  assert.ok(!frames(0, -4, 0, 1))
  assert.ok(!frames(0, CAMERA.frameRange + 1, 0, 1))
  const st = run({ ...base, foeX: 0, foeZ: 4 }, 3)
  assert.ok(st.frameW > 0.99)
  assert.ok(Math.abs(st.shiftZ - 4 * CAMERA.frameShare) < 1e-9 && Math.abs(st.shiftX) < 1e-9)
  assert.ok(st.zoom > 0.5)
  // the shift is capped for a far foe
  const far = run({ ...base, foeX: 7.5, foeZ: 0, fwdX: 1, fwdZ: 0 }, 3)
  assert.ok(Math.hypot(far.shiftX, far.shiftZ) <= CAMERA.frameMaxShift + 1e-9)
  // when the foe goes, the framing eases out without the aim jumping
  const after = { ...st }
  stepCamFeel(after, 1 / 60, base)
  assert.ok(after.frameW < st.frameW && after.frameW > 0.9)
  assert.equal(after.shiftZ, st.shiftZ)
}
// ground: flat ground keeps the camera groundClear above it; a hill between player and camera raises it
{
  const flat = () => 0
  assert.ok(Math.abs(cameraFloor(0, 1.25, 0, 0, -5, flat) - CAMERA.groundClear) < 1e-9)
  const hill = (x: number, z: number) => (z < -2 && z > -4 ? 3 : 0) + x * 0
  const f = cameraFloor(0, 1.25, 0, 0, -5, hill)
  assert.ok(f > 3, `camera must clear the hill, got ${f}`)
  // the line at the hill (t = 0.55, z = -2.75) clears it
  assert.ok(1.25 + (f - 1.25) * 0.55 >= 3 + CAMERA.lineClear - 1e-9)
}
// shake only for big hits
{
  assert.ok(!shakes(0.12))
  assert.ok(!shakes(0.2))
  assert.ok(shakes(0.45))
}
// Step 39: the lock-on swing keeps both in frame, never whips, slower with Reduce Motion; far targets pull back
{
  const { lockSwing, lockPull, LOCK_CAM } = await import('./camera.ts')
  const dt = 1 / 60
  let yaw = 0
  let fastest = 0
  for (let i = 0; i < 240; i++) {
    const n = lockSwing(yaw, Math.PI * 0.9, dt, false)
    fastest = Math.max(fastest, Math.abs(n - yaw) / dt)
    yaw = n
  }
  assert.ok(fastest <= LOCK_CAM.maxTurn + 1e-9, `turn speed ${fastest}`)
  const off = Math.atan2(Math.sin(yaw - Math.PI * 0.9), Math.cos(yaw - Math.PI * 0.9))
  assert.ok(Math.abs(off - LOCK_CAM.offset) < 0.02, 'the target ends a little off centre')
  let slow = 0
  for (let i = 0; i < 30; i++) slow = lockSwing(slow, Math.PI * 0.9, dt, true)
  let quick = 0
  for (let i = 0; i < 30; i++) quick = lockSwing(quick, Math.PI * 0.9, dt, false)
  assert.ok(slow < quick, 'Reduce Motion swings slower')
  // the short way round across +-pi
  assert.ok(lockSwing(3.0, -3.0 - LOCK_CAM.offset, dt, false) > 3.0)
  assert.equal(lockPull(3), 0)
  assert.ok(lockPull(12) > 0.5 && lockPull(100) === LOCK_CAM.maxPull)
  // a locked target 15 m off is still framed (the plain framing stops at 8 m) and backs the camera off
  const st = makeCamFeel()
  for (let i = 0; i < 300; i++) stepCamFeel(st, dt, { speed: 0, flying: false, foeX: 0, foeZ: 15, fwdX: 0, fwdZ: 1, reduceMotion: false, locked: true })
  assert.ok(st.frameW > 0.95 && st.zoom > 1.2, `locked framing ${st.frameW} ${st.zoom}`)
}
console.log('camera tests passed')

// Step 50: phone camera help
{
  const { recenterYaw, lookAhead, touchLookGain, RECENTER, TOUCH_LOOK, normalizeAssist } = await import('./camera.ts')
  // looking by hand recently, standing, or Off: no change
  assert.equal(recenterYaw(0, 1, 0.5, 8, 'gentle', 1 / 30), 0)
  assert.equal(recenterYaw(0, 1, 5, 1, 'gentle', 1 / 30), 0)
  assert.equal(recenterYaw(0, 1, 5, 8, 'off', 1 / 30), 0)
  // running right of the view: eases toward it, slowly, Strong faster than Gentle, never past it
  let g = 0
  let s = 0
  for (let i = 0; i < 30; i++) {
    g = recenterYaw(g, 1, 5, 8, 'gentle', 1 / 30)
    s = recenterYaw(s, 1, 5, 8, 'strong', 1 / 30)
  }
  assert.ok(g > 0.1 && g < 0.8, `gentle follows slowly (${g.toFixed(2)})`)
  assert.ok(s > g && s <= 1, 'strong follows faster')
  // a run straight at the camera does not swing it round
  assert.equal(recenterYaw(0, Math.PI, 5, 8, 'strong', 1 / 30), 0)
  // starts softly just after the wait
  const first = recenterYaw(0, 1, RECENTER.wait + 0.05, 8, 'strong', 1 / 30)
  assert.ok(first < recenterYaw(0, 1, 5, 8, 'strong', 1 / 30))
  // look-ahead along the run, capped
  const [ax, az] = lookAhead(0, 5)
  assert.ok(ax === 0 && az > 0.5)
  assert.ok(Math.hypot(...lookAhead(30, 30)) <= RECENTER.aheadMax + 1e-9)
  // touch: slow drags under 1x, fast flicks well over
  assert.equal(touchLookGain(2, 16), TOUCH_LOOK.slow)
  assert.equal(touchLookGain(60, 16), TOUCH_LOOK.fast)
  assert.ok(touchLookGain(15, 16) > TOUCH_LOOK.slow && touchLookGain(15, 16) < TOUCH_LOOK.fast)
  assert.equal(normalizeAssist('nope'), 'gentle')
  console.log('camera phone-help tests passed')
}

// Step 52: shake cap and the core-break camera
{
  const { stackTrauma, SHAKE, coreCamSpot, wantsCoreCam, CORE_CAM } = await import('./camera.ts')
  assert.equal(stackTrauma(0, 0.5), 0.5, 'a lone shake is itself')
  assert.ok(stackTrauma(0.5, 0.5) < 1 && stackTrauma(0.5, 0.5) > 0.5, 'two add up, but not fully')
  let t = 0
  for (let i = 0; i < 20; i++) t = stackTrauma(t, 0.6)
  assert.equal(t, SHAKE.cap, 'never past the cap however many')
  assert.equal(stackTrauma(0.7, 0), 0.7)
  // the camera sits low between you and the core, and looks up at it
  const s = coreCamSpot(0, 0, 0, 30, 0.5)
  assert.ok(s.z < 30 && s.z > 20, 'in front of the core, on your side')
  assert.ok(s.y < 1 && s.ly > s.y, 'low, looking up')
  assert.ok(wantsCoreCam(20, false, false) && !wantsCoreCam(20, true, false) && !wantsCoreCam(CORE_CAM.range + 1, false, false) && !wantsCoreCam(5, false, true))
  console.log('camera shake and core-cam tests passed')
}
