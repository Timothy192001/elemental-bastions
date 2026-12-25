import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BUDGET, countFor, FrameKeeper, gustAt, KEEPER, LOOKS, shareOf, TIMES, WeatherClock, type WeatherQuality } from './rules.ts'
import { SETTING_KEY, WeatherSetting } from './setting.ts'
import { CityWeather, type WeatherOptions } from './weather.ts'

const DT = 1 / 30

// ---- looks: the tokens' own colours, and to each faction its own weather
for (const f of FACTION_IDS) {
  const { kinds, veil, moods } = LOOKS[f]
  const tokens = JSON.stringify(FACTION_TOKENS[f])
  for (const c of [kinds[0].color, kinds[1].color, veil.color]) assert.ok(tokens.includes(c), `${f} ${c}`)
  assert.ok(moods[0].name !== moods[1].name && moods.every((m) => m.other > 0 && m.other < 1))
}
assert.equal(new Set(FACTION_IDS.map((f) => LOOKS[f].shape)).size, 4)
assert.ok(LOOKS.flame.kinds[0].go[1] < 0 && LOOKS.flame.kinds[1].go[1] > 0, 'ash falls, embers climb')
assert.ok(LOOKS.tide.kinds.every((k) => k.go[1] < 0), 'snow falls')
assert.ok(LOOKS.gale.kinds.every((k) => k.go[0] > 2), 'leaves are blown')

// ---- the budget
assert.ok(BUDGET.low.flakes <= 260 && BUDGET.low.veils <= 7, 'what a phone draws')
assert.ok(BUDGET.low.flakes < BUDGET.medium.flakes && BUDGET.medium.flakes < BUDGET.high.flakes)
assert.equal(shareOf(1, false), 1)
assert.equal(shareOf(7, false), 1)
assert.equal(shareOf(0.35, false), 0.35)
assert.ok(shareOf(1, true) < 0.5)
assert.equal(countFor(0, 100), 0)
assert.equal(countFor(1, 100), 100)
for (let i = 0; i <= 100; i++) assert.ok(countFor(i / 100, 150) <= 150)

// ---- the clock: over many hours it comes, stays, passes, and neither jumps nor lasts
for (const seed of [1, 2, 99]) {
  const c = new WeatherClock(seed)
  const moods = new Set<number>()
  let was = 0
  let there = 0
  let clear = 0
  let first = -1
  for (let t = 0; t < 7200; t += DT) {
    const before = c.phase
    c.step(DT, true)
    assert.ok(Math.abs(c.level - was) <= DT / TIMES.build * 1.51, `no jump at ${t}`)
    assert.ok(c.level >= 0 && c.level <= 1)
    if (c.phase === 'clear') assert.equal(c.level, 0)
    if (before !== 'build' && c.phase === 'build' && first < 0) first = t
    was = c.level
    if (c.level > 0) there += DT
    else clear += DT
    moods.add(c.mood)
  }
  assert.ok(Math.abs(first - TIMES.first) < 0.1)
  assert.equal(moods.size, 2)
  assert.ok(c.events > 40 && c.events < 90, `${c.events} in two hours`)
  assert.ok(there / (there + clear) > 0.3 && there / (there + clear) < 0.65, 'as much clear air as weather')
}
{
  // the same seed, the same weather; called off it is soon gone, and none sets out until it may
  const run = (seed: number): string => {
    const c = new WeatherClock(seed)
    const out: string[] = []
    for (let t = 0; t < 600; t += DT) {
      const { phase } = c
      c.step(DT, true)
      if (c.phase !== phase) out.push(`${t.toFixed(1)}${c.phase}${c.mood}`)
    }
    return out.join()
  }
  assert.equal(run(5), run(5))
  assert.notEqual(run(5), run(6))
  const c = new WeatherClock(3)
  for (let t = 0; t < 25; t += DT) c.step(DT, true)
  assert.equal(c.level, 1)
  for (let t = 0; t < TIMES.off + 0.1; t += DT) c.step(DT, false)
  assert.equal(c.phase, 'clear')
  for (let t = 0; t < 500; t += DT) c.step(DT, false)
  assert.ok(c.level === 0 && c.events === 1)
  c.hasten()
  c.step(DT, true)
  assert.equal(c.phase, 'build', 'switched on: it sets out at once')
}
for (let t = 0; t < 200; t += 0.1) assert.ok(gustAt(t) >= 0 && gustAt(t) <= 1)

