// node --experimental-transform-types --disable-warning=ExperimentalWarning src/bases/city-expansion/hero-quarters/hero-quarters.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { plainDesign } from '../../../game/character-design.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { SHARD_REWARDS, looksOf, normalizeCosmetics } from '../../progression/cosmetics/index.ts'
import { WALKER, buildShapes, inside, touching } from '../../walker/index.ts'
import { GRADE_NAMES, HeroQuarters, LEVEL_SPECS, PLOT, TROPHIES, cardAt, cityLevel, colliders, gradeOf, newRecord, normalizeRecord, normalizeWear, normalizeWeapon, plotArea, recordDuel, recordSiege, shownTrophies, standState, standsOf, starterSite, streakBanners, toCity, toPlot, trophiesInStore, useSpots, useStand, weaponsOf, type HeroWear, type QuartersBook } from './index.ts'
import { CITY_LEVELS, FINISHES } from './rules.ts'
import { surfaceSets } from './surfaces.ts'
import { trophyShape, weaponShape } from './worked.ts'

const all = (f: (typeof FACTION_IDS)[number]) => normalizeCosmetics({ owned: [...looksOf(f, 'skin'), ...looksOf(f, 'robe')].map((l) => l.id), claimed: SHARD_REWARDS.map((r) => r.id) })

// ---- records, trophies, banners ----
{
  assert.deepEqual(normalizeRecord({ siegesWon: -3, siegesHeld: 'x', streak: 2.9, bestStreak: 1, beaten: ['gale', 'gale', 'moon'] }), { ...newRecord(), streak: 2, bestStreak: 2, beaten: ['gale'] })
  let r = newRecord()
  for (let i = 0; i < 12; i++) r = recordSiege(r, { side: i % 2 ? 'attacker' : 'defender', won: true, foe: FACTION_IDS[i % 4], rating: 900 + i })
  assert.equal(r.siegesWon, 6)
  assert.equal(r.siegesHeld, 6)
  assert.equal(r.streak, 12)
  assert.equal(r.bestRating, 911)
  assert.deepEqual(r.beaten, [...FACTION_IDS])
  assert.deepEqual(streakBanners(r, 1), { hung: 2, poles: 2, trim: 2 })
  assert.equal(streakBanners(r, 5).hung, 10)
  const lost = recordSiege(r, { side: 'attacker', won: false, foe: 'gale' })
  assert.equal(lost.streak, 0)
  assert.equal(lost.bestStreak, 12, 'the best streak stays')
  assert.equal(lost.siegesWon, 6)
  assert.equal(streakBanners(lost, 5).hung, 0, 'a defeat takes the banners down')
  assert.equal(recordDuel(r, true).duelsWon, 1)
  assert.equal(recordDuel(r, false), r)

  for (const t of TROPHIES) {
    assert.equal(gradeOf(t, newRecord()), 0)
    assert.ok(t.at[0] < t.at[1] && t.at[1] < t.at[2])
  }
  const best = normalizeRecord({ siegesWon: 1e4, siegesHeld: 1e4, duelsWon: 1e4, bestStreak: 99, bestRating: 1e6, beaten: FACTION_IDS })
  assert.ok(TROPHIES.every((t) => gradeOf(t, best) === 3), 'every gold can be reached')
  assert.equal(trophiesInStore(best, 1), 4)
  assert.equal(trophiesInStore(best, 5), 0)
  assert.equal(shownTrophies(r, 1)[0].grade, 3, 'the best stands nearest')
}

// ---- a growing city ----
{
  assert.equal(cityLevel(0), 1)
  assert.equal(cityLevel(9), 5)
  assert.equal(cityLevel('x'), 1)
  for (const l of CITY_LEVELS.slice(1)) {
    const [a, b] = [LEVEL_SPECS[(l - 1) as 1], LEVEL_SPECS[l]]
    assert.ok(b.height > a.height * 1.25 && b.plinths > a.plinths && b.banners > a.banners, `level ${l} is grander`)
  }
}

