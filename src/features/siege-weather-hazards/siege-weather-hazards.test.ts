// Run: node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-weather-hazards/siege-weather-hazards.test.ts
// The weather's clock, the surge at both fights' doors, what is drawn, the plugin in a siege and a raid, and memory.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityDefense, CityStand } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { SiegeWeatherLook } from './looks.ts'
import plugin, { running } from './register.ts'
import { BUDGET, SURGE, SiegeSky, TIMES, WEATHERS, WEATHER_IDS, lineFor, tierFrom } from './rules.ts'
import { surgeInRaid } from './surge.ts'

const DT = 1 / 60

// ---- when --------------------------------------------------------------------------------------------------------------------
assert.deepEqual(WEATHER_IDS.map((id) => WEATHERS[id].favours).sort(), [...FACTION_IDS].sort(), 'each faction has one of its own')
assert.ok(SURGE > 1 && SURGE <= 1.15, 'small')
for (const own of FACTION_IDS) for (let seed = 1; seed <= 40; seed++) {
  const sky = new SiegeSky(seed, own)
  const came: string[] = []
  let [t, surged, last] = [0, 0, 0]
  for (; came.length < 12; t += 0.05) {
    if (sky.step(0.05, true)) came.push(sky.now)
    assert.ok(Math.abs(sky.level - last) < 0.03, 'it comes and goes softly')
    last = sky.level
    const k = sky.surge(own)
    assert.ok(k === 1 || (k === SURGE && WEATHERS[sky.now].favours === own))
    if (k > 1) surged += 0.05
    assert.ok(FACTION_IDS.filter((f) => sky.surge(f) > 1).length <= 1)
  }
  const mine = came.findIndex((id) => WEATHERS[id as 'dust'].favours === own)
  assert.ok(mine === 0 || mine === 1, `${own}: its own is among the first two`)
  assert.equal(new Set(came.slice(0, 4)).size, 4, 'all four before one comes again')
  for (let i = 1; i < came.length; i++) assert.notEqual(came[i], came[i - 1])
  assert.ok(surged / t > 0.08 && surged / t < 0.3, `${surged / t}`)
}
{
  const sky = new SiegeSky(3, 'tide')
  for (let t = 0; t < TIMES.first + TIMES.build + 1; t += DT) sky.step(DT, true)
  assert.equal(sky.level, 1)
  for (let t = 0; t < TIMES.off + 0.1; t += DT) sky.step(DT, false)
  assert.ok(sky.level === 0 && sky.phase === 'clear', 'gone when the fight is decided')
  for (let t = 0; t < 60; t += DT) assert.ok(!sky.step(DT, false))
}
assert.ok(/hit harder/.test(lineFor('ashfall', 'flame')) && !/hit harder/.test(lineFor('ashfall', 'tide')))
assert.deepEqual(['low', 'high', undefined].map(tierFrom), ['low', 'high', 'medium'])

// ---- how it is drawn -----------------------------------------------------------------------------------------------------------
{
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xffffff, 0.5)
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xffffff, 0.5))
  const look = new SiegeWeatherLook(scene, 'high', false, 1)
  const m = look.mesh
  const settle = (level = 1, id: 'squall' | 'dust' = 'squall', shift = 1): number => {
    for (let i = 0; i < 300; i++) look.update(DT, id, level, shift, 2)
    return m.geometry.instanceCount
  }
  assert.ok(!m.visible)
  const high = settle()
  assert.ok(m.visible && high <= BUDGET.high.flakes + BUDGET.high.banks)
  assert.equal(high, m.geometry.getAttribute('aRank').count, 'one draw call for all of it')
  assert.ok(m.material.uniforms.uLight.value.r < 0.5, 'a dim field dims it')
  look.tier = 'low'
  const low = settle()
  assert.ok(low <= BUDGET.low.flakes + BUDGET.high.banks)
  look.share = 0.4
  assert.ok(settle() < low * 0.6, 'a slow phone gets less')
  const { material } = m
  settle(1, 'dust', 2)
  assert.equal(m.material, material, 'another weather is no other program')
  look.update(DT, 'dust', 0, 2, 0)
  assert.ok(!m.visible, 'clear air is not drawn')
  const still = new SiegeWeatherLook(scene, 'high', true, 1)
  for (let i = 0; i < 300; i++) still.update(DT, 'squall', 1, 1, 0)
  assert.ok(still.mesh.geometry.instanceCount < high / 2, 'less with Reduce motion')
  look.dispose()
  still.dispose()
  assert.equal(scene.children.length, 2)
}

