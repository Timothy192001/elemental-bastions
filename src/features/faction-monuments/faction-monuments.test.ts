// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/faction-monuments/faction-monuments.test.ts
// The blessings and what fights make of them, the monuments' shapes, and the city's walker with a monument in its way.
// The running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import { RAID, Raid } from '../../bases/integration/city-defense/raid.ts'
import type { HeroEdge } from '../../bases/integration/stage2/index.ts'
import { distanceToPolygon, starterBaseLayout } from '../../bases/layout/index.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { BaseWalker, noInput, type InteractionPoint } from '../../bases/walker/index.ts'
import { BLESSINGS, Book, STORE_KEY, TRIAL2, blend, type Store } from './blessings.ts'
import { CityMonument } from './city.ts'
import { Fights, PRACTICE, blessRaid, boonFor, type RaidParts } from './fights.ts'
import { buildMonument, heightOf } from './monuments.ts'
import { NEAR, REACH, SPOT, ZONE, footing } from './place.ts'
import plugin from './register.ts'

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
const near = (a: number, b: number, why?: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${why ?? ''} ${a} is not ${b}`)
const shelf = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>()
  return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v), removeItem: (k) => void all.delete(k) }
}
const EDGE: HeroEdge = { health: 1.2, dealt: 1.1, taken: 0.9, speed: 1.05, heal: 1.3, locked: ['tidalRush'] as unknown as HeroEdge['locked'] }

// ---- the blessings

test('each faction gives its own, always for the better and never by much', () => {
  assert.equal(new Set(FACTION_IDS.map((f) => BLESSINGS[f].name)).size, 4)
  for (const f of FACTION_IDS) {
    const { hero, wall } = BLESSINGS[f]
    assert.ok(Object.keys(hero).length > 0 && Object.keys(wall).length > 0, f)
    for (const [k, v] of Object.entries(hero)) assert.ok(k === 'taken' ? v < 1 && v >= 0.8 : v > 1 && v <= (k === 'heal' ? 2 : 1.2), `${f} ${k} ${v}`)
  }
})

test('what a person reads is what the numbers say', () => {
  const pct = (v: number): string => `${Math.round(Math.abs(v - 1) * 100)}%`
  for (const f of FACTION_IDS) for (const v of Object.values(BLESSINGS[f].hero)) assert.ok(BLESSINGS[f].heroLine.includes(pct(v)), `${f}: ${pct(v)}`)
  assert.ok(TRIAL2.line.includes(pct(TRIAL2.hero.health!)))
  assert.ok(BLESSINGS.flame.wallLine.includes(pct(BLESSINGS.flame.wall.dealt!)) && BLESSINGS.stone.wallLine.includes(pct(BLESSINGS.stone.wall.walls!)))
})

test('it comes on top of what the hero has, or of nothing', () => {
  const b = blend(EDGE, { dealt: 1.15, taken: 0.5 })
  near(b.dealt, 1.1 * 1.15)
  near(b.taken, 0.45)
  near(b.health, 1.2)
  assert.deepEqual(b.locked, EDGE.locked)
  assert.deepEqual(blend(null, { speed: 1.12 }), { health: 1, dealt: 1, taken: 1, speed: 1.12, heal: 1, locked: [] })
})

test('one is held at a time, over a reload, until it is spent', () => {
  const s = shelf()
  const book = new Book(s)
  assert.equal(book.held, null)
  assert.equal(book.take('tide'), true)
  assert.equal(book.take('tide'), false)
  assert.equal(new Book(s).held, 'tide')
  assert.equal(book.take('gale'), true)
  assert.equal(new Book(s).held, 'gale')
  book.spend()
  assert.equal(new Book(s).held, null)
  for (const junk of ['toString', '__proto__', '{}', '']) {
    s.setItem(STORE_KEY, junk)
    assert.equal(new Book(s).held, null, junk)
  }
  const no = (): never => { throw new Error('no storage') }
  const bare = new Book({ getItem: no, setItem: no, removeItem: no })
  bare.take('flame')
  assert.equal(bare.held, 'flame')
})

// ---- the next match

const stageOf = (own: HeroEdge | null): { own: HeroEdge | null; begun: number; started(l: never): boolean; readonly edge: HeroEdge | null } => ({
  own, begun: 0,
  started() { this.begun++; return true },
  get edge() { return this.own },
})
const matchOf = (own: HeroEdge | null, held: FactionId | null, m: { mode: string; defending: boolean }) => {
  const stage = stageOf(own)
  const book = new Book(null)
  if (held) book.take(held)
  const told: string[] = []
  const fights = new Fights(stage, book, { match: () => m, tell: (f, line) => void told.push(`${f} ${line}`) })
  return { stage, book, fights, told, start: () => stage.started(null as never) }
}

test('only duels and the defense of the base are blessed', () => {
  for (const mode of ['duel', 'trial', 'trial2']) assert.ok(boonFor('flame', { mode, defending: false }), mode)
  assert.equal(boonFor('flame', { mode: 'trial2', defending: false }), TRIAL2)
  for (const mode of ['siege', 'conquest', 'stand', 'assault', PRACTICE]) assert.equal(boonFor('flame', { mode, defending: false }), null)
  assert.ok(boonFor('flame', { mode: 'siege', defending: true }))
})

test('a duel: at work from its first question, used up as it is fought, over with the match', () => {
  const { stage, book, fights, told, start } = matchOf(null, 'flame', { mode: 'duel', defending: false })
  assert.equal(stage.edge, null, 'not before a match')
  assert.equal(start(), true)
  assert.equal(stage.begun, 1)
  near(stage.edge!.dealt, 1.15)
  assert.equal(stage.edge, stage.edge, 'worked out once')
  fights.match('intro')
  assert.equal(book.held, 'flame', 'leaving during the intro costs nothing')
  fights.match('play')
  fights.match('play')
  assert.equal(book.held, null)
  assert.deepEqual(told, [`flame ${BLESSINGS.flame.heroLine}`])
  near(stage.edge!.dealt, 1.15, 'to the end of this match')
  start()
  assert.equal(stage.edge, null, 'and not in the next')
})

test('another mode leaves it for later; one taken in mid-match waits for the next', () => {
  const m = { mode: 'conquest', defending: false }
  const { stage, book, fights, start } = matchOf(EDGE, 'gale', m)
  start()
  assert.equal(stage.edge, EDGE)
  fights.match('play')
  assert.equal(book.held, 'gale')
  m.mode = 'duel'
  assert.equal(stage.edge, EDGE)
  start()
  near(stage.edge!.speed, 1.05 * 1.12)
  fights.end()
  assert.equal(stage.edge, EDGE)
  assert.equal(book.held, 'gale')
})

test('taken away, the door is as it was', () => {
  const { stage, fights, start } = matchOf(EDGE, 'stone', { mode: 'duel', defending: false })
  start()
  assert.notEqual(stage.edge, EDGE)
  fights.dispose()
  assert.equal(stage.edge, EDGE)
  stage.own = null
  assert.equal(stage.edge, null)
  start()
  assert.equal(stage.edge, null)
  assert.equal(stage.begun, 2)
})

// ---- the next defense

const raidOf = (): RaidParts & { raid: Raid; hits: number[]; parts: { hp: number; maxHp: number }[] } => {
  const hits: number[] = []
  const parts = [{ hp: 50, maxHp: 100 }, { hp: 0, maxHp: 100 }, { hp: 100, maxHp: 100 }]
  const raid = new Raid({ onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined }, 3)
  class City { walls = { parts }; hitWall(_id: string, d: number): void { hits.push(d) } update(): void { /* its own */ } }
  return { raid, city: new City() as unknown as RaidParts['city'], hits, parts }
}
const firstMan = (raid: Raid) => {
  raid.sound()
  for (let i = 0; i < 200 && !raid.living.some((r) => r.kind !== 'ram'); i++) raid.update(0.25)
  return raid.living.find((r) => r.kind !== 'ram')!
}

test('on the walls each does what it says', () => {
  const blow = { damage: 1, knock: 2, dirZ: 1 }
  for (const f of FACTION_IDS) {
    const { raid, city, hits, parts } = raidOf()
    const man = firstMan(raid)
    const undo = blessRaid({ raid, city }, BLESSINGS[f].wall)
    const { hp, vz } = man
    raid.hurt(man.id, blow)
    near(hp - man.hp, f === 'flame' ? 1.15 : 1, f)
    near(man.vz - vz, f === 'gale' ? 3 : 2, f)
    assert.equal(man.burn > 0, f === 'flame')
    assert.equal(man.slow > 0, f === 'gale')
    const pushed = man.hp
    raid.hurt(man.id, { damage: 0, knock: 1 })
    near(man.hp, pushed)
    city.hitWall('gate' as never, 10, undefined as never)
    near(hits[0], f === 'stone' ? 8 : 10, f)
    city.update(4)
    near(parts[0].hp, f === 'tide' ? 51 : 50, f)
    assert.deepEqual([parts[1].hp, parts[2].hp], [0, 100], 'the fallen stay down, the whole stay whole')
    undo()
    const now = man.hp
    raid.hurt(man.id, blow)
    near(now - man.hp, 1)
    for (const [o, k] of [[raid, 'hurt'], [city, 'hitWall'], [city, 'update']] as const) assert.ok(!Object.hasOwn(o, k), k)
  }
})

test('a raid uses it up when the first wave comes, and keeps it to its end', () => {
  const { book, fights, told } = matchOf(null, 'stone', { mode: 'city', defending: false })
  const { raid, city, hits } = raidOf()
  fights.defense(null)
  fights.defense({ raid, city })
  assert.equal(book.held, 'stone', 'looking at the walls costs nothing')
  firstMan(raid)
  assert.ok(raid.wave === 1 && RAID.waves > 1)
  const same = { raid, city }
  fights.defense(same)
  fights.defense(same)
  assert.equal(book.held, null)
  assert.deepEqual(told, [`stone ${BLESSINGS.stone.wallLine}`])
  city.hitWall('gate' as never, 10, undefined as never)
  near(hits[0], 8)
  assert.equal(fights.active, 'stone')
  fights.defense(null)
  city.hitWall('gate' as never, 10, undefined as never)
  near(hits[1], 10)
})

// ---- the monuments

const meshes = (o: THREE.Object3D): THREE.Mesh[] => {
  const all: THREE.Mesh[] = []
  o.traverse((c) => { if (c instanceof THREE.Mesh) all.push(c) })
  return all
}

test('each is a landmark of its faction: tall, on its own ground, cheap to draw', () => {
  for (const f of FACTION_IDS) {
    const m = buildMonument(f)
    const box = new THREE.Box3()
    let tris = 0
    let lights = 0
    m.group.traverse((o) => { if (o instanceof THREE.Light) lights++ })
    assert.equal(lights, 0, 'a light would have every shader made again')
    const seen = meshes(m.group).filter((o) => (o.material as THREE.Material).name !== 'monument-ring')
    const v = new THREE.Vector3()
    for (const t of [0, 1.3, 4]) {
      m.update(t)
      m.group.updateMatrixWorld(true)
      for (const o of seen) {
        const { position, color, normal } = o.geometry.attributes
        if (!t) {
          tris += position.count / 3
          for (const a of [position, color, normal]) assert.ok((a.array as Float32Array).every(Number.isFinite), `${f} ${o.name}`)
        }
        for (let i = 0; i < position.count; i++) {
          box.expandByPoint(v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld))
          // over a person's head its eaves and shards may reach a little further
          if (v.y < 2.3) assert.ok(Math.hypot(v.x, v.z) < REACH + 0.01, `${f}: ${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)} is outside its foot`)
        }
      }
    }
    near(m.height, heightOf(f))
    assert.ok(Math.abs(box.max.y - m.height) < 0.6, `${f}: ${box.max.y} m, meant ${m.height}`)
    assert.ok(box.min.y > -0.05 && box.min.y < 0.01, `${f} stands at ${box.min.y}`)
    assert.ok(Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) < REACH + 0.3, f)
    assert.ok(m.height > 5 * 1.5, 'over the walls')
    assert.ok(seen.length <= 24 && tris < 9000, `${f}: ${seen.length} draws, ${tris} triangles`)
    console.log(`${f}: ${box.max.y.toFixed(1)} m, ${seen.length} draws, ${tris} triangles`)
    m.dispose()
  }
  assert.ok(heightOf('gale') > heightOf('flame') && heightOf('tide') > heightOf('stone'), 'as the tokens have it')
})

test('its surfaces are the tokens\' own', () => {
  for (const f of FACTION_IDS) {
    const m = buildMonument(f)
    const by = new Map(meshes(m.group).map((o) => [(o.material as THREE.Material).name, o.material as THREE.MeshStandardMaterial]))
    const t = FACTION_TOKENS[f].materials
    near(by.get('monument-stone')!.roughness, t.primaryStone.roughness)
    near(by.get('monument-metal')!.metalness, t.metal.metalness)
    assert.equal(`#${by.get('monument-glow')!.emissive.getHexString()}`, t.glow.emissive.toLowerCase())
    m.dispose()
  }
})

