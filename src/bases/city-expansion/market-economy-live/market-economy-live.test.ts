// node --experimental-strip-types src/bases/city-expansion/market-economy-live/market-economy-live.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { newWallet, type Wallet } from '../../economy/wallet/index.ts'
import { LAYOUT, starterBaseLayout } from '../../layout/index.ts'
import { buildShapes, moveCircle, pushOut, type PolyCollider } from '../../walker/index.ts'
import {
  CARAVAN_THEMES, CARAVAN_ZONE, DAY, DEALS, EXCHANGE, GOODS, GOOD_IDS, HOUR, SCHEDULE, buyDeal, caravanAt, cargoOf, createCaravanSystem, dayOf, dealPrice,
  essencePrice, essenceRate, exchangeGold, exchangeQuote, gateRoute, getDailyDeals, newTrade, normalizeTrade, offersAt, priceHistory, priceIndex, tripAt, tripTime,
  type CaravanEvent, type CaravanResult, type CaravanTrade, type MerchantCaravanSystem, type TradeHost,
} from './index.ts'
import { surfacesHeld } from './materials.ts'
import { GAIT, bendLeg, footAt } from './ox-shape.ts'
import { Route, WAGON, teamAt } from './route.ts'

let checks = 0
const test = (name: string, fn: () => void): void => {
  try { fn() } catch (e) { console.error(`FAIL ${name}`); throw e }
  checks++
}
const NOW = 20000 * DAY + 9 * HOUR + 1234
const fine = (r: CaravanResult): Extract<CaravanResult, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r.error))
  return r
}
const reason = (r: CaravanResult): string => (r.ok ? 'ok' : r.error.reason)

// ---- deals and prices ----

test('the same faction, seed and day give the same deals; another seed, faction or day gives others', () => {
  const day = (f: typeof FACTION_IDS[number], s: number, t: number): string => JSON.stringify(getDailyDeals(f, s, t).map((d) => [d.good, d.qty, d.cut]))
  assert.equal(day('stone', 7, NOW), day('stone', 7, NOW + 5 * HOUR))
  assert.notEqual(day('stone', 7, NOW), day('stone', 8, NOW))
  assert.notEqual(day('stone', 7, NOW), day('flame', 7, NOW))
  assert.notEqual(day('stone', 7, NOW), day('stone', 7, NOW + DAY))
  assert.ok(getDailyDeals('gale', 1).length > 0)
})

test('three deals stand all day, four take turns with no gap, and every good comes up sooner or later', () => {
  const seen = new Set<string>()
  for (const f of FACTION_IDS) for (let d = 0; d < 60; d++) {
    const list = getDailyDeals(f, 3, NOW + d * DAY), today = dayOf(NOW) + d
    assert.equal(list.length, 7)
    assert.equal(new Set(list.map((x) => x.good)).size, 7)
    const flash = list.filter((x) => x.kind === 'flash')
    assert.equal(flash.length, 4)
    flash.forEach((x, i) => {
      assert.equal(x.from, today * DAY + i * 6 * HOUR)
      assert.equal(x.until, x.from + 6 * HOUR)
    })
    for (const x of list) {
      seen.add(x.good)
      const [lo, hi, step] = GOODS[x.good].lot
      assert.ok(x.qty >= lo && x.qty <= hi && (x.qty - lo) % step === 0)
      const [a, b] = DEALS.bundles[x.kind === 'flash' ? 'flash' : 'allDay']
      assert.ok(x.bundles >= a && x.bundles <= b)
    }
  }
  assert.equal(seen.size, GOOD_IDS.length)
})

test('prices wander, but stay in bounds and never jump', () => {
  let lo = 9, hi = 0
  for (const g of GOOD_IDS) for (let t = 0; t < 10 * DAY; t += 15 * 60_000) {
    const p = priceIndex('tide', 5, g, NOW + t)
    lo = Math.min(lo, p)
    hi = Math.max(hi, p)
    assert.ok(Math.abs(p - priceIndex('tide', 5, g, NOW + t + 15 * 60_000)) < 0.045, 'no jump')
  }
  assert.ok(lo >= 0.86 && hi <= 1.14)
  assert.ok(lo < 0.94 && hi > 1.06, 'they do move')
  assert.equal(priceHistory('tide', 5, 'oil', NOW).length, 25)
  assert.ok(Number.isFinite(priceIndex('tide', 5, 'oil', NaN)))
})

