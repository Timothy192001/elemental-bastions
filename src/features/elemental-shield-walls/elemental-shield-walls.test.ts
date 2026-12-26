// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/elemental-shield-walls/elemental-shield-walls.test.ts
// (npm test runs it through tests/elemental-shield-walls.vitest.ts)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { potAt } from '../../bases/integration/city-defense/raid-looks.ts'
import type { FirePot } from '../../bases/integration/city-defense/raid.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { COUNTER_FIRE, type CounterShot } from '../../bases/siege/counter-fire/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import { ShieldLook } from './look.ts'
import { FRONT, RaidShields, potHeight } from './raid.ts'
import { ShieldWalls, WALL, seen, shareOf, stateOf, wordOf } from './rules.ts'
import { SiegeShields } from './siege.ts'

const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) <= by

// ---- the clock and the words ----
{
  const s = new ShieldWalls()
  assert.deepEqual([stateOf(s), wordOf(s), shareOf(s)], ['ready', 'Raise shields', 1])
  assert.ok(s.call() && !s.call(), 'once')
  for (let i = 0; i < WALL.most; i++) assert.ok(s.add(i * 20, 0, 0, 0, 4, 3))
  assert.equal(s.add(0, 0, 0, 0, 4, 3), null, 'no more than were made')
  assert.deepEqual([stateOf(s), wordOf(s), shareOf(s)], ['on', `Shields up ${WALL.time} s`, 1])
  let t = 0
  while (s.left > 0) s.step(0.05), t += 0.05
  assert.ok(near(t, WALL.time, 0.06), `${t}`)
  assert.ok(s.list[0].on && seen(s.list[0]) > 0.9, 'it fades, it is not gone at once')
  s.step(WALL.fade + 0.05)
  assert.ok(s.list.every((w) => !w.on))
  assert.equal(stateOf(s), 'wait')
  assert.match(wordOf(s), /^Next in 1[78] s$/)
  assert.ok(!s.call() && shareOf(s) < 0.1)
  s.step(100)
  assert.ok(stateOf(s) === 'ready' && s.call())
}

// ---- what it stops ----
{
  const up = (yaw = 0): ShieldWalls => {
    const s = new ShieldWalls()
    s.call()
    s.add(10, 0, 20, yaw, 4, 3)
    s.step(0.5)
    return s
  }
  // (it looks along +z: they shoot from there)
  const s = up()
  assert.ok(s.stop(10, 1, 40, 10, 1, 10))
  assert.ok(near(s.at.x, 10) && near(s.at.z, 20) && near(s.at.lift, 1))
  assert.equal(s.stop(10, 1, 10, 10, 1, 40), false, 'our own shots go out through it')
  assert.equal(s.stop(10, 1, 40, 10, 1, 25), false, 'what falls short never comes to it')
  assert.equal(s.stop(14.2, 1, 40, 14.2, 1, 10), false, 'past its end')
  assert.equal(s.stop(10, 5, 40, 10, 5, 10), false, 'over it')
  assert.equal(s.stop(10, 1, 40, 10, 1, 10, 0, 0.5), false, 'not there yet')
  assert.equal(s.stop(10, 1, 40, 10, 1, 10, 0.7, 0.8), false, 'gone by before')
  assert.equal(s.list[0].left, WALL.stops - 1, 'and none of those cost it anything')
  for (let i = 1; i < WALL.stops; i++) assert.ok(s.stop(10, 1, 40, 10, 1, 10))
  assert.equal(s.stop(10, 1, 40, 10, 1, 10), false, 'a few, then it breaks')
  assert.deepEqual([s.left, stateOf(s), s.stopped], [0, 'wait', WALL.stops])
  // turned any way, the same holds
  for (let yaw = -3; yaw <= 3; yaw += 0.5) {
    const [x, z] = [Math.sin(yaw), Math.cos(yaw)]
    assert.ok(up(yaw).stop(10 + x * 9, 1, 20 + z * 9, 10 - x * 3, 1, 20 - z * 3), `${yaw}`)
    assert.ok(!up(yaw).stop(10 - x * 3, 1, 20 - z * 3, 10 + x * 9, 1, 20 + z * 9), `${yaw}`)
  }
  const early = new ShieldWalls()
  early.call()
  early.add(0, 0, 0, 0, 4, 3)
  assert.equal(early.stop(0, 1, 9, 0, 1, -9), false, 'nothing before it is up')
}