// ---- the plugin in both fights -------------------------------------------------------------------------------------------------
type Any = Record<string, unknown>
const S = Stage3.prototype as unknown as Any
const C = CityStand.prototype as unknown as Any
const D = CityDefense.prototype as unknown as Any
const own = { init: S.init, update: S.update, dispose: S.dispose, strike: S.strike, step: C.step, down: C.dispose, struck: D.struck }
const dealt: number[] = []
const stub = {
  init() {}, update() {}, dispose() {}, step(...a: unknown[]) { assert.equal(a.length, 5) }, down() {},
  strike(_t: unknown, damage: number) { dealt.push(damage); return true },
  struck(b: { damage: number }) { dealt.push(b.damage) },
}
Object.assign(S, { init: stub.init, update: stub.update, dispose: stub.dispose, strike: stub.strike })
Object.assign(C, { step: stub.step, dispose: stub.down })
D.struck = stub.struck

const scene = new THREE.Scene()
let compiled = 0
const state = {
  scene, mode: 'siege', phase: 'play', element: 'fire', paused: false, camera: new THREE.PerspectiveCamera(), player: () => null,
  renderer: { getRenderTarget: () => null, setRenderTarget() {}, compile() { compiled++ } },
  hook: (n: string) => (({ perfInfo: { tier: 'medium' }, cityInfo: { quality: 'high' } }) as Any)[n] ?? null,
}
const ctx = state as unknown as FeatureContext
const undo = plugin.mount!(ctx) as () => void
const said: string[] = []
const match = { champions: [], o: { attacker: 'flame', defender: 'gale' }, phase: 'intro_cutscene', result: null as unknown, hero: { x: 0, z: 0 } }
const siege = Object.assign(Object.create(Stage3.prototype), { match, side: 'attacker', cut: {}, h: { announce: (t: string) => void said.push(t) } }) as Stage3
const tick = (): void => {
  siege.update(DT)
  plugin.update!(ctx, DT)
}
const until = (ok: () => boolean, step = tick): void => {
  for (let i = 0; i < 60 * 400; i++) if (ok()) return
  else step()
  throw new Error('it did not come')
}
siege.init()
assert.ok(running() && scene.children.length === 1 && compiled === 1, 'made behind the loading screen')
for (let i = 0; i < 1200; i++) tick()
assert.equal(said.length, 0, 'the walk-up has clear air')
match.phase = 'stage1_outer_siege'
assert.ok(siege.strike(1, 100, 0, 0, 0))
until(() => running()!.sky.surge('flame') > 1)
assert.ok(said.some((t) => t.startsWith('Ember ashfall!')), said.join())
siege.strike(1, 100, 0, 0, 0)
until(() => running()!.sky.phase === 'clear')
siege.strike(1, 100, 0, 0, 0)
assert.deepEqual(dealt.map(Math.round), [100, Math.round(100 * SURGE), 100])
assert.ok(!running()!.look.mesh.visible)
{
  // while the enemy champion's bar is up the line waits, the surge does not
  Object.defineProperty(siege, 'foe', { configurable: true, get: () => ({ hp: 1 }) })
  const { shifts } = running()!.sky
  said.length = 0
  until(() => running()!.sky.shifts > shifts)
  tick()
  assert.equal(said.length, 0)
  Object.defineProperty(siege, 'foe', { get: () => null })
  tick()
  tick()
  assert.equal(said.length, 1)
}
const other = Object.assign(Object.create(Stage3.prototype), { match, side: 'defender' }) as Stage3
until(() => running()!.sky.surge('flame') > 1)
other.strike(1, 100, 0, 0, 0)
assert.equal(dealt.pop(), 100, 'only in the fight that has the weather')
match.result = {}
for (let i = 0; i < 120; i++) tick()
assert.ok(!running()!.look.mesh.visible, 'decided: the sky clears')
match.result = null
{
  // a frame that throws ends the weather, not the fight
  const say = console.error
  let told = 0
  console.error = () => void told++
  Object.assign(siege, { h: { announce() { throw new Error('test') } } })
  for (let i = 0; i < 60 * 60; i++) tick()
  console.error = say
  assert.ok(told === 1 && !running() && scene.children.length === 0)
  assert.ok(siege.strike(1, 100, 0, 0, 0))
  assert.equal(dealt.pop(), 100)
}
undo()
const again = plugin.mount!(ctx) as () => void
Object.assign(siege, { h: { announce: (t: string) => void said.push(t) } })
siege.init()
siege.dispose()
assert.ok(!running() && scene.children.length === 0, 'gone with the siege')

