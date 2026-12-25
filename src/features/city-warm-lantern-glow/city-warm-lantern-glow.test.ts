// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-warm-lantern-glow/city-warm-lantern-glow.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { atmosphereLook, type CityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import type { FeatureContext } from '../types.ts'
import { flameDrop, ironwork } from './ironwork.ts'
import { TOWERS, towerPanes } from './panes.ts'
import plugin from './register.ts'
import { CHANNELS, FlickerPool, LIGHTING, litAt, LOOKS, markOf, planLanterns } from './rules.ts'

/** Nobody walks into a lantern: its foot stays over this (m). */
const HEAD_ROOM = 2.3

// lit with the hour: dark at midday, a few in the golden hour, all of them at night, and never one that goes out on the way
{
  const marks = Array.from({ length: 21 }, (_, i) => markOf(i / 20))
  const burning = (lamps: number): number => marks.reduce((n, m) => n + litAt(lamps, m), 0) / marks.length
  for (const f of FACTION_IDS) {
    const at = (t: Parameters<typeof atmosphereLook>[1]): number => burning(atmosphereLook(f, t).lamps)
    assert.equal(at('midday'), 0, `${f}: nothing burns at midday`)
    assert.ok(at('goldenHour') > 0.05 && at('goldenHour') < 0.4, `${f}: a few in the golden hour, ${at('goldenHour')}`)
    assert.ok(at('twilight') > 0.9, `${f}: nearly all at twilight`)
    assert.equal(at('night'), 1, `${f}: all at night`)
  }
  let was = 0
  for (let k = 0; k <= 1.0001; k += 0.02) {
    assert.ok(burning(k) >= was - 1e-12, 'brighter as it grows darker')
    was = burning(k)
  }
}

// the flicker: a fixed pool, subtle, never still, not all alike, and calmer for who asks
{
  const pool = new FlickerPool()
  const calm = new FlickerPool(true)
  const { level } = pool
  let least = 2
  let most = 0
  let swing = 0
  let step = 0
  let before = level[0]
  for (let i = 0; i < 6000; i++) {
    pool.update(1 / 60)
    calm.update(1 / 60)
    for (const v of level) {
      least = Math.min(least, v)
      most = Math.max(most, v)
    }
    for (const v of calm.level) swing = Math.max(swing, Math.abs(v - 1))
    if (i) step = Math.max(step, Math.abs(level[0] - before))
    before = level[0]
  }
  assert.equal(pool.level, level, 'the same numbers, written over')
  assert.equal(level.length, CHANNELS)
  assert.ok(least > 0.7 && most < 1.15 && most - least > 0.1, `${least}..${most}`)
  assert.ok(step < 0.04, `no jumps from frame to frame: ${step}`)
  assert.ok(swing < 0.06, `calm: ${swing}`)
  assert.ok(new Set(level).size === CHANNELS)
}

// warm in every city, and the plan is the same every time and hangs over people's heads
for (const f of FACTION_IDS) {
  for (const hex of [LOOKS[f].fire, LOOKS[f].room]) {
    const c = new THREE.Color(hex)
    assert.ok(c.r > c.g && c.g > c.b, `${f}: warm light`)
  }
  const city = planCityDetails(f)
  const wall = { x: 7, y: 4, z: 40, yaw: Math.PI }
  const plan = planLanterns(city.places.fires, [wall], 1)
  assert.deepEqual(planLanterns(city.places.fires, [wall], 1), plan)
  assert.equal(plan.crooks.length, city.places.fires.filter((p) => p.kind === 'lantern').length)
  assert.ok(plan.chains.length >= 2, `${f}: ${plan.chains.length} chains over the avenue`)
  const { tall, cap } = LOOKS[f]
  for (const l of plan.lanterns) {
    assert.ok(l.y - 0.12 - cap - tall - 0.13 > HEAD_ROOM, `${f}: a lantern at ${l.y}`)
    assert.ok(l.channel >= 0 && l.channel < CHANNELS && l.mark >= LIGHTING.first && l.mark <= LIGHTING.last)
  }
  const g = ironwork(f, plan)
  const at = g.getAttribute('position')
  assert.ok(at.count / 3 < 60000, `${f}: ${at.count / 3} triangles`)
  for (let i = 0; i < at.count * 3; i++) if (!Number.isFinite(at.array[i])) throw new Error(`${f}: a corner nowhere`)
  assert.ok(flameDrop(LOOKS[f]) > 0.12 + cap && flameDrop(LOOKS[f]) < 0.12 + cap + tall, 'the flame is inside its cage')
  g.dispose()
}

