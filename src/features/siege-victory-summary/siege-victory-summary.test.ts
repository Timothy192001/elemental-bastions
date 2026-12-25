// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-victory-summary/siege-victory-summary.test.ts
// Rules, the ledger, and whole raids without a picture (held, lost, and with other features' hands on the same methods).
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { readProgression } from '../../progression/store.ts'
import { body } from './card.ts'
import { LEDGER_KEY, dayOf, paidOn, settle } from './ledger.ts'
import { PAY, bestSquad, clock, payout, percent, type RaidScore, type SquadScore } from './rules.ts'
import { ScoreKeeper } from './tracker.ts'

const squad = (o: Partial<SquadScore>): SquadScore => ({ role: 'archer', name: 'Bows', felled: 0, byCannon: 0, damage: 0, alive: 8, of: 8, ...o })
const five = [1, 2, 3, 4, 5].map((wave) => ({ wave, felled: 20, of: 20, seconds: 60, gate: 1, beaten: true }))
const score = (o: Partial<RaidScore> = {}): RaidScore => ({
  faction: 'tide', held: true, wave: 5, waves: 5, list: five, felled: 100, by: { cannons: 60, garrison: 30, hero: 8, gate: 2 }, ownCannon: 5,
  gate: 1, gateLow: 0.8, walls: 0.9, squads: [squad({ felled: 40, damage: 900 })], ...o,
})

// ---- the best squad ----
assert.equal(bestSquad([squad({}), squad({})]), null, 'nobody hurt anybody')
assert.equal(bestSquad([squad({ felled: 3, damage: 900 }), squad({ name: 'Spears', felled: 4, damage: 100 })])!.name, 'Spears')
assert.equal(bestSquad([squad({ felled: 3, damage: 100 }), squad({ name: 'Staffs', felled: 3, damage: 200 })])!.name, 'Staffs', 'as many: the harder blows')

// ---- what it pays ----
{
  const best = payout(score(), 0)
  assert.equal(best.total, 5 * PAY.wave + PAY.held + PAY.gate + PAY.cannon.most)
  assert.equal(best.lines.reduce((n, l) => n + l.coins, 0), best.total)
  const lost = payout(score({ held: false, gate: 0, wave: 3, list: [five[0], five[1], { ...five[2], beaten: false }], by: { cannons: 9, garrison: 0, hero: 0, gate: 0 } }), 0)
  assert.equal(lost.total, 2 * PAY.wave, 'a lost raid pays the waves it beat and no more')
  assert.equal(payout(score({ held: false, gate: 0, list: [{ ...five[0], beaten: false }], by: { cannons: 0, garrison: 0, hero: 0, gate: 0 } }), 0).total, 0)
  // the day's limit is a line of its own, so that the lines always add up
  for (const today of [0, 60, PAY.day - 1, PAY.day, PAY.day + 50, -5]) {
    const p = payout(score(), today)
    assert.equal(p.lines.reduce((n, l) => n + l.coins, 0), p.total)
    assert.ok(p.total >= 0 && Math.max(0, today) + p.total <= Math.max(PAY.day, today))
  }
  assert.equal(payout(score({ gate: NaN }), 0).total, best.total - PAY.gate)
  assert.deepEqual([percent(1), percent(0.9999), percent(0.001), percent(0), percent(-1)], ['100%', '99%', '1%', '0%', '0%'])
  assert.deepEqual([clock(75), clock(0), clock(NaN), clock(59.7)], ['1:15', '0:00', '0:00', '1:00'])
}

// ---- the ledger: paid into the one wallet, up to the limit of a day, and safe from what a device may hold ----
{
  const kept = new Map<string, string>()
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  const day = new Date(2026, 11, 24, 12)
  assert.equal(dayOf(day), '2026-12-24')
  const had = readProgression().coins
  assert.equal(settle(score(), day).total, 50)
  assert.equal(settle(score(), day).purse, had + 100)
  const third = settle(score(), day)
  assert.equal(third.total, 0, 'the limit of the day')
  assert.equal(third.purse, had + 100)
  assert.equal(readProgression().coins, had + 100)
  assert.equal(settle(score(), new Date(2026, 11, 25, 0, 1)).total, 50, 'a new day')
  for (const bad of ['', '{', 'null', '[]', '{"day":"2026-12-24","paid":"x"}', '{"day":"2026-12-24","paid":-9}']) {
    kept.set(LEDGER_KEY, bad)
    assert.equal(paidOn('2026-12-24'), 0, bad)
  }
  kept.set(LEDGER_KEY, '{"day":"2026-12-24","paid":1e9}')
  assert.equal(paidOn('2026-12-24'), PAY.day)
  // a device that stores nothing still has a limit
  store.setItem = () => { throw new Error('full') }
  kept.clear()
  const next = new Date(2026, 11, 26)
  assert.deepEqual([1, 2, 3].map(() => settle(score(), next).total), [50, 50, 0])
}

// ---- the words ----
{
  const pay = { ...payout(score(), 80), purse: 120 }
  const html = body(score(), pay)
  assert.ok(html.includes('MVP squad') && html.includes('<strong>Bows</strong>') && html.includes('You now have 120 Coins') && html.includes('Daily limit'))
  assert.ok(!/NaN|undefined|null/.test(html + body(score({ held: false, gate: 0, felled: 0, by: { cannons: 0, garrison: 0, hero: 0, gate: 0 }, squads: [], list: [], wave: 1 }), pay)))
}

