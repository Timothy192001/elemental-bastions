// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/city-fast-travel/city-fast-travel.test.ts
// The stops in every faction's city, the wall walk against the real walls, the fade, the minimap's sign, and the city's
// walker taken up and down again. The page and the running game are lab/check.cjs.
import assert from 'node:assert/strict'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { CityNavigation, CityNavigator, cityMapFromLayout } from '../../bases/city-expansion/city-navigation/index.ts'
import { FACTION_IDS, makeRng } from '../../bases/core/index.ts'
import { mapOf } from '../../bases/integration/city-details/map.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseWalker, WALKER, noInput, type BaseCollider, type InteractionPoint } from '../../bases/walker/index.ts'
import { FADE, Fade, PIN, STOP_IDS, WALL, farTo, offWall, pinAt, pinHit, stopsOf } from './rules.ts'
import { CityTravel, LABEL, POST_ZONE } from './travel.ts'

let n = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
    n++
  } catch (e) {
    console.error(`FAIL ${name}`)
    throw e
  }
}

test('five stops in every city and view, each beside a signpost', () => {
  for (const f of FACTION_IDS) for (const view of ['outpost', 'city'] as const) {
    const nav = new CityNavigator(mapOf(planCityDetails(f), view, []))
    const stops = stopsOf(nav.places)
    assert.deepEqual(stops.map((s) => s.id), STOP_IDS)
    for (const s of stops) {
      if (!s.place) continue
      assert(nav.grid.canReach(s.x, s.z), `${f} ${view}: ${s.name} can be stood at`)
      assert(nav.posts.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 9.5), `${f} ${view}: a signpost by ${s.name}`)
    }
  }
  assert.equal(stopsOf([]).length, 1)
})

test('the wall walk is where the walls have one', () => {
  for (const f of FACTION_IDS) for (const [height, watchtowers, top] of [[5, 1, WALL.low], [9, 3, WALL.high]] as const) {
    const walls = buildCityPerimeter(perimeterFromLayout(starterBaseLayout(f, 1), { height, watchtowers, stairs: false, textureSize: 64, detail: 'lite' }))
    const decks = walls.walkways.filter((w) => w.kind === 'deck' && w.id.endsWith('/walk') && w.from.z === w.to.z && w.from.z > 0 && w.to.x > 0)
    assert.equal(Math.min(...decks.map((d) => d.from.x)) < WALL.minX - WALKER.radius, true)
    assert.equal(Math.max(...decks.map((d) => d.to.x)) > WALL.maxX + WALKER.radius, true)
    for (const d of decks) {
      assert.equal(d.from.y, top)
      assert(WALL.minZ - WALKER.radius >= d.from.z - d.width / 2 - 1e-6 && WALL.maxZ + WALKER.radius <= d.from.z + d.width / 2 + 1e-6, `${f}: within the deck`)
      // no hole between two stretches
      assert(d.to.x > WALL.maxX || decks.some((e) => Math.abs(e.from.x - d.to.x) < 0.01))
    }
    walls.dispose()
  }
  disposeFortressMaterials()
  assert.equal(offWall(WALL), 0)
  // every other stop counts as gone from up there
  for (const f of FACTION_IDS) for (const s of stopsOf(cityMapFromLayout(starterBaseLayout(f, 1)).places)) if (s.place) assert(offWall(s) > WALL.gone, s.name)
})

test('how far, and "Here"', () => {
  const [gate, , , , wall] = stopsOf(cityMapFromLayout(starterBaseLayout('stone', 1)).places)
  assert.equal(farTo(gate, gate, false), null)
  assert(farTo(gate, { x: 0, z: 0 }, false)! > 30)
  assert.equal(farTo(wall, { x: 30, z: 41 }, true), null)
  assert.notEqual(farTo(wall, WALL, false), null, 'under the wall one is not on it')
})

test('the fade moves once, in the dark, and shows a new picture before it lifts', () => {
  for (const calm of [false, true]) for (const dt of [1 / 120, 1 / 60, 0.1]) {
    let moved = 0
    const fade = new Fade(() => {
      moved++
      assert.equal(fade.phase, 'black')
    }, calm)
    let t = 0
    let dark = 0
    for (; fade.phase !== 'over' && t < 5; t += dt) {
      if (fade.phase === 'black') dark++
      assert.equal(moved, fade.phase === 'out' ? 0 : 1)
      fade.step(dt)
    }
    assert(dark >= 2)
    assert(t < 1.2, `${t}`)
    assert.equal(fade.step(dt), false)
  }
  assert(FADE.calm.out < FADE.out)
})

