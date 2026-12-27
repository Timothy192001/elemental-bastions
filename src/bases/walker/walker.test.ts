import assert from 'node:assert/strict'
import {
  BASE_ZONES, BaseWalker, type BaseCollider, HANDS, INTERACT, ORBIT, WALKER, type WalkerInput, buildShapes, fillLocomotion, inside, keyStick,
  makeWalkerState, moveCircle, nearestInteraction, noInput, pushOut, slideAlong, stickToWorld, stepWalker, thumbStick, touching, zonePoint,
} from './index.ts'

const near = (a: number, b: number, tol: number, what: string): void => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, not ${b}`)
const push = (moveX: number, moveY: number, more: Partial<WalkerInput> = {}): WalkerInput => ({ ...noInput(), moveX, moveY, ...more })
const R = WALKER.radius

/** Plays `seconds` at 60 a second. */
function play(w: BaseWalker, input: WalkerInput, seconds: number, dt = 1 / 60, each?: () => void): void {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    w.update(dt, input)
    each?.()
  }
}
const base = (colliders: BaseCollider[], spawn = { x: 0, z: 0, yaw: 0 }): BaseWalker => new BaseWalker({ colliders, points: [], spawn, onInteract: () => {} })

// ---- movement ----
{
  // the stick is seen from the camera: yaw 0 looks along +Z and its right is -X (as in a match)
  const [rx, rz] = stickToWorld(1, 0, 0)
  near(rx, -1, 1e-9, 'right')
  near(rz, 0, 1e-9, 'right')
  const [fx, fz] = stickToWorld(0, 1, Math.PI / 2)
  near(fx, 1, 1e-9, 'ahead, camera turned')
  near(fz, 0, 1e-9, 'ahead, camera turned')
  near(Math.hypot(...stickToWorld(1, 1, 0.4)), 1, 1e-9, 'a diagonal is no faster')

  const w = base([])
  play(w, push(0, 1), 1)
  near(w.state.speed, WALKER.speed, 0.02, 'a full stick')
  assert.ok(WALKER.speed >= 1.5 && WALKER.speed <= 1.7, 'is a relaxed walk')
  assert.ok(w.state.z > 1.3 && Math.abs(w.state.x) < 1e-6)
  play(w, push(0, 0.4), 1)
  near(w.state.speed, WALKER.speed * 0.4, 0.02, 'a small push walks slower')
  // a sprint grows out of the walk and falls back to it: no jump in the speed either way, at any frame rate
  const top = WALKER.speed * WALKER.sprint
  near(top, 5.148, 1e-9, 'the sprint is what it was')
  play(w, push(0, 1), 1)
  for (const dt of [1 / 60, 1 / 30]) {
    let was = w.state.speed
    let t = 0
    let there = 0
    play(w, push(0, 1, { sprint: true }), 1.5, dt, () => {
      t += dt
      assert.ok(w.state.speed >= was - 1e-6 && w.state.speed - was <= WALKER.hurry * dt * 1.6, `up to a sprint: ${was} to ${w.state.speed}`)
      was = w.state.speed
      if (!there && was > top - 0.05) there = t
    })
    near(was, top, 0.02, 'sprint')
    assert.ok(there > 0.6 && there < 1.1, `a sprint takes a moment: ${there} s`)
    play(w, push(0, 1), 1.2, dt, () => {
      assert.ok(w.state.speed <= was + 1e-6 && was - w.state.speed <= WALKER.ease * dt * 1.6, `back to a walk: ${was} to ${w.state.speed}`)
      was = w.state.speed
    })
    near(was, WALKER.speed, 0.02, 'a walk again')
  }
  // Shift alone asks for nothing, and does not store a sprint up for the next step
  play(w, push(0, 0, { sprint: true }), 1.5)
  near(w.state.speed, 0, 1e-6, 'Shift without a way to go')
  play(w, push(0, 1), 0.3, 1 / 60, () => assert.ok(w.state.speed <= WALKER.speed + 1e-6, 'sets off at a walk'))
  play(w, push(0, 1, { sprint: true }), 1)
  play(w, noInput(), 0.6)
  assert.equal(w.state.speed, 0)
  // turns to where it goes, and says which way it turned (+ = right)
  w.update(1 / 60, push(1, 0))
  assert.ok(w.state.turnRate > 0)
  play(w, push(1, 0), 1)
  near(w.state.yaw, -Math.PI / 2, 0.02, 'faces the run')

  // the same walk whatever the frame rate; a hitch or a bad clock does no harm
  const a = base([])
  const b = base([])
  play(a, push(0.6, 0.8), 1, 1 / 120)
  play(b, push(0.6, 0.8), 1, 1 / 30)
  near(a.state.x, b.state.x, 0.08, 'frame rate x')
  near(a.state.z, b.state.z, 0.08, 'frame rate z')
  const z = b.state.z
  b.update(5, push(0, 1))
  assert.ok(b.state.z - z < 1)
  for (const dt of [0, -1, NaN]) stepWalker(b.state, push(0, 1), 0, [], dt)
  assert.ok(Number.isFinite(b.state.z))
}

// ---- walls ----
function box(minX: number, minZ: number, maxX: number, maxZ: number, height?: number): BaseCollider {
  return { kind: 'box', minX, minZ, maxX, maxZ, height }
}
{
  // straight at a wall: stands before it, and stands still (no walking on the spot)
  const w = base([box(-5, 3, 5, 4)])
  play(w, push(0, 1), 3)
  near(w.state.z, 3 - R, 0.003, 'before the wall')
  near(w.state.speed, 0, 0.02, 'standing')

  // slantwise: slides along it at its share of the speed, never into it, never stuttering
  const s = base([box(-50, 3, 50, 4)])
  play(s, push(0, 1), 2.5)
  play(s, push(0.6, 0.8), 0.6)
  play(s, push(0.6, 0.8), 1, 1 / 60, () => {
    near(s.state.speed, WALKER.speed * 0.6, 0.05, 'slides')
    near(s.state.z, 3 - R, 0.003, 'keeps to the wall')
  })
  assert.ok(s.state.x < -1.3)

  // houses side by side are one smooth wall
  const row = base(Array.from({ length: 12 }, (_, i) => box(-2 * i - 2, 3, -2 * i, 4)), { x: -1, z: 2, yaw: 0 })
  play(row, push(0.6, 0.8), 0.8)
  play(row, push(0.6, 0.8), 6, 1 / 60, () => near(row.state.speed, WALKER.speed * 0.6, 0.05, 'no catching on seams'))

  // an inner corner stops it dead, and lets it out again
  const c = base([box(-5, 3, 5, 4), box(-3, -5, -2, 5)])
  play(c, push(0.7, 0.7), 4)
  near(c.state.x, -2 + R, 0.003, 'corner x')
  near(c.state.z, 3 - R, 0.003, 'corner z')
  near(c.state.speed, 0, 0.02, 'corner')
  play(c, push(-0.7, -0.7), 1)
  assert.ok(c.state.x > -1 && c.state.z < 2)
}
{
  // polygons: both windings, a slope, a hollow
  const tri: [number, number][] = [[-4, 2], [4, 6], [-4, 6]]
  for (const points of [tri, [...tri].reverse()]) {
    const w = base([{ kind: 'poly', points }])
    play(w, push(0, 1), 5, 1 / 60, () => {
      const off = (2 * w.state.z - w.state.x - 8) / Math.sqrt(5)
      assert.ok(off <= -R + 0.003, `in the slope: ${off}`)
    })
    assert.ok(w.state.x > 1, 'slid along the slope')
  }
  const [cup] = buildShapes([{ kind: 'poly', points: [[-3, 0], [-2, 0], [-2, 4], [2, 4], [2, 0], [3, 0], [3, 5], [-3, 5]] }])
  assert.ok(!inside(cup, 0, 2) && inside(cup, 0, 4.5) && inside(cup, 2.5, 1))
  const inCup = moveCircle([cup], 0, 1, 1.9, 20, R)
  near(inCup.z, 4 - R, 0.003, 'the bottom of the hollow')
  assert.throws(() => buildShapes([{ kind: 'poly', points: [[0, 0], [1, 1]] }]))

  // nothing is jumped over, whatever the step; a gap too narrow is not squeezed through, a door is
  const thin = buildShapes([box(-5, 3, 5, 3.05)])
  assert.ok(moveCircle(thin, 0, 0, 0, 40, R).z < 3)
  const gap = (half: number) => buildShapes([box(-9, 3, -half, 4), box(half, 3, 9, 4)])
  assert.ok(moveCircle(gap(0.3), 0.05, 0, 0, 10, R).z < 3)
  assert.ok(moveCircle(gap(0.6), 0.15, 0, 0, 10, R).z > 9)
  // put down inside a building: out by the nearest side
  const out = pushOut(thin, 0, 3.02, R)
  assert.ok(out.free && Math.abs(out.z - 3.025) > R)
  near(base([box(-5, -5, 5, 1)]).state.z, 1 + R, 1e-3, 'spawns outside')
  // two walls closing in leave nothing, one leaves what runs along it
  const wedge = touching(buildShapes([box(1, -9, 2, 9), box(-9, 1, 9, 2)]), 1 - R, 1 - R, R)
  assert.equal(wedge.length, 2)
  assert.ok(Math.hypot(...slideAlong(1, 1, wedge)) < 1e-9)
}
{
  // a random crowd of buildings: never inside one
  let seed = 7
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const colliders: BaseCollider[] = []
  for (let i = 0; i < 40; i++) {
    const x = rnd() * 40 - 20
    const z = rnd() * 40 - 20
    const n = 3 + Math.floor(rnd() * 4)
    const r = 1 + rnd() * 2
    if (i % 2) colliders.push(box(x, z, x + r, z + r))
    else colliders.push({ kind: 'poly', points: Array.from({ length: n }, (_, k) => [x + r * Math.cos((k / n) * 6.283), z + r * Math.sin((k / n) * 6.283)] as [number, number]) })
  }
  const shapes = buildShapes(colliders)
  const s = makeWalkerState(-30, -30)
  let way = 0
  for (let i = 0; i < 6000; i++) {
    if (i % 40 === 0) way = Math.atan2(-s.x, -s.z) + (rnd() - 0.5) * 4
    stepWalker(s, push(0, 1, { sprint: true }), way, shapes, 1 / 60)
    assert.ok(!shapes.some((q) => inside(q, s.x, s.z)), `inside a building at ${s.x}, ${s.z}`)
    assert.ok(pushOut(shapes, s.x, s.z, R - 0.01).x === s.x, 'overlaps a wall')
  }
}

// ---- camera ----
{
  const w = base([])
  // a drag to the right looks right (yaw falls), down looks from above; none of it is lost
  play(w, push(0, 0, { lookX: 10, lookY: 0 }), 0.5)
  play(w, noInput(), 0.5)
  near(w.orbit.yaw, -300 * ORBIT.yawRate, 1e-3, 'yaw')
  play(w, push(0, 0, { lookY: 500 }), 0.5)
  assert.equal(w.orbit.pitch, ORBIT.pitchMax)
  play(w, push(0, 0, { lookY: -500 }), 0.5)
  assert.equal(w.orbit.pitch, ORBIT.pitchMin)
  play(w, push(0, 0, { wheel: 5000 }), 0.1)
  assert.equal(w.orbit.dist, ORBIT.distMax)

  // behind the walker, looking at the chest
  const b = base([])
  const spot = b.cameraSpot()
  assert.ok(spot.z < -4 && Math.abs(spot.x) < 1e-9 && spot.y > spot.aimY)
  near(Math.hypot(spot.x, spot.y - spot.aimY, spot.z), ORBIT.dist, 1e-6, 'distance')

  // a wall behind: before it at once, slowly out again; a low one is looked over
  const wall = base([box(-5, -3, 5, -2)])
  assert.ok(wall.cameraSpot().z >= -2 + ORBIT.pad - 1e-6)
  wall.setColliders([])
  wall.update(1 / 60, noInput())
  assert.ok(wall.orbit.reach < 2.2)
  play(wall, noInput(), 2)
  near(wall.orbit.reach, ORBIT.dist, 1e-6, 'back out')
  near(base([box(-5, -3, 5, -2, 1)]).orbit.reach, ORBIT.dist, 1e-6, 'over a low wall')
}

// ---- prompts ----
{
  const market = zonePoint('marketplace', 0, 5)
  const gate = zonePoint('war-gate', 4, 5)
  assert.equal(market.label, 'Enter Marketplace')
  assert.deepEqual(Object.values(BASE_ZONES), ['Enter Marketplace', 'Train Army', 'Blacksmith', 'Enter Arena', 'War Gate'])
  assert.equal(nearestInteraction([market, gate], 0, 5 - INTERACT.range - 0.01), null)
  assert.equal(nearestInteraction([market, gate], 0, 5 - INTERACT.range + 0.01), market)
  assert.equal(nearestInteraction([market, gate], 2.2, 5), gate)
  assert.equal(nearestInteraction([{ ...market, enabled: false }, gate], 1.9, 5), gate)
  assert.equal(nearestInteraction([zonePoint('arena', 0, 0, 6)], 5.9, 0)?.zoneId, 'arena')
  // no flicker: the one that shows stays a little
  assert.equal(nearestInteraction([market, gate], 2.05, 5, 'marketplace'), market)
  assert.equal(nearestInteraction([market], 0, 5 - INTERACT.range - 0.1, 'marketplace'), market)
  assert.equal(nearestInteraction([market], 0, 5 - INTERACT.range - 0.4, 'marketplace'), null)
}
{
  const went: string[] = []
  const shown: (string | null)[] = []
  const w = new BaseWalker({
    colliders: [],
    points: [zonePoint('blacksmith', 0, 5), zonePoint('army', 0, 15)],
    onInteract: (id) => went.push(id),
    onPrompt: (p) => shown.push(p?.label ?? null),
  })
  // nothing near: a press and a tap do nothing, and are not kept for later
  w.update(1 / 60, push(0, 0, { interact: true }))
  assert.equal(w.tap(), false)
  play(w, push(0, 1), 2)
  assert.equal(w.prompt?.zoneId, 'blacksmith')
  assert.deepEqual(went, [])
  // one press, one visit; a tap the same
  w.update(1 / 60, push(0, 0, { interact: true }))
  play(w, noInput(), 0.3)
  assert.deepEqual(went, ['blacksmith'])
  assert.equal(w.tap(), true)
  assert.deepEqual(went, ['blacksmith', 'blacksmith'])
  play(w, push(0, 1), 6.5)
  w.tap()
  assert.deepEqual(went, ['blacksmith', 'blacksmith', 'army'])
  assert.deepEqual(shown, ['Blacksmith', null, 'Train Army'])
}

// ---- hands and body ----
{
  assert.deepEqual(keyStick(new Set(['KeyW'])), [0, 1])
  assert.deepEqual(keyStick(new Set(['KeyA', 'KeyD', 'ArrowDown'])), [0, -1])
  near(Math.hypot(...keyStick(new Set(['KeyW', 'KeyD']))), 1, 1e-9, 'diagonal keys')
  const rest = thumbStick(1, 1)
  assert.ok(Math.hypot(rest.x, rest.y) === 0 && !rest.sprint, 'a resting thumb')
  const up = thumbStick(0, -200)
  assert.ok(up.y === 1 && up.sprint)
  assert.ok(!thumbStick(30, 0).sprint)
  // a full push short of the rim is a full walk; the last bit of it is a sprint
  const most = thumbStick(0, -0.96 * HANDS.stick)
  near(most.y, 1, 1e-9, 'a full push')
  assert.ok(!most.sprint, 'a full push walks')
  assert.ok(thumbStick(0, -0.975 * HANDS.stick).sprint, 'the rim sprints')

  const w = makeWalkerState(0, 0, 1)
  w.speed = 3
  w.turnRate = 0.5
  const s = { speed: 0, grounded: false, vy: 9, turnRate: 0, lookYaw: 0, baseY: 0 }
  fillLocomotion(w, 1.4, 2, s)
  assert.ok(s.speed === 3 && s.grounded && s.vy === 0 && s.turnRate === 0.5 && s.baseY === 2)
  near(s.lookYaw, 0.4, 1e-9, 'the head looks where the camera does')
}

console.log('base walker ok')