test('it flares as it blesses, burns brighter while held, and is gone without a trace', () => {
  const scene = new THREE.Scene()
  const m = buildMonument('flame', true)
  scene.add(m.group)
  const mats = new Set(meshes(m.group).map((o) => o.material as THREE.MeshStandardMaterial))
  const glow = [...mats].find((x) => x.name === 'monument-glow')!
  const ring = meshes(m.group).find((o) => (o.material as THREE.Material).name === 'monument-ring')!
  const calm = glow.emissiveIntensity
  assert.equal(ring.visible, false)
  m.bless()
  m.update(0.01)
  assert.ok(glow.emissiveIntensity > calm * 2 && ring.visible && ring.scale.x === 1, 'with less motion it only shines')
  m.update(5)
  near(glow.emissiveIntensity, calm)
  assert.equal(ring.visible, false)
  m.setHeld(true)
  m.update(0.01)
  assert.ok(glow.emissiveIntensity > calm && ring.visible)
  let freed = 0
  const owned = new Set<THREE.EventDispatcher<{ dispose: unknown }>>([...mats, glow.map!, ...meshes(m.group).map((o) => o.geometry)] as never)
  for (const o of owned) o.addEventListener('dispose', () => void freed++)
  m.dispose()
  assert.equal(freed, owned.size)
  assert.equal(scene.children.length, 0)
})