test('nothing bought here can be sold at a counter for more than it cost', () => {
  // what the Marketplace's trade post pays at its very best: a share of worth, and gold for one essence
  const counter = 0.756, forEssence = 3.78
  for (const f of FACTION_IDS) for (let d = 0; d < 40; d++) for (const v of [null, ...FACTION_IDS]) for (const x of getDailyDeals(f, d, NOW + d * DAY)) {
    const { gold, worth } = dealPrice(f, d, x, x.from + HOUR, 0, v)
    if (x.good === 'essence') assert.ok(gold / x.qty > forEssence)
    else if (['ingot', 'oil', 'timber', 'hide', 'whetstones', 'padding'].includes(x.good)) assert.ok(gold / worth >= counter, `${x.good} ${gold / worth}`)
    assert.ok(gold >= worth * GOODS[x.good].floor - 1e-6)
  }
  assert.ok(EXCHANGE.least > forEssence)
})

test('each bundle makes the next dearer, and a visitor sells its own specialties cheaper', () => {
  const d = { ...getDailyDeals('stone', 1, NOW)[0], good: 'rations' as const, cut: 0.1, qty: 8 }
  assert.ok(dealPrice('stone', 1, d, NOW, 2).gold > dealPrice('stone', 1, d, NOW, 0).gold)
  assert.ok(dealPrice('stone', 1, d, NOW, 0, 'tide').gold < dealPrice('stone', 1, d, NOW, 0, 'gale').gold)
})

// ---- trading ----

const open = (t: CaravanTrade, now: number) => offersAt(t, now, null).filter((d) => d.open && d.left > 0)

test('a deal is paid for once, noted once, and sold out when it is gone', () => {
  let trade = newTrade('flame', 4), wallet = newWallet({ gold: 50_000, essence: 0 })
  const d = open(trade, NOW).find((x) => x.good !== 'essence')!
  for (let i = 0; i < d.bundles; i++) {
    const price = offersAt(trade, NOW).find((x) => x.id === d.id)!.gold
    const r = fine(buyDeal({ trade, wallet, now: NOW }, d.id, price))
    assert.equal(wallet.gold - r.wallet.gold, price)
    assert.deepEqual(r.receipt.goods, [{ id: d.good, qty: d.qty }])
    assert.equal(r.receipt.seq, i + 1)
    ;({ trade, wallet } = r)
  }
  assert.equal(reason(buyDeal({ trade, wallet, now: NOW }, d.id)), 'sold-out')
  // the clock set to another day and back does not fill the shelf again
  const other = open(trade, NOW + 2 * DAY)[0]
  trade = fine(buyDeal({ trade, wallet: newWallet({ gold: 50_000, essence: 0 }), now: NOW + 2 * DAY }, other.id)).trade
  assert.equal(reason(buyDeal({ trade, wallet, now: NOW }, d.id)), 'sold-out')
})

test('what cannot be done changes nothing and says why', () => {
  const trade = newTrade('flame', 4), poor = newWallet({ gold: 10, essence: 0 })
  const all = offersAt(trade, NOW), d = all.find((x) => x.open)!
  const before = JSON.stringify([trade, poor])
  const r = buyDeal({ trade, wallet: poor, now: NOW }, d.id)
  assert.deepEqual(r, { ok: false, error: { reason: 'funds', missing: d.gold - 10 } })
  assert.equal(reason(buyDeal({ trade, wallet: poor, now: NOW }, 'd1-nothing')), 'unknown')
  assert.equal(reason(buyDeal({ trade, wallet: poor, now: NOW }, all.find((x) => !x.open)!.id)), 'closed')
  assert.equal(reason(buyDeal({ trade, wallet: poor, now: NOW }, d.id, d.gold + 1)), 'price-changed')
  for (const n of [0, -5, 7, 2.5, NaN, Infinity, 1000]) assert.equal(reason(exchangeGold({ trade, wallet: poor, now: NOW }, n)), 'bad-amount')
  assert.equal(JSON.stringify([trade, poor]), before)
})

