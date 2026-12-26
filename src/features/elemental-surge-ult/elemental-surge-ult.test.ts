// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/elemental-surge-ult/elemental-surge-ult.test.ts
// What fills the surge, the four finishers on the game's own move field, the plugin wired to the runner, and memory.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import * as kit from '../../bases/city-expansion/elemental-ultimate-surge/index.ts'
import { ComboHud } from '../../game/combo-hud.ts'
import { newCount } from '../../game/combo-count.ts'
import { GuardWalls } from '../../game/guard-wall.ts'
import { chargeNow, tellThrown } from '../../game/hold-charge.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { FieldWays, MoveRunner, makeField, type Body } from '../charged-techniques/seam.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { Finisher, type Told } from './finisher.ts'
import { GroundPatch } from './patch.ts'
import { createSurgeUlt } from './register.ts'
import { FINISHERS, MODES, SURGE, Surge } from './rules.ts'

const DT = 1 / 60
const FIGHT = 900

// ---- what fills it -----------------------------------------------------------------------------------------------------
{
  const s = new Surge()
  s.landed(1, false)
  assert.equal(s.value, 0, 'one blow is no combo')
  s.landed(2, false)
  s.landed(9, false)
  assert.equal(s.value, SURGE.link, 'a crowd struck at once is one blow')
  s.step(SURGE.gap)
  s.landed(5, true)
  s.parried()
  assert.equal(s.value, SURGE.link + SURGE.last + SURGE.parry)
  assert.equal(s.release(1), false, 'not before it is full')
  for (let i = 0; i < 20; i++) s.parried()
  assert.equal(s.share, 1)
  assert.equal(s.release(0.6), false)
  assert.ok(s.full, 'a small charge spends nothing')
  assert.ok(s.release(1) && s.value === 0)
  for (const m of ['duel', 'trial', 'siege']) assert.ok(MODES.has(m))
  assert.ok(!MODES.has('trial2'), 'that one has a gauge of its own')
}

// ---- on the field ------------------------------------------------------------------------------------------------------
const body = (id: number, side: number, x: number, z: number, y = 0): Body => ({ id, side, x, z, y, r: 0.5, tall: 1.8, yaw: 0, alive: true, immune: false, frozen: false })
function field(foes: Body[]): FieldWays {
  const ways = new FieldWays()
  ways.me = body(1, 0, 0, 0)
  ways.bodies = [ways.me, ...foes]
  ways.world = makeField()
  ways.world.open = { mark: foes[0]?.id ?? -1, solid: () => false }
  return ways
}
const calls = { burst: 0, flung: 0 }
const told: Told = { burst: () => void calls.burst++, flung: () => void calls.flung++ }
function play(ways: FieldWays, el: FactionId, far: number, dt = DT): Finisher {
  const f = new Finisher()
  f.begin(ways, el, 0, far)
  for (let t = 0; f.on && t < 4; t += dt) f.step(dt, ways, kit, told)
  assert.equal(f.on, false, `${el} comes to an end`)
  return f
}
const total = (w: FieldWays, id = 2): number => w.world!.hits.reduce((n, h) => n + (h.to === id ? h.damage : 0), 0)

for (const el of FACTION_IDS) {
  let first = 0
  for (const dt of [1 / 144, 1 / 60, 1 / 30, 1 / 10]) {
    calls.burst = calls.flung = 0
    const w = field([body(2, 1, 0, 3)])
    const f = play(w, el, 3, dt)
    first ||= total(w)
    assert.equal(f.struck, 1, `${el}: one great blow`)
    assert.ok(total(w) > 28 && total(w) < 44, `${el}: ${total(w)}`)
    assert.ok(Math.abs(total(w) - first) < 0.01, `${el} at ${Math.round(1 / dt)} a second`)
    assert.deepEqual([calls.burst, calls.flung], [1, FINISHERS[el].like === 'gale' ? 1 : 0])
    assert.ok(w.world!.hits.some((h) => h.launch > 0))
  }
  // friends, the dead and the untouchable are left alone, and so is whoever is out of reach
  const w = field([body(2, 0, 0, 3), { ...body(3, 1, 0, 3), alive: false }, { ...body(4, 1, 0, 3), immune: true }, body(5, 1, 0, 24)])
  play(w, el, 3)
  assert.equal(w.world!.hits.length, 0, el)
  // a crowd is struck all round
  const crowd = field([0, 1, 2, 3].map((i) => body(2 + i, 1, Math.sin(i * 1.57) * 2.5, (el === 'tide' ? 3 : 0) + Math.cos(i * 1.57) * 2.5)))
  assert.equal(play(crowd, el, 3).struck, 4, el)
  // the hero falls while it gathers: nothing comes
  const fell = field([body(2, 1, 0, 3)])
  const f = new Finisher()
  f.begin(fell, el, 0, 3)
  fell.me!.alive = false
  f.step(1, fell, kit, told)
  assert.ok(!f.on && !fell.world!.hits.length)
}
{
  // the Maelstrom opens under the foe, draws in, then flings out
  const w = field([body(2, 1, 0.5, 6), body(3, 1, 0, 9)])
  const f = play(w, 'tide', 6)
  assert.ok(Math.abs(f.blast.z - 6) < 1e-9)
  const far = w.world!.hits.filter((h) => h.to === 3)
  assert.ok(far[0].dirZ < 0 && far.at(-1)!.dirZ > 0 && far.at(-1)!.soak)
}

