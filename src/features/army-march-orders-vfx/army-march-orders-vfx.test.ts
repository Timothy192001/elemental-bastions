// Army march orders without a page: the rules, and the marks, standards and horn on the real raid (walls, garrison, gate),
// for every faction, with war-gate-army-orders' own army steering it. The built game: lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { Army } from '../war-gate-army-orders/army.ts'
import { ANSWERS, AnswerHorn, lengthOf } from './horn.ts'
import { createArmyMarch } from './register.ts'
import { DRILL, Drill, MARK, MARKS, POINT, callOf, waveAt, type Man, type Wave } from './rules.ts'
import { OrderShow, type ShowHost } from './show.ts'

// ---- the rules ----

assert.deepEqual(['forward-sally', 'man-cannons', 'hold-ramparts', null].map((o) => callOf(o as Parameters<typeof callOf>[0])), ['charge', 'hold', null, null])

{
  // charge: swept from side to side, then forward; hold: never forward; both come to rest upright, or nearly
  const w: Wave = { size: 0, roll: 0, pitch: 0, flap: 0 }
  const seen = { charge: { roll: 0, pitch: 0 }, hold: { roll: 0, pitch: 0 } }
  for (const call of ['charge', 'hold'] as const) {
    let last = 0
    for (let t = 0; t < 4; t += 1 / 60) {
      waveAt(call, t, 1, false, w)
      seen[call].roll = Math.max(seen[call].roll, Math.abs(w.roll))
      seen[call].pitch = Math.max(seen[call].pitch, w.pitch)
      assert.ok(Math.abs(w.roll - last) < 0.2, 'it is waved, it does not jump')
      last = w.roll
    }
    assert.ok(w.size === 1 && w.roll === 0 && w.pitch < 0.2)
    waveAt(call, 0.4, 1, true, w)
    assert.deepEqual([w.roll, w.pitch, w.size], [0, 0, 1], 'Reduce motion: they only stand')
    waveAt(call, 9, 0, false, w)
    assert.equal(w.size, 0, 'gone with the marks')
  }
  assert.ok(seen.charge.roll > 0.4 && seen.charge.pitch > 0.5 && seen.hold.roll > 0.3 && seen.hold.pitch === 0)
  waveAt('charge', POINT + 0.3, 1, false, w)
  assert.ok(w.pitch > 0.5, 'they point at the enemy')
}

{
  const plan = { height: 6, gate: { minX: -5, maxX: 5, minZ: 42, maxZ: 45 } } as Parameters<Drill['step']>[2]
  const man = (x: number, z: number, at = false): Man => ({ x: at ? x : 0, y: 0, z: at ? z : 30, hp: 100, post: { soldier: 1, x, z, up: false, yaw: 0, stance: 'charge' } })
  const men = [man(0, 58), man(2, 57), man(-2, 57), man(4, 56), man(-4, 56)]
  const d = new Drill()
  assert.equal(d.step(0.1, men, plan, false), false)
  assert.equal(d.count, 0, 'nothing before an order')
  d.give('charge')
  d.step(1, men, plan, false)
  assert.deepEqual([d.men, d.there, d.formed], [5, 0, false])
  for (const m of men.slice(0, 4)) Object.assign(m, { x: m.post!.x, z: m.post!.z })
  assert.equal(d.step(0.1, men, plan, false), false, 'the call is heard out first')
  d.t = DRILL.least
  assert.equal(d.step(0.1, men, plan, false), true, 'four of five are a formation')
  assert.equal(d.step(0.1, men, plan, false), false, 'told once')
  // whoever has been there counts, though he runs at the enemy; one taken in behind the gate, or fallen, has no mark
  men[0].z += 8
  men[1].post = { ...men[1].post!, z: 36 }
  men[2].hp = 0
  d.step(0.1, men, plan, false)
  assert.deepEqual([d.men, d.there], [3, 2])
  for (let i = 0; i < 40; i++) d.step(0.1, men, plan, false)
  assert.deepEqual([d.call, d.count], [null, 0], 'and then the ground is clear again')
  // nobody gets there: not for ever
  d.give('charge')
  for (let i = 0; i < (DRILL.longest + DRILL.fade + 1) * 10; i++) d.step(0.1, [man(0, 58), man(2, 57)], plan, false)
  assert.equal(d.call, null)
  // more men than there are marks, or none
  d.give('hold')
  d.step(0.1, Array.from({ length: 60 }, (_, i) => man(i, 58)), plan, false)
  assert.ok(d.count <= MARKS)
  d.give('charge')
  d.step(0.1, [], plan, false)
  assert.ok(!d.formed && d.standards.every((s) => Number.isFinite(s.x + s.y + s.z)))
}

