// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/city-tavern-lore/city-tavern-lore.test.ts
// The pages, what is found and paid, the board's shape and place, and the city's walker with a board in its way. The
// running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints, planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { distanceToPolygon, distanceToSegment, starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseWalker, Interactions, noInput, type InteractionPoint } from '../../bases/walker/index.ts'
import { getProgression, saveProgression } from '../../progression/store.ts'
import { BoardModel, drawEmblem } from './board.ts'
import { BOOK_KEY, Book, normalizeFound, type Store } from './book.ts'
import { CityBoard } from './city.ts'
import { ALL_COINS, CHAPTERS, PAGES, REWARD, openingPage, pagesOf } from './lore.ts'
import { FOOT, PROMPT, SOLID, SPOT, ZONE, readingShot, toCity } from './place.ts'
import plugin from './register.ts'
import { emblemPath, saidOf } from './sheet.ts'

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
const shelf = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>()
  return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }
}

// ---- the pages

test('four chapters of four short pages, each with a name of its own', () => {
  assert.deepEqual([...CHAPTERS].sort(), [...FACTION_IDS].sort())
  for (const f of CHAPTERS) assert.equal(pagesOf(f).length, 4)
  assert.equal(new Set(PAGES.map((p) => p.id)).size, 16)
  assert.equal(new Set(PAGES.map((p) => p.title)).size, 16)
  for (const p of PAGES) {
    // (longer ones would have to be scrolled on a phone held sideways)
    assert.ok(p.text.length > 180 && p.text.length <= 330, `${p.id}: ${p.text.length} letters`)
    assert.ok(p.title.length <= 26 && /^[a-z-]+$/.test(p.id), p.id)
    assert.ok(/[.!?"]$/.test(p.text) && !/ {2}/.test(p.text), p.id)
  }
})

const { BANNED } = (await import(new URL('../../../docs/elemental-bases/ip-audit/safe.mjs', import.meta.url).href)) as { BANNED: RegExp }
test('only our own words', () => {
  for (const p of PAGES) assert.ok(!BANNED.test(`${p.id} ${p.title} ${p.text}`), p.id)
})

test('it opens at what is new: the city\'s own chapter first, then any, and at last its own again', () => {
  const found = new Set<string>()
  assert.equal(PAGES[openingPage('stone', found)], pagesOf('stone')[0])
  found.add(pagesOf('stone')[0].id)
  assert.equal(PAGES[openingPage('stone', found)], pagesOf('stone')[1])
  for (const p of pagesOf('stone')) found.add(p.id)
  assert.equal(PAGES[openingPage('stone', found)], pagesOf('flame')[0])
  for (const p of PAGES) found.add(p.id)
  for (const f of FACTION_IDS) assert.equal(PAGES[openingPage(f, found)], pagesOf(f)[0])
})

// ---- finding and paying

test('a page pays once, the last of a chapter pays more, and all of it is small', () => {
  const store = shelf()
  let paid = 0
  const book = new Book(store, (c) => { paid += c })
  for (const p of PAGES) {
    const last = pagesOf(p.faction).at(-1) === p
    const claim = book.claim(p)
    assert.deepEqual(claim, { coins: REWARD.page + (last ? REWARD.chapter : 0), chapter: last })
    assert.deepEqual(book.claim(p), { coins: 0, chapter: false })
    // neither does another tab, nor the next visit
    assert.equal(new Book(store, () => { throw new Error('paid twice') }).claim(p).coins, 0)
  }
  assert.equal(paid, ALL_COINS)
  assert.equal(ALL_COINS, 120)
})

test('nothing stored is trusted, and what cannot be kept is not paid', () => {
  for (const raw of [null, 5, 'x', [], {}, { found: 'all' }, { found: [1, null, 'nope'] }]) assert.equal(normalizeFound(raw).size, 0)
  const { id } = PAGES[3]
  assert.deepEqual([...normalizeFound({ found: [id, id, 'nope'] })], [id])
  const store = shelf()
  store.setItem(BOOK_KEY, '{broken')
  assert.equal(new Book(store, () => undefined).read().size, 0)
  let paid = 0
  const full: Store = { getItem: () => null, setItem: () => { throw new Error('full') } }
  for (const s of [full, null]) {
    const book = new Book(s, (c) => { paid += c })
    const claim = book.claim(PAGES[0])
    assert.ok(claim.failed && book.read().size === 0)
    assert.match(saidOf(PAGES[0], claim), /nothing was paid/)
  }
  assert.equal(paid, 0)
})

test('it says what was paid', () => {
  assert.equal(saidOf(PAGES[0], { coins: 5, chapter: false }), '+5 Coins. Page found.')
  assert.equal(saidOf(PAGES[3], { coins: 15, chapter: true }), '+15 Coins. Flame is complete!')
  assert.equal(saidOf(PAGES[0], { coins: 0, chapter: false }), 'You have this page already.')
})

// ---- the page's own canvas, for want of a browser

const pen = new Proxy({}, { get: () => () => undefined, set: () => true })
const g = globalThis as unknown as Record<string, unknown>
g.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => pen }) }