// ---- the defence of a base siege ----
const men = (role: 'vanguard' | 'ranged', n: number) => (id: string) => ({ id, troops: [{ role, tier: 1 as const, count: n }] })
const siege = (attacker: FactionId, defender: FactionId, seed = 7): SiegeMatch => new SiegeMatch({
  seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men('ranged', 6)), defenders: ['e', 'f', 'g'].map(men('vanguard', 6)),
  wallLevel: 2, turretLevel: 2, player: 'defender', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const STEP = 1 / 30
const go = (m: SiegeMatch, r: SiegeShields | null, s: number, each?: () => void): void => {
  for (let i = 0; i < Math.round(s / STEP) && !m.result; i++) {
    m.step(STEP)
    r?.step(STEP)
    each?.()
    m.events.length = 0
  }
}
const squads = (m: SiegeMatch, side: 'attack' | 'defend') => [...m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)

for (const [i, f] of FACTION_IDS.entries()) {
  const m = siege(FACTION_IDS[(i + 1) % 4], f)
  const { hit } = m.army
  let felt = 0
  m.onHero = (d) => void (felt += d)
  const own = m.onHero
  const r = new SiegeShields(m, () => 0)
  assert.equal(r.hold(), false, 'not in the walk-up')
  m.begin()
  go(m, r, 0.5)
  assert.ok(r.hold(), `${f}: they rise`)
  assert.equal(r.hold(), false, 'not again at once')
  const mine = squads(m, 'defend')
  assert.equal(r.walls.list.filter((w) => w.on).length, mine.length, 'one before each squad')
  // (they are on their way up to the ramparts, and it goes with them)
  go(m, r, 2, () => {
    for (const [k, b] of mine.entries()) {
      const w = r.walls.list[k]
      for (const s of b.q.members) assert.ok(s.z > w.z && Math.abs(s.x - w.x) < w.half + 0.8, `${f}: everybody is behind it`)
    }
  })
  // a bolt from the field, a blade, one of our own, the hero
  const s = mine[0].q.members[0]
  const lost = (id: number, x: number, z: number): number => {
    const v = m.army.soldier(id)!
    const was = v.hp
    m.army.hit(id, { damage: 5, knock: 0, fromX: x, fromZ: z, faction: null })
    const n = was - v.hp
    v.hp = was
    return n
  }
  const w = r.walls.list[0]
  assert.equal(lost(s.id, s.x, s.z - 14), 0, `${f}: the bolt is stopped`)
  assert.equal(w.left, WALL.stops - 1)
  assert.ok(lost(s.id, s.x, s.z - 1.5) > 0, 'a blade is not')
  assert.ok(lost(s.id, s.x, s.z + 14) > 0, 'nor what comes from behind')
  const foe = squads(m, 'attack')[0].q.members[0]
  assert.ok(lost(foe.id, foe.x, foe.z + 14) > 0, 'nor what strikes the enemy')
  m.hero = { x: s.x, z: s.z, yaw: 0, up: true }
  m.onHero(9, s.x, s.z - 14, 0)
  assert.equal(felt, 0, 'the hero behind it is safe too')
  m.onHero(9, s.x, s.z - 1.5, 0)
  assert.equal(felt, 9)
  // a bolt that was stopped is seen to end there, and is heard
  m.events.length = 0
  assert.equal(lost(s.id, s.x, s.z - 14), 0)
  m.events.push({ from: 'siege', e: { type: 'thrown', x: s.x, y: 1.4, z: s.z - 14, tx: s.x, ty: 0, tz: s.z, faction: 'flame' } as never })
  r.step(STEP)
  const e = m.events.find((h) => h.e.type === 'thrown')!.e as unknown as { tz: number }
  assert.ok(near(e.tz, r.walls.at.z) && near(e.tz, w.z, 0.5), 'it ends at the wall')
  assert.ok(m.events.some((h) => h.from === 'shield'))
  m.events.length = 0
  // a volley on its way through
  const shot: CounterShot = { source: 'soldiers', by: 'a1', faction: 'flame', turret: 't', count: 4, damage: 30, splash: 0, fromX: w.x, fromY: COUNTER_FIRE.soldier.hand, fromZ: w.z - 10, toX: w.x, toY: 1.5, toZ: w.z + 10, time: 1, left: 1 }
  m.counter.shots.push(shot)
  let flew = 0
  const was = w.left
  while (m.counter.shots.includes(shot) && flew < 1) {
    flew += STEP
    shot.left -= STEP
    r.step(STEP)
  }
  assert.ok(near(flew, 0.5, STEP * 1.5) && w.left === was - 1 && m.counter.spare.includes(shot), 'taken out of the air where the wall stands')

  m.stances.stance = 'sally'
  r.walls.wait = 0
  assert.equal(r.hold(), false, 'only while the order stands')
  m.stances.stance = 'lockdown'
  r.dispose()
  assert.ok(m.army.hit === hit && m.onHero === own, 'left as it was found')
}

{
  // squads on the ramparts under real fire: the same siege with the walls and without
  const taken = [false, true].map((on) => {
    const m = siege('flame', 'stone', 3)
    const r = new SiegeShields(m, () => 0)
    m.begin()
    go(m, r, 0.3)
    const mine = squads(m, 'defend')
    for (const [k, l] of (['center', 'left', 'right'] as const).entries()) assert.equal(m.send(mine[k].id, l, false), null)
    let hurt = 0
    const { hit } = m.army
    m.army.hit = (id, blow) => {
      const v = m.army.soldier(id)
      const was = v?.hp ?? 0
      const got = hit.call(m.army, id, blow)
      if (v && m.army.squadOf(v)?.side === 'defend') hurt += was - Math.max(0, v.hp)
      return got
    }
    let up = false
    // (called as the first bolts come, as somebody who plays would)
    go(m, r, 60, () => {
      if (!on || up || !hurt) return
      up = r.hold()
      if (up) for (const w of r.walls.list) if (w.on && w.lift > 3) assert.ok(w.z > FACE && w.y > 3, 'on the battlements, not before them')
    })
    if (on) assert.ok(up && r.walls.stopped >= 3, `${r.walls.stopped} stopped`)
    assert.ok(hurt > 0, 'they are shot at')
    // somebody laid theirs over it: it stays, and only passes on
    const theirs = m.army.hit
    r.dispose()
    assert.ok(m.army.hit === theirs)
    return { hurt, stopped: r.walls.stopped }
  })
  console.log(`ramparts under fire for a minute: ${taken.map((t) => `${t.hurt.toFixed(0)} health lost, ${t.stopped} stopped`).join(' | with one call ')}`)
}

// ---- the raid on the base ----
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}
const camera = { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } }

