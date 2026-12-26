// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-dodge-counter/combat-dodge-counter.test.ts
// When a dodge is timed, whose blows are watched, the plugin wired to the game's own runners, and memory.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { AudioBus } from '../../game/audio.ts'
import { newCount } from '../../game/combo-count.ts'
import { ComboHud } from '../../game/combo-hud.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import { KitRunner } from '../../game/kit-run.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { setPlumes } from '../../game/plumes.ts'
import { TellVisuals } from '../../game/tell-visuals.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { Incoming, landsAt, type Body } from './incoming.ts'
import { createDodgeCounter } from './register.ts'
import { COUNTER, Counter, MODES, TIMING, TimedDodge } from './rules.ts'

const DT = 1 / 60
const near = (a: number, b: number, why = ''): void => assert.ok(Math.abs(a - b) < 1e-6, `${why} ${a} is not ${b}`)

// ---- the rules ---------------------------------------------------------------------------------------------------------
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  const read = (after: number): boolean => {
    const d = new TimedDodge()
    d.press()
    for (let i = 1; i <= Math.round(after / dt); i++) d.step(dt)
    return d.slipped()
  }
  assert.ok(read(0.1) && read(0.2), 'just before the blow')
  assert.ok(!read(0.3), 'too early')
}
{
  const d = new TimedDodge()
  assert.ok(!d.slipped(), 'no dodge, nothing slipped')
  d.press()
  assert.ok(d.slipped() && !d.slipped(), 'one dodge is one counter, however many blows go past')
  d.step(0.95)
  d.press()
  assert.ok(d.reading, 'after a clean one the next may follow at once')
  d.step(0.95)
  d.press()
  assert.ok(!d.reading, 'mashing is not read')
  d.step(TIMING.mash)
  d.press()
  assert.ok(d.reading)
  d.struck()
  assert.ok(!d.slipped(), 'too late: it landed')

  const c = new Counter()
  assert.ok(!c.landed())
  c.open()
  let t = 0
  while (!c.step(DT)) t += DT
  near(Math.round((t + DT) * 60) / 60, 1.5, 'it is open for 1.5 s:')
  c.open()
  assert.ok(c.landed() && !c.landed(), 'the first blow takes it')
  near(c.seconds, COUNTER.tail)
  c.step(COUNTER.tail)
  assert.ok(!c.on)
  assert.deepEqual([...MODES], ['duel', 'trial', 'siege', 'depth', 'assault'])
}

// ---- whose blows ---------------------------------------------------------------------------------------------------------
const man = (id: number, x: number, z: number, o: Partial<Body> = {}): Body =>
  ({ id, faction: 'earth', role: 'raid', x, z, yaw: Math.PI, alive: true, damage: 10, reach: 2.2, swing: -1, swingStep: 0, stunT: 0, hitsN: 0, ...o })
const hostile = (a: string, b: string): boolean => a !== b
{
  const me = man(1, 0, 0, { faction: 'water', role: 'player', yaw: 0 })
  const lands = (foe: Body, during?: (i: number) => void): boolean => {
    const w = new Incoming()
    w.watch(me, [me, foe], hostile)
    for (let i = 0; i < 40; i++) {
      if (foe.swing >= 0) foe.swing += DT
      during?.(i)
      if (w.step(DT)) return true
    }
    return false
  }
  assert.ok(lands(man(2, 0, 2, { swing: 0.05 })))
  assert.ok(lands(man(2, 0, 2, { swing: 0.05, swingStep: 3 })), 'a later blow of a chain')
  assert.ok(!lands(man(2, 0, 2)), 'nobody strikes')
  assert.ok(!lands(man(2, 0, 2, { swing: 0.05, yaw: 0 })), 'they strike the other way')
  assert.ok(!lands(man(2, 0, 6, { swing: 0.05 })), 'out of reach')
  assert.ok(!lands(man(2, 0, 2, { swing: 0.05, faction: 'water' })), 'a friend')
  assert.ok(!lands(man(2, 0, 2, { swing: 0.3 })), 'it has landed already')
  const broken = man(2, 0, 2, { swing: 0.05 })
  assert.ok(!lands(broken, () => void (broken.swing = -1)), 'broken off')
  const stunned = man(2, 0, 2, { swing: 0.05 })
  assert.ok(!lands(stunned, () => void (stunned.stunT = 0.5)), 'stunned out of it')
  near(landsAt(man(2, 0, 0)), 0.18)

  // a heavy: known from its glint, not from a swing
  const w = new Incoming()
  const big = man(3, 0, 4)
  w.told(3, 0.395)
  for (let i = 0; i < 12; i++) assert.ok(!w.step(DT))
  w.watch(me, [me, big], hostile)
  let at = 0
  for (let i = 1; i < 40 && !at; i++) if (w.step(DT)) at = i
  assert.equal(at, 12, 'it lands 0.4 s after it was told')
}