test('the board is light, has no lamp, stands inside what it blocks, and gives everything back', () => {
  for (const f of FACTION_IDS) {
    const b = new BoardModel(f, new Set())
    let tris = 0
    const things: THREE.EventDispatcher<{ dispose: object }>[] = []
    b.group.traverse((o) => {
      assert.ok(!(o instanceof THREE.Light))
      if (!(o instanceof THREE.Mesh)) return
      const geo = o.geometry as THREE.BufferGeometry
      const p = geo.attributes.position
      tris += (geo.index?.count ?? p.count) / 3
      for (const a of Object.values(geo.attributes)) assert.ok((a.array as Float32Array).every(Number.isFinite), f)
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i) + o.position.x, p.getY(i) + o.position.y, p.getZ(i) + o.position.z]
        assert.ok(y > -0.01 && y < 3.2, `${f}: ${y} m`)
        // (over a head the roof may reach a little further)
        if (y < 2) assert.ok(Math.abs(x) <= FOOT.wide + 0.01 && z >= -FOOT.back && z <= FOOT.front, `${f}: ${x}, ${y}, ${z} is outside its foot`)
      }
      things.push(geo, o.material as THREE.Material)
    })
    assert.equal(b.group.children.length, 3)
    assert.ok(tris < 2600, `${tris} triangles`)
    let freed = 0
    for (const t of things) t.addEventListener('dispose', () => void freed++)
    b.dispose()
    assert.equal(freed, things.length)
  }
})

test('the picture is painted again only when a page was found', () => {
  const b = new BoardModel('tide', new Set())
  const { map } = (b.group.children[2] as THREE.Mesh).material as THREE.MeshStandardMaterial
  const was = map!.version
  b.show(new Set())
  assert.equal(map!.version, was)
  b.show(new Set([PAGES[0].id]))
  assert.equal(map!.version, was + 1)
  b.dispose()
})

test('each emblem is drawn, holes and all', () => {
  for (const f of FACTION_IDS) assert.match(emblemPath(f), /^(M-?\d.*Z)+$/)
  const calls: string[] = []
  const c = Object.fromEntries(['beginPath', 'moveTo', 'lineTo', 'closePath', 'fill'].map((k) => [k, (...a: unknown[]) => void calls.push(k + a.join())]))
  drawEmblem(c as never, [{ outline: [[-1, -1], [1, -1], [0, 1]], holes: [[[0, 0], [0.1, 0], [0, 0.1]]] }], 100, 100, 10)
  assert.equal(calls.filter((x) => x === 'closePath').length, 2)
  assert.deepEqual([calls[1], calls.at(-1)], ['moveTo90,110', 'fillevenodd'])
})

// ---- its place, and the walker

