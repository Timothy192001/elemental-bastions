// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hero-skill-tree/hero-skill-tree.test.ts
import assert from 'node:assert/strict'
import { activeBase, changeBaseSlots, createBase, deleteBase, duplicateBase, loadBaseSlots, useBase } from '../../bases/city-expansion/base-save-slots/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import type { FightEnd, HeroEdge } from '../../bases/integration/stage2/index.ts'
import type { FeatureContext } from '../types.ts'
import { VictoryWatch, layEdge, layRaid, withSkills, type RaidParts } from './fights.ts'
import {
  BRANCHES, COSTS, MOST_POINTS, STATS, TIERS, TREES, WORTH, bonusOf, describe, newMastery, pay, payFor, pointsLeft, readMastery, skillState, spentOn,
  takeBack, unlock, type Stat, type Victory,
} from './rules.ts'
import { MASTERY_KEY, changeMastery, loadMastery } from './store.ts'

const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`)
const kept = new Map<string, string>()
let full = false
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem(k: string, v: string) {
      if (full) throw new Error('full')
      kept.set(k, v)
    },
    removeItem: (k: string) => kept.delete(k),
  },
})

// ---- the trees ----
{
  const names = new Set<string>()
  for (const f of FACTION_IDS) for (const b of BRANCHES) {
    assert.equal(TREES[f][b].length, TIERS)
    let worth = 0
    for (const { name, gives } of TREES[f][b]) {
      assert.ok(!names.has(name), `${name} is there twice`)
      assert.ok(name.length <= 16, `${name} is too long for a phone`)
      names.add(name)
      assert.ok(describe(gives).length > 0)
      for (const [k, v] of Object.entries(gives)) worth += v * WORTH[k as Stat]
    }
    near(worth, 10, `${f} ${b}`)
  }
  assert.equal(names.size, 48)
  assert.equal(describe({ damage: 3, push: 5 }), '+3% damage, +5% harder push on the walls')
}

// ---- unlocking ----
let m = newMastery(3)
assert.equal(skillState(m, 'flame', 'offense', 0), 'open')
assert.equal(skillState(m, 'flame', 'offense', 1), 'locked')
assert.equal(unlock(m, 'flame', 'offense', 1), m, 'not before the one under it')
m = unlock(unlock(m, 'flame', 'offense', 0), 'flame', 'offense', 1)
assert.equal(pointsLeft(m), 1)
assert.equal(skillState(m, 'flame', 'offense', 1), 'learned')
assert.equal(skillState(m, 'flame', 'offense', 2), 'dear')
assert.equal(unlock(m, 'flame', 'offense', 2), m, 'not without the points')
assert.equal(unlock(m, 'flame', 'offense', 0), m, 'not twice')
m = unlock(m, 'tide', 'bastion', 0)
assert.equal(pointsLeft(m), 0)
assert.equal(bonusOf(m, 'flame').damage, 3)
assert.equal(bonusOf(m, 'tide').recovery, 5)
assert.equal(bonusOf(m, 'tide').damage, 0, 'a faction has only its own')
m = takeBack(m, 'flame')
assert.equal(pointsLeft(m), 2)
assert.equal(m.trees.tide.bastion, 1)
assert.equal(takeBack(m, 'flame'), m)
{
  let all = newMastery(100)
  for (const f of FACTION_IDS) for (const b of BRANCHES) for (let t = 0; t < TIERS; t++) all = unlock(all, f, b, t)
  assert.equal(pointsLeft(all), 100 - 12 * COSTS.reduce<number>((a, c) => a + c, 0))
  for (const f of FACTION_IDS) {
    const sum = bonusOf(all, f)
    for (const k of ['damage', 'armor', 'health', 'speed'] as const) assert.ok(sum[k] <= 9, `${f} ${k} ${sum[k]}`)
    assert.equal(spentOn(all, f), 21)
  }
  assert.deepEqual(readMastery(JSON.parse(JSON.stringify(all))), all)
}

// ---- a save that is not sound ----
for (const bad of [undefined, null, 3, 'x', [], { earned: 'x', trees: 3 }, { earned: NaN }, { earned: -4, trees: { flame: null } }]) assert.deepEqual(readMastery(bad), newMastery())
assert.equal(readMastery({ earned: 1e12 }).earned, MOST_POINTS)
assert.deepEqual(readMastery({ earned: 8, trees: { tide: { offense: 4 }, stone: { offense: 99, bastion: 2.7 } } }).trees.stone, { offense: 0, bastion: 0, mobility: 0 }, 'more than was paid')
assert.equal(pointsLeft(readMastery({ earned: 8, trees: { tide: { offense: 4 }, stone: { offense: 99 } } })), 1)

// ---- what a victory pays ----
assert.deepEqual([payFor({ kind: 'duel', master: false }), payFor({ kind: 'duel', master: true }), payFor({ kind: 'match', master: false }), payFor({ kind: 'raid' })], [1, 2, 2, 2])
assert.equal(pay(newMastery(MOST_POINTS), { kind: 'raid' }).earned, MOST_POINTS)

// ---- a save slot each ----
{
  const first = loadMastery()
  assert.equal(kept.size, 0, 'looking writes nothing')
  assert.equal(changeMastery(first.slot, (x) => x), null)
  assert.equal(kept.size, 0, 'no change, nothing written')
  changeBaseSlots((s) => ({ ok: true, id: s.active, slots: { ...s, bases: s.bases.map((b) => ({ ...b, extras: { other: { kept: true } } })) } }))
  assert.equal(changeMastery(first.slot, () => unlock(newMastery(5), 'gale', 'mobility', 0)), null)
  assert.deepEqual(activeBase(loadBaseSlots()).extras.other, { kept: true }, "another module's things stay")
  const made = changeBaseSlots((s) => createBase(s, 'tide'))
  assert.ok(made.ok)
  if (made.ok) changeBaseSlots((s) => useBase(s, made.id))
  assert.equal(loadMastery().mastery.earned, 0, 'a new base starts anew')
  changeMastery(loadMastery().slot, (x) => pay(x, { kind: 'raid' }))
  assert.equal(loadMastery().mastery.earned, 2)
  changeBaseSlots((s) => useBase(s, first.slot))
  assert.equal(pointsLeft(loadMastery().mastery), 4)
  assert.equal(loadMastery().mastery.trees.gale.mobility, 1)
  const copy = changeBaseSlots((s) => duplicateBase(s, first.slot))
  if (copy.ok) assert.ok(copy.slots.bases.at(-1)!.extras[MASTERY_KEY])
  if (made.ok) {
    changeBaseSlots((s) => deleteBase(s, made.id))
    assert.ok(changeMastery(made.id, (x) => pay(x, { kind: 'raid' })), 'a base that is gone')
  }
  full = true
  assert.ok(changeMastery(first.slot, (x) => pay(x, { kind: 'raid' })), 'says that the device did not take it')
  full = false
  assert.equal(loadMastery().mastery.earned, 5)
}

// ---- in a match ----
const none = bonusOf(newMastery(), 'flame')
const some = { ...none, damage: 10, armor: 10, health: 5, speed: 4, recovery: 20 }
const base: HeroEdge = { health: 1.1, dealt: 1.2, taken: 0.9, speed: 1, heal: 1, locked: ['x'] }
{
  assert.equal(withSkills(null, none), null, 'nothing learned: the fight is as it was')
  assert.equal(withSkills(base, none), base)
  const alone = withSkills(null, some)!
  near(alone.dealt, 1.1, 'dealt')
  near(alone.taken, 0.9, 'taken')
  near(alone.heal, 1.2, 'heal')
  assert.deepEqual(alone.locked, [])
  const both = withSkills(base, some)!
  near(both.dealt, 1.32, 'on top of the gear')
  near(both.taken, 0.81, 'taken on top')
  assert.deepEqual(both.locked, ['x'])

  let own: HeroEdge | null = null
  let now = some
  let asked = 0
  const left = { outcome: 'left', damage: 0, destroyed: 0 } as unknown as FightEnd
  const stage = { started: () => true, get edge() { return own } }
  const off = layEdge(stage, () => (asked++, now))
  const at = stage.edge
  assert.equal(stage.edge, at)
  assert.equal(asked, 1, 'worked out once a match')
  now = none
  assert.equal(stage.edge, at, 'a match goes on as it began')
  assert.equal((stage.started as (l: FightEnd) => boolean)(left), true)
  assert.equal(stage.edge, null)
  own = base
  now = some
  near(stage.edge!.dealt, 1.32, 'another edge under it')
  off()
  assert.equal(stage.edge, base)
}

// ---- on the walls, and victories ----
const raidOf = () => {
  const seen: number[][] = []
  const parts = {
    raid: { phase: 'muster', get over() { return this.phase === 'held' || this.phase === 'lost' }, hurt: (_: number, b: { damage: number; knock?: number }) => void seen.push([b.damage, b.knock ?? 0]) },
    city: { hitWall: (_: string, damage: number) => void seen.push([damage]) },
  }
  return { seen, parts, as: parts as unknown as RaidParts }
}
{
  const r = raidOf()
  layRaid(r.as, { ...none, damage: 10, push: 50, walls: 20 })
  r.as.raid.hurt(1, { damage: 100, knock: 2 })
  r.as.city.hitWall('gate', 100)
  near(r.seen[0][0], 110, 'damage')
  near(r.seen[0][1], 3, 'push')
  near(r.seen[1][0], 80, 'walls')
}
{
  const end = { dataset: { result: 'win' } }
  Object.assign(globalThis, { document: { getElementById: () => end } })
  let raid: ReturnType<typeof raidOf> | null = null
  const setup: { difficulty: string; duel?: { dojo: string | null } } = { difficulty: 'samurai' }
  const ctx = { mode: 'menu', phase: 'menu', hook: (n: string) => (n === 'cityRaid' ? raid?.as ?? null : n === 'cityInfo' ? { faction: 'stone' } : { mode: ctx.mode, setup }) }
  const won: Victory[] = []
  const watch = new VictoryWatch((v) => won.push(v), () => none)
  const go = (mode: string, phase: string): number => {
    Object.assign(ctx, { mode, phase })
    won.length = 0
    for (let i = 0; i < 3; i++) watch.update(ctx as unknown as FeatureContext)
    return won.length
  }
  assert.equal(go('duel', 'play') + go('duel', 'ending'), 0)
  assert.equal(go('duel', 'ended'), 1, 'once')
  assert.deepEqual(won[0], { kind: 'duel', master: false })
  go('duel', 'intro')
  setup.difficulty = 'master'
  assert.equal(go('duel', 'ended'), 1, 'a rematch counts again')
  assert.deepEqual(won[0], { kind: 'duel', master: true })
  go('duel', 'intro')
  setup.duel = { dojo: 'bot' }
  assert.equal(go('duel', 'ended'), 0, 'practice')
  go('menu', 'menu')
  assert.equal(go('siege', 'ended'), 1, "the dojo's setting is the duel's")
  go('siege', 'intro')
  end.dataset.result = 'lose'
  assert.equal(go('siege', 'ended'), 0, 'lost')
  assert.equal(go('city', 'menu'), 0)
  raid = raidOf()
  assert.equal(go('city', 'menu'), 0)
  raid.parts.raid.phase = 'held'
  assert.equal(go('city', 'menu'), 1)
  assert.deepEqual(won[0], { kind: 'raid' })
  raid = raidOf()
  go('city', 'menu')
  raid.parts.raid.phase = 'lost'
  assert.equal(go('city', 'menu'), 0)
}
assert.equal(Object.keys(STATS).length, Object.keys(WORTH).length)
console.log('hero skill tree: all good')