// ---- the plugin in the game's hands ----------------------------------------------------------------------------------------
{
  const moves = MoveRunner.prototype
  const untouched = Object.getOwnPropertyDescriptor(moves, 'untouched')!
  assert.ok(untouched.get, 'the game asks the runner whether the player can be touched')
  const own = { step: moves.step, begin: moves.beginOpen, kit: KitRunner.prototype.update, add: TellVisuals.prototype.add, draw: ComboHud.prototype.draw, chime: AudioBus.prototype.chime, mixer: AudioBus.prototype.getMixer, fight: CombatRunner.prototype.update }
  let chimes = 0
  let field: { strike(id: number, s: { damage: number }): boolean } | null = null
  moves.step = () => undefined
  moves.beginOpen = (_o, host) => void (field = host as never)
  KitRunner.prototype.update = CombatRunner.prototype.update = TellVisuals.prototype.add = ComboHud.prototype.draw = () => undefined
  AudioBus.prototype.chime = () => void chimes++
  AudioBus.prototype.getMixer = () => null as never
  const stubs = [moves.step, moves.beginOpen, KitRunner.prototype.update, TellVisuals.prototype.add, ComboHud.prototype.draw]
  const event = CombatRunner.prototype.event

  const puffs: number[][] = []
  setPlumes({ count: (n: number) => n, smoke: (...a: number[]) => void puffs.push(a) } as never)
  const audio = Object.create(AudioBus.prototype) as AudioBus
  const scene = new THREE.Scene()
  const spot = { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
  const state = {
    scene, mode: 'duel', phase: 'play', element: 'water', paused: false, camera: new THREE.PerspectiveCamera(), player: () => spot,
    hook: (name: string) => (name === 'audioDebug' ? audio.getMixer() : null),
    renderer: { getRenderTarget: () => null, setRenderTarget() {}, compileAsync: async () => undefined },
  }
  const ctx = state as unknown as FeatureContext
  const plugin = createDodgeCounter()
  const undo = plugin.mount!(ctx) as () => void
  plugin.onModeChange!(ctx, 'duel')

  const me = man(1, 0, 0, { faction: 'water', role: 'player', yaw: 0 })
  const foe = man(2, 0, 2)
  const units = [me, foe]
  const kit = Object.assign(Object.create(KitRunner.prototype), { host: { units: () => units, foe: hostile } }) as KitRunner
  const fight = Object.assign(Object.create(CombatRunner.prototype), { bonus: new Map(), events: [], mine: new Map(), playerId: 1, time: 0 }) as CombatRunner
  const tells = Object.create(TellVisuals.prototype) as TellVisuals
  const hud = Object.create(ComboHud.prototype) as ComboHud
  const count = newCount()
  const move = { id: null as string | null, serial: 0, dirX: 1, dirZ: 0, safe: 0, plan: null }
  const runner = Object.assign(Object.create(moves), { open: {}, sides: [{ f: { body: {}, state: move } }] }) as MoveRunner
  const landed: number[] = []
  let caught = false
  runner.beginOpen({} as never, { strike: (_id: number, s: { damage: number }) => (landed.push(s.damage), !caught) } as never)

  const tick = (): void => {
    if (foe.swing >= 0) foe.swing = foe.swing + DT > 0.5 ? -1 : foe.swing + DT
    kit.update(DT)
    fight.update(DT)
    runner.step(DT)
    move.safe = Math.max(0, move.safe - DT)
    if (move.safe <= 0) move.id = null
    count.since += DT
    hud.draw(count, 'water', true, false)
    plugin.update!(ctx, DT)
  }
  const wait = (s: number): void => {
    for (let i = 0; i < Math.round(s * 60); i++) tick()
  }
  const press = (): void => {
    move.id = 'dodge'
    move.serial++
    move.safe = 0.5
  }
  const blow = (): void => void Object.assign(count, { hits: 1, since: 0, over: -1 })
  const { counter, looks } = plugin.now
  const mesh = looks!.mesh
  /** A blow slipped just in time. */
  const slip = (): void => {
    wait(TIMING.mash + 0.1)
    foe.swing = 0.05
    press()
    wait(0.2)
  }

  // the dodge carries the player clear of a blow
  slip()
  assert.ok(counter.on && plugin.now.timed === 1 && chimes === 1)
  near(me.damage, 10 * COUNTER.damage, 'the next blow of the hand')
  assert.ok(mesh.visible)
  assert.ok(puffs.length >= 3 && puffs.every((p) => p[3] < 0), 'dust, thrown back against the way of the dodge')
  assert.ok(Math.abs(puffs.reduce((n, p) => n + p[5], 0)) < 1e-6, 'evenly to both sides')
  // it runs out, and everything is as it was
  wait(1.6)
  assert.ok(!counter.on && me.damage === 10)
  wait(0.3)
  assert.ok(!mesh.visible && plugin.now.answered === 0)

  // answered by hand
  slip()
  blow()
  tick()
  assert.equal(plugin.now.answered, 1)
  assert.ok(me.damage > 10, 'all that one blow strikes feels it')
  wait(0.3)
  near(me.damage, 10)
  assert.ok(!counter.on)

  // answered with an element move; a wall does not take it, nor does a guard
  slip()
  landed.length = 0
  field!.strike(5_000_001, { damage: 20 })
  assert.deepEqual([landed[0], counter.seconds > 1], [20, true])
  caught = true
  field!.strike(2, { damage: 20 })
  caught = false
  assert.ok(counter.seconds > 1, 'caught on a guard: it is still there')
  field!.strike(2, { damage: 20 })
  field!.strike(7_000_003, { damage: 5 })
  near(landed[2], 20 * COUNTER.damage)
  near(landed[3], 5 * COUNTER.damage, 'the rest of the same move')
  wait(0.3)
  field!.strike(2, { damage: 20 })
  assert.equal(landed[4], 20)

  // a strike that found the player and could not touch them (a shot, a soldier in a siege)
  wait(TIMING.mash)
  state.mode = 'siege'
  const before = plugin.now.timed
  press()
  wait(0.1)
  assert.equal(runner.untouched, true)
  tick()
  assert.equal(plugin.now.timed, before + 1)
  wait(2)
  press()
  wait(0.35)
  assert.equal(runner.untouched, true)
  tick()
  assert.equal(plugin.now.timed, before + 1, 'pressed long before: the dodge works, but it was not timed')
  wait(2)
  assert.equal(runner.untouched, false)
  tick()
  assert.equal(plugin.now.timed, before + 1)

  // hit after all
  foe.swing = 0.05
  press()
  tick()
  me.hitsN++
  wait(0.3)
  assert.equal(plugin.now.timed, before + 1)

  // a heavy
  wait(2)
  tells.add(2, 'heavy', 'earth', 0.5, 0)
  fight.event('heavy', 2, -1)
  wait(0.35)
  press()
  wait(0.2)
  assert.equal(plugin.now.timed, before + 2)

  // the game's own counter does not come on top
  wait(3)
  state.mode = 'duel'
  fight.bonus.set(1, { kind: 'counter', left: 0.6, dmg: 1.5, bal: 30, unblockable: false })
  slip()
  const b = fight.bonus.get(1)!
  near((me.damage / 10) * b.dmg, 1.5, 'the better of the two')
  assert.ok(b.left >= COUNTER.time && b.bal === 30)
  fight.bonus.clear()

  // the player falls; a new round; another mode: nothing is left behind
  me.alive = false
  tick()
  assert.ok(!counter.on && me.damage === 10)
  me.alive = true
  slip()
  fight.resetFighter = CombatRunner.prototype.resetFighter
  Object.assign(fight, { bal: new Map(), shed: new Map() })
  fight.resetFighter(1)
  assert.ok(!counter.on && me.damage === 10 && !mesh.visible)
  slip()
  plugin.onModeChange!(ctx, 'menu')
  assert.ok(!counter.on && me.damage === 10)
  state.mode = 'trial2'
  slip()
  assert.ok(!counter.on, 'Trial 2 has rules of its own')
  state.mode = 'duel'

  // ---- memory: the motion graph as motion-graph.test.ts counts it, with the plugin at work in every tick
  const hero = new TestHero(fighter('air'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  const FIGHT = 900
  setPlumes({ count: (n: number) => n, smoke() {} } as never)
  const run = (on: boolean): void => {
    for (let i = 0; i < FIGHT; i++) {
      // a timed dodge every two and a half seconds, answered every other time
      if (on && i % 150 === 0) {
        foe.swing = 0.05
        press()
      }
      if (on && i % 300 === 40) blow()
      if (on) tick()
      hero.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * hero.state.speed
      rig.graph.update(DT, input, place)
    }
  }
  const { process: node_ } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
  const cost = (on: boolean): number => {
    for (let i = 0; i < 12; i++) run(on)
    const kept: number[] = []
    // (the garbage man may come round in any one stretch: the middle one of several counts)
    for (let k = 0; k < 15; k++) {
      const heap = node_.memoryUsage().heapUsed
      run(on)
      kept.push((node_.memoryUsage().heapUsed - heap) / FIGHT)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const alone = cost(false)
  const was = plugin.now.timed
  const bytes = cost(true)
  assert.equal(plugin.now.timed - was, 27 * 6, 'six timed dodges in each stretch')
  wait(2)
  assert.equal(me.damage, 10, 'after hundreds of them the player is no stronger')
  assert.ok(bytes > 0 && bytes < 6000, `${bytes} bytes a tick`)

  undo()
  assert.deepEqual([moves.step, moves.beginOpen, KitRunner.prototype.update, TellVisuals.prototype.add, ComboHud.prototype.draw], stubs, 'all is put back')
  assert.equal(CombatRunner.prototype.event, event)
  assert.equal(Object.getOwnPropertyDescriptor(moves, 'untouched')!.get, untouched.get)
  assert.equal(scene.children.length, 0)
  Object.assign(moves, { step: own.step, beginOpen: own.begin })
  KitRunner.prototype.update = own.kit
  CombatRunner.prototype.update = own.fight
  TellVisuals.prototype.add = own.add
  ComboHud.prototype.draw = own.draw
  Object.assign(AudioBus.prototype, { chime: own.chime, getMixer: own.mixer })
  setPlumes(null)
  console.log(`combat-dodge-counter ok: motion graph ${alone.toFixed(0)}, with the plugin ${bytes.toFixed(0)} bytes a tick (limit 6,000)`)
}