test('it stands on open ground in every base, off everybody\'s way', () => {
  const edge = Math.hypot(FOOT.wide, FOOT.front)
  for (const f of FACTION_IDS) {
    for (const seed of [1, 2, 7]) {
      const layout = starterBaseLayout(f, seed)
      for (const o of layout.solids) assert.ok(distanceToPolygon(o.area, SPOT.x, SPOT.z) > edge + 0.8, `${f} ${seed}: ${o.id}`)
      for (const p of layout.interactions) assert.ok(Math.hypot(p.x - PROMPT.x, p.z - PROMPT.z) > PROMPT.range! + 2.6, `${f}: ${p.id}`)
      for (const s of layout.paths) assert.ok(distanceToSegment(s.start, s.end, SPOT.x, SPOT.z) > s.width / 2 + edge, `${f}: in the street`)
    }
    const plan = planCityDetails(f)
    for (const folk of [plan.waypoints, outpostWaypoints(plan)]) for (const w of folk) {
      assert.ok(Math.hypot(w.x - SPOT.x, w.z - SPOT.z) > edge + 1, `${f}: ${w.id}`)
      for (const l of w.links ?? []) {
        const to = folk.find((x) => x.id === l)
        if (to) assert.ok(distanceToSegment(w, to, SPOT.x, SPOT.z) > edge + 1, `${f}: the way from ${w.id} to ${l}`)
      }
    }
  }
  for (const p of plots) assert.ok(Math.hypot(p.x - SPOT.x, p.z - SPOT.z) > edge + 3, 'nothing is built into it')
  assert.ok(Math.hypot(spawn.x - PROMPT.x, spawn.z - PROMPT.z) > PROMPT.range! + 1, 'no prompt as one arrives')
  // read from the road, outside what is solid
  assert.ok(PROMPT.x < SPOT.x - FOOT.front - 0.4)
  const [x, z] = toCity(0, 0)
  assert.deepEqual([x, z], [SPOT.x, SPOT.z])
  for (const up of [true, false]) assert.ok(readingShot(up).from[0] < SPOT.x - 3)
})

const DOOR: InteractionPoint = { zoneId: 'forge', x: -10, z: 10, range: 2, label: 'Forge' }

