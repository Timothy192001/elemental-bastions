import assert from 'node:assert/strict'
import { PIECE_KINDS } from '../../bases/city-expansion/base-builder/catalog.ts'
import { DEFENSE_TRAP_KINDS } from '../../bases/city-expansion/base-defense-traps/trapCatalog.ts'
import { bossHealth } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import {
  BOSSES, BUILDINGS, CAMPAIGN_WAVES, CHAPTERS, CONTENT, FACTIONS, TRAPS, bossById, bossEntryHealth, buildingById, chapterById, checkContent, factionById, trapById,
  waveById, waveThreat, wavesOf, type Content,
} from './index.ts'

let n = 0
function test(name: string, run: () => void): void {
  run()
  n++
  console.log(`ok - ${name}`)
}
/** The tables with some of them replaced have exactly these problems (parts of the lines, in order). */
function wrong(change: Partial<Content>, ...parts: string[]): void {
  const got = checkContent({ ...CONTENT, ...change })
  assert.equal(got.length, parts.length, `wanted ${parts.length} problems, got: ${got.join(' | ') || 'none'}`)
  parts.forEach((p, i) => assert.ok(got[i].includes(p), `wanted "${p}" in "${got[i]}"`))
}
const first = <T,>(list: readonly T[], change: object): T[] => [{ ...list[0], ...change }, ...list.slice(1)]

test('the tables as they stand have nothing wrong with them', () => {
  assert.deepEqual(checkContent(), [])
})

test('everything the game has is in them, and is found by its id', () => {
  assert.deepEqual(FACTIONS.map((f) => f.id), FACTION_IDS)
  for (const kind of PIECE_KINDS) assert.ok(buildingById(kind), kind)
  for (const kind of DEFENSE_TRAP_KINDS) assert.ok(trapById(kind), kind)
  for (const id of FACTION_IDS) {
    const own = BOSSES.find((b) => b.faction === id)!
    assert.equal(bossById(own.id), own)
    for (const level of [1, 4, 10]) assert.equal(bossEntryHealth(own, level), bossHealth(id, level))
    assert.equal(factionById(id)?.id, id)
  }
  assert.equal(trapById('toString'), undefined)
})

test('the campaign: every land ends with its own champion, and each is harder than the one before', () => {
  const last = CHAPTERS.map((c) => wavesOf(c.id).at(-1)!)
  last.forEach((w, i) => {
    assert.equal(bossById(w.boss!)?.faction, CHAPTERS[i].attacker)
    if (i) assert.ok(waveThreat(w) > waveThreat(last[i - 1]) && CHAPTERS[i].level > CHAPTERS[i - 1].level, w.id)
  })
  assert.equal(CHAPTERS.reduce((k, c) => k + wavesOf(c.id).length, 0), CAMPAIGN_WAVES.length)
  assert.equal(waveById('cinder-reach-2')?.chapter, chapterById('cinder-reach')?.id)
})

test('a new building, trap, boss, land and wave are nothing but new entries', () => {
  const boss = { ...BOSSES[0], id: 'marble-sentinel', name: 'Marble Sentinel', attacks: [{ ...BOSSES[0].attacks[0], id: 'marble-slam', name: 'White Hammer' }] }
  wrong({
    buildings: [...BUILDINGS, { id: 'bath-house', category: 'buildings', name: 'Bath House', w: 4, d: 3, height: 6, cost: { gold: 260, essence: 20 }, limit: 2, variants: 1 }],
    traps: [...TRAPS, { ...TRAPS[0], id: 'thorn-net', name: 'Thorn Net', solid: false }],
    bosses: [...BOSSES, boss],
    chapters: [...CHAPTERS, { id: 'white-quarry', name: 'White Quarry', attacker: boss.faction, level: 10 }],
    waves: [
      ...CAMPAIGN_WAVES,
      { id: 'white-quarry-1', chapter: 'white-quarry', number: 1, title: 'Dust', hint: 'They are many.', roads: 1, boss: null, groups: [{ unit: 'vanguard', count: 9, tier: 3 }] },
      { id: 'white-quarry-2', chapter: 'white-quarry', number: 2, title: 'The Sentinel', hint: 'Hold.', roads: 1, boss: boss.id, groups: [{ unit: 'champion', count: 1, tier: 3 }, { unit: 'vanguard', count: 9, tier: 3 }] },
    ],
  })
})