{
  // a pot is where the raid draws it
  const p: FirePot = { x: 3, z: 61, toX: -10, toZ: 43, toY: 4.5, t: 0, at: 'front-left-3' }
  for (p.t = 0; p.t < 1.7; p.t += 0.1) assert.ok(near(potHeight(p, p.t / 1.7), potAt(p).y, 1e-9))
}

for (const faction of FACTION_IDS) {
  const d = city(faction)
  const own = d.update
  const r = new RaidShields(d)
  const run = (s: number, each?: () => void): void => {
    for (let t = 0; t < s && !d.raid.over; t += 1 / 30) {
      d.update(1 / 30, { player: null, camera })
      each?.()
    }
  }
  run(0.5)
  assert.equal(r.hold(), false, 'on the ramparts nobody has told them to hold the gate')
  d.order('lockdown-gate')
  // whole waves: at the first pot in the air the order is given
  let calls = 0
  d.raid.sound()
  run(75, () => {
    if (d.raid.pots.length && r.hold()) calls++
  })
  assert.ok(calls >= 2 && r.walls.stopped >= 2, `${faction}: ${r.walls.stopped} pots in ${calls} calls`)
  assert.ok(r.walls.stopped <= calls * FRONT.middles.length * WALL.stops)
  // one at the yard is caught too, one at the far end of the front wall is not
  if (!d.raid.over) for (const [toX, toZ, stopped] of [[0, 10, true], [32, 43, false]] as const) {
    r.walls.wait = 0
    assert.ok(r.hold())
    d.raid.pots.length = 0
    run(0.5)
    const pot: FirePot = { x: 0, z: 61, toX, toZ, toY: 3, t: 0, at: 'nobody' }
    d.raid.pots.length = 0
    d.raid.pots.push(pot)
    let caught = false
    run(1.6, () => {
      if (!d.raid.pots.includes(pot)) caught = true
    })
    assert.equal(caught, stopped, `${faction}: to ${toX}, ${toZ}`)
  }
  console.log(`${faction}: ${calls} calls, ${r.walls.stopped} pots stopped`)
  r.dispose()
  assert.ok(d.update === own)
  d.dispose()
}

