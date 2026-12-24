import assert from 'node:assert/strict'
import { stickToWorld } from '../../walker/index.ts'
import { ORBIT, makeOrbit, orbitSpot } from '../../walker/orbit.ts'
import { type CityContext, cityButtons, hubContext, mainButton, noContext } from './cityContext.ts'
import { CLIMB, ClimbAssist, type Flight, flightNear, worldToStick } from './climbAssist.ts'
import { dragStick, inStickZone, makeStick, stickWalk } from './padRules.ts'
import { ASSIST, type AssistFrame, RampartCameraAssist, boxEdge, overMerlons, roundEdge } from './rampartCameraAssist.ts'

const near = (a: number, b: number, e: number, what: string): void => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} is not ${b}`)
const ctx = (c: Partial<CityContext>): CityContext => ({ ...noContext(), ...c })
const shown = (c: Partial<CityContext>, device: 'touch' | 'keys' = 'touch'): string => cityButtons(ctx(c), device).map((b) => `${b.slot}:${b.action}`).join(' ')

// ---- buttons only when they are of use ----
{
  const forge = { name: 'Blacksmith', verb: 'Enter the forge' }
  assert.equal(shown({}), 'corner:jump')
  assert.equal(shown({}, 'keys'), '')
  assert.equal(shown({ station: forge }), 'corner:jump main:interact')
  assert.equal(shown({ station: forge, prompted: true }, 'keys'), '', 'the hub floats its own [E]')
  assert.equal(shown({ station: forge }, 'keys'), 'main:interact')
  assert.equal(shown({ climb: 'up', orders: { open: false } }), 'corner:jump main:climb side:orders')
  assert.equal(shown({ climb: 'up', climbing: true }), 'corner:jump')
  const gun = { name: 'Gravelord', load: 0 }
  assert.equal(shown({ climb: 'down', cannon: { state: 'near', ...gun } }), 'corner:jump main:cannon', 'a cannon goes before the stairs')
  assert.equal(shown({ cannon: { state: 'mine', ...gun } }), 'corner:fire main:leave')
  assert.equal(shown({ cannon: { state: 'mine', ...gun }, orders: { open: true }, panel: true }), '', 'a panel makes them all go')
  assert.equal(mainButton(ctx({ climb: 'up' }))?.label, 'Climb Walls')
  assert.equal(cityButtons(ctx({ cannon: { state: 'mine', name: 'G', load: 0.5 } }), 'touch')[0].label, 'Loading')
  // no slot is ever given twice
  for (const station of [null, forge]) for (const climb of [null, 'up'] as const) for (const state of [null, 'near', 'mine'] as const) {
    const slots = cityButtons(ctx({ station, climb, cannon: state && { state, ...gun }, orders: { open: false } }), 'touch').map((b) => b.slot)
    assert.equal(new Set(slots).size, slots.length)
  }
  const stations = { ramparts: { name: 'Rampart Stairs', verb: 'Walk up' }, arena: { name: 'Arena', verb: 'Enter' } }
  const hub = (station: string | null, y = 0, open: string | null = null) => ({ open, suspended: false, walker: { feet: y }, triggers: { near: station ? { station, y } : null } })
  assert.equal(mainButton(hubContext(hub('arena'), stations))?.action, 'interact')
  assert.equal(mainButton(hubContext(hub('ramparts'), stations))?.label, 'Climb Walls')
  assert.equal(mainButton(hubContext(hub('ramparts', 8), stations))?.label, 'Climb Down')
  assert.equal(mainButton(hubContext(hub('arena', 0, 'arena'), stations)), null)
  assert.equal(mainButton(hubContext(hub(null), stations)), null)
}

// ---- the thumbstick ----
{
  assert.ok(inStickZone(80, 700, 390, 844) && !inStickZone(300, 700, 390, 844) && !inStickZone(80, 200, 390, 844), 'upright: low on the left')
  assert.ok(inStickZone(200, 300, 844, 390) && !inStickZone(500, 300, 844, 390), 'on its side')
  const s = makeStick(100, 600)
  assert.ok(Math.hypot(...stickWalk(s)) === 0)
  dragStick(s, 100, 570, 0, 844)
  assert.ok(stickWalk(s)[1] > 0.2 && stickWalk(s)[1] < 0.8 && !s.sprint, 'half a push walks')
  dragStick(s, 100, 500, 0, 844)
  near(stickWalk(s)[1], 1, 1e-6, 'a full push')
  assert.ok(s.sprint)
  // the stick came along, so a small way back is felt at once; the sprint does not stutter at the rim
  near(s.oy, 556, 1e-6, 'follows the thumb')
  dragStick(s, 100, 505, 0, 844)
  assert.ok(s.sprint, 'still a sprint a little inside the rim')
  dragStick(s, 100, 520, 0, 844)
  assert.ok(!s.sprint)
  dragStick(s, 100, 640, 0, 844)
  assert.ok(stickWalk(s)[1] < -0.9, 'and back')
  // near the edge of the screen a full push down is still in reach
  const low = makeStick(100, 810)
  dragStick(low, 100, 840, 0, 844)
  near(stickWalk(low)[1], -1, 1e-6, 'near the edge')
}

// ---- the stairs ----
{
  const flight: Flight = { id: 'a', foot: { x: 0, z: 0 }, top: { x: 12, z: 0 }, join: { x: 12, z: 3, yaw: 0 } }
  assert.equal(flightNear([flight], 2, 1, false)?.way, 'up')
  assert.equal(flightNear([flight], 6, 0, false), null)
  assert.equal(flightNear([flight], 12, 4, true)?.way, 'down')
  const edge = CLIMB.reach + 0.3
  assert.equal(flightNear([flight], -edge, 0, false), null)
  assert.ok(flightNear([flight], -edge, 0, false, { flight, way: 'up' }), 'no flicker on the line')
  for (const yaw of [0, 1, -2.4]) {
    const [mx, my] = worldToStick(0.3, -0.8, yaw)
    const [wx, wz] = stickToWorld(mx, my, yaw)
    near(wx, 0.3, 1e-9, 'x')
    near(wz, -0.8, 1e-9, 'z')
  }
  const walk = (way: 'up' | 'down', x: number, z: number): { x: number; z: number; out: number | null; t: number } => {
    const c = new ClimbAssist()
    c.start({ flight, way }, x, z)
    let t = 0
    let out: number | null = null
    for (; t < 20 && c.active; t += 1 / 60) {
      const input = { moveX: 0, moveY: 0, sprint: true }
      const yaw = Math.sin(t)
      if (c.drive(input, x, z, yaw, 1 / 60)) {
        const [wx, wz] = stickToWorld(input.moveX, input.moveY, yaw)
        assert.ok(Math.hypot(wx, wz) <= 1.0001)
        x += (wx * 4) / 60
        z += (wz * 4) / 60
      }
      out = c.arrived
    }
    return { x, z, out, t }
  }
  const up = walk('up', -2, 1.5)
  assert.ok(Math.hypot(up.x - 12, up.z - 3) < 0.5 && up.out === 0 && up.t < 8, 'up to the walk, then out over it')
  const down = walk('down', 12, 1)
  assert.ok(Math.hypot(down.x, down.z) < 0.5 && down.out === null)
  // a push of the player's own takes over; a wall in the way ends it
  const c = new ClimbAssist()
  c.start({ flight, way: 'up' }, 0, 0)
  const mine = { moveX: 0, moveY: -1, sprint: true }
  assert.ok(!c.drive(mine, 0, 0, 0, 1 / 60) && !c.active && mine.moveY === -1 && mine.sprint)
  c.start({ flight, way: 'up' }, -2, 0)
  for (let i = 0; i < 90; i++) c.drive({ moveX: 0, moveY: 0, sprint: false }, -2, 0, 0, 1 / 60)
  assert.ok(!c.active, 'stuck')
}

// ---- the camera on the wall ----
{
  const box = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }
  assert.deepEqual(boxEdge(box, 0, 18, 0), { out: 0, gap: 2 })
  assert.equal(boxEdge(box, 18, 18, 0).out, 0, 'in a corner the side that is looked over')
  assert.equal(boxEdge(box, 18, 18, Math.PI / 2).out, Math.PI / 2)
  near(roundEdge(0, 0, 44, 0, 42).gap, 2, 1e-9, 'a round wall')

  // it does what it is for: the look from the camera to an enemy passes over the merlons
  for (const target of [12, 14, 20, 30]) {
    const { tip, lift } = overMerlons(5.6, 7, 1.5, target)
    const p = ORBIT.pitch + tip
    const back = Math.cos(p) * 5.6 - ASSIST.lean
    const up = ORBIT.aim + Math.sin(p) * 5.6 + lift
    const over = up - ((up + 7 - ASSIST.body) * (back + 1.5)) / (back + target)
    assert.ok(over >= ASSIST.merlon, `${target} m out: ${over}`)
  }
  const [close, off] = [overMerlons(5.6, 7, 1.5, 10), overMerlons(5.6, 7, 1.5, 20)]
  assert.ok(close.tip > off.tip && close.lift <= ASSIST.lift, 'the nearer, the steeper')
  assert.deepEqual(overMerlons(5.6, 7, 1.5, 400), { tip: 0, lift: 0 }, 'nothing to do for the horizon')

  const base: AssistFrame = { x: 0, z: 18.5, height: 7, edge: { out: 0, gap: 1.5 }, squads: [], lookX: 0, lookY: 0, aspect: 2 }
  const o = makeOrbit(0)
  const pitchOf = (c: { x: number; y: number; z: number; aimX: number; aimY: number; aimZ: number }): number => Math.atan2(c.y - c.aimY, Math.hypot(c.x - c.aimX, c.z - c.aimZ))
  const settle = (a: RampartCameraAssist, f: AssistFrame, orbit = o, s = 5, dt = 1 / 60) => {
    let c = orbitSpot(orbit, f.x, 7, f.z)
    for (let t = 0; t < s; t += dt) c = a.apply(orbitSpot(orbit, f.x, 7, f.z), f, dt)
    return c
  }
  const own = orbitSpot(o, 0, 7, 18.5)
  const helped = settle(new RampartCameraAssist(), base)
  assert.ok(pitchOf(helped) > ORBIT.pitch + 0.12, `it tips over the battlement: ${pitchOf(helped)}`)
  assert.ok(helped.aimX < -0.7, 'over the right shoulder (yaw 0: right is -x)')
  near(Math.hypot(helped.x - helped.aimX, helped.y - helped.aimY, helped.z - helped.aimZ), 5.6, 1e-6, 'as far off as before')
  // nothing to help with: exactly the host's camera
  for (const f of [{ height: 0 }, { edge: null }, { edge: { out: Math.PI, gap: 1.5 } }, { edge: { out: 0, gap: 12 } }, { active: false }]) assert.deepEqual(settle(new RampartCameraAssist(), { ...base, ...f }), own)
  assert.deepEqual(settle(new RampartCameraAssist(0), base), own)
  // smooth: no frame turns it by much, and the frame rate does not matter
  {
    const a = new RampartCameraAssist()
    let last = pitchOf(own)
    let most = 0
    for (let i = 0; i < 240; i++) {
      const p = pitchOf(a.apply(own, base, 1 / 60))
      most = Math.max(most, Math.abs(p - last))
      last = p
    }
    assert.ok(most < 0.035, `at most two degrees a frame: ${most}`)
    near(pitchOf(settle(new RampartCameraAssist(), base, o, 0.5, 1 / 30)), pitchOf(settle(new RampartCameraAssist(), base, o, 0.5, 1 / 120)), 0.02, '30 and 120 frames a second')
  }
  // a squad at the foot of the wall draws it down; one behind, or in the yard, does not
  const deep = pitchOf(settle(new RampartCameraAssist(), { ...base, squads: [{ x: 0, z: 27 }] }))
  assert.ok(deep > pitchOf(helped) + 0.05)
  near(pitchOf(settle(new RampartCameraAssist(), { ...base, squads: [{ x: 0, z: 8 }, { x: 1, z: 19.5 }] })), pitchOf(helped), 1e-6, 'not ours')
  // the player's own look always moves the view, up and down
  let was = -1
  for (let p = ORBIT.pitchMin; p <= ORBIT.pitchMax; p += 0.05) {
    const v = pitchOf(settle(new RampartCameraAssist(), { ...base, squads: [{ x: 0, z: 27 }] }, { ...o, pitch: p }))
    assert.ok(v > was + 0.005 && v <= ORBIT.pitchMax + 1e-6, `at ${p}: ${v} after ${was}`)
    was = v
  }
  // while somebody looks about it does not go to another squad
  const a = new RampartCameraAssist()
  settle(a, base)
  const { range } = a
  settle(a, { ...base, squads: [{ x: 0, z: 27 }], lookX: 3 })
  assert.equal(a.range, range)
  // the view turns out over the wall, until a thumb has another idea
  a.face(0)
  const orbit = { yaw: 2 }
  for (let i = 0; i < 120; i++) a.turn(orbit, 1 / 60)
  near(orbit.yaw, 0, 0.05, 'turned')
  a.face(2)
  a.turn(orbit, 1 / 60, 5)
  const kept = orbit.yaw
  a.turn(orbit, 1 / 60)
  assert.equal(orbit.yaw, kept)
}
console.log('city controls polish: ok')