// ---- the stands ----
for (const f of FACTION_IDS) {
  const stands = standsOf(f)
  const none = normalizeWear(null, f, {})
  assert.equal(new Set(stands.map((s) => s.id)).size, stands.length)
  const [own, robe] = stands
  assert.ok(standState(own, none, f, {}).worn)
  assert.ok(!standState(robe, none, f, {}).unlocked, 'a look has to be earned')
  assert.equal(useStand(robe, none, f, {}), none, 'a locked look changes nothing')
  const rich: HeroWear = { ...none, cosmetics: all(f) }
  for (const s of stands.filter((x) => x.kind === 'robe' && x.look)) {
    const w = useStand(s, rich, f, {})
    assert.ok(standState(s, w, f, {}).worn && !standState(own, w, f, {}).worn, s.id)
    assert.equal(useStand(s, w, f, {}), w, 'worn already')
    assert.ok(standState(own, useStand(own, w, f, {}), f, {}).worn, 'and back')
  }
  const armor = stands.find((s) => s.kind === 'armor')!
  const suited = useStand(armor, rich, f, {})
  assert.notEqual(suited.design.outfit, 'robes')
  assert.deepEqual(useStand(armor, suited, f, {}).design, plainDesign(), 'pressed again it comes off')

  const [w1] = weaponsOf(f)
  const rack = stands.find((s) => s.kind === 'weapon')!
  assert.equal(useStand(rack, none, f, {}), none, 'nothing made, nothing carried')
  let w = none
  const seen: (string | null)[] = []
  for (let i = 0; i < 4; i++) {
    w = useStand(rack, w, f, { [w1.id]: 5 })
    seen.push(w.weapon?.finish ?? null)
  }
  assert.deepEqual(seen, [...FINISHES.map((x) => x.id), null])
  assert.equal(normalizeWeapon({ id: w1.id, finish: 'crested' }, f, { [w1.id]: 1 })?.finish, 'forged', 'no finish beyond the tier')
  const arms = stands.find((s) => s.kind === 'arms')!
  let g = none
  for (let i = 0; i < 5; i++) g = useStand(arms, g, f, {})
  assert.equal(g.design.gauntlets, 'own', 'round once')
}

// ---- walking about: every stand and trophy can be reached from the gate ----
for (const at of [{ x: 0, z: 0, yaw: 0 }, { x: 31, z: -12, yaw: 2.2 }]) for (const f of FACTION_IDS) for (const l of CITY_LEVELS) {
  const back = toPlot(at, toCity(at, 3, -4).x, toCity(at, 3, -4).z)
  assert.ok(Math.hypot(back.x - 3, back.z + 4) < 1e-9)
  const shapes = buildShapes(colliders(f, l, at))
  const step = 0.2
  const [nx, nz] = [Math.round(PLOT.width / step), Math.round((PLOT.depth + 2) / step)]
  const free = (i: number, j: number): boolean => {
    const p = toCity(at, -PLOT.width / 2 + i * step, -PLOT.depth / 2 + j * step)
    return touching(shapes, p.x, p.z, WALKER.radius).length === 0 && !shapes.some((s) => inside(s, p.x, p.z))
  }
  const seen = new Uint8Array((nx + 1) * (nz + 1))
  const start = [nx / 2, nz] as [number, number]
  const todo = [start]
  seen[start[1] * (nx + 1) + start[0]] = 1
  while (todo.length) {
    const [i, j] = todo.pop()!
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as [number, number][]) {
      if (a < 0 || b < 0 || a > nx || b > nz || seen[b * (nx + 1) + a] || !free(a, b)) continue
      seen[b * (nx + 1) + a] = 1
      todo.push([a, b])
    }
  }
  const spots = useSpots(f, l)
  assert.equal(new Set(spots.map((s) => s.zoneId)).size, spots.length)
  for (const s of spots) {
    const i = Math.round((s.x + PLOT.width / 2) / step)
    const j = Math.round((s.z + PLOT.depth / 2) / step)
    assert.equal(seen[j * (nx + 1) + i], 1, `${f} ${l}: ${s.zoneId} can be walked to`)
  }
}

// ---- it fits every starter base ----
for (const f of FACTION_IDS) for (let seed = 1; seed <= 60; seed++) {
  const site = starterSite(starterBaseLayout(f, seed))
  assert.ok(site, `${f} ${seed} has a free corner`)
  const { inner } = starterBaseLayout(f, seed).walls
  for (const p of plotArea(site!)) assert.ok(p.x >= inner.minX && p.x <= inner.maxX && p.z >= inner.minZ && p.z <= inner.maxZ)
}

