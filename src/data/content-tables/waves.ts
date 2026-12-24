// The campaign's defenses: in each of the four lands an army comes at your walls, wave by wave, its champion last.
// Plain data: a new wave is an entry in `CAMPAIGN_WAVES`, a new land one in `CHAPTERS` as well.
//
// The numbers are what the wave director (`city-expansion/siege-wave-director`) makes for bases of level 1, 3, 5 and 8
// against attackers of 0, 1000, 2000 and 3000 trophies. Nobody has played them as a campaign yet.
import { threatOf, WAVE_UNITS, type WaveGroup } from '../../bases/city-expansion/siege-wave-director/waveTemplates.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { bossById, type BossEntry } from './bosses.ts'
import { factionId } from './factions.ts'
import { checkTable, list, lookup, oneOf, orNull, shape, slug, text, whole } from './schema.ts'

/** One land's defense, in the order they are played. */
export interface ChapterEntry {
  readonly id: string
  readonly name: string
  /** Whose army comes. */
  readonly attacker: FactionId
  /** The level (1-10) of the base it is meant for, and of its champion. */
  readonly level: number
}

export interface WaveEntry {
  readonly id: string
  readonly chapter: string
  /** From 1, without gaps, within its chapter. */
  readonly number: number
  readonly title: string
  /** What the defender can do about it, in one line. */
  readonly hint: string
  /** Roads it comes by. */
  readonly roads: 1 | 2 | 3
  /** The champion who leads it (an id in `BOSSES`); it is the `champion` among the groups. */
  readonly boss: string | null
  readonly groups: readonly Readonly<WaveGroup>[]
}

export const CHAPTERS: readonly ChapterEntry[] = [
  { id: 'highreed-passes', name: 'Highreed Passes', attacker: 'gale', level: 1 },
  { id: 'saltmere-shallows', name: 'Saltmere Shallows', attacker: 'tide', level: 3 },
  { id: 'cinder-reach', name: 'Cinder Reach', attacker: 'flame', level: 5 },
  { id: 'quarry-marches', name: 'Quarry Marches', attacker: 'stone', level: 8 },
]