for (const a of Object.values(ANSWERS)) {
  assert.ok(lengthOf(a) < 3.3, 'short')
  assert.equal(a.drums[0][0], 0, 'heard at once')
  // the captain's own call (war-gate-army-orders, about 1.5 s) comes first
  for (const [at] of a.horns) assert.ok(at >= 1.5)
}

// ---- on the real raid ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const TICK = 1 / 20

function stand(faction: FactionId) {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const kit = createCityThemeKit({ faction, seed: 1, textureSize: 64 })
  const raid = new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit, cards: quiet })
  const army = new Army(raid)
  const heard: string[] = []
  const horn: OrderShow['horn'] = { sounded: 0, sound: (_f, what) => (heard.push(what), true), hush: () => void heard.push('hush'), dispose: () => void heard.push('gone') }
  let still = false
  const show = new OrderShow(raid, { volumes: () => ({}) as ReturnType<ShowHost['volumes']>, muted: () => false, still: () => still }, horn)
  const run = (seconds: number, until: () => boolean = () => false): number => {
    let t = 0
    for (; t < seconds && !until(); t += TICK) {
      raid.update(TICK, { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })
      // (as the registry runs them: by their folders' names)
      show.update(TICK)
      army.update(TICK)
    }
    return t
  }
  return { raid, army, show, heard, run, calm: (on: boolean) => (still = on) }
}

for (const faction of FACTION_IDS) {
  const { raid, army, show, heard, run, calm } = stand(faction)
  const { drill } = show
  const { plan } = raid.walls.space
  const kinds = (k: number): number => drill.marks.slice(0, drill.count).filter((m) => m.kind === k).length
  run(0.5)
  assert.deepEqual([show.info().marks, show.info().standards, heard.length], [0, 0, 0], 'a raid begins without one')
  assert.equal(raid.group.getObjectByName('army-march-orders'), show.group)

  army.give('hold')
  run(0.5)
  assert.deepEqual(heard, ['hold'], 'once, though the army lays it out anew')
  assert.equal(show.info().standards, 4)
  assert.ok(kinds(MARK.gun) >= 2 && kinds(MARK.bow) >= 10 && kinds(MARK.shield) >= 2 && kinds(MARK.line) === 3, faction)
  assert.equal(drill.men, 20)
  // each mark lies on the floor its man will stand on
  for (const m of drill.marks.slice(0, drill.count)) {
    if (m.kind >= MARK.frame) continue
    const floor = raid.walls.space.floorAt(m.x, m.z, m.y)
    assert.ok(m.y - floor > 0.02 && m.y - floor < 0.25, `${faction}: a mark ${(m.y - floor).toFixed(2)} m over the floor`)
  }
  run(DRILL.longest, () => drill.formed)
  assert.ok(drill.formed && drill.t < DRILL.longest, `${faction}: formed after ${drill.t.toFixed(1)} s`)
  assert.deepEqual(heard, ['hold', 'formed'])
  run(DRILL.fade + 0.3)
  assert.deepEqual([show.info().marks, show.info().standards], [0, 0], 'the ground is clear again')

  // the other bar's order; it stands still with the raid
  raid.order('forward-sally')
  run(0.5)
  assert.equal(heard[2], 'charge')
  assert.equal(kinds(MARK.arrow), 3)
  assert.equal(kinds(MARK.frame), 2, 'spears and bows')
  assert.ok(drill.marks.slice(0, drill.count).every((m) => m.z > plan.gate.maxZ), 'all of it out in the field')
  const at = drill.t
  show.update(0.1)
  show.update(0.1)
  assert.ok(drill.t <= at + 0.1, 'held while the raid is')
  calm(true)
  run(0.2)
  const z = drill.marks.filter((m) => m.kind === MARK.arrow).map((m) => m.z)
  run(0.2)
  assert.deepEqual(drill.marks.filter((m) => m.kind === MARK.arrow).map((m) => m.z), z, 'Reduce motion: the arrows lie still')
  calm(false)

  // changed at once: one answer after the other, never two; any other order takes it all away
  army.give('hold')
  run(0.2)
  army.give('charge')
  run(0.2)
  assert.deepEqual(heard.slice(3), ['hold', 'charge'])
  raid.order('hold-ramparts')
  run(0.8)
  assert.deepEqual([show.info().marks, heard[heard.length - 1]], [0, 'hush'])
  army.give('charge')
  run(0.3)
  raid.raid.lose()
  run(0.1)
  for (let i = 0; i < 20; i++) {
    raid.walls.cannons.list[0].since += TICK
    show.update(TICK)
  }
  assert.equal(show.info().marks, 0, 'nothing after the end')
  show.dispose()
  assert.equal(raid.group.getObjectByName('army-march-orders'), undefined)
  assert.equal(heard[heard.length - 1], 'gone')
  raid.dispose()
}