// ---- what is seen, and what a tick costs beside the hero's motion graph ----
{
  const m = siege('gale', 'tide')
  const r = new SiegeShields(m, () => 0)
  const look = new ShieldLook('tide')
  m.begin()
  go(m, r, 0.3)
  look.draw(r.walls, false)
  assert.equal(look.mesh.count, 0, 'nothing before the call')
  r.hold()
  r.step(0.5)
  look.draw(r.walls, false)
  assert.equal(look.mesh.count, squads(m, 'defend').length)
  const at = new THREE.Vector3(1, 1, 0)
  const to = new THREE.Matrix4()
  look.mesh.getMatrixAt(0, to)
  at.applyMatrix4(to)
  const w = r.walls.list[0]
  assert.ok(near(Math.abs(at.x - w.x), w.half, 1e-3) && near(at.y, w.y + w.tall, 1e-3) && near(at.z, w.z, 1e-3), 'drawn where it stops things')

  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const hero = new TestHero(fighter('water'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  const blow = { damage: 5, knock: 0, fromX: 0, fromZ: 0, faction: null }
  const s = squads(m, 'defend')[0].q.members[0]
  const TICKS = 600
  const run = (on: boolean): void => {
    for (let i = 0; i < TICKS; i++) {
      hero.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += hero.state.speed / 60
      rig.graph.update(1 / 60, input, place)
      if (!on) continue
      // (walls up all the time, and four bolts a second)
      if (r.walls.wait < WALL.again - 5) {
        r.walls.wait = 0
        r.hold()
        r.walls.step(0.5)
      }
      if (i % 15 === 0) {
        blow.fromX = s.x
        blow.fromZ = s.z - 14
        m.army.hit(s.id, blow)
        s.hp = s.maxHp
      }
      r.step(1 / 60)
      look.draw(r.walls, false)
      m.events.length = 0
    }
  }
  const cost = (on: boolean): number => {
    for (let i = 0; i < 12; i++) run(on)
    const kept: number[] = []
    // (the garbage man may come round in any one stretch: the middle one of several counts)
    for (let k = 0; k < 15; k++) {
      const heap = node.memoryUsage().heapUsed
      run(on)
      kept.push((node.memoryUsage().heapUsed - heap) / TICKS)
    }
    return kept.sort((a, b) => a - b)[7]
  }
  const alone = cost(false)
  const both = cost(true)
  console.log(`motion graph ${alone.toFixed(0)} bytes a tick, with the walls up ${both.toFixed(0)} (limit 6,000)`)
  assert.ok(both > 0 && both < 6000, `${both} bytes a tick`)
  look.dispose()
  r.dispose()
}
console.log('elemental shield walls: ok')
