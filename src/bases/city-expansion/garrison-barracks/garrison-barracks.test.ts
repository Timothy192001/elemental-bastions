// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/garrison-barracks/garrison-barracks.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { armorShape, sidearmShape, weaponShape } from './arms.ts'
import { createBarracks, createSquadInspectorUI } from './index.ts'
import { BANNER_ASPECT, clothAt, emblemAt, paintBanner } from './colors.ts'
import { ARMORY_SPOT, MOST_SHOWN, YARD, along, bannerSpot, groundAt, inspectSpot, makePlan, newMarch, postOf, routeTo, slotOf, type Point } from './plan.ts'
import {
  BANNER_CUTS, BANNER_EMBLEMS, BANNER_PATTERNS, DYES, GEAR_SLOTS, KINDS, MAX_GEAR_TIER, POSTS, SQUAD_KINDS, SQUAD_STATS,
  assignSquad, bannerReads, defaultBanner, deployment, gearCost, newGarrison, newGarrisonBook, normalizeGarrison, parseSquadId, sampleBook,
  setBanner, squadById, squadStats, squadsOf, upgradeBlock, upgradeGear,
  type GarrisonBook, type GearTier, type SquadId,
} from './rules.ts'
import { surfaceSets } from './surfaces.ts'
import { buildBarracksSet } from './yard-set.ts'

let done = 0
const test = async (name: string, run: () => void | Promise<void>): Promise<void> => {
  await run()
  done++
  console.log(`ok ${name}`)
}

// ---- rules ----
await test('every kind has a squad to look at, soldiers or not', () => {
  const none = squadsOf(newGarrisonBook('stone'))
  assert.deepEqual(none.map((s) => s.kind), [...SQUAD_KINDS])
  assert.ok(none.every((s) => s.size === 0 && s.power === 0))
  const some = squadsOf(sampleBook('stone', 6))
  assert.equal(some.length, 4)
  assert.ok(some.every((s) => s.size === 6 && s.power > 0))
  // more soldiers than one squad holds make a second
  const more = squadsOf(sampleBook('stone', 9)).filter((s) => s.kind === 'shield')
  assert.deepEqual(more.map((s) => s.size), [6, 3])
  assert.equal(more[1].id, 'shield-2')
})

await test('gear costs what it says, makes a squad better, and stops at the top', () => {
  for (const kind of SQUAD_KINDS) for (const slot of GEAR_SLOTS) {
    const id: SquadId = `${kind}-1`
    let book: GarrisonBook = { ...sampleBook('tide', 6, { gold: 1e6, essence: 1e6 }), smithTier: 5 }
    for (let to = 2; to <= MAX_GEAR_TIER; to++) {
      const was = squadById(book, id)!
      const r = upgradeGear(book, id, slot)
      assert.ok(r.ok)
      if (!r.ok) return
      const cost = gearCost(slot, to)
      assert.equal(book.resources.gold - r.book.resources.gold, cost.gold)
      assert.equal(book.resources.essence - r.book.resources.essence, cost.essence)
      assert.equal(squadById(book, id)![slot], to - 1, 'the old book is left as it was')
      book = r.book
      assert.ok(squadById(book, id)!.power > was.power)
    }
    assert.equal(upgradeBlock(book, id, slot), 'best')
  }
})

await test('an upgrade is refused for the right reason, and then nothing is spent', () => {
  const book = { ...sampleBook('flame', 6, { gold: 0, essence: 0 }), smithTier: 5 }
  assert.equal(upgradeBlock(book, 'infantry-1', 'weapon'), 'gold')
  assert.equal(upgradeBlock({ ...book, resources: { gold: 9999, essence: 0 } }, 'infantry-1', 'weapon'), 'essence')
  assert.equal(upgradeBlock({ ...book, smithTier: 1, resources: { gold: 9999, essence: 9999 } }, 'infantry-1', 'weapon'), 'smithy')
  assert.equal(upgradeBlock(newGarrisonBook('flame', { gold: 9999, essence: 9999 }), 'infantry-1', 'weapon'), 'empty')
  assert.equal(upgradeBlock(book, 'nobody-1', 'weapon'), 'squad')
  assert.deepEqual(upgradeGear(book, 'infantry-1', 'weapon'), { ok: false, why: 'gold' })
})

