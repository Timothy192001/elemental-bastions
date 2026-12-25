// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/wall-defense/wall-defense.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { type RampartInput, RampartWalker } from './rampartWalker.ts'
import { RAMPART, RampartSpace, planRamparts } from './rampartWalkway.ts'
import { flightAt, flightClear, landing } from './ballistics.ts'
import { FULL_CHARGE } from '../../../game/hold-charge.ts'
import { AIMING, WALL_ABILITIES, WallCaster, aimFrom, chargedThrow, elevationBonus } from './elevatedAiming.ts'
import { SiegeShots, type WallBlow, type WallFoe } from './siegeShots.ts'
import { CANNON, CANNON_SHELLS, WallCannons, gunnerSpot, layOn, muzzleOf, recoilOf } from './wallCannons.ts'
import { ORDER_INFO, SOLDIER_ORDERS, orderCall, planOrder } from './soldierOrders.ts'
import { Garrison } from './garrison.ts'
import { inGateSweep, layoutColliders } from './wallDefenseRules.ts'

const DT = 1 / 60
const layout = starterBaseLayout('stone', 1)
const plan = planRamparts(layout)
const H = plan.height
const makeSpace = (): RampartSpace => new RampartSpace(plan, { colliders: layoutColliders(layout) })
const still: RampartInput = { moveX: 0, moveY: 0, sprint: false, lookX: 0, lookY: 0, wheel: 0, interact: false }

/** Walks to points in turn with the stick, as a player would, and watches that nothing jumps or goes into a wall. */
function go(w: RampartWalker, points: readonly { x: number; z: number }[], sprint = true, watch?: () => void): void {
  const s = w.state
  for (const p of points) {
    let t = 0
    while (Math.hypot(p.x - s.x, p.z - s.z) > 0.35) {
      const { x, y, z } = s
      w.orbit.yaw = Math.atan2(p.x - x, p.z - z)
      w.update(DT, { ...still, moveY: 1, sprint })
      assert.ok(Math.hypot(s.x - x, s.z - z) < 0.2, `a jump of ${Math.hypot(s.x - x, s.z - z)} at ${x}, ${z}`)
      assert.ok(Math.abs(s.y - y) < 0.12, `a step of ${s.y - y} up at ${x}, ${y}, ${z}`)
      assert.ok(!w.space.solidAt(s.x, s.y + 1, s.z), `inside a wall at ${s.x}, ${s.y}, ${s.z}`)
      watch?.()
      assert.ok((t += DT) < 40, `stuck at ${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)} on the way to ${p.x}, ${p.z}`)
    }
  }
}

// ---- the walk ----
{
  assert.equal(plan.stairs.length, 4)
  assert.equal(plan.bastions.length, 8)
  const space = makeSpace()
  // up every stair and down again, at a run, feet on the ground all the way
  for (const st of plan.stairs) {
    const w = new RampartWalker(space, st.foot)
    assert.equal(w.state.y, 0)
    const ground = (): void => assert.ok(w.state.mv.grounded, 'left the ground on a stair')
    go(w, [st.top, st.join], true, ground)
    assert.equal(w.state.y, H)
    go(w, [st.top, st.foot], true, ground)
    assert.ok(w.state.y < 0.05)
  }
  // all the way round the wall, over the gate
  const { x, z } = plan.ring
  const w = new RampartWalker(space, { x: 0, z, y: H })
  assert.equal(w.state.y, H)
  go(w, [{ x, z }, { x, z: -z }, { x: -x, z: -z }, { x: -x, z }, { x: 0, z }], true, () => assert.equal(w.state.y, H))
  // and out on to every bastion, beside its cannon
  for (const b of plan.bastions) {
    const spot = { x: b.mount.x - Math.sin(b.mount.yaw) * CANNON.stand, z: b.mount.z - Math.cos(b.mount.yaw) * CANNON.stand }
    go(new RampartWalker(space, { x: spot.x - Math.sin(b.mount.yaw), z: spot.z - Math.cos(b.mount.yaw), y: H }), [spot])
  }
}