// ---- its place, and the walker

test('it stands on open ground in every base', () => {
  for (const f of FACTION_IDS) for (const seed of [1, 2, 7]) {
    const layout = starterBaseLayout(f, seed)
    for (const o of layout.solids) assert.ok(distanceToPolygon(o.area, SPOT.x, SPOT.z) > REACH + 3, `${f} ${seed}: ${o.id}`)
    // (two prompts at one place would fight for the button)
    for (const p of layout.interactions) assert.ok(Math.hypot(p.x - SPOT.x, p.z - SPOT.z) > REACH + NEAR, `${f}: ${JSON.stringify(p)}`)
  }
  for (const p of plots) assert.ok(Math.hypot(p.x - SPOT.x, p.z - SPOT.z) > REACH + 6, 'nothing is built into it')
})

const cityScene = (): THREE.Scene => new THREE.Scene().add(Object.assign(new THREE.Group(), { name: 'outpost' })) as THREE.Scene
const heroOf = (f: FactionId, scene: THREE.Object3D) => {
  const root = new THREE.Group()
  scene.add(root)
  return { root, look: heroLook(f) }
}
const DOOR: InteractionPoint = { zoneId: 'forge', x: -10, z: 10, range: 2, label: 'Forge' }

test('in the city: solid, one tap, and the walker is its own again after', () => {
  const doors: string[] = []
  const walker = new BaseWalker({ colliders: [], points: [DOOR], spawn: { x: SPOT.x + Math.sin(SPOT.yaw) * 8, z: SPOT.z + Math.cos(SPOT.yaw) * 8, yaw: SPOT.yaw + Math.PI }, onInteract: (id) => void doors.push(id) })
  const book = new Book(null)
  const asked: FactionId[] = []
  const c: CityMonument = new CityMonument({ held: () => book.held, reduceMotion: () => true, ask: (f) => { asked.push(f); book.take(f); c.refresh(true) } })
  const scene = cityScene()
  const hero = heroOf('tide', scene)
  c.walks(walker)
  c.poses(heroOf('tide', new THREE.Scene()), 0.016)
  assert.equal(c.monument, null, 'the wardrobe\'s room is no city')
  c.poses(hero, 0.016)
  c.walks(walker)
  c.poses(hero, 0.016)
  assert.equal(scene.children.filter((o) => o.name === 'faction-monument-tide').length, 1)
  // straight at it: the steps stop the walker, in reach
  const ahead = { ...noInput(), moveY: 1, sprint: true }
  const go = (): void => { for (let i = 0; i < 300; i++) walker.update(1 / 60, ahead) }
  go()
  assert.ok(Math.hypot(walker.state.x - SPOT.x, walker.state.z - SPOT.z) > REACH * 0.92, 'not through it')
  assert.equal(walker.prompt?.zoneId, ZONE)
  assert.match(walker.prompt!.label, /Glacier Spire/)
  // the city builds something: the monument stays
  walker.setColliders([])
  walker.interactions.setPoints([DOOR])
  go()
  assert.equal(walker.prompt?.zoneId, ZONE)
  assert.equal(walker.tap(), true)
  assert.deepEqual([asked, doors], [['tide'], []])
  walker.update(1 / 60, noInput())
  assert.match(walker.prompt!.label, /Blessed/)
  // the button does the same
  walker.update(1 / 60, { ...noInput(), interact: true })
  assert.equal(asked.length, 2)
  // the city's own doors are the city's
  walker.state.x = DOOR.x
  walker.state.z = DOOR.z
  walker.update(1 / 60, { ...noInput(), interact: true })
  assert.deepEqual([asked.length, doors], [2, ['forge']])
  // while the yard is defended it is not there
  const defend = Object.assign(new THREE.Group(), { name: 'defend' })
  scene.add(defend)
  c.poses(hero, 0.016)
  assert.equal(c.monument!.group.visible, false)
  defend.visible = false
  c.poses(hero, 0.016)
  assert.equal(c.monument!.group.visible, true)

  c.gone(hero)
  assert.equal(c.monument, null)
  assert.ok(!scene.children.some((o) => o.name.startsWith('faction-monument')))
  for (const k of ['setColliders']) assert.ok(!Object.hasOwn(walker, k))
  for (const k of ['setPoints', 'tap']) assert.ok(!Object.hasOwn(walker.interactions, k))
  assert.deepEqual([walker['shapes'].length, walker.interactions['points']], [0, [DOOR]])
})