export const CAMPAIGN_WAVES: readonly WaveEntry[] = [
  { id: 'highreed-passes-1', chapter: 'highreed-passes', number: 1, title: 'The Vanguard', hint: 'Foot soldiers on one road. Meet them there.', roads: 1, boss: null,
    groups: [{ unit: 'vanguard', count: 6, tier: 1 }, { unit: 'shieldbearer', count: 2, tier: 1 }] },
  { id: 'highreed-passes-2', chapter: 'highreed-passes', number: 2, title: 'Elementalists', hint: 'They throw from afar. Take the upper walls and strike first.', roads: 2, boss: null,
    groups: [{ unit: 'elementalist', count: 6, tier: 1 }, { unit: 'shieldbearer', count: 1, tier: 1 }, { unit: 'vanguard', count: 1, tier: 1 }] },
  { id: 'highreed-passes-3', chapter: 'highreed-passes', number: 3, title: 'Rams at the Gate', hint: 'Rams make for the War Gate. Break them on the road.', roads: 2, boss: null,
    groups: [{ unit: 'ram', count: 1, tier: 1 }, { unit: 'vanguard', count: 3, tier: 1 }, { unit: 'shieldbearer', count: 2, tier: 1 }, { unit: 'breacher', count: 1, tier: 1 }] },
  { id: 'highreed-passes-4', chapter: 'highreed-passes', number: 4, title: 'The Tempest Master', hint: 'Their champion leads. Fell them and the host breaks.', roads: 3, boss: 'tempest-master',
    groups: [{ unit: 'champion', count: 1, tier: 1 }, { unit: 'vanguard', count: 3, tier: 1 }, { unit: 'shieldbearer', count: 1, tier: 1 }, { unit: 'elementalist', count: 2, tier: 1 }] },

  { id: 'saltmere-shallows-1', chapter: 'saltmere-shallows', number: 1, title: 'The Vanguard', hint: 'Foot soldiers on one road. Meet them there.', roads: 1, boss: null,
    groups: [{ unit: 'vanguard', count: 9, tier: 1 }, { unit: 'shieldbearer', count: 2, tier: 1 }] },
  { id: 'saltmere-shallows-2', chapter: 'saltmere-shallows', number: 2, title: 'Elementalists', hint: 'They throw from afar. Take the upper walls and strike first.', roads: 2, boss: null,
    groups: [{ unit: 'elementalist', count: 7, tier: 1 }, { unit: 'shieldbearer', count: 2, tier: 1 }, { unit: 'vanguard', count: 2, tier: 1 }] },
  { id: 'saltmere-shallows-3', chapter: 'saltmere-shallows', number: 3, title: 'Rams at the Gate', hint: 'Rams make for the War Gate. Break them on the road.', roads: 2, boss: null,
    groups: [{ unit: 'ram', count: 1, tier: 1 }, { unit: 'vanguard', count: 5, tier: 1 }, { unit: 'shieldbearer', count: 4, tier: 1 }, { unit: 'breacher', count: 2, tier: 1 }] },
  { id: 'saltmere-shallows-4', chapter: 'saltmere-shallows', number: 4, title: 'Catapults', hint: 'Catapults stand off on the flanks. Turn your cannons on them.', roads: 3, boss: null,
    groups: [{ unit: 'catapult', count: 1, tier: 1 }, { unit: 'elementalist', count: 6, tier: 1 }, { unit: 'vanguard', count: 6, tier: 1 }, { unit: 'shieldbearer', count: 2, tier: 1 }] },
  { id: 'saltmere-shallows-5', chapter: 'saltmere-shallows', number: 5, title: 'The Glacier Warden', hint: 'Their champion leads. Fell them and the host breaks.', roads: 3, boss: 'glacier-warden',
    groups: [{ unit: 'champion', count: 1, tier: 1 }, { unit: 'vanguard', count: 5, tier: 1 }, { unit: 'shieldbearer', count: 2, tier: 1 }, { unit: 'elementalist', count: 5, tier: 1 }] },

  { id: 'cinder-reach-1', chapter: 'cinder-reach', number: 1, title: 'The Vanguard', hint: 'Foot soldiers on one road. Meet them there.', roads: 1, boss: null,
    groups: [{ unit: 'vanguard', count: 8, tier: 2 }, { unit: 'shieldbearer', count: 2, tier: 2 }] },
  { id: 'cinder-reach-2', chapter: 'cinder-reach', number: 2, title: 'Elementalists', hint: 'They throw from afar. Take the upper walls and strike first.', roads: 2, boss: null,
    groups: [{ unit: 'elementalist', count: 6, tier: 2 }, { unit: 'shieldbearer', count: 2, tier: 2 }, { unit: 'vanguard', count: 2, tier: 2 }] },
  { id: 'cinder-reach-3', chapter: 'cinder-reach', number: 3, title: 'Rams at the Gate', hint: 'Rams make for the War Gate. Break them on the road.', roads: 2, boss: null,
    groups: [{ unit: 'ram', count: 1, tier: 2 }, { unit: 'vanguard', count: 5, tier: 2 }, { unit: 'shieldbearer', count: 4, tier: 2 }, { unit: 'breacher', count: 2, tier: 2 }] },
  { id: 'cinder-reach-4', chapter: 'cinder-reach', number: 4, title: 'Catapults', hint: 'Catapults stand off on the flanks. Turn your cannons on them.', roads: 3, boss: null,
    groups: [{ unit: 'catapult', count: 1, tier: 2 }, { unit: 'elementalist', count: 6, tier: 2 }, { unit: 'vanguard', count: 6, tier: 2 }, { unit: 'shieldbearer', count: 2, tier: 2 }] },
  { id: 'cinder-reach-5', chapter: 'cinder-reach', number: 5, title: 'The Obsidian Warlord', hint: 'Their champion leads. Fell them and the host breaks.', roads: 3, boss: 'obsidian-warlord',
    groups: [{ unit: 'champion', count: 1, tier: 2 }, { unit: 'vanguard', count: 6, tier: 2 }, { unit: 'shieldbearer', count: 3, tier: 2 }, { unit: 'elementalist', count: 5, tier: 2 }] },

  { id: 'quarry-marches-1', chapter: 'quarry-marches', number: 1, title: 'The Vanguard', hint: 'Foot soldiers on one road. Meet them there.', roads: 1, boss: null,
    groups: [{ unit: 'vanguard', count: 8, tier: 3 }, { unit: 'shieldbearer', count: 2, tier: 3 }] },
  { id: 'quarry-marches-2', chapter: 'quarry-marches', number: 2, title: 'Elementalists', hint: 'They throw from afar. Take the upper walls and strike first.', roads: 2, boss: null,
    groups: [{ unit: 'elementalist', count: 6, tier: 3 }, { unit: 'shieldbearer', count: 2, tier: 3 }, { unit: 'vanguard', count: 2, tier: 3 }] },
  { id: 'quarry-marches-3', chapter: 'quarry-marches', number: 3, title: 'Rams at the Gate', hint: 'Rams make for the War Gate. Break them on the road.', roads: 2, boss: null,
    groups: [{ unit: 'ram', count: 2, tier: 3 }, { unit: 'vanguard', count: 4, tier: 3 }, { unit: 'shieldbearer', count: 4, tier: 3 }, { unit: 'breacher', count: 2, tier: 3 }] },
  { id: 'quarry-marches-4', chapter: 'quarry-marches', number: 4, title: 'Catapults', hint: 'Catapults stand off on the flanks. Turn your cannons on them.', roads: 3, boss: null,
    groups: [{ unit: 'catapult', count: 2, tier: 3 }, { unit: 'elementalist', count: 5, tier: 3 }, { unit: 'vanguard', count: 5, tier: 3 }, { unit: 'shieldbearer', count: 2, tier: 3 }] },
  { id: 'quarry-marches-5', chapter: 'quarry-marches', number: 5, title: 'The Whole Host', hint: 'Every road at once. Keep somebody back for the gate.', roads: 3, boss: null,
    groups: [{ unit: 'ram', count: 1, tier: 3 }, { unit: 'catapult', count: 1, tier: 3 }, { unit: 'vanguard', count: 6, tier: 3 }, { unit: 'elementalist', count: 6, tier: 3 }, { unit: 'shieldbearer', count: 2, tier: 3 }, { unit: 'breacher', count: 2, tier: 3 }] },
  { id: 'quarry-marches-6', chapter: 'quarry-marches', number: 6, title: 'The Granite Juggernaut', hint: 'Their champion leads. Fell them and the host breaks.', roads: 3, boss: 'granite-juggernaut',
    groups: [{ unit: 'champion', count: 1, tier: 3 }, { unit: 'ram', count: 1, tier: 3 }, { unit: 'vanguard', count: 8, tier: 3 }, { unit: 'shieldbearer', count: 3, tier: 3 }, { unit: 'elementalist', count: 7, tier: 3 }] },
]