test('in the city: solid, one press, and everything as it was after', () => {
  const h = BaseHero.prototype
  const real = [h.update, h.dispose]
  // (no fighter's file in node: only the wrapping is looked at)
  h.update = () => undefined
  h.dispose = () => undefined
  const now = (): unknown[] => [BaseWalker.prototype.update, BaseWalker.prototype.setColliders, Interactions.prototype.setPoints, Interactions.prototype.tap, h.update, h.dispose]
  const own = now()
  const doors: string[] = []
  let asked = 0
  let here = true
  const c = new CityBoard({ here: () => here, found: () => new Set(), ask: () => void asked++ })
  const walker = new BaseWalker({ colliders: [], points: [DOOR], spawn: { x: 0, z: SPOT.z, yaw: Math.PI / 2 }, onInteract: (id) => void doors.push(id) })
  const scene = new THREE.Scene().add(Object.assign(new THREE.Group(), { name: 'outpost' }))
  const defend = Object.assign(new THREE.Group(), { name: 'defend', visible: false })
  scene.add(defend)
  const heroOf = (f: FactionId, parent: THREE.Object3D): BaseHero => {
    const root = new THREE.Group()
    parent.add(root)
    return Object.assign(Object.create(h) as BaseHero, { root, look: heroLook(f) })
  }
  heroOf('tide', new THREE.Scene()).update(0.016)
  assert.equal(c.board, null, 'the wardrobe\'s room is no city')
  const hero = heroOf('tide', scene)
  walker.update(1 / 60, noInput())
  hero.update(0.016)
  assert.ok(c.board && c.board.group.parent === scene && c.faction === 'tide')

  const go = (input = { ...noInput(), moveY: 1, sprint: true }): void => { for (let i = 0; i < 240; i++) walker.update(1 / 60, input) }
  go()
  assert.ok(walker.state.x < SPOT.x - FOOT.front, `not through it: ${walker.state.x}`)
  assert.equal(walker.prompt?.zoneId, ZONE)
  // the city builds something, and somebody else looks for a thing of their own at the end of the row
  walker.setColliders([{ ...SOLID, points: [[50, 50], [51, 50], [51, 51]] }])
  assert.deepEqual([walker['shapes'].length, walker['shapes'].at(-1)!.minX], [2, 50])
  walker.interactions.setPoints([DOOR])
  go()
  assert.ok(walker.state.x < SPOT.x - FOOT.front)
  assert.equal(walker.tap(), true)
  walker.update(1 / 60, { ...noInput(), interact: true })
  assert.deepEqual([asked, doors], [2, []])
  // while one reads the walker stands, whatever is pressed
  c.read(true)
  const stood = { ...walker.state }
  go({ ...noInput(), moveY: -1 })
  assert.ok(Math.hypot(walker.state.x - stood.x, walker.state.z - stood.z) < 0.01 && !hero.root.visible)
  c.read(false)
  assert.ok(hero.root.visible)
  // the city's own doors are the city's
  Object.assign(walker.state, { x: DOOR.x, z: DOOR.z })
  walker.update(1 / 60, { ...noInput(), interact: true })
  assert.deepEqual([asked, doors], [2, ['forge']])
  // a walker somewhere else knows nothing of it
  here = false
  const other = new BaseWalker({ colliders: [], points: [DOOR], spawn: { x: 0, z: 0, yaw: 0 }, onInteract: () => undefined })
  other.update(1 / 60, noInput())
  other.setColliders([])
  assert.deepEqual([other['shapes'].length, other.interactions['points']], [0, [DOOR]])
  here = true
  defend.visible = true
  hero.update(0.016)
  assert.equal(c.board!.group.visible, false)
  defend.visible = false
  hero.update(0.016)
  assert.equal(c.board!.group.visible, true)

  hero.dispose()
  assert.ok(!c.board && !scene.children.some((o) => o.name === 'city-tavern-lore'))
  assert.deepEqual([walker.interactions['points'], walker['shapes'].length], [[DOOR], 1])
  for (const f of FACTION_IDS) {
    heroOf(f, scene).update(0.016)
    assert.equal(c.faction, f)
    assert.equal(scene.children.filter((o) => o.name === 'city-tavern-lore').length, 1)
  }
  c.dispose()
  assert.ok(now().every((x, i) => x === own[i]))
  ;[h.update, h.dispose] = real as [typeof h.update, typeof h.dispose]
})

test('the plugin pays into the game\'s own purse, and takes back all it changed', () => {
  let gone = 0
  const heard = new Set<string>()
  const store = shelf()
  const was = { document: g.document, addEventListener: g.addEventListener, removeEventListener: g.removeEventListener }
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true })
  g.document = { createElement: () => ({ remove: () => void gone++ }), head: { append: () => undefined } }
  g.addEventListener = (t: string) => void heard.add(t)
  g.removeEventListener = (t: string) => void heard.delete(t)
  const before = BaseWalker.prototype.update
  const off = plugin.mount!({ mode: 'menu' } as never) as () => void
  assert.ok(plugin.running && BaseWalker.prototype.update !== before && heard.size === 2)
  saveProgression({ ...getProgression(), coins: 7 })
  assert.equal(plugin.running!.book.claim(PAGES[0]).coins, REWARD.page)
  assert.equal(getProgression().coins, 7 + REWARD.page)
  plugin.update!({} as never, 0.016)
  for (const m of ['menu', 'city', 'base', 'duel']) plugin.onModeChange!({} as never, m)
  off()
  assert.ok(BaseWalker.prototype.update === before)
  assert.deepEqual([plugin.id, plugin.running, gone, heard.size], ['city-tavern-lore', null, 1, 0])
  Object.assign(g, was)
  if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
})

console.log(`city-tavern-lore: ${n} tests passed`)