// ---- shapes ----
const sound = (g: THREE.BufferGeometry, name: string): number => {
  for (const [k, a] of Object.entries(g.attributes)) assert.ok(Array.prototype.every.call(a.array, Number.isFinite), `${name} ${k}`)
  g.computeBoundingBox()
  const n = g.getAttribute('position').count / 3
  g.dispose()
  return n
}
for (const t of TROPHIES) for (const g of [1, 2, 3] as const) assert.ok(sound(trophyShape(t.id, g, FACTION_IDS), `${t.id} ${g}`) < 6000)
for (const f of FACTION_IDS) for (const o of [0, 1] as const) for (const { id } of FINISHES) assert.ok(sound(weaponShape(f, o, id), `${f} ${o} ${id}`) < 6000)

// ---- the whole, without a page: growing, using, taking away ----
for (const f of FACTION_IDS) {
  const [w1] = weaponsOf(f)
  const book: QuartersBook = { level: 1, wear: { cosmetics: all(f) }, gear: { [w1.id]: 3 }, record: newRecord() }
  let wrote = 0
  const q = new HeroQuarters({ faction: f, detail: 'low', position: { x: 10, z: 5 }, yaw: 1, host: { read: () => book, write: (w) => void (wrote++, (book.wear = w)) } })
  assert.equal(await q.ready, false, 'no fighter files here: bare stands')
  const freed: string[] = []
  const alive = new Set<THREE.BufferGeometry>()
  const watch = (): void => q.group.traverse((o) => {
    const g = (o as THREE.Mesh).geometry
    if (!g || alive.has(g)) return
    alive.add(g)
    sound2(g, o.name)
    g.addEventListener('dispose', () => void (alive.delete(g), freed.push(o.name)))
  })
  watch()
  for (const l of CITY_LEVELS) {
    book.level = l
    book.record = normalizeRecord({ siegesWon: l * 10, siegesHeld: 3, streak: l * 2, beaten: ['gale'], duelsWon: 30, bestRating: 2000 })
    assert.equal(q.refresh(), l > 1)
    for (let i = 0; i < 90; i++) q.update(1 / 30, { x: 10, z: 5 })
    watch()
    const i = q.info()
    assert.equal(i.risen, 1)
    assert.equal(i.hung, Math.min(l * 2, LEVEL_SPECS[l].banners))
    assert.ok(i.calls <= 30, `${f} ${l}: ${i.calls} draw calls`)
    assert.ok(i.triangles < 70000, `${f} ${l}: ${i.triangles} triangles`)
    assert.equal(q.interactionPoints().length, useSpots(f, l).length)
  }
  assert.equal(q.interact(`hero-quarters:weapon-${w1.id}`), true)
  assert.equal(q.interact('hero-quarters:armor-samurai'), true)
  assert.equal(q.interact('hero-quarters:monument'), false)
  assert.equal(q.interact('blacksmith'), false)
  assert.equal(wrote, 2)
  assert.equal(q.wear.weapon?.id, w1.id)
  assert.match(q.interactionPoints().find((p) => p.zoneId === 'hero-quarters:armor-samurai')!.label, /Take off/)
  for (const s of useSpots(f, 5)) {
    const card = cardAt(s, { faction: f, level: 5, wear: q.wear, gear: book.gear, record: q.record })
    assert.equal(card === null, s.kind === 'stand')
    if (card) assert.ok(card.title && card.lines.every((x) => x && !/undefined|NaN/.test(x)))
  }
  // the roof goes while somebody is inside
  const inHall = toCity(q.at, 0, -6)
  for (let i = 0; i < 30; i++) q.update(1 / 30, inHall)
  assert.equal(q.info().roofOpen, 1)
  for (let i = 0; i < 30; i++) q.update(1 / 30, toCity(q.at, 0, 8))
  assert.equal(q.info().roofOpen, 0)
  watch()
  q.dispose()
  q.dispose()
  assert.equal(alive.size, 0, 'every shape is given back')
  assert.equal(surfaceSets(), 0, 'and every surface')
}
function sound2(g: THREE.BufferGeometry, name: string): void {
  for (const [k, a] of Object.entries(g.attributes)) assert.ok(Array.prototype.every.call(a.array, Number.isFinite), `${name} ${k}`)
}
assert.equal(GRADE_NAMES.length, 4)
console.log('hero quarters: ok')
