// Where the wall-archers stand, whom they shoot at, whole raids with them, and what they cost.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/defend-wall-archers/defend-wall-archers.test.ts
import assert from 'node:assert/strict'
import { flightClear } from '../../bases/city-expansion/wall-defense/ballistics.ts'
import { SOLDIER_ORDERS, planOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/defense.ts'
import type { FeatureContext } from '../types.ts'
import { WallArchers } from './archers.ts'
import { FRAME, city, play } from './lab/play.ts'
import { createWallArchers } from './register.ts'
import { ARCHERS, VOLLEY, canReach, markOf, pickOf, type Foe } from './rules.ts'

interface Node {
  gc?: () => void
  process?: { memoryUsage(): { heapUsed: number } }
  setTimeout(f: () => void, ms: number): void
}
const { gc, process: node, setTimeout: later } = globalThis as unknown as Node
function foe(id: number, x: number, z: number, more: Partial<Foe> = {}): Foe {
  return { id, x, y: 0, z, hp: 100, ...more }
}

{
  // whom: rams, then the nearest to the gate, and the same one until they fall
  const list = [foe(1, 0, 50), foe(2, 2, 47), foe(3, 0, 54, { breacher: true }), foe(4, 0, 46, { hp: 0 }), foe(5, 0, 46, { y: 6.5 })]
  assert.equal(markOf(list, 43, 12, 0)?.id, 3, 'the ram first')
  list[2].hp = 0
  assert.equal(markOf(list, 43, 12, 0)?.id, 2, 'neither the fallen nor who is up on the wall')
  assert.equal(markOf(list, 43, 12, 1)?.id, 1, 'they stay with the one they have')
  assert.equal(markOf([foe(1, 0, 60)], 43, 12, 0), null)
  const a = { x: 3, z: 42 }
  assert.equal(pickOf(a, list, 0, [])?.id, 2)
  assert.equal(pickOf(a, list, 0, [2])?.id, 1, 'one each while there are enough')
  assert.equal(pickOf(a, list, 0, [1, 2])?.id, 2)
  assert.equal(pickOf(a, list, 55, []), null)
  assert.equal(canReach(a, foe(1, 3, 42 + ARCHERS.range + 1)), false)
}

type Raider = CityDefense['raid']['raiders'][number]
interface Field {
  d: CityDefense
  a: WallArchers
  fired: { spec: unknown }[]
  at: (x: number, z: number, kind?: 'blade' | 'ram') => Raider
}

/** A raid with nobody in it yet: raiders are put there by hand, and only the archers move on. */
function field(faction: (typeof FACTION_IDS)[number]): Field {
  const d = city(faction)
  const a = new WallArchers(d)
  const fired: Field['fired'] = []
  const { fire } = d.walls.shots
  d.walls.shots.fire = (spec, from, v) => {
    fired.push({ spec })
    const most = (v.y + Math.sqrt(v.y * v.y + 2 * spec.gravity * (from.y - 0.9))) / spec.gravity
    assert.ok(flightClear(d.walls.space, from, v, spec.gravity, most), 'over all masonry')
    return fire.call(d.walls.shots, spec, from, v)
  }
  d.raid.sound()
  d.raid.update(0.1)
  const model = d.raid.raiders[0]
  d.raid.raiders.length = 0
  let id = 500
  const at: Field['at'] = (x, z, kind = 'blade') => {
    const r = { ...model, id: id++, kind, breacher: kind === 'ram', x, z, y: 0, vx: 0, vz: 0, hp: 1e4 }
    d.raid.raiders.push(r)
    return r
  }
  return { d, a, fired, at }
}

for (const f of FACTION_IDS) {
  const { d, a, fired, at } = field(f)
  const { plan } = d.walls.space
  assert.equal(a.men.length, ARCHERS.most)
  assert.ok(a.men.every((m) => d.walls.space.isUp(m.y) && plan.embrasures.some((e) => e.side === 'front' && e.x === m.x && e.z === m.z)), 'on the front wall, in its gaps')
  // whatever the garrison is told, nobody of it is sent where they stand
  for (const o of SOLDIER_ORDERS) for (const p of planOrder(o, d.walls.garrison.soldiers, plan, d.walls.cannons.list).posts)
    if (p.up) assert.ok(a.men.every((m) => Math.hypot(m.x - p.x, m.z - p.z) > ARCHERS.room), `${f} ${o}: a post in an archer's gap`)

  // nobody there: no volley
  const run = (s: number): void => { for (let t = 0; t < s; t += 1 / 30) a.update(1 / 30) }
  run(10)
  assert.equal(a.volleys, 0)

  // on the road: by themselves, of the city's element, each at a raider of their own, one after another
  const road = Array.from({ length: 8 }, (_, i) => at((i - 3.5) * 3, 68))
  run(1)
  assert.equal(a.volleys, 1)
  assert.equal(new Set(a.men.map((m) => m.foe?.id).filter(Boolean)).size, a.men.filter((m) => m.foe).length)
  run(1)
  assert.ok(fired.length >= 6 && fired.every((s) => s.spec === VOLLEY[f]), `${f}: ${fired.length} of 8 shot`)
  run(ARCHERS.every - 1)
  assert.equal(a.volleys, 2, 'and again when the time has come')

  // somebody at the gate: those over it shoot at them, the wings go on at the road
  const blade = at(1, 47)
  const targets = (): Map<number, number> => {
    while (a.men.some((m) => m.foe)) a.update(1 / 30)
    const n = a.volleys
    while (a.volleys === n) a.update(1 / 30)
    return new Map(a.men.filter((m) => m.foe).map((m) => [m.id, m.foe!.id]))
  }
  let who = targets()
  for (const m of a.men) if (who.has(m.id)) assert.equal(who.get(m.id) === blade.id, Math.abs(m.spot.x) < ARCHERS.inner, `${f}: archer at ${m.spot.x}`)
  // (the first of a volley has let go by the time it is looked at)
  assert.equal([...who.values()].filter((id) => id === blade.id).length, 3)
  // Volley Focus: all at one; a ram takes the mark
  a.focus = true
  who = targets()
  assert.deepEqual([...new Set(who.values())], [blade.id])
  assert.ok(who.size >= 6)
  const ram = at(-1, 52, 'ram')
  who = targets()
  assert.deepEqual([...new Set(who.values())], [ram.id])
  ram.hp = blade.hp = 0
  who = targets()
  assert.equal(new Set(who.values()).size, 1, 'nobody at the gate: one mark on the road')

  // nobody shoots with a raider beside them; nobody shoots once the raid is over
  a.focus = false
  const up = at(a.men[5].x, a.men[5].z - 1)
  up.y = a.men[5].y
  assert.ok(!targets().has(a.men[5].id))
  up.hp = 0
  assert.ok(targets().has(a.men[5].id))
  // one of the garrison is sent into their gap: they step aside, and come back
  const s = d.walls.garrison.soldiers[0]
  const m = a.men[2]
  s.post = { soldier: s.id, x: m.spot.x, z: m.spot.z, up: true, yaw: 0, stance: 'shoot' }
  run(2)
  assert.ok(Math.abs(Math.abs(m.x - m.spot.x) - ARCHERS.aside) < 0.05)
  s.post = null
  run(2)
  assert.ok(Math.abs(m.x - m.spot.x) < 0.05)
  assert.ok(road.length)
  d.raid.lose()
  const n = a.loosed
  run(10)
  assert.equal(a.loosed, n)
  d.dispose()
}

{
  // the arrows really strike: a man who stands on the road is hurt by nobody else here
  const { d, a, at } = field('stone')
  d.walls.garrison.soldiers.length = 0
  const r = at(0, 60)
  for (let t = 0; t < 12; t += 1 / 30) {
    d.update(1 / 30, FRAME)
    a.update(1 / 30)
  }
  assert.ok(r.hp < 1e4 - 5 * VOLLEY.stone.damage, `${1e4 - r.hp} damage`)

  // ---- what they cost a tick, a volley every 6.5 s in it ----
  if (gc && node) {
    for (let i = 0; i < 20; i++) at((i % 10) - 5, 55 + i)
    const { shots } = d.walls
    // (without the check that `field` lays over every arrow, which costs more than they do)
    delete (shots as Partial<typeof shots>).fire
    const measure = (): number => {
      gc()
      const was = node.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) {
        a.update(1 / 60)
        shots.flying.length = 0
      }
      return (node.memoryUsage().heapUsed - was) / 400
    }
    // (the first ones are the engine still compiling)
    for (let i = 0; i < 6; i++) measure()
    const bytes = Math.max(measure(), measure(), measure())
    console.log(`${bytes.toFixed(0)} bytes a tick`)
    assert.ok(bytes < 1000, `${bytes} bytes a tick`)
  }
  d.dispose()
}