test('another faction\'s city has its own monument', () => {
  const c = new CityMonument({ held: () => 'gale', reduceMotion: () => false, ask: () => undefined })
  for (const f of FACTION_IDS) {
    const scene = cityScene()
    c.poses(heroOf(f, scene), 0.016)
    assert.equal(c.monument!.group.parent, scene)
    assert.equal(c.monument!.group.name, `faction-monument-${f}`)
  }
  c.leave()
  assert.equal(footing(9).kind, 'poly')
})

test('the plugin takes back all it changed', () => {
  assert.equal(plugin.id, 'faction-monuments')
  const el = (): object => ({ style: { setProperty: () => undefined }, classList: { add: () => undefined, remove: () => undefined, toggle: () => undefined }, setAttribute: () => undefined, append: () => undefined, remove: () => void gone++ })
  let gone = 0
  const g = globalThis as { document?: unknown }
  const page = g.document
  g.document = { createElement: el, head: el(), body: el() }
  const was = [BaseWalker.prototype.update, BaseHero.prototype.update, BaseHero.prototype.dispose]
  const now = (): unknown[] => [BaseWalker.prototype.update, BaseHero.prototype.update, BaseHero.prototype.dispose]
  const off = plugin.mount!({ mode: 'menu' } as never) as () => void
  assert.ok(now().every((x, i) => x !== was[i]) && plugin.running)
  off()
  assert.ok(now().every((x, i) => x === was[i]))
  assert.deepEqual([plugin.running, gone], [null, 2])
  g.document = page
})

console.log(`faction-monuments: ${n} tests passed`)