await test('stats stay on their bars at every tier', () => {
  for (const kind of SQUAD_KINDS) for (let w = 1; w <= 5; w++) for (let a = 1; a <= 5; a++) {
    const s = squadStats(kind, w as GearTier, a as GearTier)
    for (const k of SQUAD_STATS) assert.ok(s[k] > 0 && s[k] <= 100, `${kind} ${k}`)
  }
})

await test('orders move a squad between reserve, wall and attack, and are added up', () => {
  let book = sampleBook('gale', 6)
  book = assignSquad(book, 'shield-1', 'wall')
  book = assignSquad(book, 'breaker-1', 'attack')
  const d = deployment(book)
  assert.deepEqual(POSTS.map((p) => d[p].soldiers), POSTS.map((p) => (p === 'reserve' ? 12 : 6)))
  assert.equal(d.wall.power, squadById(book, 'shield-1')!.power)
  // where a kind is at its best it counts for more
  assert.ok(squadById(book, 'shield-1')!.power > squadById(assignSquad(book, 'shield-1', 'attack'), 'shield-1')!.power)
  assert.equal(assignSquad(book, 'shield-1', 'wall'), book, 'the same order again changes nothing')
  assert.equal(assignSquad(book, 'shield-1', 'moon' as never), book)
})

await test('a save comes back as it was, and a broken one comes back whole', () => {
  let book = { ...sampleBook('stone', 6, { gold: 9999, essence: 9999 }), smithTier: 5 }
  book = { ...book, ...setBanner(assignSquad(book, 'infantry-1', 'attack'), 'infantry-1', { emblem: 'star', cut: 'swallow', field: 4 }) }
  const back = normalizeGarrison(JSON.parse(JSON.stringify(book.garrison)), 'stone')
  assert.deepEqual(back, book.garrison)
  for (const junk of [null, 7, 'x', [], { squads: 4 }, { squads: { 'infantry-1': null, 'x-1': {}, 'shield-1': { weapon: 99, armor: 'a', post: 'sky', banner: { field: -4, emblem: 'cat' } } } }]) {
    const g = normalizeGarrison(junk, 'stone')
    assert.equal(g.faction, 'stone')
    for (const s of squadsOf({ ...sampleBook('stone'), garrison: g })) {
      assert.ok(s.weapon >= 1 && s.weapon <= 5 && s.armor >= 1 && s.armor <= 5)
      assert.ok(POSTS.includes(s.post) && BANNER_EMBLEMS.includes(s.banner.emblem) && !!DYES[s.banner.field])
    }
  }
  assert.equal(parseSquadId('infantry-0'), null)
  assert.deepEqual(parseSquadId('breaker-2'), { kind: 'breaker', index: 1 })
  assert.equal(newGarrison('tide').faction, 'tide')
})

// ---- the yard ----
const inSolid = (seed: number, x: number, z: number, gap: number): boolean => makePlan(seed).solids.some((s) => Math.abs(x - s.x) < s.halfX + gap && Math.abs(z - s.z) < s.halfZ + gap)

await test('the same seed is the same yard, another is not', () => {
  assert.deepEqual(makePlan(5), makePlan(5))
  assert.notEqual(JSON.stringify(makePlan(5)), JSON.stringify(makePlan(6)))
})