{
  // the remembered ground is the ground
  let asked = 0
  const slope = (x: number, z: number): number => (asked++, 2 + x * 0.3 - z * 0.1)
  const p = new GroundPatch(slope)
  p.about(-7.3, 50.2)
  for (let i = 0; i < 400; i++) assert.ok(Math.abs(p.at(-7 + Math.sin(i) * 9, 50 + Math.cos(i) * 9) - (2 + (-7 + Math.sin(i) * 9) * 0.3 - (50 + Math.cos(i) * 9) * 0.1)) < 1e-4)
  assert.ok(asked < 200, `${asked}`)
  assert.ok(Math.abs(p.at(300, 0) - 92) < 1e-9)
}

// ---- the plugin in the runner's hands ------------------------------------------------------------------------------------
{
  // (no page here: just enough of one for the line)
  const node = (): Record<string, unknown> => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, remove() {}, append() {}, addEventListener() {}, querySelector: () => null })
  Object.assign(globalThis, { document: { createElement: node, createElementNS: node, head: node(), querySelector: () => null } })
  const moves = MoveRunner.prototype
  const own = { drive: moves.drive, step: moves.step, begin: moves.beginOpen, draw: ComboHud.prototype.draw, struck: GuardWalls.prototype.struck }
  moves.drive = () => ({}) as never
  moves.step = moves.beginOpen = () => undefined
  ComboHud.prototype.draw = GuardWalls.prototype.struck = () => undefined
  const stubs = [moves.drive, moves.step, moves.beginOpen, ComboHud.prototype.draw, GuardWalls.prototype.struck]

  const hero = new TestHero(fighter('air'), false)
  const scene = new THREE.Scene()
  scene.add(hero.holder)
  const spot = { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
  const state = { scene, mode: 'duel', phase: 'play', element: 'water', paused: false, camera: new THREE.PerspectiveCamera(), player: () => spot, hook: () => ({ tier: 'medium' }),
    renderer: { getRenderTarget: () => null, setRenderTarget() {}, compileAsync: async () => undefined, getDrawingBufferSize: (v: THREE.Vector2) => v.set(844, 390), getContext: () => ({ getParameter: () => [1, 64] }) } }
  const ctx = state as unknown as FeatureContext
  const plugin = createSurgeUlt(async () => kit)
  const undo = plugin.mount!(ctx) as () => void
  plugin.onModeChange!(ctx, 'duel')
  const world = makeField()
  const me = body(1, 0, 0, 0)
  const runner = Object.assign(Object.create(moves), { world, bodies: [me, body(2, 1, 0, 4)], sides: [{ f: { body: me, state: { id: null } } }] }) as MoveRunner
  const hud = Object.create(ComboHud.prototype) as ComboHud
  const walls = Object.create(GuardWalls.prototype) as GuardWalls
  const count = newCount()
  const v = chargeNow.match
  const who = {} as never
  const tick = (live = true): void => {
    plugin.update!(ctx, DT)
    runner.drive(who, null, live, DT)
    runner.step(DT)
    hud.draw(count, 'water', true, false)
  }
  const blow = (hits: number, finisher = false): void => {
    Object.assign(count, { hits, since: 0, over: -1, finisher })
    tick()
    for (let i = 0; i < 10; i++) {
      count.since += DT
      tick()
    }
  }
  const release = (level = 1): void => {
    tellThrown(v, 'tide', level)
    tick()
    v.blows++
  }
  const { surge, finisher } = plugin.now
  tick()
  await new Promise((r) => setTimeout(r, 0))
  assert.ok(plugin.now.looks?.ready, 'the looks are there after the first frames')

  for (let i = 1; i <= 5; i++) blow(i, i === 5)
  assert.equal(surge.value, SURGE.link * 3 + SURGE.last)
  walls.struck(1, false)
  walls.struck(2, true)
  assert.equal(surge.value, 25, 'a block, or a parry of the foe\'s, is none of the player\'s')
  walls.struck(1, true)
  assert.equal(surge.value, 39)
  release()
  tick()
  assert.equal(finisher.on, false, 'a charged move is only itself until it is full')
  while (!surge.full) walls.struck(1, true)
  release()
  assert.equal(finisher.on, false, 'not before the blow')
  tick()
  assert.ok(finisher.on && surge.value === 0 && plugin.now.thrown === 1)
  count.since = 1
  for (let i = 0; i < 100; i++) {
    if (i === 40) Object.assign(count, { hits: 7, since: 0 })
    tick()
    if (i === 40) assert.ok(plugin.now.looks!.root.visible && plugin.now.looks!.pool.live, 'it is seen')
  }
  assert.ok(world.hits.length > 0 && !finisher.on)
  assert.equal(surge.value, 0, 'its own hits fill nothing')
  for (let i = 0; i < 300; i++) tick()
  assert.equal(plugin.now.looks!.root.visible, false, 'and nothing of it is drawn any more')

  // the round is over while it is full: it is kept; a new match begins empty
  while (!surge.full) walls.struck(1, true)
  release()
  tick(false)
  assert.ok(!finisher.on && surge.full)
  runner.beginOpen({} as never, {} as never)
  assert.equal(surge.value, 0)
  // elsewhere it counts nothing
  state.mode = 'trial2'
  walls.struck(1, true)
  assert.equal(surge.value, 0)
  state.mode = 'duel'

  // ---- memory: the motion graph as motion-graph.test.ts counts it, with the plugin at work in every tick
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  // fifteen seconds of an even fight: three blows a second fill the line, and a finisher goes off
  const run = (el: FactionId, on = true): void => {
    for (let i = 0; i < FIGHT; i++) {
      if (i % 20 === 0) Object.assign(count, { hits: 2 + i / 20, since: 0, over: -1 })
      count.since += DT
      if (i === 600) {
        tellThrown(v, el, 1)
        v.blows++
      }
      if (on) tick()
      world.hits.length = world.fx.length = 0
      hero.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * hero.state.speed
      rig.graph.update(DT, input, place)
    }
  }
  const { process: node_ } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
  const cost = (el: FactionId, on = true): number => {
    for (let i = 0; i < 12; i++) run(el, on)
    const kept: number[] = []
    // (the garbage man may come round in any one stretch: the middle one of several counts)
    for (let k = 0; k < 15; k++) {
      const heap = node_.memoryUsage().heapUsed
      run(el, on)
      kept.push((node_.memoryUsage().heapUsed - heap) / FIGHT)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const said: string[] = [`alone ${cost('tide', false).toFixed(0)}`]
  for (const el of FACTION_IDS) {
    const before = plugin.now.thrown
    const bytes = cost(el)
    said.push(`${el} ${bytes.toFixed(0)}`)
    assert.equal(plugin.now.thrown - before, 27, 'one finisher in each stretch')
    assert.ok(bytes > 0 && bytes < 6000, `${el}: ${bytes} bytes a tick`)
  }

  undo()
  assert.deepEqual([moves.drive, moves.step, moves.beginOpen, ComboHud.prototype.draw, GuardWalls.prototype.struck], stubs, 'all is put back')
  assert.equal(scene.getObjectByName('elemental-surge-ult'), undefined)
  Object.assign(moves, { drive: own.drive, step: own.step, beginOpen: own.begin })
  ComboHud.prototype.draw = own.draw
  GuardWalls.prototype.struck = own.struck
  console.log(`elemental-surge-ult ok: motion graph and plugin, bytes a tick (limit 6,000): ${said.join(', ')}`)
}
