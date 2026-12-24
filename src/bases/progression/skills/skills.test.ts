import assert from 'node:assert/strict'
import { BEND_KITS, BEND_MOVES } from '../../../game/bending-moves.ts'
import { FACTION_IDS, toElement } from '../../core/index.ts'
import {
  BONUS_CAPS, BONUS_IDS, BRANCH_NAMES, SKILL_BRANCHES, SKILL_TREES,
  canUnlock, getSkill, learnedMoves, learnedTactics, newSkillState, normalizeSkillState, passiveBonuses, respec,
  spentPoints, sumBonuses, treeProblems, unlockBlock, unlockSkill,
  type SkillNode, type SkillState,
} from './index.ts'

const cost = (nodes: readonly SkillNode[]) => nodes.reduce((sum, n) => sum + n.cost, 0)
const ALL = FACTION_IDS.flatMap((f) => SKILL_TREES[f])

// The four trees: sound, three branches each, and alike in size, price and worth.
assert.deepEqual(treeProblems(ALL), [])
assert.equal(new Set(ALL.map((n) => n.name)).size, ALL.length, 'no name twice')
for (const f of FACTION_IDS) {
  const tree = SKILL_TREES[f]
  assert.deepEqual(treeProblems(tree), [], `${f} is sound by itself`)
  assert.ok(tree.every((n) => n.faction === f && getSkill(n.id) === n && n.name && n.text))
  assert.equal(cost(tree), cost(SKILL_TREES.stone), `${f} costs what the others cost`)
  for (const b of SKILL_BRANCHES) {
    const branch = tree.filter((n) => n.branch === b)
    assert.equal(branch.length, 5, `${f} ${b}`)
    assert.equal(branch.filter((n) => n.requires.length === 0).length, 1, `${f} ${b} has one way in`)
  }

  // Hero skills are this element's own moves, under the name the game shows; the others teach no move.
  const kit = BEND_KITS[toElement(f)]
  for (const n of tree) {
    assert.equal(n.moveId !== undefined, n.branch === 'hero', n.id)
    if (n.moveId === undefined) continue
    const move = kit.order.find((id) => id === n.moveId)
    assert.ok(move, `${n.id}: ${n.moveId} is a ${f} move`)
    assert.equal(BEND_MOVES[move!].name, n.name)
  }
  assert.deepEqual(tree.flatMap((n) => n.tactic ?? []), ['shield-march', 'flank', 'breach', 'assault'])

  // Worth, as shares of the caps: the same for all, and no tree pays for something the cap takes away.
  const worth = tree.reduce((sum, n) => sum + BONUS_IDS.reduce((s, b) => s + (n.bonuses?.[b] ?? 0) / BONUS_CAPS[b], 0), 0)
  assert.ok(Math.abs(worth - 4.2) < 1e-9, `${f} is worth ${worth}`)
  for (const b of BONUS_IDS) {
    const raw = tree.reduce((sum, n) => sum + (n.bonuses?.[b] ?? 0), 0)
    assert.ok(raw <= BONUS_CAPS[b], `${f} ${b}: ${raw}%`)
  }
}

// Broken trees are found out.
{
  const node = (id: string, requires: string[], more: Partial<SkillNode> = {}): SkillNode =>
    ({ id, faction: 'stone', branch: 'hero', name: id, text: id, cost: 1, requires, ...more })
  const says = (nodes: SkillNode[], what: RegExp) => assert.match(treeProblems(nodes).join('\n'), what)
  assert.deepEqual(treeProblems([node('d', ['b', 'c']), node('b', ['a']), node('c', ['a']), node('a', [])]), [], 'a diamond, in any order')
  says([node('a', ['a'])], /circles: a$/)
  says([node('root', []), node('a', ['root', 'c']), node('b', ['a']), node('c', ['b'])], /circles: a, b, c$/)
  says([node('a', ['gone'])], /needs gone, which is not in the tree/)
  says([node('a', []), node('a', [])], /used twice/)
  says([node('a', [], { faction: 'tide' }), node('b', ['a'])], /another faction/)
  says([node('a', [], { cost: 0 })], /cost 0/)
}

/** Unlock whatever can be, until nothing more can. */
function buyAll(state: SkillState): SkillState {
  let s = state
  for (let before = -1; before !== s.unlocked.length; ) {
    before = s.unlocked.length
    for (const n of SKILL_TREES[s.faction]) s = unlockSkill(n.id, s)
  }
  return s
}

