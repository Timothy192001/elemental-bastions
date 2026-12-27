// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/marketplace-stalls/marketplace-stalls.test.ts
// The stock and its days, buying, the pouch, the stall's shapes, and the city's walker with a stall in its way. The running
// game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { distanceToPolygon, starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseWalker, Interactions, noInput, type InteractionPoint } from '../../bases/walker/index.ts'
import { joinPurse } from '../../progression/purse.ts'
import { saveProgression, getProgression } from '../../progression/store.ts'
import { CATALOG } from '../../shop/catalog.ts'
import { dayOf } from '../../shop/economy.ts'
import { BOOK_KEY, Book, POUCH, normalizePage, type Store } from './book.ts'
import { CityMarket, CityStall } from './city.ts'
import { Festoon } from './festoon.ts'
import { FOOT, PROMPT, SOLID, SPOT, ZONE, counterShot, toCity } from './place.ts'
import plugin from './register.ts'
import { COUNTER, StallModel, dyeOf, materials, wareX } from './stall.ts'
import { FEAST, SUPPLIES, dailyStock, dayNumber, untilMidnight, untilText, type Icon } from './stock.ts'
import { gameTill } from './till.ts'
import { Dealer, type Till } from './trade.ts'
import { wareShape } from './wares.ts'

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
const day = (i: number): string => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
const shelf = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>()
  return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }
}

// ---- the stock

test('six wares a day: one look of its own, two of the others, two supplies, one for a feast', () => {
  for (const f of FACTION_IDS) for (let d = 0; d < 400; d++) {
    const s = dailyStock(f, day(d))
    assert.equal(new Set(s.map((o) => o.ware.id)).size, 6, `${f} ${day(d)}`)
    const looks = s.slice(0, 3).map((o) => o.ware.look!)
    assert.deepEqual(looks.map((l) => l.el === toElement(f)), [true, false, false])
    assert.ok(looks.every((l) => l.money === 'coins'))
    assert.ok(s.slice(3, 5).every((o) => o.ware.supply) && s[5].ware.fest)
    // one deal, on a look; a price is a whole five Coins and never above the usual one
    assert.equal(s.filter((o) => o.deal).length, 1)
    assert.ok(s.slice(0, 3).some((o) => o.deal))
    for (const o of s) assert.ok(o.cost > 0 && o.cost % 5 === 0 && (o.deal ? o.cost < o.ware.price : o.cost === o.ware.price))
  }
})

test('the same for everybody on a day, other wares the next, and everything comes round', () => {
  for (const f of FACTION_IDS) {
    assert.deepEqual(dailyStock(f, day(5)), dailyStock(f, day(5)))
    const seen = new Set<string>()
    for (let d = 0; d < 60; d++) {
      const [a, b] = [day(d), day(d + 1)].map((x) => dailyStock(f, x).map((o) => o.ware.id))
      a.forEach((id) => seen.add(id))
      assert.ok(b.filter((id) => !a.includes(id)).length >= 4, `${f} ${day(d)}: too much the same`)
    }
    for (const w of [...CATALOG.filter((i) => i.money === 'coins'), ...SUPPLIES, ...FEAST]) assert.ok(seen.has(w.id), `${f} never sells ${w.id}`)
  }
  assert.notEqual(JSON.stringify(dailyStock('stone', day(3))), JSON.stringify(dailyStock('tide', day(3))))
  assert.deepEqual([dayNumber('1970-01-02'), dayNumber('soon')], [1, 0])
  assert.equal(dailyStock('gale', '').length, 6)
})

test('it says how long until midnight, the player\'s own', () => {
  assert.equal(untilMidnight(new Date(2026, 4, 3, 22, 30)), 5400)
  assert.deepEqual([untilText(5400), untilText(61), untilText(0)], ['New stock in 1 h 30 min', 'New stock in 2 min', 'New stock in 1 min'])
})

// ---- the book

