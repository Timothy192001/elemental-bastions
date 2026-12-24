import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { WALLS, hitWall, insideWalls, makeSiegeWalls, wallBlocks } from '../../siege/walls/index.ts'
import { CrewGround, yardOf } from './crewGround.ts'
import { CityDamage, type CityDamageEvent } from './cityDamage.ts'
import { FIRE, FireSpread, fireBuildings, type FireBuilding } from './fireSpread.ts'
import { DAMAGE_STAGES, WALL_DAMAGE, WallDamage, stageOf } from './wallDamageStates.ts'

const process_env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const near = (a: number, b: number, by = 1e-6, what = ''): void => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`)
const house = (id: string, x: number, z = 0, burns = 1): FireBuilding => ({ id, x, z, halfX: 2, halfZ: 2, height: 4, burns })
/** Runs a city until `until` or `most` seconds; every event on the way. */
function run(c: CityDamage, most: number, until: (e: readonly CityDamageEvent[]) => boolean = () => false, dt = 1 / 30): { events: CityDamageEvent[]; t: number } {
  const events: CityDamageEvent[] = []
  let t = 0
  while (t < most) {
    const now = c.update(dt)
    events.push(...now)
    t += dt
    if (until(now)) break
  }
  return { events, t }
}
const isReady = (e: readonly CityDamageEvent[]): boolean => e.some((x) => x.type === 'ready')

// ---- stages ----
assert.deepEqual([1, 0.88, 0.6, 0.28, 0].map(stageOf), DAMAGE_STAGES, 'each line belongs to the worse stage')
assert.equal(WALL_DAMAGE.cracked, WALLS.crackedAt)
{
  const walls = makeSiegeWalls('gale', { hp: 1000 })
  const d = new WallDamage(walls)
  const seen: string[] = []
  // whoever strikes them: straight through the siege's own rules
  while (walls.parts[0].hp > 0) {
    hitWall(walls, 'war-gate', 60)
    for (const e of d.update(0.1)) seen.push(e.type === 'stage' ? e.to : e.type)
  }
  assert.deepEqual(seen, ['scarred', 'cracked', 'crumbling', 'breached', 'breach'])
  assert.equal(d.update(0.1).length, 0)
}

// ---- a gap is filled, shuts, blocks again, and can fall again ----
for (const id of ['front-left-2', 'left-3', 'war-gate']) {
  const walls = makeSiegeWalls('stone', { hp: 1000 })
  const solids = walls.solids.length
  const d = new WallDamage(walls)
  hitWall(walls, id, 1e6)
  hitWall(walls, 'back-2', 1e6)
  d.update(0)
  const o = walls.openings[0]
  assert.equal(o.id, id)
  assert.equal(wallBlocks(walls, o.x, o.z, 0.4), false)
  const p = d.record(id)!.part
  const all = d.workLeft(id)
  near(all, p.maxHp * (WALL_DAMAGE.closeWork + WALL_DAMAGE.mendTo[p.kind] - WALL_DAMAGE.closedAt))
  d.mend(id, p.maxHp * WALL_DAMAGE.closeWork * 0.5)
  near(d.record(id)!.closing, 0.5)
  near(d.workLeft(id), all - p.maxHp * WALL_DAMAGE.closeWork * 0.5)
  assert.equal(p.hp, 0)
  // somebody stands in it
  d.mend(id, 1e6, () => false)
  assert.equal(walls.openings.length, 2)
  assert.equal(p.hp, 0)
  const raw = d.mend(id, 10, () => true)
  assert.ok(raw.some((e) => e.type === 'state' && e.from === 'breached'))
  assert.deepEqual(d.update(0).map((e) => e.type), ['stage', 'closed'])
  assert.equal(wallBlocks(walls, o.x, o.z, 0.4), true)
  assert.equal(walls.stage, 2, 'another gap still stands open')
  d.mend(id, 1e6)
  near(p.hp, p.maxHp * WALL_DAMAGE.mendTo[p.kind])
  assert.equal(d.workLeft(id), 0)
  assert.deepEqual(d.mend(id, 100), [])
  assert.ok(d.record(id)!.patched > 0.7)
  d.mend('back-2', 1e6)
  assert.equal(walls.stage, 1, 'every way in is shut')
  assert.equal(walls.solids.length, solids)
  const again = hitWall(walls, id, 1e6).events.map((e) => e.type)
  assert.deepEqual(again, ['state', 'breach', 'stage2'])
  d.update(0)
  assert.equal(d.record(id)!.patched, 0)
  d.restoreAll()
  assert.ok(walls.parts.every((q) => q.hp === q.maxHp && q.state === 'intact'))
  assert.equal(walls.openings.length, 0)
}

// ---- fire ----
{
  // close ones catch, one after the other; one out of reach and one of stone never
  const f = new FireSpread([house('a', 0), house('b', 6), house('c', 12), house('far', 12 + 4 + FIRE.reach + 0.1), house('stone', 0, 6, 0)])
  f.ignite('a')
  const caught = f.update(400).flatMap((e) => (e.what === 'caught' ? [e.id + ' from ' + String(e.from)] : []))
  assert.deepEqual(caught, ['a from null', 'b from a', 'c from b'])
  assert.deepEqual(f.states.map((s) => s.phase), ['burnt', 'burnt', 'burnt', 'safe', 'safe'])
  f.ignite('a')
  assert.equal(f.burning().length, 0, 'nothing left to burn')
  f.restore()
  assert.ok(f.states.every((s) => s.left === 1 && s.phase === 'safe'))
}
{
  // downwind first; the same whatever the frames
  const at = (wind: { x: number; z: number }, dt: number): Record<string, number> => {
    const f = new FireSpread([house('w', -7), house('m', 0), house('e', 7)], { wind })
    f.ignite('m')
    const when: Record<string, number> = {}
    for (let t = 0; t < 120; t += dt) for (const e of f.update(dt)) if (e.what === 'caught') when[e.id] = Math.round(t * 10)
    return when
  }
  const still = at({ x: 0, z: 0 }, 0.1), east = at({ x: 1, z: 0 }, 0.1)
  assert.equal(still.w, still.e)
  assert.ok(still.e > east.e, 'the wind carries it')
  assert.ok(!(still.w > east.w), 'and not against it')
  const fine = at({ x: 1, z: 0 }, 1 / 144)
  assert.ok(Math.abs(fine.e - east.e) <= 2, 'at any frame rate')
}
{
  // water puts a blaze out before it is burnt down, and wet timber does not catch from the same heat
  const f = new FireSpread([house('a', 0)])
  f.ignite('a')
  f.update(20)
  assert.equal(f.state('a')!.phase, 'blazing')
  f.douseAt(3, 0, 4, 9)
  const e = f.update(0)
  assert.ok(e.some((x) => x.what === 'out'))
  assert.equal(f.state('a')!.fire, 0)
  assert.ok(f.state('a')!.left > 0.7)
  f.ignite('a', 0.6)
  assert.equal(f.state('a')!.fire, 0)
  // rain alone puts a young fire out
  const r = new FireSpread([house('a', 0)])
  r.rain = 1
  r.ignite('a')
  r.update(60)
  assert.equal(r.state('a')!.fire, 0)
  assert.ok(r.state('a')!.left > 0.6)
}

// ---- crews' ground: a way from every door to every part, round what stands there ----
for (const faction of FACTION_IDS)
  for (const seed of [1, 2, 3])
    for (const turned of [false, true]) {
      const { ground, homes } = yardOf(starterBaseLayout(faction, seed), turned)
      assert.equal(homes.length, 3)
      for (const h of homes)
        for (const [x, z] of [[0, 38], [-30, 38], [35, 0], [-35, -30], [10, -38]]) {
          const way = ground.route(h, { x, z })
          assert.ok(way, `${faction} ${seed}: a way`)
          let a = h
          for (const b of way!) {
            const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25)
            // (a home may stand closer to its door than a body wants)
            for (let i = 1; i <= n; i++) {
              const px = a.x + ((b.x - a.x) * i) / n, pz = a.z + ((b.z - a.z) * i) / n
              if (Math.hypot(px - h.x, pz - h.z) > 1) assert.ok(ground.free(px, pz), `${faction} ${seed}: ${px} ${pz}`)
            }
            a = b
          }
          assert.ok(Math.hypot(a.x - x, a.z - z) < 1.6)
        }
    }
{
  // shut in: no way
  const box = (x0: number, x1: number, z0: number, z1: number) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]
  assert.equal(new CrewGround({ minX: 0, maxX: 20, minZ: 0, maxZ: 10 }, [box(9, 11, -1, 11)]).route({ x: 3, z: 5 }, { x: 17, z: 5 }), null)
}

// ---- a whole break between waves ----
for (const faction of FACTION_IDS) {
  const c = new CityDamage({ faction, layout: starterBaseLayout(faction, 2), wallHp: 1000 })
  c.beginWave()
  assert.equal(c.report().ready, false)
  c.hitWall('front-left-2', 1e6)
  c.hitWall('war-gate', 1000)
  c.hitWall('left-4', 700)
  run(c, 8)
  assert.equal(c.report().crewsOut, 0, 'nobody mends in a wave')
  const before = c.report()
  assert.equal(before.openings.length, 1)
  c.endWave()
  assert.equal(c.report().ready, false)
  let far = 0
  const events: CityDamageEvent[] = []
  let t = 0
  for (; t < 180; t += 1 / 30) {
    const now = c.update(1 / 30)
    events.push(...now)
    for (const w of c.crews.workers) {
      assert.ok(insideWalls(w.x, w.z), 'they stay inside the walls')
      far = Math.max(far, w.walked)
    }
    if (isReady(now)) break
  }
  assert.ok(t < 75, `${faction}: a hard wave is mended in ${t.toFixed(0)} s`)
  if (process_env.VERBOSE) console.log(faction, t.toFixed(0))
  assert.ok(far > 15, 'they walked')
  const r = c.report()
  assert.ok(r.ready && r.openings.length === 0 && r.walls > before.walls && r.mended > 0.95, JSON.stringify(r))
  assert.equal(r.stages.breached + r.stages.crumbling + r.stages.cracked, 0)
  assert.ok(events.some((e) => e.type === 'closed' && e.id === 'front-left-2'))
  assert.ok(events.some((e) => e.type === 'stroke' && e.what === 'hammer'))
  assert.equal(events.filter((e) => e.type === 'ready').length, 1)
  assert.equal(run(c, 5).events.length, 0, 'then all is quiet')
}

// ---- the next wave comes too early: they run in, and what they did stays ----
{
  const c = new CityDamage({ faction: 'gale', wallHp: 1000 })
  c.beginWave()
  c.hitWall('front-right-2', 1e6)
  c.update(0.1)
  c.endWave()
  run(c, 90, (e) => e.some((x) => x.type === 'crew' && x.what === 'working'))
  run(c, 5)
  const closing = c.damage.record('front-right-2')!.closing
  assert.ok(closing > 0.05 && closing < 1)
  c.beginWave()
  const { t } = run(c, 40, () => c.crews.idle)
  assert.ok(t < 25, `in after ${t} s`)
  assert.ok(c.damage.record('front-right-2')!.closing >= closing)
  assert.ok(c.crews.workers.every((w) => w.task === 'indoors' && Math.hypot(w.x - c.crews.crews[w.crew].home.x, w.z - c.crews.crews[w.crew].home.z) < 1.5))
}

// ---- fires: the watch goes out in a wave while the walls hold, everybody afterwards; left alone it spreads ----
{
  const start = (o: { fireWatch?: number } = {}): CityDamage => {
    const c = new CityDamage({ faction: 'gale', wallHp: 1000, crews: o })
    c.beginWave()
    c.fire.ignite('stall-1')
    return c
  }
  const watched = start()
  const { events } = run(watched, 60, (e) => e.some((x) => x.type === 'fire' && x.what === 'out'))
  assert.ok(events.some((e) => e.type === 'fire' && e.what === 'out'), 'the fire watch puts it out')
  assert.ok(events.some((e) => e.type === 'stroke' && e.what === 'water'))
  assert.ok(watched.crews.crews.filter((c) => c.state !== 'indoors').length <= 1)
  const alone = start({ fireWatch: 0 })
  run(alone, 60)
  assert.ok(alone.report().fires > 1, 'left alone it goes from stall to stall')
  assert.equal(alone.fire.state('smithy')!.fire, 0, 'and not across the city')
  alone.endWave()
  run(alone, 120, isReady)
  assert.equal(alone.report().fires, 0)
  // with the wall down nobody goes out
  const open = start()
  open.hitWall('front-left-1', 1e6)
  run(open, 10)
  assert.equal(open.report().crewsOut, 0)
}

// ---- blows at a place, what goes first, a burning gate, the siege's own walls ----
{
  const c = new CityDamage({ faction: 'gale', wallHp: 1000 })
  const stall = fireBuildings(c.layout).find((b) => b.id === 'stall-2')!
  assert.equal(c.strike(stall.x, stall.z, 100, 'flame').part, null)
  c.strike(stall.x, stall.z, 100, 'flame')
  assert.ok(c.fire.state('stall-2')!.fire > 0)
  assert.equal(c.strike(0, 43.5, 100, 'flame').part, 'war-gate')
  c.hitWall('left-1', 500)
  c.hitWall('right-6', 900)
  c.fire.restore()
  c.prioritise('left-1')
  c.wave = 1
  const out = run(c, 2).events.flatMap((e) => (e.type === 'crew' && e.what === 'out' ? [e.job.id] : []))
  assert.equal(out[0], 'left-1')
  assert.ok(out.includes('right-6'))

  const walls = makeSiegeWalls('gale', { hp: 1000 })
  const shared = new CityDamage({ faction: 'gale', walls, buildings: [{ id: 'gatehouse', x: 0, z: 36, halfX: 3, halfZ: 2, height: 5, burns: 1 }], crews: { count: 0 } })
  hitWall(walls, 'war-gate', 50, 'flame')
  const e = run(shared, 25).events
  assert.ok(e.some((x) => x.type === 'fire' && x.what === 'caught' && x.from === 'war-gate'), 'a burning gate sets what stands behind it alight')
  assert.equal(walls.parts[0].burnLeft, 5, 'shared walls are not stepped here')
}
console.log('wall-damage-repair: ok')
