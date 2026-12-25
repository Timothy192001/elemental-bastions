// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-courtyard-life/base-courtyard-life.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RigSolver, newCloth, newPose, BONE, P } from '../../bases/city-details/living-citizens/rig.ts'
import { createTheme } from '../../bases/city-details/street-props/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { CART, cartGeometry, heapsGeometry, wheelGeometry } from './goods.ts'
import { CourtyardLife, LIFE, reserve } from './life.ts'
import { LOOKS, lookPose, sparPose } from './poses.ts'
import { along, arrange, CAST, free, reserved, roundOf, towerOf, YARD, type Quality } from './rules.ts'
import { BEATS, S, SHAPE_SIZE, SPAR, SPAR_ROUND, sparAt, type Moment } from './spar.ts'

const box = (x: number, z: number, w: number, d: number, height = 2): BaseCollider =>
  ({ kind: 'box', minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, height })
const QUALITIES: readonly Quality[] = ['low', 'medium', 'high']
const plans = Object.fromEntries(FACTION_IDS.map((f) => [f, planCityDetails(f)])) as Record<string, ReturnType<typeof planCityDetails>>
/** the watchtower as `open-starter-courtyard` puts it up, and something as tall that is none */
const yard = (): BaseCollider[] => [box(-34.6, -29, 3.72, 3.72, 5.4), box(-30, -36.6, 6.92, 4.32, 3.1), box(0, -33, 14, 8, 9)]

// ---- places
for (const f of FACTION_IDS) for (const quality of QUALITIES) {
  const { layout } = plans[f]
  const shapes = buildShapes(yard())
  const p = arrange(layout, shapes, quality)
  const n = CAST[quality]
  assert.equal(p.pairs.length, n.pairs)
  assert.ok(p.round && p.tower && p.heaps.market && p.heaps.store && p.heaps.forge)
  assert.equal(p.tender.length, n.tender * 2)
  assert.equal(p.scout.length, n.scout * 2)
  assert.equal(p.supplier.length, 2)
  assert.ok(Math.abs(p.tower!.deck - 5.56) < 1e-9)
  for (const s of reserved(p)) {
    assert.ok(Math.abs(s.x) > YARD.open, `${f}: the middle stays open (${s.x}, ${s.z})`)
    assert.ok(Math.abs(s.x) < 37 && Math.abs(s.z) < 38, 'inside the walls')
    assert.ok(plots.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 4.2), 'off the building plots')
    assert.ok(plans[f].points.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 2), 'nobody before a door')
  }
  // each corner has somebody
  const corner = (x: number, z: number): string => `${Math.sign(x)}${Math.sign(z)}`
  const at = new Set([...p.pairs, p.tower!, ...p.supplier].map((s) => corner(s.x, s.z)))
  at.add(corner(p.round!.line[0], p.round!.line[1]))
  assert.equal(at.size, 4, `${f} ${quality}: all four corners`)
}
{
  const { layout } = plans.stone
  // what is in the way is gone round, or left out
  const first = arrange(layout, [], 'medium').pairs[0]
  const built = buildShapes([box(first.x, first.z, 1, 1)])
  const moved = arrange(layout, built, 'medium').pairs[0]
  assert.ok(Math.hypot(moved.x - first.x, moved.z - first.z) > 3 && free(built, moved.x, moved.z, YARD.ring))
  const full = arrange(layout, buildShapes([box(0, 0, 90, 90)]), 'high')
  assert.ok(!full.pairs.length && !full.round && !full.tender.length && !full.scout.length && !full.tower && !full.heaps.store)
  assert.equal(reserved(full).length, 0)
  const small = arrange(layout, buildShapes([box(15.8, 21.8, 0.4, 0.4)]), 'low').round
  assert.ok(small && small.length < arrange(layout, [], 'low').round!.length, 'a smaller round where there is less room')
  assert.equal(towerOf(buildShapes([box(-34.6, -29, 3.72, 3.72, 1)]), 1), null, 'no tower, no lookout')
}
{
  const r = roundOf(1)
  const a = { x: 0, z: 0 }
  const b = { x: 0, z: 0 }
  for (let s = 0; s < r.length * 2; s += 0.25) {
    along(r, s, a)
    along(r, s + 0.25, b)
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 0.25) < 0.01, 'evenly along the round, and over its seam')
  }
}