test('what was bought is for a day, the pouch for good, and nothing stored is trusted', () => {
  const store = shelf()
  new Book(store).write({ v: 1, day: day(1), bought: { 'gold-pouch': 2 }, pouch: { 'gold-rain': 4 } })
  const b = new Book(store)
  assert.deepEqual(b.read(day(1)).bought, { 'gold-pouch': 2 })
  assert.deepEqual([b.read(day(2)).bought, b.read(day(2)).pouch], [{}, { 'gold-rain': 4 }])
  assert.deepEqual(normalizePage({ day: 5, bought: { 'gold-pouch': 99, nonsense: 1, 'iron-stack': -2 }, pouch: { 'gold-rain': 1e9, 'sky-lantern': '3' } }),
    { v: 1, day: '', bought: { 'gold-pouch': 2 }, pouch: { 'gold-rain': POUCH } })
  store.setItem(BOOK_KEY, '{broken')
  assert.deepEqual(new Book(store).read(day(1)).pouch, {})
  const shut = new Book({ getItem: () => { throw new Error('private') }, setItem: () => { throw new Error('private') } })
  shut.write({ v: 1, day: day(1), bought: {}, pouch: { 'gold-rain': 1 } })
  assert.deepEqual(shut.read(day(1)).pouch, { 'gold-rain': 1 })
})

// ---- buying

function shop(coins: number, o: Partial<Till> = {}) {
  const has = { coins, looks: new Set<string>(), worn: '', delivered: [] as string[] }
  const till: Till = {
    coins: () => has.coins,
    setCoins: (v) => void (has.coins = v),
    owns: (id) => has.looks.has(id),
    wears: (id) => has.worn === id,
    buyLook(id) {
      const { price } = CATALOG.find((i) => i.id === id)!
      if (has.coins < price) return false
      has.coins -= price
      has.looks.add(id)
      has.worn = id
      return true
    },
    wear: (id) => has.looks.has(id) && ((has.worn = id), true),
    deliver: (w) => (has.delivered.push(w.id), null),
    ...o,
  }
  const clock = { at: new Date(2026, 0, 10, 12) }
  return { has, clock, dealer: new Dealer(till, new Book(shelf()), dayOf, () => clock.at) }
}

test('a look costs what it says, deal or not, once', () => {
  const { has, dealer } = shop(1000)
  for (const i of [0, 1, 2]) {
    const o = dealer.view('stone').offers[i]
    const was = has.coins
    assert.ok(dealer.buy('stone', o.ware.id, o.cost).ok)
    assert.equal(was - has.coins, o.cost)
    assert.equal(dealer.view('stone').offers[i].state, 'worn')
    assert.equal(dealer.buy('stone', o.ware.id, o.cost).ok, false)
    assert.equal(was - has.coins, o.cost, 'not paid twice')
  }
  const first = dealer.view('stone').offers[0]
  assert.equal(first.state, 'owned')
  assert.ok(dealer.wear(first.ware.id).ok)
  assert.equal(dealer.view('stone').offers[0].state, 'worn')
})

test('exactly the deal\'s price is enough, a Coin less is not', () => {
  const deal = dailyStock('stone', '2026-01-10').find((o) => o.deal)!
  const poor = shop(deal.cost - 1)
  assert.deepEqual([poor.dealer.view('stone').offers.find((o) => o.deal)!.lack, poor.dealer.buy('stone', deal.ware.id, deal.cost)], [1, { ok: false, text: 'You need 1 more Coins.' }])
  assert.equal(poor.has.coins, deal.cost - 1)
  const { has, dealer } = shop(deal.cost)
  assert.ok(dealer.buy('stone', deal.ware.id, deal.cost).ok)
  assert.equal(has.coins, 0)
})

test('what does not happen costs nothing', () => {
  const a = shop(900, { buyLook: () => false, deliver: () => 'No room.' })
  const { offers } = a.dealer.view('tide')
  assert.equal(a.dealer.buy('tide', offers[0].ware.id, offers[0].cost).ok, false)
  assert.deepEqual(a.dealer.buy('tide', offers[3].ware.id, offers[3].cost), { ok: false, text: 'No room.' })
  assert.equal(a.has.coins, 900)
  assert.equal(a.dealer.view('tide').offers[3].left, offers[3].ware.limit)
  // midnight between looking and paying
  assert.equal(a.dealer.buy('tide', offers[5].ware.id, offers[5].cost + 5).ok, false)
  a.clock.at = new Date(2026, 0, 11, 0, 1)
  assert.equal(a.dealer.buy('tide', offers[0].ware.id, offers[0].cost).ok, false)
  assert.equal(a.has.coins, 900)
})