// Under the gate deck is another floor.
{
  const space = makeSpace()
  assert.equal(space.floorAt(0, 41, 0), 0)
  assert.equal(space.floorAt(0, 41, H), H)
  const out = new RampartWalker(space, { x: 0, z: 34 })
  for (let i = 0; i < 300; i++) out.update(DT, { ...still, moveY: 1 })
  assert.ok(out.state.z < 41.5, 'a shut gate holds')
  space.gateOpen = 1
  go(out, [{ x: 0, z: 50 }, { x: 0, z: 34 }])
}

// Pushing against the walls in every direction, from many places: nobody gets out, in or stuck in stone.
{
  const space = makeSpace()
  for (let i = 0; i < 160; i++) {
    const e = plan.embrasures[(i * 7) % plan.embrasures.length]
    const w = new RampartWalker(space, e)
    w.orbit.yaw = (i * 2.399) % (Math.PI * 2)
    for (let k = 0; k < 150; k++) {
      const { x, z } = w.state
      w.update(DT, { ...still, moveY: 1, sprint: true, jump: k % 25 === 5 })
      const s = w.state
      assert.ok(Math.hypot(s.x - x, s.z - z) < 0.35, `snapped ${Math.hypot(s.x - x, s.z - z)}`)
      const o = layout.walls.outer
      const out = Math.max(o.minX - s.x, s.x - o.maxX, o.minZ - s.z, s.z - o.maxZ)
      assert.ok(out < RAMPART.bastion.depth, 'over the outer parapet')
      assert.ok(s.y >= 0 && s.y >= space.floorAt(s.x, s.z, s.y) - 1e-6)
    }
  }
  // over the rail into the yard: a fall, not a teleport
  const w = new RampartWalker(space, { x: 0, z: plan.ring.z, y: H })
  w.orbit.yaw = Math.PI
  let falls = 0
  for (let k = 0; k < 150; k++) {
    const y = w.state.y
    w.update(DT, { ...still, moveY: 1, sprint: true, jump: k === 8 })
    assert.ok(y - w.state.y < 0.45)
    if (!w.state.mv.grounded) falls++
  }
  assert.ok(w.state.y === 0 && w.state.mv.grounded && falls > 20, 'down in the yard')
}

