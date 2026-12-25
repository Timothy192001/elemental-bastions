// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/charged-techniques/charged-techniques.test.ts
// The techniques on the game's own move field, the plugin wired to the runner, the wall's throws, the tone, and memory.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { SiegeShots, WallDefense, type WallBlow } from '../../bases/city-expansion/wall-defense/index.ts'
import { CHARGE_ELEMENTS, HOLD, chargeNow, showCharge, tellThrown, type ChargeElement } from '../../game/hold-charge.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { createChargedTechniques, wallShot } from './register.ts'
import { Release } from './release.ts'
import { FROM, STEPS, TECHNIQUES, rateOf, stepsAt, strength } from './rules.ts'
import { FieldWays, MoveRunner, makeField, type Body } from './seam.ts'
import { RisingTone, bakeTone } from './sound.ts'

const node = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 60

// ---- numbers ---------------------------------------------------------------------------------------------------------
assert.equal(strength(FROM - 0.01), 0)
assert.equal(strength(1), 1)
assert.ok(strength(0.5) > strength(FROM) && strength(0.5) < 1)
assert.equal(FROM, HOLD.shock, 'it goes off with the game\'s own shock')

// ---- on the field ------------------------------------------------------------------------------------------------------
const body = (id: number, side: number, x: number, z: number, y = 0): Body => ({ id, side, x, z, y, r: 0.5, tall: 1.8, yaw: 0, alive: true, immune: false, frozen: false })
function field(foes: Body[], solid: (x: number, z: number) => boolean = () => false): FieldWays {
  const ways = new FieldWays()
  ways.me = body(1, 0, 0, 0)
  ways.bodies = [ways.me, ...foes]
  ways.world = makeField()
  ways.world.open = { mark: foes[0]?.id ?? -1, solid: (_k, _h, x, z) => solid(x, z) }
  return ways
}
function play(ways: FieldWays, el: ChargeElement, level = 1, dt = DT): Release {
  const r = new Release()
  const aim = { yaw: 0, far: -1 }
  ways.aim(aim)
  if (!r.begin(ways, el, level, aim.yaw, aim.far)) return r
  for (let t = 0; r.on && t < 3; t += dt) r.step(dt, ways)
  assert.equal(r.on, false, `${el} comes to an end`)
  return r
}
const hits = (w: FieldWays) => w.world!.hits

for (const el of CHARGE_ELEMENTS) {
  const o = TECHNIQUES[el]
  // the foe is struck once and away from the hero, near and far, whatever the frame rate
  for (const dt of [1 / 144, 1 / 60, 1 / 30, 1 / 10]) for (const far of [1, 3, 6]) {
    const w = field([body(2, 1, 0, far)])
    play(w, el, 1, dt)
    assert.equal(hits(w).length, 1, `${el} at ${far} m, ${Math.round(1 / dt)} fps`)
    const h = hits(w)[0]
    assert.ok(Math.abs(h.damage - o.damage) < 1e-9 && Math.abs(h.knock - o.knock) < 1e-9 && h.dirZ > 0.99, el)
    assert.equal(h.soak, el === 'tide')
  }
  // friends, the untouchable and the dead are left alone; a small charge lets nothing go
  const w = field([{ ...body(2, 1, 0, 3), immune: true }, body(3, 0, 0, 3), { ...body(4, 1, 0, 3), alive: false }])
  play(w, el)
  assert.equal(hits(w).length, 0)
  assert.equal(new Release().begin(field([]), el, FROM - 0.05, 0, -1), false)
  // a fuller charge hits harder
  const small = field([body(2, 1, 0, 3)])
  play(small, el, 0.4)
  assert.ok(hits(small)[0].damage < o.damage * 0.7)
  // it goes through a crowd in a siege (the boulder: whoever stands round the spot)
  const crowd = field([3, 4, 5].map((z, i) => body(2 + i, 1, 0, z)))
  play(crowd, el)
  assert.equal(hits(crowd).length, 3, `${el} takes the row`)
}
// what runs stops at a house; the boulder comes down over one
for (const el of ['tide', 'flame', 'gale'] as const) {
  const w = field([body(2, 1, 0, 9)], (_x, z) => z > 5)
  play(w, el)
  assert.equal(hits(w).length, 0, `${el} is stopped`)
}
{
  const w = field([body(2, 1, 0, 6)], (_x, z) => z > 5)
  const r = play(w, 'stone')
  assert.ok(hits(w).length === 1 && Math.abs(r.z - 6) < 0.01)
}
// Gale is to be relied on: a step aside, a jump or a foe on the move does not get out of it, where the narrow ones miss
{
  const lands = (el: ChargeElement, foe: Body, vx = 0): boolean => {
    const w = field([foe])
    const r = new Release()
    r.begin(w, el, 1, 0, Math.hypot(foe.x, foe.z))
    for (let t = 0; r.on && t < 3; t += DT) {
      foe.x += vx * DT
      r.step(DT, w)
    }
    return hits(w).length === 1
  }
  assert.ok(lands('gale', body(2, 1, 1.9, 5)) && !lands('flame', body(2, 1, 1.9, 5)))
  assert.ok(lands('gale', body(2, 1, 0, 5, 2.8)) && !lands('tide', body(2, 1, 0, 5, 2.8)))
  assert.ok(lands('gale', body(2, 1, 0, 9), 7), 'running across at 7 m/s')
  const g = TECHNIQUES.gale
  assert.ok(g.damage >= 12 && g.knock === Math.max(...CHARGE_ELEMENTS.map((e) => TECHNIQUES[e].knock)))
}