test('supplies and feast wares run out for the day, and are back with the next stock', () => {
  const { has, dealer, clock } = shop(5000)
  const [s, , f] = dealer.view('flame').offers.slice(3)
  for (let i = 0; i < s.ware.limit; i++) assert.ok(dealer.buy('flame', s.ware.id, s.cost).ok)
  assert.equal(dealer.view('flame').offers[3].state, 'sold')
  assert.equal(dealer.buy('flame', s.ware.id, s.cost).ok, false)
  assert.equal(has.delivered.length, s.ware.limit)
  for (let i = 0; i < f.ware.limit; i++) assert.ok(dealer.buy('flame', f.ware.id, f.cost).ok)
  assert.equal(has.coins, 5000 - s.cost * s.ware.limit - f.cost * f.ware.limit)
  const { id, uses } = f.ware.fest!
  assert.equal(dealer.view('flame').pouch[0].n, uses * f.ware.limit)
  clock.at = new Date(2026, 0, 11, 9)
  assert.ok(dealer.view('flame').offers.every((o) => o.state !== 'sold'))
  for (let i = 0; i < uses * f.ware.limit; i++) assert.ok(dealer.use(id))
  assert.equal(dealer.use(id), false)
  assert.deepEqual(dealer.view('flame').pouch, [])
})

test('the pouch never takes more than it holds', () => {
  const { has, dealer, clock } = shop(1e5)
  for (let d = 0; d < 90; d++) {
    clock.at = new Date(2026, 0, 10 + d, 12)
    const o = dealer.view('gale').offers[5]
    for (let i = 0; i < o.ware.limit; i++) {
      const was = has.coins
      const { ok } = dealer.buy('gale', o.ware.id, o.cost)
      assert.equal(was - has.coins, ok ? o.cost : 0)
    }
  }
  assert.deepEqual(dealer.view('gale').pouch.map((p) => p.n), [POUCH, POUCH, POUCH])
})

test('the game\'s own purse, shop and stores', () => {
  joinPurse() // (the game does this as it starts)
  saveProgression({ ...getProgression(), coins: 1000 })
  const dealer = new Dealer(gameTill, new Book(shelf()), dayOf, () => new Date(2026, 0, 10, 12))
  let left = 1000
  for (const o of dealer.view('stone').offers) {
    const said = dealer.buy('stone', o.ware.id, o.cost)
    assert.ok(said.ok || /device|room/.test(said.text), said.text)
    if (said.ok) left -= o.cost
    assert.equal(getProgression().coins, left, o.ware.id)
  }
  assert.ok(left <= 1000 - dailyStock('stone', '2026-01-10').slice(0, 3).reduce((s, o) => s + o.cost, 0))
})

// ---- the shapes

const tris = (root: THREE.Object3D): { tris: number; calls: number } => {
  const out = { tris: 0, calls: 0 }
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.isMesh) return
    const g = m.geometry
    for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v), `${root.name} ${o.name}`)
    out.calls++
    out.tris += ((g.index?.count ?? g.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : 1)
  })
  return out
}

test('every ware has its shape, and all six have room side by side', () => {
  for (const icon of ['outfit', 'trail', 'stance', 'gold', 'essence', 'timber', 'stone', 'iron', 'rocket', 'lantern'] as Icon[]) {
    const { solid, glow } = wareShape(icon, 0x336699)
    const box = new THREE.Box3()
    for (const g of [solid, glow]) if (g) {
      g.computeBoundingBox()
      box.union(g.boundingBox!)
    }
    assert.ok(box.min.y > -0.1 && box.max.y < 0.8, `${icon} ${box.min.y} ${box.max.y}`)
    assert.ok(Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) < COUNTER.step / 2 + 0.03, `${icon} is too wide`)
  }
  assert.ok(wareX(5) < COUNTER.wide / 2 && wareX(0) === -wareX(5))
})

test('the stall is light, stands inside what it blocks, and gives everything back', () => {
  const dealer = shop(500).dealer
  for (const f of FACTION_IDS) {
    const mats = materials()
    const s = new StallModel(f, mats, false)
    s.stock(dealer.view(f).offers)
    const { tris: t, calls } = tris(s.group)
    assert.ok(t < 14000 && calls <= 17, `${f}: ${t} triangles, ${calls} calls`)
    const body = (s.group.children[0] as THREE.Mesh).geometry
    body.computeBoundingBox()
    assert.ok(body.boundingBox!.min.y > -0.3 && body.boundingBox!.max.y < 6)
    s.pick(dealer.view(f).offers[2].ware.id)
    for (let i = 0; i < 60; i++) s.update(1 / 60)
    let freed = 0
    const owned = new Set<THREE.BufferGeometry>()
    s.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) owned.add((o as THREE.Mesh).geometry)
    })
    for (const g of owned) g.addEventListener('dispose', () => freed++)
    s.dispose()
    assert.equal(freed, owned.size)
  }
})