// ---- whole raids ----
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const FRAME = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

function play(d: CityDefense, well: boolean): RaidScore {
  const keeper = new ScoreKeeper(d)
  if (well) d.order('man-cannons')
  for (let t = 0; t < 900 && !d.raid.over; t += 1 / 20) {
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
    }
    d.update(1 / 20, FRAME)
    keeper.look()
  }
  const s = keeper.score()
  keeper.dispose()
  return s
}

const sum = (s: RaidScore): number => Object.values(s.by).reduce((a, b) => a + b, 0)

for (const faction of ['flame', 'stone'] as const) {
  // (Flame's fire fells men long after the blow, Stone's shells break into others)
  const d = city(faction)
  const s = play(d, true)
  assert.ok(s.held && s.list.length === 5 && s.list.every((w) => w.beaten && w.of === w.felled && w.seconds > 5))
  assert.equal(s.list.reduce((n, w) => n + w.felled, 0), s.felled, 'the waves add up')
  assert.equal(sum(s), s.felled, 'everybody who fell is counted once')
  assert.ok(s.by.cannons > 0 && s.by.garrison > 0 && s.by.gate > 0)
  assert.equal(s.by.hero, 0, 'nobody played')
  assert.equal(s.ownCannon, 0)
  assert.equal(s.squads.reduce((n, q) => n + q.byCannon, 0), s.by.cannons, 'each cannon kill is a crew\'s')
  assert.equal(s.squads.reduce((n, q) => n + q.felled, 0), s.by.cannons + s.by.garrison)
  assert.ok(bestSquad(s.squads)!.felled > 0 && s.gateLow <= s.gate && s.gateLow > 0)
  for (const [o, names] of [[d, ['struck', 'dropped']], [d.raid, ['hurt']], [d.walls.shots, ['step', 'blow']], [d.walls.cannons, ['fire']]] as const) for (const n of names) assert.ok(!Object.hasOwn(o, n), `${n} is the raid's own again`)
  console.log(faction, 'held', s.felled, JSON.stringify(s.by), bestSquad(s.squads)!.name)
  d.dispose()
}

{
  // left alone the gate falls: the wave it fell in is told as lost, with those who still came
  const d = city('tide')
  const s = play(d, false)
  const last = s.list[s.list.length - 1]
  assert.ok(!s.held && s.gate === 0 && s.gateLow === 0)
  assert.ok(!last.beaten && last.wave === s.wave && last.of > last.felled && last.gate === 0)
  assert.ok(s.list.slice(0, -1).every((w) => w.beaten))
  assert.equal(sum(s), s.felled)
  assert.equal(payout(s, 0).total, (s.wave - 1) * PAY.wave + Math.min(PAY.cannon.most, Math.floor(s.by.cannons / PAY.cannon.kills)))
  d.dispose()
}

{
  // a bought cannon puts its own shell in as it fires, laid over ours: whose shot it was is still known
  const d = city('stone')
  const keeper = new ScoreKeeper(d)
  const { cannons, shots } = d.walls
  const fire = cannons.fire
  const bought = (cannons.fire = (c) => {
    const went = fire.call(cannons, c)
    const shot = shots.flying[shots.flying.length - 1]
    if (went) shot.spec = { ...shot.spec, damage: 1e5 }
    return went
  })
  d.raid.sound()
  for (let i = 0; i < 400; i++) d.update(1 / 20, FRAME)
  const foe = (): (typeof d.raid.living)[number] => d.raid.living.find((r) => r.kind !== 'ram')!
  const gun = cannons.list[0]
  gun.gunner = 'player'
  const mark = cannons.mark(gun)
  const victims = d.raid.living.filter((r) => r.kind !== 'ram').slice(0, 3)
  for (const v of victims) Object.assign(v, { x: mark.x, z: mark.z, stun: 9 })
  const was = keeper.score()
  gun.load = 0
  assert.ok(cannons.fire(gun))
  gun.gunner = null
  for (let i = 0; i < 80; i++) d.update(1 / 20, FRAME)
  keeper.look()
  const own = keeper.score()
  assert.ok(own.ownCannon > was.ownCannon, 'the player\'s own shell')
  // what comes straight at the raid is the hero's; one they have set on fire is theirs too, though no blow fells them
  const a = foe()
  d.raid.hurt(a.id, { damage: 1e5 })
  const b = foe()
  b.hp = 5
  d.raid.hurt(b.id, { damage: 1, burn: 6 })
  for (let i = 0; i < 40 && b.hp > 0; i++) {
    d.raid.update(1 / 20)
    keeper.look()
  }
  keeper.look()
  assert.ok(b.hp <= 0)
  assert.equal(keeper.score().by.hero, own.by.hero + 2)
  // what lies over ours is not torn off, and ours only passes on
  const felled = keeper.score().felled
  keeper.dispose()
  assert.equal(cannons.fire, bought)
  d.raid.hurt(foe().id, { damage: 1e5 })
  assert.equal(d.raid.felled, felled + 1)
  assert.equal(keeper.score().by.hero, own.by.hero + 2)
  d.dispose()
}

console.log('siege victory summary: rules, ledger, words and whole raids ok')