// ---- the sparring
{
  const m: Moment = { phase: 0, radius: 0, turn: 0 }
  const now = new Float64Array(SHAPE_SIZE)
  const was = new Float64Array(SHAPE_SIZE)
  const dt = 1 / 60
  for (const who of [0, 1] as const) {
    sparAt(0, who, was, m)
    let most = 0
    for (let t = dt; t < SPAR_ROUND * 2; t += dt) {
      sparAt(t, who, now, m)
      for (let i = 0; i < SHAPE_SIZE; i++) {
        assert.ok(Number.isFinite(now[i]))
        if (i !== S.kick) most = Math.max(most, Math.abs(now[i] - was[i]))
      }
      was.set(now)
    }
    assert.ok(most < 0.15, `nothing jumps: ${most.toFixed(3)} a frame`)
  }
  // while one strikes, the other answers, and the second bout is the other way about
  const lead = SPAR.bow + SPAR.circle + 0.45 * SPAR.beat
  const later = lead + SPAR.beat * SPAR.beats + SPAR.ready + SPAR.circle
  const other = new Float64Array(SHAPE_SIZE)
  sparAt(lead, 0, now, m)
  sparAt(lead, 1, other, m)
  assert.equal(m.radius, SPAR.near)
  assert.ok(now[S.fl + 2] > 0.5 && other[S.fl + 2] < 0.45)
  sparAt(later, 1, was, m)
  assert.ok(Math.abs(was[S.fl + 2] - now[S.fl + 2]) < 1e-9)
  // no blow reaches a head or a body: it stops at the guard
  for (const [name, does, answers] of BEATS) {
    const reach = Math.max(does[S.fl + 2], does[S.fr + 2]) + does[S.pz] + 0.1
    assert.ok(reach < SPAR.near * 2 - 0.13 - Math.max(0, answers[S.pz]), `${name} stops short: ${reach.toFixed(2)}`)
    if (does[S.kick]) assert.ok(does[S.r + 1] + 0.2 < SPAR.near * 2 - 0.13 - answers[S.pz], `${name} too`)
  }
}

// ---- the bodies
{
  const p = newPose()
  const solver = new RigSolver()
  const cloth = newCloth()
  const s = new Float64Array(SHAPE_SIZE)
  const m: Moment = { phase: 0, radius: 0, turn: 0 }
  const sound = (what: string): void => {
    solver.solve(p, cloth, 0, 1 / 30)
    assert.ok(solver.pos.every((v) => v.every(Number.isFinite)), what)
    for (const b of ['footL', 'footR'] as const) assert.ok(solver.pos[BONE[b]][1] > 0.05, `${what}: feet on the ground`)
    assert.ok(solver.pos[BONE.head][1] > 1, what)
  }
  for (let t = 0; t < SPAR_ROUND; t += 0.05) for (const who of [0, 1] as const) {
    sparAt(t, who, s, m)
    sparPose(p, s, { walked: t, speed: m.turn ? 0.4 : 0, along: 0, across: 1 }, t)
    sound(`spar ${t.toFixed(2)}`)
    // a fist gets to where it is meant to be
    for (const [hand, o] of [['handL', P.aL], ['handR', P.aR]] as const) {
      const at = solver.pos[BONE[hand]]
      if (p[o + 3] > 0) continue
      const off = Math.hypot(at[0] - p[o], at[1] - p[o + 1], at[2] - p[o + 2])
      assert.ok(off < 0.13, `${hand} at ${t.toFixed(2)}: ${off.toFixed(3)} short`)
    }
  }
  const doing = { role: 'recruit', t: 0, clock: 0, manner: 0.3, speaking: false, basket: false } as const
  const going = { state: 'idle', attending: false, speed: 0, walked: 0, along: 1, across: 0 } as const
  for (const look of LOOKS) for (let t = 0; t < 12; t += 0.1) {
    lookPose(p, look, { ...doing, t, clock: t + 3 }, going)
    sound(look)
  }
}