// ---- the horn ----

{
  type Named = { AudioContext?: unknown }
  let taps: (() => void)[] = []
  const page = { addEventListener: (_t: string, fn: () => void) => void taps.push(fn), removeEventListener: () => void (taps = []) }
  const started: number[] = []
  let closed = 0
  const param = () => new Proxy({ value: 0 }, { get: (o, k) => (k === 'value' ? o.value : () => undefined), set: (o, k, v) => (k === 'value' && (o.value = v), true) })
  const node = (): unknown => new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k === 'connect' ? (n: unknown) => n : k === 'start' ? (t: number) => void started.push(t) : ['stop', 'disconnect'].includes(k) ? () => undefined : (o[k] ??= param())),
  })
  class Fake {
    state = 'running'
    currentTime = 0
    sampleRate = 8000
    destination = {}
    createBuffer = (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) })
    createGain = node
    createOscillator = node
    createBiquadFilter = node
    createBufferSource = node
    close = async () => void closed++
  }
  const was = globalThis as unknown as { window?: Named }
  const old = was.window
  was.window = { AudioContext: Fake }
  const loud = { masterVolume: 1, sfxVolume: 1, musicVolume: 1, ambienceVolume: 1, voiceVolume: 1 }
  const h = new AnswerHorn(page)
  assert.equal(h.sound('tide', 'charge', loud, false), false, 'silent before a tap')
  taps[0]()
  assert.equal(h.sound('tide', 'charge', loud, true), false, 'mute')
  assert.equal(started.length, 0)
  assert.equal(h.sound('tide', 'charge', loud, false), true, 'and without a panner')
  assert.ok(started.length > 15 && started.every((t) => t >= 0 && t < 4))
  h.dispose()
  assert.deepEqual([closed, taps.length], [1, 0])
  assert.equal(h.sound('tide', 'hold', loud, false), false)
  was.window = old
}

// ---- the plugin ----

{
  let live = 0
  let steps = 0
  let gone = 0
  const plugin = createArmyMarch(async () => (live++, { update: () => void steps++, dispose: () => (live--, void gone++) }))
  assert.equal(plugin.id, 'army-march-orders-vfx')
  let raid: unknown = null
  const ctx = (mode: string): FeatureContext => ({ mode, hook: () => raid }) as unknown as FeatureContext
  const rest = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
  const off = plugin.mount!(ctx('menu')) as () => void
  raid = { group: { parent: {} } }
  plugin.update!(ctx('duel'), 0.016)
  await rest()
  assert.equal(live, 0, 'only in the city')
  plugin.update!(ctx('city'), 0.016)
  await rest()
  plugin.update!(ctx('city'), 0.016)
  assert.deepEqual([live, steps], [1, 1])
  raid = { group: { parent: {} } }
  plugin.update!(ctx('city'), 0.016)
  assert.deepEqual([live, gone], [1, 1], 'gone with its raid, and one for the next')
  raid = null
  plugin.update!(ctx('city'), 0.016)
  await rest()
  assert.equal(live, 0, 'one that came too late is put away')
  off()
}

console.log('army-march-orders-vfx ok')
