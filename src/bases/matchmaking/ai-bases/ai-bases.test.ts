import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { nameProblem } from '../../../game/account.ts'
import {
  AI_BASE, GARRISON_POSTS, STANCES, TRAP_MARKS, TRAP_NAMES, TURRET_NAMES, aiBasePower, aiStrength, garrisonSize,
  generateAiBase, generateAiBases, type AiBase, type DefenseStance,
} from './index.ts'

const SEEDS = Array.from({ length: 400 }, (_, i) => i * 7919)
const RATINGS = [0, 60, 150, 400, 1000, 1900, 2600, 3400, 4000, 6000]
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length
const at = (rating: number): AiBase[] => SEEDS.map((s) => generateAiBase(rating, s))

// Seeded: the same input gives the same base, another seed another one, and a base is plain JSON.
assert.deepEqual(generateAiBase(1200, 42), generateAiBase(1200, 42))
assert.ok(new Set(at(1200).map((b) => JSON.stringify({ ...b, id: '' }))).size === SEEDS.length, 'every seed differs')
assert.deepEqual(JSON.parse(JSON.stringify(generateAiBase(1200, 42))), generateAiBase(1200, 42))

// Every base at every rating is one that could stand.
for (const rating of RATINGS) {
  for (const b of at(rating)) {
    const what = `${b.id} (${b.name})`
    assert.equal(nameProblem(b.name), null, what)
    assert.ok(Number.isInteger(b.trophies) && b.trophies >= 0 && Math.abs(b.trophies - rating) <= AI_BASE.spread, what)
    for (const level of [b.wallLevel, b.turretLevel]) assert.ok(Number.isInteger(level) && level >= 1 && level <= 10, what)
    assert.ok(Math.abs(b.wallLevel - b.turretLevel) <= 1, `${what}: turrets keep pace with the walls`)

    assert.ok(b.turrets.length >= 2 && b.turrets.length <= 12, what)
    assert.equal(new Set(b.turrets.map((t) => t.id)).size, b.turrets.length, what)
    for (const t of b.turrets) assert.ok(Math.abs(t.x) <= 40 && Math.abs(t.z) <= 43 && TURRET_NAMES[b.faction][t.kind], what)

    const traps = b.traps.placed
    assert.ok(STANCES[b.stance].patterns.includes(b.traps.pattern), what)
    assert.ok(traps.length >= 2 && traps.length <= 14, what)
    assert.equal(new Set(traps.map((t) => t.id)).size, traps.length, what)
    traps.forEach((t, i) => {
      assert.ok(TRAP_NAMES[b.faction][t.kind], what)
      for (const o of traps.slice(i + 1)) assert.ok(Math.hypot(t.x - o.x, t.z - o.z) >= AI_BASE.trapRadius * 2, `${what}: traps apart`)
      for (const o of b.turrets) assert.ok(Math.hypot(t.x - o.x, t.z - o.z) >= 2.5, `${what}: trap clear of ${o.id}`)
    })

    for (const s of b.garrison) {
      const size = s.troops.reduce((n, t) => n + t.count, 0)
      assert.ok(size >= 3 && size <= AI_BASE.squadSize, `${what}: ${s.id} has ${size}`)
      assert.ok(GARRISON_POSTS[s.post] && s.troops.every((t) => t.count > 0), what)
      assert.equal(s.order === 'sally', s.post === 'gate-front', what)
    }
    const sallying = b.garrison.filter((s) => s.order === 'sally').length
    if (b.stance === 'lockdown-fort') assert.equal(sallying, 0, `${what} stays in`)
    else assert.ok(sallying > 0 && sallying < b.garrison.length, `${what}: some go out, some stay`)
  }
}

// No pattern runs out of marks at full strength, and a sally's road out is clear of its own traps.
for (const style of Object.values(STANCES))
  for (const p of style.patterns) assert.ok(TRAP_MARKS[p].length >= Math.ceil(AI_BASE.traps.to * style.traps), p)
assert.ok(TRAP_MARKS['flank-field'].every((m) => Math.abs(m.x) > 6))