test('rockets and lanterns go up, burn out, and never pile up', () => {
  const mats = materials()
  const f = new Festoon(mats, dyeOf('gale'), false)
  for (let i = 0; i < 20; i++) for (const id of ['flower-rocket', 'gold-rain', 'sky-lantern'] as const) {
    f.use(id, 0, 0, 0)
    f.update(0.1)
  }
  tris(f.group)
  const { rockets, lanterns } = f.flying()
  assert.ok(rockets > 0 && rockets <= 6 && lanterns > 0 && lanterns <= 12, `${rockets} ${lanterns}`)
  for (let i = 0; i < 60 * 60; i++) f.update(1 / 60)
  assert.deepEqual(f.flying(), { lanterns: 0, rockets: 0 })
  f.show('city')
  f.show('outpost')
  f.dispose()
})

// ---- its place, and the walker

test('it stands on open ground in every base, and the buyer in front of it', () => {
  const edge = Math.hypot(FOOT.wide, FOOT.back)
  for (const f of FACTION_IDS) for (const seed of [1, 2, 7]) {
    const layout = starterBaseLayout(f, seed)
    for (const o of layout.solids) assert.ok(distanceToPolygon(o.area, SPOT.x, SPOT.z) > edge + 0.8, `${f} ${seed}: ${o.id}`)
    for (const p of layout.interactions) assert.ok(Math.hypot(p.x - PROMPT.x, p.z - PROMPT.z) > PROMPT.range! + 2.5, `${f}: ${JSON.stringify(p)}`)
  }
  for (const p of plots) assert.ok(Math.hypot(p.x - SPOT.x, p.z - SPOT.z) > edge + 3, 'nothing is built into it')
  // the prompt is on the plaza's side, outside what is solid, and within reach from there
  assert.ok(PROMPT.x > SPOT.x + FOOT.front + 0.4)
  assert.deepEqual(toCity(0, 0), [SPOT.x, SPOT.z])
  for (const up of [true, false]) assert.ok(counterShot(up).from[0] > SPOT.x + 4)
})

const DOOR: InteractionPoint = { zoneId: 'forge', x: -10, z: 10, range: 2, label: 'Forge' }