// ---- the keeper: slow frames take from it, one hitch does not, and it tries again
{
  const k = new FrameKeeper()
  for (let i = 0; i < 600; i++) k.frame(1 / 60)
  k.frame(0.05)
  assert.equal(k.share, 1)
  for (let i = 0; i < 40; i++) k.frame(0.04)
  assert.equal(k.share, KEEPER.step)
  for (let i = 0; i < 2000; i++) k.frame(0.04)
  assert.equal(k.share, KEEPER.least)
  k.rest()
  assert.ok(k.share > KEEPER.least && k.share < 1)
}

// ---- the switch
{
  const kept = new Map<string, string>()
  const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
  const heard: boolean[] = []
  const s = new WeatherSetting((on) => heard.push(on), store)
  assert.ok(s.on, 'on to begin with')
  s.set(true)
  s.set(false)
  assert.equal(kept.get(SETTING_KEY), 'off')
  assert.ok(!new WeatherSetting(() => undefined, store).on)
  s.set(true)
  assert.deepEqual(heard, [false, true])
  const none = new WeatherSetting(() => undefined, () => { throw new Error('no storage') })
  none.set(false)
  assert.equal(none.on, false)
}

// ---- in a scene
const make = (o: Partial<WeatherOptions> = {}) => {
  const scene = new THREE.Scene()
  return { scene, w: new CityWeather(scene, { faction: 'flame', quality: 'low', seed: 4, particles: 1, calm: false, on: true, ...o }) }
}
const pass = (w: CityWeather, seconds: number, fair = true, dt = 1 / 60): void => {
  for (let t = 0; t < seconds; t += dt) w.update(dt, fair)
}
for (const faction of FACTION_IDS) for (const quality of ['low', 'medium', 'high'] as WeatherQuality[]) {
  const { scene, w } = make({ faction, quality })
  assert.equal(scene.children.length, 2, 'there from the start, for the city to compile')
  w.update(DT, true)
  assert.ok(!w.flakes.visible && !w.veils.visible, 'clear air costs nothing')
  pass(w, 25)
  const { flakes, veils, level } = w.info()
  assert.equal(level, 1)
  assert.deepEqual([flakes, veils], [BUDGET[quality].flakes, BUDGET[quality].veils])
  const { version } = w.flakes.material
  w.setParticles(0.35)
  pass(w, 6)
  assert.ok(Math.abs(w.info().flakes - countFor(0.35, BUDGET[quality].flakes)) <= 1)
  assert.equal(w.flakes.material.version, version, 'no shader is made anew')
  // up on the walls it blows away
  w.update(DT, false)
  assert.ok(w.flakes.visible, 'but not in one frame')
  pass(w, TIMES.off + 0.2, false)
  assert.ok(!w.flakes.visible && !w.over)
  scene.clear()
  assert.ok(w.over)
  w.dispose()
}
{
  const { scene, w } = make({ on: false })
  pass(w, 60)
  assert.equal(w.info().events, 0)
  w.setOn(true)
  pass(w, 11)
  assert.equal(w.info().level, 1)
  w.setOn(false)
  pass(w, 2)
  assert.ok(!w.flakes.visible)
  w.dispose()
  assert.equal(scene.children.length, 0)
}
{
  // Reduce motion: less of it, and slower. A slow phone: less of it.
  const calm = make({ calm: true }).w
  pass(calm, 25)
  assert.ok(calm.info().flakes < BUDGET.low.flakes / 2)
  const { w } = make()
  pass(w, 40, true, 0.04)
  assert.ok(w.info().flakes < BUDGET.low.flakes * 0.6, String(w.info().flakes))
  assert.ok(w.flakes.material.uniforms.uTime.value > calm.flakes.material.uniforms.uTime.value * 2)
}

console.log('city-weather-events: ok')