for (const f of ['stone', 'gale'] as const) {
  // help, not a win: a city left alone still falls, one well held still stands
  for (const who of ['auto', 'focus'] as const) {
    const alone = play(f, 'alone', who)
    assert.equal(alone.phase, 'lost', `${f} ${who}: nobody helps, and it falls`)
    assert.ok(alone.wave >= 2 && alone.wave <= 4 && alone.hits > 40, `${f} ${who}: wave ${alone.wave}, ${alone.hits} hits`)
  }
  assert.equal(play(f, 'well', 'auto').phase, 'held', f)
}

{
  // the plugin: one watch a raid, a new one for the next, none outside the city
  const made: string[] = []
  class Watch {
    readonly raid: CityDefense
    constructor(raid: CityDefense) {
      this.raid = raid
      made.push('on')
    }
    update(): void {}
    dispose(): void {
      made.push('off')
    }
  }
  const plugin = createWallArchers(() => Promise.resolve({ ArcherWatch: Watch, forget: () => void made.push('forget') }))
  let raid: unknown = null
  const ctx = { mode: 'menu', hook: () => raid } as unknown as { mode: string } & FeatureContext
  const undo = plugin.mount!(ctx) as () => void
  plugin.update!(ctx, 0.1)
  Object.assign(ctx, { mode: 'city' })
  plugin.update!(ctx, 0.1)
  await new Promise<void>((r) => later(r, 0))
  plugin.update!(ctx, 0.1)
  assert.deepEqual(made, [])
  raid = { group: { parent: {} } }
  plugin.update!(ctx, 0.1)
  plugin.update!(ctx, 0.1)
  assert.deepEqual(made, ['on'])
  raid = { group: { parent: {} } }
  plugin.update!(ctx, 0.1)
  assert.deepEqual(made, ['on', 'off', 'on'])
  plugin.onModeChange!(ctx, 'base')
  assert.ok(plugin.now, 'a base screen over the raid does not end it')
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(plugin.now, null)
  assert.deepEqual(made.slice(3), ['off', 'forget'])
  undo()
}
console.log('defend wall-archers: ok')