// ---- aiming ----
{
  const space = makeSpace()
  assert.equal(elevationBonus(0), 1)
  assert.ok(elevationBonus(H) > 1.3 && elevationBonus(100) === 1 + AIMING.bonusMost)
  for (const f of FACTION_IDS)
    for (const ability of WALL_ABILITIES[f])
      for (const e of plan.embrasures.filter((_, i) => i % 9 === 0)) {
        for (const d of [4.5, 9, 15, 24, 60]) {
          const at = { x: e.x + Math.sin(e.yaw) * d, z: e.z + Math.cos(e.yaw) * d }
          const eye = { x: e.x - Math.sin(e.yaw) * 5, y: e.y + 4, z: e.z - Math.cos(e.yaw) * 5 }
          const aim = aimFrom(space, ability, e, { from: eye, dir: { x: at.x - eye.x, y: -eye.y, z: at.z - eye.z } })
          assert.ok(aim.clear, `${ability.id} at ${d} m clears the battlements`)
          assert.equal(aim.far, d > aim.range)
          if (!aim.far) assert.ok(Math.hypot(aim.point.x - at.x, aim.point.z - at.z) < 1.2, `${ability.id}: the reticle lies where the look goes`)
          assert.ok(Math.hypot(aim.point.x - e.x, aim.point.z - e.z) <= aim.range + 1)
          const end = flightAt(aim.from, aim.v, ability.gravity, aim.time)
          assert.ok(Math.hypot(end.x - aim.point.x, end.y - aim.point.y, end.z - aim.point.z) < 1e-6)
        }
      }
  // the shot flies the preview: it lands in the reticle and hurts who stands there
  for (const f of FACTION_IDS)
    for (const ability of WALL_ABILITIES[f]) {
      const foes: WallFoe[] = [{ id: 1, x: 0.5, z: 60 }, { id: 2, x: 25, z: 60 }]
      const hits: WallBlow[] = []
      const shots = new SiegeShots({ foes: () => foes, hit: (b) => hits.push(b) }, space.ground, (x, y, z) => space.solidAt(x, y, z))
      const aim = aimFrom(space, ability, { x: 0, y: H, z: 41.8 }, { from: { x: 0, y: 11, z: 36 }, dir: { x: 0, y: -11, z: 24 } }, foes)
      assert.equal(aim.foe, 1)
      shots.fire({ ...ability, source: 'player', look: 'ember', size: 0.3 }, aim.from, aim.v)
      let landed = false
      for (let i = 0; i < 400; i++) {
        shots.step(DT)
        for (const im of shots.impacts) landed ||= Math.hypot(im.x - aim.point.x, im.z - aim.point.z) < 1.6
      }
      assert.ok(landed, `${ability.id} lands in its reticle`)
      assert.ok(hits.some((h) => h.foe === 1 && h.damage > 0) && !hits.some((h) => h.foe === 2))
    }
  const caster = new WallCaster('flame')
  assert.ok(caster.start(1) && !caster.start(0))
  let n = 0
  for (let i = 0; i < 200; i++) n += caster.step(DT)?.throws ?? 0
  assert.equal(n, WALL_ABILITIES.flame[1].count)
  assert.ok(!caster.start(1) && caster.start(0))

  // held and charged: wider and harder by the element's own share, the reach and the cool-down as they were
  for (const faction of FACTION_IDS)
    for (const a of WALL_ABILITIES[faction]) {
      assert.equal(chargedThrow(a, 0), a, 'a tap is the throw as it is')
      const half = chargedThrow(a, 0.5)
      const full = chargedThrow(a, 1)
      const { size, damage } = FULL_CHARGE[faction]
      assert.ok(Math.abs(full.radius - a.radius * size) < 1e-9 && Math.abs(full.damage - a.damage * damage) < 1e-9 && full.big === size)
      assert.ok(half.damage > a.damage && half.damage < full.damage && half.radius > a.radius && half.radius < full.radius)
      assert.ok(full.range === a.range && full.cooldown === a.cooldown && full.id === a.id)
      const c = new WallCaster(faction)
      const slot = WALL_ABILITIES[faction][0] === a ? 0 : 1
      c.start(slot, 1)
      assert.equal(c.slot, slot)
      let out = null
      for (let i = 0; i < 60 && !out; i++) out = c.step(DT)
      assert.ok(out && Math.abs(out.ability.damage - full.damage) < 1e-9, 'what leaves the hands is the charged one')
    }
}

// ---- cannons ----
for (const faction of FACTION_IDS) {
  const space = makeSpace()
  const foes: WallFoe[] = [{ id: 1, x: 6, z: 82, vx: 0, vz: -1.4 }, { id: 2, x: -10, z: 90, vz: -1.4, breacher: true }]
  const hits: WallBlow[] = []
  const shots = new SiegeShots({ foes: () => foes, hit: (b) => hits.push(b) }, space.ground, (x, y, z) => space.solidAt(x, y, z))
  const cannons = new WallCannons(faction, plan.bastions, shots, space.ground)
  const c = cannons.list[1]
  const stand = gunnerSpot(c)
  assert.equal(cannons.near(stand.x, stand.y, stand.z), c)
  assert.equal(cannons.near(stand.x, 0, stand.z), null, 'not from the yard below')
  cannons.take(c, 'player')
  cannons.swing(c, -1e5, 1e5)
  assert.ok(c.yaw === CANNON.yaw && c.pitch === CANNON.down)
  // lowered all the way and swung to a side, the shell still clears its own bastion
  for (const yaw of [-CANNON.yaw, 0, CANNON.yaw]) {
    c.yaw = yaw
    const m = muzzleOf(c)
    assert.ok(!space.solidAt(m.from.x, m.from.y, m.from.z) && flightClear(space, m.from, m.v, CANNON.gravity, 0.6))
  }
  c.yaw = 0.2
  c.pitch = 0.1
  const mark = cannons.mark(c)
  assert.ok(cannons.fire(c) && !cannons.fire(c), 'one shell, then it loads')
  let struck = false
  for (let i = 0; i < 60 * 5; i++) {
    cannons.step(DT, foes)
    shots.step(DT)
    for (const im of shots.impacts) if (im.spec === CANNON_SHELLS[faction]) struck ||= Math.hypot(im.x - mark.x, im.z - mark.z) < 0.6
  }
  assert.ok(struck, `${faction}: the shell falls where the preview said`)
  assert.equal(c.load, 0)
  assert.ok(recoilOf({ ...c, since: 0.07 }) > 0.5 && recoilOf({ ...c, since: 2 }) === 0)
  cannons.leave('player')
  assert.equal(cannons.mine, null)
  // a soldier's hands: they hit what walks
  hits.length = 0
  cannons.breachersFirst = true
  cannons.take(c, 7)
  for (let i = 0; i < 60 * 12; i++) {
    for (const f of foes) f.z += (f.vz ?? 0) * DT
    cannons.step(DT, foes)
    shots.step(DT)
  }
  assert.ok(hits.some((h) => h.foe === 2 && h.source === 'cannon'), `${faction}: the crew hits the ram`)
  const far = landing(muzzleOf(c).from, muzzleOf(c).v, CANNON.gravity, space.ground)
  assert.ok(Number.isFinite(far.x))
  assert.equal(layOn(c, c.x, 0, c.z - 30), null, 'not into the yard')
}