// ---- the city's wall: it flies with the throw and strikes where that lands ----------------------------------------------
for (const f of FACTION_IDS) {
  assert.equal(wallShot(f, 0.1, 10), null)
  const spec = wallShot(f, 1, 16)!
  const blows: WallBlow[] = []
  const shots = new SiegeShots({ foes: () => [{ id: 1, x: 0, z: 12 }], hit: (b) => void blows.push(b) }, () => 0)
  shots.fire(spec, { x: 0, y: 6, z: 0 }, { x: 0, y: 2, z: 11.7 })
  for (let i = 0; i < 180; i++) shots.step(DT)
  assert.ok(blows.length && blows[0].damage > 6 && blows[0].source === 'player', f)
  if (f === 'gale') assert.ok(blows[0].knock! > 5 && blows[0].damage > 14)
}

// ---- the tone ------------------------------------------------------------------------------------------------------------
{
  const tone = new RisingTone(null)
  const heard: number[] = []
  for (let l = 0; l <= 1.2; l += 0.01) {
    const was = tone.steps
    tone.update(true, 'gale', Math.min(1, l))
    if (tone.steps > was) heard.push(tone.rate)
  }
  assert.deepEqual(heard, STEPS.map((s) => rateOf(s.semi)))
  assert.ok(heard.every((r, i) => !i || r > heard[i - 1]), 'each is higher than the last')
  tone.update(false, 'gale', 0)
  assert.equal(tone.steps, 0)
  assert.equal(stepsAt(true, 1), STEPS.length)
  for (const el of CHARGE_ELEMENTS) {
    const d = bakeTone(el)
    assert.ok(d.every(Number.isFinite) && d.some((v) => Math.abs(v) > 0.2) && d.every((v) => Math.abs(v) <= 1), el)
  }
}