test('the sign keeps on the map and off the others', () => {
  const rng = makeRng(3)
  for (let i = 0; i < 3000; i++) {
    const others = Array.from({ length: 5 }, () => {
      const a = rng() * Math.PI * 2
      const r = rng() * 39
      return { x: Math.cos(a) * r, y: Math.sin(a) * r }
    })
    const pin = pinAt({ x: rng() * 70 - 35, z: rng() * 80 - 40 }, rng() * 6.3, 49, 48, others)
    assert(Math.hypot(pin.x, pin.y) <= 48 - PIN.sign, 'on the map')
    for (const o of others) assert(Math.hypot(o.x - pin.x, o.y - pin.y) >= PIN.apart - 1e-6)
    assert(pinHit(pin, pin.x, pin.y, others))
    assert(!pinHit(pin, others[0].x, others[0].y, others))
  }
  // from the plaza, looking north, it lies ahead and to the left (+x is west)
  const pin = pinAt({ x: 0, z: 0 }, 0, 49, 48, [])
  assert(pin.y < -20 && pin.x < -5)
})

// ---------- the city's own walker ----------
Object.assign(globalThis, { addEventListener() {}, removeEventListener() {} })

test('up on the wall and down again, whatever the city does meanwhile', () => {
  const keep = [BaseWalker.prototype.update, BaseWalker.prototype.setColliders, CityNavigation.prototype.setWaypoint]
  let walker: BaseWalker
  const travel = new CityTravel({
    here: () => true, reduceMotion: () => false, signs: () => [],
    warp: (x, z, yaw) => {
      Object.assign(walker.state, { x, z, yaw })
      walker.setColliders(house)
    },
  })
  const house: BaseCollider[] = [{ kind: 'box', minX: -5, maxX: 40, minZ: 39, maxZ: 43 }]
  const points: InteractionPoint[] = [
    { zoneId: 'war-gate', label: 'War Gate', x: 0, z: 37.5 }, { zoneId: 'signpost-1', label: 'Read Signpost', x: 0, z: 30, range: 2 },
  ]
  const used: string[] = []
  walker = new BaseWalker({ colliders: house, points, spawn: { x: 0, z: 29 }, groundAt: () => 0.25, onInteract: (z) => used.push(z) })
  const run = (s: number, ahead = 0, right = 0): void => {
    for (let t = 0; t < s; t += 1 / 60) walker.update(1 / 60, { ...noInput(), moveY: ahead, moveX: right, sprint: true })
  }
  run(0.1)
  assert.equal(walker.prompt?.label, LABEL, 'a signpost is a way to travel')
  walker.tap()
  assert.deepEqual(used, [], 'and does not open the map')

  travel['climb']()
  run(0.1)
  assert.equal(walker.groundY, WALL.low)
  assert.equal(walker.prompt?.zoneId, POST_ZONE, 'the way down is offered on arriving')
  for (const [a, r] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    run(6, a, r)
    assert(offWall(walker.state) < 0.02, 'nobody falls off')
  }
  const at = { x: walker.state.x, z: walker.state.z }
  // the city pushes whoever stands in its solids out of them, and hands out its solids again
  Object.assign(walker.state, { x: at.x, z: 38.4 })
  walker.setColliders(house)
  assert.deepEqual({ x: walker.state.x, z: walker.state.z }, at)
  // points handed back with another one added
  walker.interactions.setPoints([...walker.interactions['points'], { zoneId: 'monument', label: 'Monument', x: 5, z: 5 }])
  assert.deepEqual(walker.interactions['points'].map((p) => p.zoneId), [POST_ZONE])

  // the city itself moves the walker away (its map's Travel, the test hook)
  Object.assign(walker.state, { x: 0, z: 20 })
  walker.setColliders(house)
  run(0.1)
  assert.equal(walker.groundY, 0.25)
  assert.deepEqual(walker.interactions['points'].map((p) => p.zoneId), ['war-gate', 'signpost-1', 'monument'])
  Object.assign(walker.state, { x: 0, z: 36 })
  run(3, 1)
  assert(walker.state.z < 39, 'the walls are solid again')

  travel['climb']()
  travel.dispose()
  assert.equal(walker.groundY, 0.25)
  assert.deepEqual(walker.interactions['points'].find((p) => p.zoneId === 'signpost-1')?.label, 'Read Signpost')
  assert.deepEqual([BaseWalker.prototype.update, BaseWalker.prototype.setColliders, CityNavigation.prototype.setWaypoint], keep)
})

console.log(`city-fast-travel: ${n} passed`)