await test('nobody stands in a wall, a barrel or another soldier, and every walk-up spot is free', () => {
  for (let seed = 1; seed <= 12; seed++) {
    for (const post of POSTS) {
      const all = SQUAD_KINDS.flatMap((kind) => Array.from({ length: MOST_SHOWN }, (_, i) => slotOf(kind, post, i, seed)))
      all.forEach((p, i) => {
        assert.ok(Math.abs(p.x) < YARD.halfX && Math.abs(p.z) < YARD.halfZ)
        assert.equal(groundAt(p.x, p.z), post === 'wall' ? YARD.rampart.height : 0)
        if (post !== 'wall') assert.ok(!inSolid(seed, p.x, p.z, 0.25), `${post} ${i} seed ${seed}`)
        for (const q of all.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 0.6)
      })
      for (const kind of SQUAD_KINDS) {
        const b = bannerSpot(kind, post)
        for (const p of all) assert.ok(Math.hypot(p.x - b.x, p.z - b.z) > 0.45, `${kind} banner ${post}`)
        const s = inspectSpot(kind, post)
        assert.ok(!inSolid(seed, s.x, s.z, 0.3), `${kind} ${post} spot`)
      }
    }
    assert.ok(!inSolid(seed, ARMORY_SPOT.x, ARMORY_SPOT.z, 0.3))
  }
})

await test('a squad marches from any post to any other by the stair, never up a wall', () => {
  const out = { x: 0, z: 0, yaw: 0 }
  for (const kind of SQUAD_KINDS) for (const a of POSTS) for (const b of POSTS) for (let i = 0; i < MOST_SHOWN; i++) {
    const p = slotOf(kind, a, i, 3)
    const q = slotOf(kind, b, i, 3)
    const m = newMarch(routeTo([p.x, p.z] as Point, [q.x, q.z] as Point), q.yaw)
    let y = groundAt(p.x, p.z)
    for (let d = 0; d <= m.length; d += 0.05) {
      along(m, d, out)
      const now = groundAt(out.x, out.z)
      assert.ok(Math.abs(now - y) < 0.2, `${kind} ${a} to ${b}: a step of ${(now - y).toFixed(2)} at ${out.x.toFixed(1)}, ${out.z.toFixed(1)}`)
      y = now
      if (now === 0) assert.ok(!inSolid(3, out.x, out.z, 0), `${kind} ${a} to ${b} through something at ${out.x.toFixed(1)}, ${out.z.toFixed(1)}`)
    }
    along(m, m.length, out)
    assert.ok(Math.hypot(out.x - q.x, out.z - q.z) < 1e-6)
  }
  assert.equal(postOf('shield', 'attack').z > postOf('shield', 'reserve').z, true)
})

// ---- banners and arms ----
await test('every banner is painted: emblems show, cuts cut, the painting is the same each time', () => {
  for (const faction of FACTION_IDS) for (const emblem of BANNER_EMBLEMS) {
    let ink = 0
    for (let y = -1; y <= 1; y += 0.05) for (let x = -1; x <= 1; x += 0.05) ink += emblemAt(emblem, faction, x, y)
    assert.ok(ink > 60, `${faction} ${emblem} ${ink}`)
  }
  for (const kind of SQUAD_KINDS) for (const faction of FACTION_IDS) assert.ok(bannerReads(defaultBanner(faction, kind)))
  const d = defaultBanner('flame', 'infantry')
  for (const pattern of BANNER_PATTERNS) for (const cut of BANNER_CUTS) {
    const p = paintBanner({ ...d, pattern, cut }, 'flame', 24)
    assert.equal(p.color.length, 24 * 24 * BANNER_ASPECT * 4)
    assert.deepEqual(p.color, paintBanner({ ...d, pattern, cut }, 'flame', 24).color)
  }
  assert.ok(clothAt({ ...d, cut: 'swallow' }, 0.5, 0.05) < 0.5 && clothAt({ ...d, cut: 'straight' }, 0.5, 0.05) > 0.5)
})

