// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/upper-wall-tactics/upper-wall-tactics.test.ts
// The rules by themselves, then whole raids with ladders and without a picture (all four cities, about 20 s).
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { CANNON_SHELLS, RampartSpace, RampartWalker, WALL_ABILITIES, aimFrom, planRamparts } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { RAID, Raid, type RaidHost } from '../../bases/integration/city-defense/raid.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { BLAST, planBlast, readAim, worstThreat } from './aim-rules.ts'
import { poseOf } from './assault-looks.ts'
import { ASSAULT, type AssaultHost, WallAssault, offLine, pushOf } from './assault.ts'
import { LEAP, OVER, leapAt, planLeap, wayFrom } from './crossing.ts'
import plugin from './register.ts'
import { UpperWallTactics } from './tactics.ts'

const layout = starterBaseLayout('stone', 1)
const plan = planRamparts(layout)
const space = new RampartSpace(plan)
const FACE = layout.walls.outer.maxZ
const H = plan.height
const raidHost = (o: Partial<RaidHost> = {}): RaidHost => ({ onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined, ...o })

/** A raid by itself with ladders, in its `wave`th wave. */
function siege(wave = 2, o: Partial<AssaultHost> = {}) {
  const raid = new Raid(raidHost(), 3)
  const a = new WallAssault(raid, space, { defenders: () => [], onMan: () => undefined, onGate: () => undefined, ...o }, 3)
  const run = (seconds: number, until: () => boolean = () => false): boolean => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      if (until()) return true
      raid.update(1 / 30)
      a.step(1 / 30)
      for (const r of raid.raiders) assert.ok(Number.isFinite(r.x + r.y + r.z) && r.y >= 0, 'nobody falls out of the world')
    }
    return until()
  }
  for (let w = 1; w <= wave; w++) {
    raid.sound()
    run(0.1)
    while (w < wave && raid.phase === 'wave') {
      for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
      run(0.2)
    }
  }
  return { raid, a, run }
}

{
  // a crowd throw or a shell throws a ladder over at once, the lighter throw in two; any of them snaps a line
  for (const f of FACTION_IDS) {
    const [one, many] = WALL_ABILITIES[f]
    assert.ok(pushOf(one) > ASSAULT.rope.hold && pushOf(one) * 2 >= ASSAULT.ladder.hold, `${f}: ${one.name} ${pushOf(one)}`)
    assert.ok(pushOf(many) * (many.count ?? 1) + (many.roll ? pushOf(many) : 0) >= ASSAULT.ladder.hold, `${f}: ${many.name}`)
    assert.ok(pushOf(CANNON_SHELLS[f]) >= ASSAULT.ladder.hold, `${f}: cannon`)
  }
  assert.equal(offLine({ x: 0, y: 5, z: 3 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 0 }), 3)
  assert.equal(offLine({ x: 0, y: 14, z: 3 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 0 }), 5)
}

{
  // a ladder is carried up, stands, is climbed, and they come over: all of them blades the raid had already
  const men: number[] = []
  const { raid, a, run } = siege(2, { defenders: () => [{ id: 4, x: 0, y: H, z: plan.ring.z }], onMan: (id) => men.push(id) })
  assert.ok(a.works)
  const size = raid.remaining
  assert.ok(run(40, () => a.parties.some((p) => p.kind === 'ladder' && p.phase === 'set')), 'a ladder stands')
  assert.ok(raid.remaining < size, 'they come in place of others: nobody is added')
  const p = a.parties.find((q) => q.kind === 'ladder')!
  assert.ok(Math.abs(p.x) > 14 && Math.abs(p.x) < 24, 'clear of gatehouse and bastions')
  assert.ok(run(20, () => a.count().climbing > 0))
  const climber = raid.raiders.find((r) => a.stateOf(r) === 'climb')!
  let last = climber.y
  assert.ok(run(12, () => {
    if (a.stateOf(climber) === 'climb') {
      assert.ok(climber.y >= last - 1e-6 && climber.y - last < 0.2, 'up the rungs, never in one jump')
      last = climber.y
    }
    return a.stateOf(climber) === 'top'
  }))
  assert.equal(climber.y, H)
  assert.ok(climber.z < FACE && climber.z > FACE - 4)
  assert.ok(a.events.some((e) => e.type === 'breach'))
  assert.equal(worstThreat(a, raid.raiders, { x: 0, z: 41 })?.grave, true)
  assert.ok(run(25, () => men.length > 1), 'and they strike whoever holds the wall')
  assert.ok(men.every((id) => id === 4))
  // struck dead up there, they lie on the walk
  raid.hurt(climber.id, { damage: 1e5 })
  run(0.5)
  assert.ok(climber.y >= H - 1e-6)
  a.dispose()
  assert.ok(!Object.hasOwn(raid, 'act') && !Object.hasOwn(raid, 'part') && !Object.hasOwn(raid, 'lie'))
}