// The same seed at a higher rating is the same base built further: nothing shrinks, nothing leaps.
for (const seed of SEEDS.slice(0, 60)) {
  let last = generateAiBase(0, seed)
  for (let rating = 25; rating <= 4200; rating += 25) {
    const b = generateAiBase(rating, seed)
    assert.deepEqual([b.name, b.faction, b.stance, b.traps.pattern], [last.name, last.faction, last.stance, last.traps.pattern])
    assert.ok(b.trophies >= last.trophies)
    for (const [now, was] of [
      [b.wallLevel, last.wallLevel], [b.turretLevel, last.turretLevel], [b.turrets.length, last.turrets.length],
      [b.traps.placed.length, last.traps.placed.length], [garrisonSize(b), garrisonSize(last)],
    ]) assert.ok(now === was || now === was + 1, `seed ${seed} at ${rating}: ${was} -> ${now}`)
    assert.deepEqual(b.turrets.slice(0, last.turrets.length), last.turrets, 'turrets stay where they were built')
    assert.deepEqual(b.traps.placed.slice(0, last.traps.placed.length), last.traps.placed)
    assert.ok(aiBasePower(b) >= aiBasePower(last))
    last = b
  }
}

// Fair: over many seeds power climbs steadily with the rating, and neither stance nor any faction is the harder draw.
let before = 0
for (const rating of [0, 400, 800, 1300, 1900, 2600, 3400, 4000]) {
  const bases = at(rating)
  const all = mean(bases.map(aiBasePower))
  assert.ok(all > before * 1.1, `power at ${rating}: ${all} after ${before}`)
  before = all
  const group = (f: (b: AiBase) => boolean): number => mean(bases.filter(f).map(aiBasePower))
  for (const s of Object.keys(STANCES) as DefenseStance[])
    assert.ok(Math.abs(group((b) => b.stance === s) / all - 1) < 0.05, `${s} at ${rating}`)
  for (const f of FACTION_IDS) assert.ok(Math.abs(group((b) => b.faction === f) / all - 1) < 0.05, `${f} at ${rating}`)
  assert.ok(Math.max(...bases.map(aiBasePower)) < all * 1.45, `no nasty surprise at ${rating}`)
}

// A newcomer meets a small, plain base; the top meets a finished one.
for (const b of at(0)) assert.ok(b.wallLevel <= 2 && b.turrets.length <= 3 && garrisonSize(b) <= 10, b.id)
assert.ok(mean(at(0).map((b) => b.wallLevel)) < 1.4)
for (const b of at(4200)) assert.ok(b.wallLevel === 10 && b.turretLevel === 10, b.id)

// The stances fight differently.
{
  const bases = at(2600)
  const of = (s: DefenseStance) => bases.filter((b) => b.stance === s)
  const role = (b: AiBase, roles: string[]): number =>
    b.garrison.flatMap((s) => s.troops).filter((t) => roles.includes(t.role)).reduce((n, t) => n + t.count, 0) / garrisonSize(b)
  const [sally, fort] = [of('forward-sally'), of('lockdown-fort')]
  assert.ok(sally.length > 80 && fort.length > 80, 'both are common')
  assert.ok(mean(sally.map(garrisonSize)) > mean(fort.map(garrisonSize)) * 1.2)
  assert.ok(mean(fort.map((b) => b.turrets.length)) > mean(sally.map((b) => b.turrets.length)) * 1.2)
  assert.ok(mean(fort.map((b) => role(b, ['shieldbearer', 'ranged']))) > 0.6)
  assert.ok(mean(sally.map((b) => role(b, ['vanguard', 'breacher']))) > 0.6)
}

// A faction asked for is the one that comes; odd numbers are survived.
for (const f of FACTION_IDS) assert.equal(generateAiBase(900, 3, f).faction, f)
assert.deepEqual(generateAiBase(NaN, 5), generateAiBase(0, 5))
assert.deepEqual(generateAiBase(-300, 5), generateAiBase(0, 5))
assert.equal(aiStrength(1e9), 1)

// Several to choose from: names all different, factions in turn, the same list for the same seed.
for (const seed of SEEDS.slice(0, 100)) {
  const list = generateAiBases(1500, seed, 8)
  assert.equal(new Set(list.map((b) => b.name)).size, 8)
  for (const f of FACTION_IDS) assert.equal(list.filter((b) => b.faction === f).length, 2)
}
assert.deepEqual(generateAiBases(1500, 9, 3), generateAiBases(1500, 9, 3))
assert.deepEqual(generateAiBases(1500, 9, 0), [])
assert.equal(generateAiBases(1500, 9, Infinity).length, AI_BASE.mostChoices)

console.log('ai bases: ok')