export const chapterById = lookup(CHAPTERS)
export const waveById = lookup(CAMPAIGN_WAVES)

/** A chapter's waves, first to last. */
export const wavesOf = (chapter: string, waves: readonly WaveEntry[] = CAMPAIGN_WAVES): WaveEntry[] =>
  waves.filter((w) => w.chapter === chapter).sort((a, b) => a.number - b.number)

/** What a wave is worth, on the wave director's scale. */
export const waveThreat = (w: Pick<WaveEntry, 'groups'>): number => w.groups.reduce((n, g) => n + threatOf(g), 0)

const chapterShape = shape<ChapterEntry>({ id: slug, name: text(32), attacker: factionId, level: whole(1, 10) })
const wave = shape<WaveEntry>({
  id: slug, chapter: slug, number: whole(1), title: text(32), hint: text(), roads: oneOf([1, 2, 3]), boss: orNull(slug),
  groups: list(shape<WaveGroup>({ unit: oneOf(Object.keys(WAVE_UNITS)), count: whole(1), tier: oneOf([1, 2, 3]) }), 1),
})

export function checkWaves(waves: readonly WaveEntry[], chapters: readonly ChapterEntry[], boss: (id: string) => BossEntry | undefined = bossById): string[] {
  const wrong = [
    ...checkTable('chapter', chapters, chapterShape),
    ...checkTable('wave', waves, wave, (w, path) => {
      const own: string[] = []
      const land = chapters.find((c) => c.id === w.chapter)
      if (!land) own.push(`${path}.chapter: there is no '${w.chapter}'`)
      const leads = w.groups.reduce((n, g) => n + (g.unit === 'champion' ? g.count : 0), 0)
      if (leads !== (w.boss === null ? 0 : 1)) own.push(`${path}.groups: ${leads} champions, but its boss is ${w.boss}`)
      if (w.boss !== null) {
        const b = boss(w.boss)
        if (!b) own.push(`${path}.boss: there is no '${w.boss}'`)
        else if (land && b.faction !== land.attacker) own.push(`${path}.boss: '${w.boss}' is ${b.faction}'s, the army is ${land.attacker}'s`)
      }
      if (new Set(w.groups.map((g) => g.unit)).size < w.groups.length) own.push(`${path}.groups: a unit is there twice`)
      return own
    }),
  ]
  // (what follows needs sound entries)
  if (wrong.length) return wrong
  for (const c of chapters) {
    const own = wavesOf(c.id, waves)
    const path = `chapter '${c.id}'`
    if (!own.length) wrong.push(`${path}: has no waves`)
    own.forEach((w, i) => {
      if (w.number !== i + 1) wrong.push(`wave '${w.id}'.number: ${w.number}, but it is number ${i + 1} of its chapter`)
      if (i > 0 && waveThreat(w) <= waveThreat(own[i - 1])) wrong.push(`wave '${w.id}': no stronger than the one before it`)
      if (w.boss !== null && i < own.length - 1) wrong.push(`wave '${w.id}'.boss: a champion comes last, or not at all`)
    })
  }
  return wrong
}