test('gold for essence: the price is the quote, climbs as it is bought, and the scales close at the daily limit', () => {
  let trade = newTrade('gale', 9), wallet = newWallet({ gold: 50_000, essence: 0 }), last = 0
  for (let i = 0; i < 4; i++) {
    const q = exchangeQuote(trade, 50, NOW)!
    assert.ok(q.gold > last)
    last = q.gold
    const r = fine(exchangeGold({ trade, wallet, now: NOW }, 50, q.gold))
    assert.equal(r.wallet.essence, (i + 1) * 50)
    assert.equal(wallet.gold - r.wallet.gold, q.gold)
    ;({ trade, wallet } = r)
  }
  assert.deepEqual(exchangeGold({ trade, wallet, now: NOW }, 5), { ok: false, error: { reason: 'daily-limit', left: 0 } })
  assert.equal(reason(exchangeGold({ trade, wallet, now: NOW + DAY }, 5)), 'ok')
  assert.equal(reason(exchangeGold({ trade, wallet, now: NOW }, 5)), 'daily-limit')
  // one large purchase is never cheaper than many small ones by more than the rounding
  let small = 0
  for (let n = 0; n < 100; n += 5) small += essencePrice('gale', 9, NOW, 5, n)
  assert.ok(small >= essencePrice('gale', 9, NOW, 100) && small - essencePrice('gale', 9, NOW, 100) <= 20)
  for (let t = 0; t < 5 * DAY; t += HOUR) for (const n of [0, 200]) {
    const r = essenceRate('gale', 9, NOW + t, n, 'tide')
    assert.ok(r >= EXCHANGE.least && r <= EXCHANGE.most)
  }
})

test('nobody pays for essence that the stores would spill', () => {
  const desk = { trade: newTrade('tide', 1), wallet: newWallet({ gold: 9000, essence: 90 }), now: NOW, caps: { essence: 100 } }
  assert.deepEqual(exchangeGold(desk, 25), { ok: false, error: { reason: 'no-room', room: 10 } })
  assert.equal(fine(exchangeGold(desk, 10)).wallet.essence, 100)
})

test('a stored trade comes back whole, and a broken or foreign one starts anew', () => {
  const t = newTrade('stone', 2), wallet = newWallet({ gold: 9000, essence: 0 })
  const bought = fine(buyDeal({ trade: t, wallet, now: NOW }, open(t, NOW)[0].id)).trade
  const kept = fine(exchangeGold({ trade: bought, wallet, now: NOW }, 25)).trade
  assert.deepEqual(normalizeTrade(JSON.parse(JSON.stringify(kept)), 'stone', 2), kept)
  assert.deepEqual(normalizeTrade(kept, 'stone', 3), newTrade('stone', 3))
  for (const bad of [null, 5, [], 'x', { faction: 'stone', seed: 2, bought: { '__proto__': 1, a: -1, 'd1-oil': 1.5 }, weighed: 7, history: [{}, null] }]) assert.deepEqual(normalizeTrade(bad, 'stone', 2), t)
})

// ---- coming and going ----

test('the caravans keep to their clock: every phase in order, every faction in turn, never the same twice running', () => {
  const trip = { in: 60, out: 80 }, order = ['arriving', 'trading', 'leaving', 'away']
  for (const f of FACTION_IDS) {
    let last = caravanAt(f, 6, NOW, trip)
    const visitors = [last.visit.visitor]
    for (let t = 1; t < 40 * SCHEDULE.every * 60; t += 7) {
      const m = caravanAt(f, 6, NOW + t * 1000, trip)
      assert.ok(m.since >= 0 && m.left > 0)
      if (m.phase !== last.phase) assert.equal(m.phase, order[(order.indexOf(last.phase) + 1) % 4])
      if (m.visit.number !== last.visit.number) {
        assert.equal(m.visit.number, last.visit.number + 1)
        assert.notEqual(m.visit.visitor, last.visit.visitor)
        visitors.push(m.visit.visitor)
      }
      last = m
    }
    for (const v of FACTION_IDS) assert.ok(visitors.filter((x) => x === v).length >= 8)
  }
  assert.ok(caravanAt('stone', 1, NaN, trip).left > 0)
})

test('the oxen get going and pull up softly', () => {
  for (const length of [1, 30, 55]) {
    const all = tripTime(length)
    let before = tripAt(length, 0)
    for (let t = 0.05; t <= all + 1; t += 0.05) {
      const m = tripAt(length, t)
      assert.ok(m.at >= before.at - 1e-9 && m.speed <= SCHEDULE.walk + 1e-9)
      assert.ok(Math.abs(m.speed - before.speed) <= SCHEDULE.pull * 0.05 + 1e-6)
      before = m
    }
    assert.equal(before.at, length)
  }
})