// ---- orders ----
{
  const space = makeSpace()
  space.gateWay = true
  const shots = new SiegeShots({ foes: () => [], hit: () => {} }, space.ground)
  const cannons = new WallCannons('gale', plan.bastions, shots, space.ground)
  const army = new Garrison({ faction: 'gale', space, shots, cannons, hit: () => {}, count: 20 })
  for (const side of ['defend', 'attack'] as const)
    for (const order of SOLDIER_ORDERS) {
      const p = planOrder(order, army.soldiers, plan, cannons.list, [], side)
      assert.equal(p.posts.length, 20, `${side} ${order}: a post for everybody`)
      assert.equal(new Set(p.posts.map((q) => q.soldier)).size, 20)
      for (const a of p.posts) for (const b of p.posts) if (a !== b && a.up === b.up) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.7, `${side} ${order}: two on one spot`)
      for (const q of p.posts) {
        const free = space.move(q.x, q.z, q.up ? H : 0, 0, 0, 0.3)
        assert.ok(Math.hypot(free.x - q.x, free.z - q.z) < 0.05, `${side} ${order}: a post inside a wall at ${q.x}, ${q.z}`)
        if (q.up) assert.equal(space.floorAt(q.x, q.z, H), H)
        else if (side === 'defend' && p.gate === 'shut') assert.ok(!inGateSweep(plan.gate, q), `${order}: the gate could not shut`)
      }
      assert.ok(ORDER_INFO[side][order].name && orderCall('tide', order, side).text)
    }
  // each order in turn, from wherever the last one left them: everybody walks there, none through a wall or the air
  for (const order of ['hold-ramparts', 'forward-sally', 'man-cannons', 'lockdown-gate', 'focus-breachers', 'hold-ramparts'] as const) {
    space.gateOpen = 1
    army.carryOut(planOrder(order, army.soldiers, plan, cannons.list))
    for (let i = 0; i < 60 * 60 && !army.soldiers.every((s) => s.arrived); i++) {
      const was = army.soldiers.map((s) => ({ x: s.x, y: s.y, z: s.z }))
      army.step(DT, [])
      army.soldiers.forEach((s, k) => {
        assert.ok(Math.abs(s.y - was[k].y) < 0.12, `${order}: ${s.y - was[k].y} m up in a step`)
        assert.ok(Math.hypot(s.x - was[k].x, s.z - was[k].z) < 0.3)
      })
    }
    const late = army.soldiers.filter((s) => !s.arrived)
    assert.equal(late.length, 0, `${order}: ${late.map((s) => `${s.id} at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}, ${s.z.toFixed(1)}`).join('; ')} not there`)
    if (order === 'man-cannons') assert.equal(cannons.list.filter((c) => typeof c.gunner === 'number').length, 8)
    else assert.equal(cannons.list.filter((c) => c.gunner !== null).length, 0)
  }
}
console.log('wall defense: ok')