await test('arms and armour are whole at every tier and grow no larger than they should', () => {
  for (const faction of FACTION_IDS) for (const kind of SQUAD_KINDS) for (let t = 1; t <= 5; t++) {
    const tier = t as GearTier
    for (const g of [weaponShape(faction, kind, tier), armorShape(faction, kind, tier), sidearmShape(faction, tier)]) {
      const pos = g.getAttribute('position')
      for (const name of ['normal', 'color', 'aPlate', 'uv']) assert.equal(g.getAttribute(name).count, pos.count, name)
      assert.ok(Array.prototype.every.call(pos.array, Number.isFinite))
      assert.ok(pos.count / 3 < 6500, `${kind} ${tier}: ${pos.count / 3}`)
      g.dispose()
    }
    assert.ok(KINDS[kind].gear.weapon[t - 1] && KINDS[kind].gear.armor[t - 1])
  }
})

await test('the scenery is one mesh a material, whole, light enough, and the same for the same seed', () => {
  for (const faction of FACTION_IDS) {
    const a = buildBarracksSet(faction, 2)
    const b = buildBarracksSet(faction, 2)
    assert.ok(a.shapes.size <= 12 && a.triangles > 5000 && a.triangles < 90000, `${faction}: ${a.shapes.size}, ${a.triangles}`)
    for (const [id, g] of a.shapes) {
      assert.ok(Array.prototype.every.call(g.getAttribute('position').array, Number.isFinite), id)
      assert.deepEqual(g.getAttribute('position').array, b.shapes.get(id)!.getAttribute('position').array)
    }
  }
})

// ---- the module (without a page: no soldiers, no sheet) ----
await test('the module marches, saves through its host, stands where it is put, and leaves nothing behind', async () => {
  const warn = console.warn
  console.warn = () => {}
  let book = { ...sampleBook('stone', 6, { gold: 5000, essence: 5000 }), smithTier: 5 } as GarrisonBook
  const one = createBarracks({ faction: 'stone', seed: 4, quality: 'low', position: { x: 100, z: -40, y: 2 }, yaw: Math.PI / 2, host: { read: () => book, write: (b) => void (book = b) } })
  const two = createBarracks({ faction: 'stone', seed: 5, quality: 'low' })
  assert.equal(surfaceSets(), 1, 'two barracks of a faction share their materials')
  await one.ready
  await two.ready
  console.warn = warn
  one.update(0.05, { x: 100, z: -40 })
  assert.equal(one.info().soldiers, 16)
  assert.equal(one.info().marching, 0)

  one.assign('shield-1', 'wall')
  assert.equal(squadById(book, 'shield-1')!.post, 'wall')
  one.update(0.05)
  assert.equal(one.info().marching, 4)
  for (let t = 0; t < 20; t += 0.1) one.update(0.1)
  assert.equal(one.info().marching, 0)

  const was = one.info().triangles
  assert.ok(one.upgrade('infantry-1', 'weapon').ok)
  assert.equal(squadById(book, 'infantry-1')!.weapon, 2)
  assert.notEqual(one.info().triangles, was, 'the rack holds the new spears')
  one.setBanner('infantry-1', { emblem: 'moon' })
  assert.equal(squadById(book, 'infantry-1')!.banner.emblem, 'moon')

  const points = one.interactionPoints()
  assert.equal(points.length, 5)
  assert.equal(new Set(points.map((p) => p.zoneId)).size, 5)
  for (const p of points) {
    assert.ok(Math.hypot(p.x - 100, p.z + 40) < 19)
    one.update(0.05, p)
    assert.equal(one.info().prompt, p.zoneId)
  }
  one.update(0.05, { x: 0, z: 0 })
  assert.equal(one.info().prompt, null)
  assert.equal(one.openAt('somewhere-else'), false)
  for (const c of one.colliders()) assert.ok(c.points.every(([x, z]) => Math.hypot(x - 100, z + 40) < 21))
  assert.throws(() => createBarracks({ faction: 'tide', seed: 1, host: { read: () => book, write: () => {} } }))

  one.dispose()
  one.dispose()
  assert.equal(surfaceSets(), 1)
  two.dispose()
  assert.equal(surfaceSets(), 0)
  assert.equal(one.group.children.length, 0)
  assert.equal(typeof createSquadInspectorUI, 'function')
})

console.log(`${done} garrison barracks tests passed`)