// Unlocking: what comes before, the price, the faction, never twice, never in place.
{
  const start = newSkillState('stone', 3)
  assert.equal(unlockBlock('nothing', start), 'unknown')
  assert.equal(unlockBlock('tide-hero-1', start), 'other-faction')
  assert.equal(unlockBlock('stone-hero-3', start), 'needs-skill')
  assert.equal(unlockSkill('stone-hero-3', start), start, 'nothing happens')
  const one = unlockSkill('stone-hero-1', start)
  assert.deepEqual(start, newSkillState('stone', 3), 'the old state is untouched')
  assert.deepEqual(one, { faction: 'stone', points: 2, unlocked: ['stone-hero-1'] })
  assert.equal(unlockBlock('stone-hero-1', one), 'already')
  const two = unlockSkill('stone-hero-3', one)
  assert.equal(two.points, 0, 'exactly enough is enough')
  assert.equal(unlockBlock('stone-hero-2', two), 'needs-points')
  assert.deepEqual(learnedMoves(two), ['splitstone', 'stone-jaws'])

  // The last squad tactic needs the hero's signature move besides its own branch.
  let squad = newSkillState('stone', 99)
  for (const n of [1, 2, 3, 4]) squad = unlockSkill(`stone-squad-${n}`, squad)
  assert.equal(unlockBlock('stone-squad-5', squad), 'needs-skill')
  for (const id of ['stone-hero-1', 'stone-hero-3']) squad = unlockSkill(id, squad)
  assert.ok(canUnlock('stone-squad-5', squad))
}

// Every tree can be bought whole for its price, and given back for all of it.
for (const f of FACTION_IDS) {
  const price = cost(SKILL_TREES[f])
  const full = buyAll(newSkillState(f, price))
  assert.equal(full.unlocked.length, SKILL_TREES[f].length, `${f} can all be reached`)
  assert.equal(full.points, 0)
  assert.equal(spentPoints(full), price)
  assert.equal(learnedMoves(full).length, 5)
  assert.equal(learnedTactics(full).length, 4)
  assert.deepEqual(respec(full), newSkillState(f, price))

  // One branch: the others stay, but for the squad tactic that stood on the hero's move.
  const noHero = respec(full, 'hero')
  assert.equal(noHero.unlocked.length, 9)
  assert.ok(!noHero.unlocked.includes(`${f}-squad-5`))
  assert.equal(noHero.points + spentPoints(noHero), price, 'no point lost or made')
  assert.equal(respec(full, 'base').unlocked.length, 10)
  assert.equal(buyAll(noHero).points, 0, 'and it can be bought again')
}

// Bonuses: nothing at the start, exact sums, held at the caps.
{
  assert.ok(Object.values(passiveBonuses(newSkillState('gale', 9))).every((v) => v === 0))
  const gale = passiveBonuses(buyAll(newSkillState('gale', 99)))
  assert.equal(gale.cooldownCut, 0.07)
  assert.equal(gale.squadSpeed, 0.07)
  assert.equal(gale.heroHealth, 0)
  assert.equal(passiveBonuses(buyAll(newSkillState('stone', 99))).squadDefense, 0.2)
  for (const b of BONUS_IDS) {
    assert.ok(BONUS_CAPS[b] <= 20)
    assert.equal(sumBonuses([{ bonuses: { [b]: 15 } }, { bonuses: { [b]: 15 } }])[b], BONUS_CAPS[b] / 100, `${b} is capped`)
    assert.equal(sumBonuses([{ bonuses: { [b]: -15 } }])[b], 0)
  }
}

// Stored values made safe.
{
  const full = buyAll(newSkillState('flame', 30))
  assert.deepEqual(normalizeSkillState(JSON.parse(JSON.stringify(full)), 'flame'), full, 'a good save comes back as it was')
  for (const junk of [null, undefined, 7, 'x', [], { points: NaN, unlocked: 'all' }])
    assert.deepEqual(normalizeSkillState(junk, 'tide'), newSkillState('tide'))
  assert.deepEqual(
    normalizeSkillState({ points: 2.9, unlocked: ['tide-hero-1', 'tide-hero-1', 'gone', 4, 'flame-hero-1', 'tide-hero-5'] }, 'tide'),
    { faction: 'tide', points: 5, unlocked: ['tide-hero-1'] },
    'a skill without what it needs is taken back for its points',
  )
}

// Only our own names: no word of the franchises docs/ip-audit/ looks for, in anything a player reads or in an id.
{
  const BANNED = new RegExp(
    [
      'avatar', 'bend(er|ing|s)?\\b', 'aang', 'korra', 'katara', 'zuko', 'toph', 'azula', 'iroh', 'appa\\b', 'momo\\b', 'nations?\\b',
      '(fire|earth|water|air) (kingdom|tribe|temple|nomad)', 'ba sing', 'omashu', 'agni', 'white lotus', 'dai li', 'scooter',
      'sekiro', 'tsushima', 'nioh', 'naruto', 'mortal kombat', 'tekken', 'street fighter', 'genshin', 'star wars', 'jedi',
      'zelda', 'pok[eé]mon', 'warcraft', 'clash of', 'overwatch', 'marvel', 'hogwarts',
    ].join('|'), 'i')
  assert.match('a water bender', BANNED)
  for (const text of [...Object.values(BRANCH_NAMES), ...ALL.flatMap((n) => [n.id, n.name, n.text, n.moveId ?? ''])])
    assert.ok(!BANNED.test(text), text)
}

console.log('bases skills: ok')