test('the wagons pass between the gate towers and never fold up behind their oxen', () => {
  const way = gateRoute(), route = new Route(way.points)
  const walls = starterBaseLayout('stone', 1)
  const solids = buildShapes(walls.solids.map((s): PolyCollider => ({ kind: 'poly', height: s.height, points: s.area.map((p) => [p.x, p.z] as const) })))
  let turn = 0
  for (let s = 0; s < route.length; s += 0.5) {
    const t = teamAt(route, s, 0)
    turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(t.pole.yaw - t.wagon.yaw), Math.cos(t.pole.yaw - t.wagon.yaw))))
    const p = pushOut(solids, t.wagon.x, t.wagon.z, 1.1)
    assert.ok(Math.hypot(p.x - t.wagon.x, p.z - t.wagon.z) < 1e-6, `clear at ${s}`)
    if (Math.abs(t.wagon.z - 40) < 4) assert.ok(Math.abs(t.wagon.x) + 1.1 < 5, 'inside the opening')
  }
  assert.ok(turn < 0.95, `turned ${turn}`)
  assert.ok(LAYOUT.wallHeight > 0)
})

test('a planted hoof stays on its spot: it goes back under the ox as fast as the ox goes on', () => {
  for (const leg of ['fore', 'hind'] as const) for (let p = 0; p < 1; p += 0.01) {
    const a = footAt(leg, p, 1), b = footAt(leg, p + 0.01, 1)
    assert.ok(a.dy >= 0)
    assert.ok(Math.abs(a.dz - b.dz) < 0.06, 'no jump')
    if (p + 0.01 < GAIT.stand) assert.ok(a.dy === 0 && Math.abs(a.dz - b.dz - GAIT.round * 0.01) < 1e-9)
    const { upper, lower, foot } = bendLeg(leg, a.dz, a.dy, a.curl)
    assert.ok([upper, lower, foot].every((n) => Number.isFinite(n) && Math.abs(n) < 2))
  }
})

test('each faction has its own look and load', () => {
  assert.equal(new Set(FACTION_IDS.map((f) => JSON.stringify(CARAVAN_THEMES[f]))).size, 4)
  for (const f of FACTION_IDS) assert.equal(new Set(cargoOf(f)).size, 4)
})

// ---- the caravan itself, without a page or a graphics card ----

const phaseAt = (seed: number, phase: string): number => {
  for (let t = NOW; ; t += 5000) if (caravanAt('stone', seed, t, { in: 60, out: 60 }).phase === phase && caravanAt('stone', seed, t, { in: 60, out: 60 }).since > 20) return t
}
interface Made { it: MerchantCaravanSystem; run(s: number): void; events: CaravanEvent[]; purse(): Wallet; refuse(on: boolean): void; clock(): number }
async function made(over: Partial<Parameters<typeof createCaravanSystem>[0]> = {}, phase = 'trading'): Promise<Made> {
  let clock = phaseAt(over.seed ?? 3, phase), wallet = newWallet({ gold: 9000, essence: 10 }), trade: CaravanTrade | null = null, no = false
  const events: CaravanEvent[] = []
  const host: TradeHost = { read: () => ({ wallet, trade }), commit: (n) => { if (no) return false; ({ wallet, trade } = n); return true } }
  const it = createCaravanSystem({ faction: 'stone', seed: 3, detail: 'low', person: null, ui: null, host, now: () => clock, onEvent: (e) => events.push(e), ...over })
  await it.ready()
  return { it, events, purse: () => wallet, refuse: (on) => { no = on }, clock: () => clock, run: (s) => { for (let i = 0; i < s * 20; i++) { clock += 50; it.update(0.05) } } }
}
const print = (it: MerchantCaravanSystem): string => {
  let h = 0, n = 0
  it.group.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.isMesh || !m.geometry.attributes.position) return
    const p = m.geometry.attributes.position.array
    for (let i = 0; i < p.length; i += 7) h = (Math.imul(h, 31) + Math.round(p[i] * 1000)) | 0
    if (m.isInstancedMesh) for (const x of m.instanceMatrix.array) h = (Math.imul(h, 31) + Math.round(x * 1000)) | 0
    n++
  })
  return `${n}|${h}`
}