// ---- the cart
{
  const box = new THREE.Box3()
  for (const f of FACTION_IDS) {
    const t = createTheme(f, 4)
    const cart = cartGeometry(t)
    box.copy(cart.boundingBox!)
    assert.ok(box.min.y > -0.02 && box.min.y < 0.05 && box.max.y < 1.5, 'stands on its legs')
    assert.ok(box.max.z > CART.shaft && box.max.z < CART.shaft + 0.25 && box.max.x < 0.6)
    const wheel = wheelGeometry(t)
    assert.ok(Math.abs(wheel.boundingBox!.max.y - CART.wheel) < 0.02 && wheel.boundingBox!.max.x < 0.12, 'a wheel stands upright')
    const heaps = heapsGeometry(t, arrange(plans[f].layout, [], 'low').heaps)!
    const count = (g: THREE.BufferGeometry): number => g.index!.count / 3
    assert.ok(count(cart) + count(wheel) * 2 + count(heaps) < 16000, `${count(cart)} + ${count(wheel)} x 2 + ${count(heaps)}`)
  }
  assert.equal(heapsGeometry(createTheme('stone', 1), { market: null, store: null, forge: null }), null)
}

// ---- a whole yard, without a picture
for (const f of FACTION_IDS) {
  const quality: Quality = f === 'tide' ? 'low' : 'high'
  const plan = planCityDetails(f)
  const theme = createTheme(f, 4)
  const material = new THREE.MeshStandardMaterial()
  const depthMaterial = new THREE.MeshDepthMaterial()
  const scene = new THREE.Scene()
  const guard = { kind: 'citizen' as const, x: 0, z: 0, radius: 0.32 }
  const colliders = yard()
  let rimmed = 0
  const fake = {
    plan, quality, view: 'outpost', scene, library: { theme, material, depthMaterial }, colliders: () => colliders,
    people: () => [guard], rim: () => { rimmed++ },
  }
  const world = fake as unknown as ConstructorParameters<typeof CourtyardLife>[0]
  const before = plan.waypoints.length
  const spoken = reserve(world)
  assert.equal(plan.waypoints.length, before + reserved(spoken).length, 'our places are spoken for')
  let shapes = buildShapes(colliders)
  const life = new CourtyardLife(world, quality, shapes)
  assert.equal(plan.waypoints.length, before + reserved(spoken).length, 'and only once')
  assert.equal(rimmed, 1)
  const n = CAST[quality]
  const all = n.pairs * 2 + n.tower + n.scout + n.carter + n.tender + n.supplier
  assert.equal(life.info().people, all)
  assert.ok(life.info().draws <= 7, `${life.info().draws} draw calls`)
  // everybody on the ground, the cart twice, the heaps, and the city's own
  assert.equal(world.people().length, 1 + all - 1 + 2 + 3)
  const player = { x: 0, z: 20 }
  const dt = 1 / 30
  const seen = { stops: 0, sparred: 0, grips: 0, waved: 0, up: 0, moved: 0 }
  const was = life.cast.people.map((p) => ({ x: p.mind.x, z: p.mind.z }))
  let stood = true
  for (let t = 0; t < 150; t += dt) {
    life.update(dt, player, shapes)
    const i = life.info()
    if (i.cart.left > 0 && stood) seen.stops++
    stood = i.cart.left <= 0
    seen.sparred = Math.max(seen.sparred, i.sparring)
    for (const [k, p] of life.cast.people.entries()) {
      const { mind } = p
      const d = Math.hypot(mind.x - was[k].x, mind.z - was[k].z)
      assert.ok(d < 1.3 * dt, `${f}: ${p.look ?? mind.state} goes at ${(d / dt).toFixed(2)} m/s`)
      seen.moved += d
      was[k] = { x: mind.x, z: mind.z }
      assert.ok(Math.abs(mind.x) > YARD.open - 1, 'keeps to the corner')
      if (p.look === 'wave') seen.waved++
      if (p.look === 'up') seen.up++
      if (p.grip === 1) seen.grips++
      // hands stay within an arm's reach of the shafts
      if (p.grip > 0.5) for (const o of [0, 3]) assert.ok(Math.hypot(p.grips[o] - (o ? -0.188 : 0.188), p.grips[o + 1] - 1.42, p.grips[o + 2]) < 0.63)
    }
  }
  assert.ok(seen.stops >= 2, `the cart is unloaded and loaded: ${seen.stops} stops`)
  assert.equal(seen.sparred, n.pairs)
  assert.ok(seen.grips > 500 && seen.waved > 20 && seen.moved > 60, JSON.stringify(seen))
  if (n.scout) assert.ok(seen.up > 20)

  // whoever comes near is greeted, for a while, and they go on
  const [a, b] = life.cast.people.filter((p) => p.look === 'spar')
  player.x = a.mind.x + 1.4
  player.z = a.mind.z
  life.update(dt, player, shapes)
  assert.ok(a.mind.attending && b.mind.attending, 'the pair greets the player')
  for (let t = 0; t < LIFE.patience + 1; t += dt) life.update(dt, player, shapes)
  assert.ok(!a.mind.attending && a.look === 'spar', 'and goes on, with the player looking on')
  // the cart waits for who stands in its way
  player.x = 0
  player.z = 20
  while (!(life.info().cart.v > 0.75)) life.update(dt, player, shapes)
  const carter = life.cast.people.find((p) => p.grip > 0)!.mind
  Object.assign(player, { x: carter.x + Math.sin(carter.yaw) * 1.8, z: carter.z + Math.cos(carter.yaw) * 1.8 })
  for (let t = 0; t < 3; t += dt) life.update(dt, player, shapes)
  assert.equal(life.info().cart.v, 0, 'the cart waits')
  assert.ok(Math.hypot(player.x - carter.x, player.z - carter.z) > 0.7, 'and touches nobody')
  Object.assign(player, { x: 0, z: 20 })
  for (let t = 0; t < 3; t += dt) life.update(dt, player, shapes)
  assert.ok(life.info().cart.v > 0.3 || life.info().cart.left > 0, 'and goes on')

  // something is built where they spar: they go elsewhere
  const spot = { ...life.plan.pairs[0] }
  colliders.push(box(spot.x, spot.z, 2, 2))
  shapes = buildShapes(colliders)
  for (let i = 0; i < 20; i++) life.update(dt, player, shapes)
  assert.ok(Math.hypot(life.plan.pairs[0].x - spot.x, life.plan.pairs[0].z - spot.z) > 2)
  // and with no room at all nobody is left standing in a wall
  shapes = buildShapes([box(0, 0, 90, 90)])
  for (let i = 0; i < 20; i++) life.update(dt, player, shapes)
  assert.equal(life.info().people, 0)
  assert.equal(world.people().length, 1)
  assert.equal(plan.waypoints.length, before)

  // only in the starter base's own yard
  fake.view = 'city'
  life.update(dt, player, shapes)
  assert.ok(!life.info().visible && world.people().length === 1)
  fake.view = 'outpost'
  life.dispose()
  life.dispose()
  assert.ok(!life.inScene && !scene.children.length)
  assert.deepEqual(world.people(), [guard], 'the city has its own people again')
}
console.log('base-courtyard-life ok')