{
  // a blast at its foot throws it down: the climbers fall, are hurt, and go on by road
  const { raid, a, run } = siege(2)
  const onIt = () => raid.raiders.find((r) => a.stateOf(r) === 'climb' && r.y > 3 && a.parties.some((q) => q.kind === 'ladder' && q.x === r.x))
  assert.ok(run(60, () => !!onIt()))
  const climber = onIt()!
  const p = a.parties.find((q) => q.x === climber.x)!
  assert.equal(a.blast({ x: p.x + 12, y: 0, z: FACE + 2 }, 3, 9), false, 'too far off')
  assert.equal(a.blast(a.foot(p), 3, 0.6), false, 'it holds a light one')
  assert.equal(a.blast(a.foot(p), 3, 0.6), true, 'not two')
  assert.equal(p.phase, 'falling')
  assert.equal(a.toppled, 1)
  const { hp } = climber
  run(1.2, () => climber.y === 0)
  run(0.1)
  assert.equal(climber.y, 0)
  assert.ok(climber.hp < hp - 20, 'the fall hurts')
  assert.ok(climber.z >= RAID.gate - 0.41, 'outside')
  assert.equal(a.stateOf(climber), null)
  run(ASSAULT.fall)
  assert.ok(!a.parties.includes(p))
}

{
  // by hand from the wall: what hangs there goes, what has come over goes back
  const { raid, a, run } = siege(2)
  assert.ok(run(60, () => raid.raiders.some((r) => a.stateOf(r) === 'top')))
  const r = raid.raiders.find((o) => a.stateOf(o) === 'top')!
  const hero = { x: r.x + 2, y: H, z: plan.ring.z }
  assert.equal(planBlast(a, raid.raiders, { ...hero, x: r.x + 40 }), null)
  const hit = planBlast(a, raid.raiders, hero)!
  assert.ok(hit.raiders.includes(r))
  let z = r.z
  a.throwOff(r, BLAST.throw, 3)
  assert.ok(run(3, () => {
    assert.ok(Math.abs(r.z - z) < 0.6, 'over the battlement, not through it in one frame')
    z = r.z
    return r.y === 0
  }))
  assert.ok(r.z > FACE)
}

{
  // with nobody left on the wall they go for the gate's windlass: a raid always ends
  let gate = 0
  const { a, run } = siege(2, { onGate: (d) => (gate += d) })
  assert.ok(run(90, () => gate > 0))
  assert.ok(a.count().top > 0)
  // and the wave's end leaves nothing standing
  const s = siege(3)
  s.run(30, () => s.a.standing.length > 0)
  while (s.raid.phase === 'wave') {
    for (const r of s.raid.living) s.raid.hurt(r.id, { damage: 1e5 })
    s.run(0.2)
  }
  s.run(0.1)
  assert.equal(s.a.parties.length, 0)
}

{
  // the same seed, the same ladders
  const run = (): string => {
    const s = siege(3)
    s.run(25)
    return s.a.parties.map((p) => `${p.kind}${p.x.toFixed(2)}${p.phase}`).join()
  }
  assert.equal(run(), run())
}

{
  // carried flat, leaning when it stands, flat again when it has gone over
  const p = { id: 1, kind: 'ladder' as const, x: 17, phase: 'approach' as const, t: 0, hold: 1, recruits: 0, at: { x: 3, z: 80 } }
  const foot = { x: 17, z: 45 }
  assert.ok(poseOf(p, foot, -0.24).tilt > 1.5)
  assert.ok(Math.abs(poseOf({ ...p, phase: 'raise', t: ASSAULT.ladder.raise }, foot, -0.24).tilt + 0.24) < 1e-9)
  assert.equal(poseOf({ ...p, phase: 'set' }, foot, -0.24).y, 0)
  assert.ok(poseOf({ ...p, phase: 'falling', t: ASSAULT.fall }, foot, -0.24).tilt > 1.5)
}