{
  const a = await made(), b = await made(), c = await made({ seed: 11 })
  test('the same seed builds the same caravan, another seed another; copies stand side by side', () => {
    assert.equal(print(a.it), print(b.it))
    assert.notEqual(print(a.it), print(c.it))
    assert.equal(a.it.info().built, true)
    assert.ok(a.it.info().meshes <= 26, `${a.it.info().meshes} meshes`)
    assert.ok(a.it.info().triangles < 120_000, `${a.it.info().triangles} triangles`)
  })
  test('trading: the purse pays, the event tells, a host that cannot store sells nothing', () => {
    const d = a.it.deals().find((x) => x.open && x.left > 0)!
    a.events.length = 0
    a.refuse(true)
    const gold = a.purse().gold
    assert.equal(reason(a.it.buy(d.id, d.gold)), 'not-stored')
    assert.equal(a.purse().gold, gold)
    assert.equal(a.events.length, 0)
    a.refuse(false)
    fine(a.it.buy(d.id, d.gold))
    assert.equal(a.purse().gold, gold - d.gold)
    assert.deepEqual(a.events.map((e) => e.kind), ['sold'])
    const q = a.it.quote(20)!
    fine(a.it.exchange(20, q.gold))
    a.run(3)
    assert.equal(a.it.interact(CARAVAN_ZONE), false, 'no screen was asked for')
  })
  test('a walker gets from the gate to the plaza past the standing caravan, and to the merchant', () => {
    const layout = starterBaseLayout('stone', 1)
    const solids = buildShapes([...layout.solids.map((s): PolyCollider => ({ kind: 'poly', height: s.height, points: s.area.map((p) => [p.x, p.z] as const) })), ...a.it.colliders])
    assert.ok(a.it.colliders.length >= 4)
    const reach = (from: readonly [number, number], to: readonly [number, number]): boolean => {
      // a flood over half-metre steps with the walker's own collision
      const key = (x: number, z: number): string => `${Math.round(x * 2)},${Math.round(z * 2)}`
      const seen = new Set([key(...from)]), list: (readonly [number, number])[] = [from]
      for (const [x, z] of list) {
        if (Math.hypot(x - to[0], z - to[1]) < 0.8) return true
        for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
          const nx = x + dx, nz = z + dz
          if (seen.has(key(nx, nz)) || nz > 41 || nz < 8 || Math.abs(nx) > 14) continue
          const p = moveCircle(solids, x, z, nx - x, nz - z, 0.4)
          if (Math.hypot(p.x - nx, p.z - nz) > 0.05) continue
          seen.add(key(nx, nz))
          list.push([nx, nz])
        }
      }
      return false
    }
    assert.ok(reach([0, 40], [0, 10]), 'gate to plaza')
    const [spot] = a.it.interactions
    assert.equal(spot.zoneId, CARAVAN_ZONE)
    assert.ok(reach([0, 40], [spot.x, spot.z]), 'gate to merchant')
  })
  test('it rolls on: nothing can be bought once it leaves, and the next one is another faction', () => {
    const first = b.it.visit
    b.run(Math.ceil(b.it.left) + 5)
    assert.equal(b.it.phase, 'leaving')
    assert.equal(b.it.interactions.length, 0)
    assert.ok(b.it.colliders.length > 0)
    assert.equal(reason(b.it.buy(b.it.deals()[0].id)), 'no-caravan')
    assert.equal(reason(b.it.exchange(20)), 'no-caravan')
    b.run(Math.ceil(b.it.left) + 1)
    assert.equal(b.it.phase, 'away')
    assert.equal(b.it.colliders.length, 0)
    assert.equal(b.it.visit.number, first.number + 1)
    assert.notEqual(b.it.visit.visitor, first.visitor)
    b.run(Math.ceil(b.it.left) + 2)
    assert.equal(b.it.phase, 'arriving')
    assert.deepEqual(b.events.map((e) => e.kind), ['leaving', 'away', 'arriving'])
  })
  test('dispose gives everything back, twice is fine, and one copy does not take from another', () => {
    let freed = 0, all = 0
    a.it.group.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      all++
      m.geometry.addEventListener('dispose', () => freed++)
    })
    const scene = new THREE.Scene()
    scene.add(a.it.group)
    const other = print(c.it)
    a.it.dispose()
    a.it.dispose()
    assert.ok(freed >= all, `${freed} of ${all}`)
    assert.equal(scene.children.length, 0)
    assert.equal(a.it.group.children.length, 0)
    assert.ok(surfacesHeld() > 0, 'the others still use the surfaces')
    assert.equal(print(c.it), other)
    a.it.update(0.1)
    assert.equal(reason(a.it.buy('x')), 'no-caravan')
    b.it.dispose()
    c.it.dispose()
    assert.equal(surfacesHeld(), 0)
  })
}
{
  // disposed in the middle of being built
  const it = createCaravanSystem({ faction: 'tide', seed: 5, person: null, ui: null, now: () => NOW })
  it.update(0.016)
  it.dispose()
  test('dispose in the middle of building leaves nothing', () => assert.equal(surfacesHeld(), 0))
}
console.log(`market-economy-live: ${checks} checks passed (wagon ${WAGON.spacing} m apart)`)