const notes: string[] = []
const raid = { phase: 'muster', over: false }
const group = new THREE.Group()
scene.add(group)
const defense = Object.assign(Object.create(CityDefense.prototype), { group, raid, walls: { faction: 'tide' } }) as CityDefense
const stand = Object.assign(Object.create(CityStand.prototype), { defense, walker: { state: { y: 7 } }, hud: { say: (t: string) => void notes.push(t) } }) as CityStand
state.mode = 'city'
const walls = (): void => stand.step(DT, null as never, null, null as never, false)
walls()
assert.equal(group.children.length, 1)
for (let i = 0; i < 1200; i++) walls()
assert.equal(notes.length, 0, 'nothing before the first wave')
raid.phase = 'wave'
until(() => running()!.sky.surge('tide') > 1, walls)
assert.ok(notes.some((t) => t.startsWith('Rain squall!')))
dealt.length = 0
for (const source of ['player', 'cannon', 'troop']) {
  const b = { damage: 50, source }
  ;(defense as unknown as { struck(b: object): void }).struck(b)
  assert.equal(b.damage, 50, 'the blow is given back as it was')
}
assert.deepEqual(dealt.map(Math.round), [Math.round(50 * SURGE), 50, 50])
stand.dispose()
assert.ok(!running() && group.children.length === 0)
state.mode = 'siege'

// ---- memory: the motion graph as its own test counts it, with the weather at work in every tick ----------------------------------
{
  const hero = new TestHero(fighter('air'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  siege.init()
  until(() => running()!.sky.phase === 'stay')
  const FIGHT = 900
  const run = (on: boolean): void => {
    for (let i = 0; i < FIGHT; i++) {
      if (on) {
        tick()
        siege.strike(1, 10, 0, 0, 0)
        dealt.length = said.length = 0
      }
      hero.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * hero.state.speed
      rig.graph.update(DT, input, place)
    }
  }
  const { process: node, gc } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } }; gc?: () => void }
  const cost = (on: boolean): number => {
    for (let i = 0; i < 8; i++) run(on)
    const kept: number[] = []
    // (the garbage man may come round in any one stretch: the middle one of several counts)
    for (let k = 0; k < 11; k++) {
      gc?.()
      const heap = node.memoryUsage().heapUsed
      run(on)
      kept.push((node.memoryUsage().heapUsed - heap) / FIGHT)
    }
    return kept.sort((a, b) => a - b)[5]
  }
  const [alone, bytes] = [cost(false), cost(true)]
  const { shifts } = running()!.sky
  console.log(`motion graph, bytes a tick (limit 6,000): alone ${alone.toFixed(0)}, with the weather ${bytes.toFixed(0)}; ${shifts} weathers`)
  assert.ok(shifts > 4)
  assert.ok(alone > 0 && bytes > 0 && bytes < 6000, `${bytes} bytes a tick`)
  assert.ok(bytes - alone < 800, `${bytes - alone} of them ours`)
}
again()
assert.ok(!running())
assert.deepEqual([S.init, S.update, S.dispose, S.strike, C.step, C.dispose, D.struck], [stub.init, stub.update, stub.dispose, stub.strike, stub.step, stub.down, stub.struck], 'everything is given back')
Object.assign(S, { init: own.init, update: own.update, dispose: own.dispose, strike: own.strike })
Object.assign(C, { step: own.step, dispose: own.down })
D.struck = own.struck
surgeInRaid(CityDefense, () => 1)()
assert.equal(D.struck, own.struck)
console.log('siege-weather-hazards: ok')