{
  // the arc's words
  const q = { point: { x: 0, y: 0, z: 60 }, radius: 3, from: { x: 0, y: 7, z: 40 }, wait: 0, far: false, clear: true, foes: [], ladders: [] }
  assert.deepEqual([readAim(q).state, readAim(q).text], ['ready', '20 m · Clear'])
  const foes = [{ x: 1, z: 61 }, { x: 9, z: 60 }, { x: 0, z: 60, y: 6 }]
  assert.equal(readAim({ ...q, foes }).text, '20 m · 1 in the blast')
  assert.equal(readAim({ ...q, foes, wait: 1.2 }).text, '20 m · Ready in 2 s')
  assert.equal(readAim({ ...q, foes, far: true }).state, 'far')
  assert.equal(readAim({ ...q, foes, clear: false }).state, 'blocked')
  assert.equal(readAim({ ...q, foes, ladders: [{ foot: { x: 2, y: 0, z: 61 }, tip: { x: 2, y: 8, z: 59 } }] }).text, '20 m · Ladder + 1')
}

{
  // every throw can reach the foot of a ladder from the walk beside it and from the next bastion
  for (const f of FACTION_IDS) for (const ability of WALL_ABILITIES[f]) for (const [x, z] of [[14, 42], [12, 45]]) {
    const from = { x, y: 9, z: z - 5 }
    const aim = aimFrom(space, ability, { x, y: H, z }, { from, dir: { x: 18.9 - x, y: -9, z: 45.1 - from.z } })
    assert.ok(aim.clear && !aim.far, `${ability.name} from ${x}`)
  }
}

{
  // the leap: which way, clear of all masonry, no jump in it, and the walker goes on from where it ends
  const up = { x: 17, y: H, z: plan.ring.z }
  assert.equal(wayFrom(space, up, 0.3), 'road')
  assert.equal(wayFrom(space, up, 3), 'yard')
  assert.equal(wayFrom(space, { x: 9, y: 0, z: 30 }, 0), 'up')
  assert.equal(wayFrom(space, { x: 9, y: 0, z: 50 }, 0), 'up')
  assert.equal(wayFrom(space, { x: 0, y: 0, z: 41 }, 0), null, 'not under the vault')
  assert.equal(wayFrom(space, { x: 0, y: 0, z: 0 }, 0), null)
  assert.equal(wayFrom(space, { x: 37.9, y: H, z: 0 }, 0), null)
  const starts = [
    ...[-30, -19, -8, 0, 5, 9.6, 12, 17, 26, 33].flatMap((x) => [['road', { x, y: H, z: plan.ring.z }], ['yard', { x, y: H, z: plan.ring.z }]] as const),
    ...[-30, -8, 0, 9, 20].flatMap((x) => [['up', { x, y: 0, z: 34 }], ['up', { x, y: 0, z: 50 }]] as const),
    ['road', { x: 12, y: H, z: FACE + 1.5 }] as const,
  ]
  for (const [way, at] of starts) {
    const l = planLeap(space, at, way)!
    assert.ok(l, `${way} from ${at.x},${at.z}`)
    assert.ok(l.time < 2.2, `${way} from ${at.x}: ${l.time}`)
    const p = { x: 0, y: 0, z: 0 }
    let was = { ...at }
    for (let t = 0; t < l.time + 0.05; t += 1 / 60) {
      leapAt(l, t, p)
      assert.ok(!space.solidAt(p.x, p.y + OVER, p.z), `${way} from ${at.x}: through stone at ${t}`)
      assert.ok(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) < 0.5)
      was = { ...p }
    }
    assert.deepEqual(p, l.to)
    assert.equal(space.floorAt(p.x, p.z, p.y), p.y, 'on their feet')
    assert.equal(space.isUp(p.y), way === 'up')
    const w = new RampartWalker(space, { x: p.x, z: p.z, y: p.y })
    for (let i = 0; i < 20; i++) w.update(1 / 60, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, wheel: 0, sprint: false, interact: false } as never)
    assert.ok(Math.hypot(w.state.x - p.x, w.state.z - p.z) < 0.2 && Math.abs(w.state.y - p.y) < 0.01, `${way} from ${at.x}: stays put`)
  }
  const l = planLeap(space, up, 'road', [17])!
  assert.ok(Math.abs(l.to.x - 17) >= 1.5, "not onto somebody's ladder")
}