test('a value of the wrong kind, a missing field and a misspelt one are all told, with where they are', () => {
  const { height: _, ...flat } = BUILDINGS[0]
  wrong({ buildings: [{ ...flat, w: 2.5, cost: { gold: -5, essence: Number.NaN }, hight: 3 } as never] },
    "building 'keep'.w: 2.5", "building 'keep'.height: undefined", "'keep'.cost.gold: -5", "'keep'.cost.essence: NaN", "'keep'.hight: nobody knows")
  wrong({ traps: [null as never] }, 'trap 0: null is not an object')
  wrong({ traps: first(TRAPS, { id: 'Spike Barricade' }) }, 'is not an id like')
  wrong({ traps: first(TRAPS, { faction: 'lava' }) }, 'is not one of stone, flame, gale, tide')
  wrong({ traps: first(TRAPS, { slow: { share: 1.4, linger: 1, always: false } }) }, '.slow.share: 1.4')
  wrong({ traps: [...TRAPS, TRAPS[1]] }, 'this id is there twice')
})

test('entries that contradict themselves', () => {
  wrong({ factions: first(FACTIONS, { element: 'water' }) }, "the game's stone is earth")
  wrong({ factions: first(FACTIONS, { stats: { ...FACTIONS[0].stats, power: 100 } }) }, '435 points')
  wrong({ factions: FACTIONS.slice(1) }, "faction 'stone': is missing")
  wrong({ buildings: first(BUILDINGS, { passage: [3, 9] }) }, '.passage')
  wrong({ buildings: first(BUILDINGS, { cost: { gold: 0, essence: 0 } }) }, 'costs nothing')
  wrong({ traps: first(TRAPS, { reach: { hx: 0, hz: 0, r: 1 } }) }, 'smaller than its trigger')
  wrong({ traps: first(TRAPS, { every: 5 }) }, 'longer than it is on')
  wrong({ traps: first(TRAPS, { slow: null, damage: 0, launch: 0, knock: 0 }) }, 'does nothing')
  const [slam, ...rest] = BOSSES[0].attacks
  wrong({ bosses: first(BOSSES, { attacks: [{ ...slam, phase: 2 }] }) }, 'none it can use from the start')
  wrong({ bosses: first(BOSSES, { attacks: [{ ...slam, zones: [{ shape: 'cone', outer: 4 }] }, ...rest] }) }, 'a cone needs its half width')
  wrong({ bosses: first(BOSSES, { attacks: [{ ...slam, reach: [5, 2] }, ...rest] }) }, '5 is not below 2')
  wrong({ bosses: first(BOSSES, { attacks: BOSSES[1].attacks }) }, 'twice', 'twice', 'twice')
})

test('waves that lead nowhere', () => {
  const at = (id: string, change: object) => CAMPAIGN_WAVES.map((w) => (w.id === id ? { ...w, ...change } : w))
  wrong({ waves: at('highreed-passes-1', { chapter: 'nowhere' }) }, "there is no 'nowhere'")
  wrong({ waves: at('highreed-passes-4', { boss: 'nobody' }) }, "there is no 'nobody'")
  wrong({ waves: at('highreed-passes-4', { boss: 'glacier-warden' }) }, "is tide's, the army is gale's")
  wrong({ waves: at('highreed-passes-4', { boss: null }) }, '1 champions, but its boss is null')
  wrong({ waves: at('highreed-passes-3', { groups: [{ unit: 'dragon', count: 0, tier: 4 }] }) }, "'dragon'", '.count: 0', '.tier: 4')
  wrong({ waves: at('highreed-passes-3', { groups: [{ unit: 'vanguard', count: 2, tier: 1 }] }) }, 'no stronger than the one before')
  wrong({ waves: CAMPAIGN_WAVES.filter((w) => w.id !== 'cinder-reach-2') }, "number: 3, but it is number 2", 'number: 4', 'number: 5')
  wrong({ chapters: [...CHAPTERS, { id: 'empty-land', name: 'Empty Land', attacker: 'tide', level: 2 }] }, 'has no waves')
  // a boss taken out of its table is missed by the wave it leads
  wrong({ bosses: BOSSES.filter((b) => b.id !== 'obsidian-warlord') }, "wave 'cinder-reach-5'.boss: there is no 'obsidian-warlord'")
})

console.log(`content-tables: ${n} tests passed`)