// ---- the plugin in the runner's hands --------------------------------------------------------------------------------------
{
  const moves = MoveRunner.prototype
  const { drive: ownDrive, step: ownStep } = moves
  // (the runner itself needs a page: only what the plugin reads of it is here)
  const still = {} as ReturnType<typeof moves.drive>
  moves.drive = () => still
  moves.step = () => undefined
  const stubs = [moves.drive, moves.step, MotionDrive.prototype.update, WallDefense.prototype.update]
  const lib = fighter('air')
  const hero = new TestHero(lib, false)
  const rival = new TestHero(lib, false)
  const scene = new THREE.Scene()
  scene.add(hero.holder, rival.holder)
  rival.holder.position.set(0, 0, 5)
  scene.updateMatrixWorld(true)
  const spot = { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
  const ctx = { scene, mode: 'duel', element: 'air', paused: false, player: () => spot, hook: () => ({}) } as unknown as FeatureContext
  const plugin = createChargedTechniques()
  const undo = plugin.mount!(ctx) as () => void
  plugin.onModeChange!(ctx, 'duel')
  const { looks, release } = plugin.now
  const foe = body(2, 1, 0, 5)
  const world = makeField()
  const runner = Object.assign(Object.create(moves), { world, bodies: [body(1, 0, 0, 0), foe], sides: [{ f: { body: body(1, 0, 0, 0), state: { id: 'wind-blade' } } }] }) as MoveRunner
  const stick = {} as never
  const v = chargeNow.match
  const tick = (live = true): void => {
    plugin.update!(ctx, DT)
    runner.drive({} as never, stick, live, DT)
    runner.step(DT)
    hero.frame(0)
    rival.frame(0)
  }
  /** shown size of a body of the mesh (0 hand, 1 hand, 2 release, 3 wake) */
  const m = new THREE.Matrix4()
  const size = (i: number): number => (looks!.mesh.getMatrixAt(i, m), m.getMaxScaleOnAxis())

  tick()
  assert.equal(size(0), 0)
  let was = 0
  for (let i = 1; i <= 60; i++) {
    showCharge(v, true, 'gale', i / 60)
    tick()
    if (i % 20) continue
    assert.ok(size(0) > was, 'the aura grows with the charge')
    was = size(0)
  }
  // at the player's own fists, not the rival's
  looks!.mesh.getMatrixAt(0, m)
  assert.ok(Math.hypot(m.elements[12], m.elements[14]) < 1.2 && m.elements[13] > 0.3, 'at the hero\'s hands')
  assert.equal(world.hits.length, 0)

  // let go: once, when the blow itself goes off
  showCharge(v, false)
  tellThrown(v, 'gale', 1)
  tick()
  assert.equal(release.on, false, 'not before the blow')
  v.blows++
  tick()
  assert.ok(release.on)
  plugin.update!(ctx, DT)
  assert.ok(size(2) > 0, 'it is seen')
  v.blows++ // (a stream tells of each of its pieces)
  for (let i = 0; i < 60; i++) tick()
  assert.equal(world.hits.length, 1)
  assert.ok(size(0) === 0 && size(2) === 0)

  // the round ends while it flies: it strikes nobody
  tellThrown(v, 'gale', 1)
  v.blows++
  tick()
  tick(false)
  assert.equal(release.on, false)
  assert.equal(world.hits.length, 1)

  // ---- memory: the motion graph as motion-graph.test.ts counts it, with the plugin at work beside it all the time (a charge
  // or a release in every tick). Three.js writing the bones is no part of that budget.
  const { body: rig, place } = hero.drive
  const { state } = hero
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  const run = (): void => {
    for (let i = 0; i < 480; i++) {
      const at = i % 90
      showCharge(v, at < 60, 'gale', at / 60)
      if (at === 60) {
        tellThrown(v, 'gale', 1)
        v.blows++
      }
      plugin.update!(ctx, DT)
      runner.drive({} as never, stick, true, DT)
      runner.step(DT)
      world.hits.length = world.fx.length = 0
      state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * state.speed
      rig.graph.update(DT, input, place)
    }
  }
  for (let i = 0; i < 40; i++) run()
  const kept: number[] = []
  for (let k = 0; k < 15; k++) {
    const heap = node.process.memoryUsage().heapUsed
    run()
    kept.push((node.process.memoryUsage().heapUsed - heap) / 480)
  }
  const bytes = kept.sort((x, y) => x - y)[7]
  assert.ok(bytes < 6000, `${bytes} bytes a tick`)

  undo()
  assert.deepEqual([moves.drive, moves.step, MotionDrive.prototype.update, WallDefense.prototype.update], stubs, 'all is put back')
  assert.equal(scene.getObjectByName('charged-techniques'), undefined)
  moves.drive = ownDrive
  moves.step = ownStep
  console.log(`charged-techniques ok: motion graph with the plugin ${bytes.toFixed(0)} bytes a tick (limit 6,000)`)
}