// ---- the whole of it ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']

function city(faction: FactionId): CityDefense {
  const l = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(l, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout: l, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

{
  // a hero leaps down and up in the raid's own frame, the arc shows from the wall alone, and all of it comes off again
  const d = city('flame')
  const t = new UpperWallTactics(d)
  const w = new RampartWalker(d.walls.space, { x: 9.6, z: 40.4, y: H })
  const frame = (n = 1, look = 0): void => {
    for (let i = 0; i < n; i++) {
      const was = { ...w.state }
      w.update(1 / 30, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, wheel: 0, sprint: false, interact: false } as never)
      d.update(1 / 30, { player: w.state, camera: { from: { x: w.state.x, y: w.state.y + 3, z: w.state.z - 5 }, dir: { x: Math.sin(look), y: -0.3, z: Math.cos(look) } } })
      assert.ok(Math.hypot(w.state.x - was.x, w.state.y - was.y, w.state.z - was.z) < 0.9, 'no step of it is a jump')
    }
  }
  frame()
  assert.ok(t.aim && t.info().works)
  assert.ok(t.act('leap'))
  frame()
  assert.equal(t.aim, null)
  frame(110)
  assert.ok(w.state.y < 0.01 && w.state.z > FACE && w.state.mv.grounded, 'down on the road')
  assert.equal(t.aim, null)
  assert.ok(t.act('leap'))
  frame(110)
  assert.ok(d.walls.space.isUp(w.state.y) && w.state.mv.grounded, 'and up again')
  assert.ok(t.aim)
  // a real throw at a ladder's foot, thrown by the module itself, throws it over
  d.raid.sound()
  for (let i = 0; i < 3000 && !t.assault.standing.length; i++) frame()
  const p = t.assault.standing[0]
  const foot = t.assault.foot(p)
  const spec = { ...WALL_ABILITIES.flame[0], source: 'player' as const, look: 'ember' as const, size: 0.4 }
  d.walls.shots.fire({ ...spec, damage: 90 }, { ...foot, y: 6 }, { x: 0, y: -10, z: 0 })
  for (let i = 0; i < 40; i++) frame()
  assert.equal(t.assault.toppled, 1)
  t.dispose()
  assert.ok(!Object.hasOwn(d, 'update'))
  assert.equal(d.group.getObjectByName('upper-wall-aim'), undefined)
  frame(5)
  d.dispose()
}

{
  // whole raids: a city left alone still falls, one well defended still holds, and no wave hangs
  const play = (faction: FactionId, well: boolean) => {
    const d = city(faction)
    const t = new UpperWallTactics(d)
    const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
    if (well) d.order('man-cannons')
    let gate = 1
    let top = 0
    for (let s = 0; s < 900 && !d.raid.over; s += 1 / 20) {
      if (well) {
        if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
        if (d.gate.portcullis.state === 'raised') d.portcullis()
        if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      }
      d.update(1 / 20, frame)
      gate = Math.min(gate, d.report().gate)
      top = Math.max(top, t.info().top)
    }
    const { phase, wave } = d.raid
    const men = d.report().men
    t.dispose()
    d.dispose()
    return { phase, wave, gate, top, men }
  }
  const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
  for (const f of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) {
    const alone = play(f, false)
    const well = play(f, true)
    console.log(f, 'alone', JSON.stringify(alone), 'well', JSON.stringify(well))
    assert.equal(alone.phase, 'lost', `${f}: a city nobody defends falls`)
    assert.ok(alone.wave >= 2 && alone.wave <= 4, `${f}: left alone it fell in wave ${alone.wave}`)
    assert.equal(well.phase, 'held', `${f}: well defended, it fell in wave ${well.wave}`)
  }
}

{
  // the plugin: nothing before a raid, nothing in a match, and a clean end
  assert.equal(plugin.id, 'upper-wall-tactics')
  let asked = 0
  const ctx = { mode: 'duel', hook: () => (asked++, null) } as never
  const off = plugin.mount!(ctx) as () => void
  plugin.update!(ctx, 0.016)
  assert.equal(asked, 0)
  plugin.update!({ mode: 'city', hook: () => null } as never, 0.016)
  plugin.onModeChange!(ctx, 'menu')
  off()
}
assert.ok(LEAP.rest > 0)
console.log('upper-wall-tactics ok')