// in the real cities
const { build } = CityWorld.prototype
const ctx = { mode: 'city' } as unknown as FeatureContext
for (const faction of FACTION_IDS) {
  const cleanup = plugin.mount!(ctx)!
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'night' })
  const lights = (): number => {
    let n = 0
    world.scene.traverse((o) => { if (o instanceof THREE.Light) n++ })
    return n
  }
  try {
    assert.ok(await world.build(async () => {}))
    const made = plugin.lanterns!
    assert.ok(made, `${faction}: hung`)
    assert.equal(made.group.parent, world.scene)
    made.group.traverse((o) => assert.ok(!(o instanceof THREE.Light), 'no light source: it would compile the whole city again'))
    const all = lights()
    const { air } = world as unknown as { air: CityAtmosphere }

    const shown = (): THREE.Mesh[] => {
      const out: THREE.Mesh[] = []
      made.group.traverseVisible((o) => { if (o instanceof THREE.Mesh) out.push(o) })
      return out
    }
    const cost = (): number => shown().reduce((n, m) => n + (m.castShadow ? 2 : 1), 0)
    plugin.update!(ctx, 1 / 60)
    assert.equal(shown().length, 2, 'by night: ironwork and glow')
    const camp = made.info()
    assert.ok(camp.lanterns >= 20 && camp.panes > 10, `${faction} outpost: ${JSON.stringify(camp)}`)

    // the panes lie on the houses' own glass, and the lanterns by the gate on its wall
    for (const view of ['outpost', 'city'] as const) {
      if (view === 'city') world.switchView('city', { x: 0, z: 17 })
      plugin.update!(ctx, 1 / 60)
      assert.equal(shown().length, 2, `${view}: only the district that is walked`)
      const { lanterns, panes } = made.info()
      if (view === 'city') assert.ok(panes > camp.panes, `${faction}: more windows in the city, ${panes}`)
      const glow = shown().find((m) => m.name === 'warm-lantern-glow')!
      const card = glow.geometry.getAttribute('aCard')
      const at = glow.geometry.getAttribute('position')
      let flames = 0
      let glass = 0
      let gate = 0
      for (let i = 0; i < card.count; i++) {
        const kind = card.getX(i)
        if (kind === 0) {
          flames++
          if (at.getZ(i) > 28) gate++
        } else if (kind === 3) glass++
      }
      assert.equal(flames, lanterns * 4)
      assert.ok(glass >= panes * 3)
      assert.equal(gate, 16, `${faction} ${view}: two by the War Gate inside and two outside`)
      for (const m of shown()) for (const a of Object.values(m.geometry.attributes)) for (const v of a.array) if (!Number.isFinite(v)) throw new Error(`${faction} ${view}: ${v} in ${m.name}`)
    }

    // the towers of the upper wards still stand where their windows are lit: each pane lies in its dark recess
    const wards = world.scene.getObjectByName('city')!
    const ray = new THREE.Raycaster()
    const from = new THREE.Vector3()
    const back = new THREE.Vector3()
    const lit = towerPanes(world.plan.seed)
    assert.ok(lit.length > TOWERS.length * 2)
    wards.updateMatrixWorld(true)
    if (faction === 'gale') for (const p of lit.filter((_, i) => i % 9 === 0)) {
      const aside = p.half.w * 0.6
      from.copy(p.middle).addScaledVector(p.normal, 0.5)
      from.x += p.normal.z * aside
      from.z -= p.normal.x * aside
      ray.set(from, back.copy(p.normal).negate())
      const deep = ray.intersectObject(wards, true)[0]?.distance ?? 99
      assert.ok(deep > 0.5 && deep < 0.65, `a recess behind the pane at ${p.middle.toArray().map(Math.round)}: ${deep}`)
    }

    // by day nothing shines, and only the ironwork is drawn
    world.setTime('midday', 0)
    air.update(0.02, { x: 0, y: 2, z: 17 })
    plugin.update!(ctx, 1 / 60)
    assert.equal(shown().length, 1)

    // never over the four calls it may cost, with sun shadows
    for (const m of made.group.getObjectsByProperty('name', 'warm-lantern-iron')) m.castShadow = true
    world.setTime('night', 0)
    air.update(0.02, { x: 0, y: 2, z: 17 })
    plugin.update!(ctx, 1 / 60)
    assert.ok(cost() <= 4, `${cost()} draw calls`)
    assert.equal(lights(), all)

    // everything is let go of, once, whoever goes first: the city, the mode or the feature
    let freed = 0
    const owned = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    made.group.traverse((o) => {
      if (o instanceof THREE.Mesh) owned.add(o.geometry).add(o.material)
    })
    assert.equal(owned.size, 6, 'two districts of two geometries, two shared materials')
    for (const o of owned) o.addEventListener('dispose', () => { freed++ })
    if (faction === 'stone') world.dispose()
    else if (faction === 'tide') cleanup()
    else plugin.onModeChange!(ctx, 'menu')
    assert.equal(freed, 6, `${faction}: all of it freed`)
    assert.equal(world.scene.getObjectByName('city-warm-lantern-glow'), undefined)
    plugin.update!(ctx, 1 / 60)
    plugin.onModeChange!(ctx, 'menu')
    assert.equal(freed, 6)
    assert.equal(plugin.lanterns, null)
  } finally {
    cleanup()
    world.dispose()
  }
  assert.equal(CityWorld.prototype.build, build, 'the city builds as it did')
}

console.log('warm lanterns: ok')