test('in the city: solid, one press, and everything as it was after', () => {
  const doors: string[] = []
  let asked = 0
  let here = true
  const poses: number[] = []
  const h = BaseHero.prototype
  const real = [h.update, h.dispose]
  // (no fighter's file in node: only the wrapping is looked at)
  h.update = function (dt) { poses.push(dt) }
  h.dispose = () => undefined
  const own = [BaseWalker.prototype.update, BaseWalker.prototype.setColliders, Interactions.prototype.setPoints, Interactions.prototype.tap, h.update, h.dispose]
  const now = (): unknown[] => [BaseWalker.prototype.update, BaseWalker.prototype.setColliders, Interactions.prototype.setPoints, Interactions.prototype.tap, h.update, h.dispose]
  const { dealer } = shop(500)
  const market = new CityMarket({ here: () => here, reduceMotion: () => true, view: (f) => dealer.view(f), ask: () => void asked++ })
  const g = globalThis as { matchMedia?: unknown; document?: unknown }
  g.matchMedia = () => ({ matches: true })
  const pen = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 1 }) : /create|getImageData/.test(String(k)) ? () => ({ addColorStop: () => undefined, data: new Uint8ClampedArray(4) }) : () => undefined), set: () => true })
  g.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => pen }) }

  const walker = new BaseWalker({ colliders: [], points: [DOOR], spawn: { x: -6, z: 0, yaw: -Math.PI / 2 }, onInteract: (id) => void doors.push(id) })
  const other = new BaseWalker({ colliders: [], points: [DOOR], spawn: { x: SPOT.x, z: SPOT.z, yaw: 0 }, onInteract: () => undefined })
  const scene = new THREE.Scene().add(Object.assign(new THREE.Group(), { name: 'outpost' }))
  const defend = Object.assign(new THREE.Group(), { name: 'defend', visible: false })
  scene.add(defend)
  const heroOf = (f: FactionId, parent: THREE.Object3D): BaseHero => {
    const root = new THREE.Group()
    parent.add(root)
    return Object.assign(Object.create(h) as BaseHero, { root, look: heroLook(f) })
  }
  heroOf('tide', new THREE.Scene()).update(0.016)
  assert.equal(market.stall, null, 'the wardrobe\'s room is no city')
  const hero = heroOf('tide', scene)
  walker.update(1 / 60, noInput())
  hero.update(0.016)
  assert.ok(market.stall && market.stall.group.parent === scene)
  assert.equal(poses.length, 2)

  const ahead = { ...noInput(), moveY: 1, sprint: true }
  const go = (input = ahead): void => { for (let i = 0; i < 240; i++) walker.update(1 / 60, input) }
  go()
  assert.ok(walker.state.x > SPOT.x + FOOT.front, `not through it: ${walker.state.x}`)
  assert.equal(walker.prompt?.zoneId, ZONE)
  // the city builds something, and somebody else puts a thing of their own at the end of the row
  walker.setColliders([{ ...SOLID, points: [[50, 50], [51, 50], [51, 51]] }])
  assert.equal(walker['shapes'].length, 2)
  assert.equal(walker['shapes'].at(-1)!.minX, 50)
  walker.interactions.setPoints([DOOR])
  go()
  assert.ok(walker.state.x > SPOT.x + FOOT.front)
  assert.equal(walker.tap(), true)
  walker.update(1 / 60, { ...noInput(), interact: true })
  assert.deepEqual([asked, doors], [2, []])
  // at the counter the walker stands, whatever is pressed
  market.ask(true)
  const stood = { ...walker.state }
  go({ ...noInput(), moveY: -1 })
  assert.ok(Math.hypot(walker.state.x - stood.x, walker.state.z - stood.z) < 0.01 && !hero.root.visible)
  market.ask(false)
  assert.ok(hero.root.visible)
  // the city's own doors are the city's
  walker.state.x = DOOR.x
  walker.state.z = DOOR.z
  walker.update(1 / 60, { ...noInput(), interact: true })
  assert.deepEqual([asked, doors], [2, ['forge']])
  // a walker somewhere else knows nothing of it
  here = false
  other.setColliders([])
  other.interactions.setPoints([DOOR])
  assert.deepEqual([other['shapes'].length, other.interactions['points']], [0, [DOOR]])
  here = true
  defend.visible = true
  hero.update(0.016)
  assert.equal(market.stall!.group.visible, false)
  defend.visible = false
  hero.update(0.016)
  assert.equal(market.stall!.group.visible, true)

  hero.dispose()
  assert.equal(market.stall, null)
  assert.ok(!scene.children.some((o) => o.name === 'marketplace-stalls'))
  assert.deepEqual(walker.interactions['points'], [DOOR])
  // every faction's
  for (const f of FACTION_IDS) {
    heroOf(f, scene).update(0.016)
    assert.equal(market.stall!.faction, f)
    assert.equal(scene.children.filter((o) => o.name === 'marketplace-stalls').length, 1)
  }
  market.dispose()
  assert.ok(now().every((x, i) => x === own[i]))
  ;[h.update, h.dispose] = real as [typeof h.update, typeof h.dispose]
  assert.ok(CityStall)
})

test('the plugin takes back all it changed', () => {
  let gone = 0
  const heard = new Set<string>()
  const g = globalThis as unknown as Record<string, unknown>
  const was = { document: g.document, addEventListener: g.addEventListener, removeEventListener: g.removeEventListener }
  g.document = { createElement: () => ({ remove: () => void gone++ }), head: { append: () => undefined } }
  g.addEventListener = (t: string) => void heard.add(t)
  g.removeEventListener = (t: string) => void heard.delete(t)
  const before = BaseWalker.prototype.update
  const off = plugin.mount!({ mode: 'menu' } as never) as () => void
  assert.ok(plugin.running && BaseWalker.prototype.update !== before && heard.size === 2)
  plugin.update!({} as never, 0.016)
  plugin.onModeChange!({} as never, 'menu')
  off()
  assert.ok(BaseWalker.prototype.update === before)
  assert.deepEqual([plugin.id, plugin.running, gone, heard.size], ['marketplace-stalls', null, 1, 0])
  Object.assign(g, was)
})

console.log(`marketplace-stalls: ${n} tests passed`)
