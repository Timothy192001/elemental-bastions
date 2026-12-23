// The main menu's four modes (pure): what each is, who it is played against, and which of the game's modes it opens.
// A mode whose own rules are not in the game yet opens the nearest one that is, and says so (`preview`). When the real
// rules land, one call to `playHubModeWith` puts them behind the same card. Tests in hub.test.ts.

import type { ElementId } from '../game/elements.ts'
import { lastChoices, type MatchSetup, type ModeId } from '../game/modes.ts'

export type HubModeId = 'arena1' | 'arena3' | 'battle3' | 'city'
/** Who is on the other side: the computer, or another player over the duel server. */
export type HubWay = 'ai' | 'online'

export interface HubPlay {
  mode: ModeId
  /** what the match setup starts from (the player can still change it there) */
  setup: Partial<MatchSetup>
}

export interface HubMode {
  id: HubModeId
  name: string
  tag: string
  line: string
  color: string
  /** fighters on the player's side, the player counted */
  team: number
  ways: readonly HubWay[]
  play: HubPlay
  /** what the match is today, while the mode's own rules are not in the game; null: this is the real thing */
  preview: string | null
}

export const HUB_ORDER: readonly HubModeId[] = ['arena1', 'arena3', 'battle3', 'city']

const MODES: Record<HubModeId, HubMode> = {
  arena1: {
    id: 'arena1', name: '1v1 Arena', tag: 'Duel', line: 'You against one bender, in rounds.', color: '#e8d27a', team: 1, ways: ['ai', 'online'],
    play: { mode: 'duel', setup: {} }, preview: null,
  },
  arena3: {
    id: 'arena3', name: '3v3 Arena', tag: 'Team fight', line: 'Three benders a side. No armies.', color: '#ff8a4c', team: 3, ways: ['ai'],
    play: { mode: 'conquest', setup: { teams: 'duo', army: 'standard', map: 'bastions' } },
    preview: 'Preview: plays as Conquest, two small squads a side, until the 3v3 rules are in.',
  },
  battle3: {
    id: 'battle3', name: '3v3 Large-Scale Battle', tag: 'Armies', line: 'Three heroes a side lead whole armies.', color: '#56b4e9', team: 3, ways: ['ai'],
    play: { mode: 'conquest', setup: { teams: 'duo', army: 50, map: 'bastions' } },
    preview: 'Preview: plays as Conquest with 50 fighters a side, until the 3v3 rules are in.',
  },
  city: {
    id: 'city', name: 'City Last Stand', tag: 'Defense', line: 'Hold an Elemental Kingdom city with two teammates.', color: '#d58ab0', team: 3, ways: ['ai'],
    play: { mode: 'stand', setup: { map: 'ruined-plain' } },
    preview: 'Preview: plays as Last Stand, five heroes in the Ruined Plain, until the city defense is in.',
  },
}

const own = new Map<HubModeId, HubPlay>()

/** The real rules of a mode are in the game: its card opens them from now on, and no longer says it is a preview. */
export function playHubModeWith(id: HubModeId, play: HubPlay | null): void {
  if (play) own.set(id, play)
  else own.delete(id)
}

export function hubMode(id: HubModeId): HubMode {
  const play = own.get(id)
  return play ? { ...MODES[id], play, preview: null } : MODES[id]
}

// ---- what is picked -------------------------------------------------------------------------------------------------

export const HUB_KEY = 'eb_hub'
export interface HubChoice {
  mode: HubModeId
  way: HubWay
  el: ElementId
}

const ELS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']

/** Whatever was stored, made safe. */
export function normalizeChoice(raw: unknown): HubChoice {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const mode = HUB_ORDER.find((m) => m === o.mode) ?? 'arena1'
  return { mode, way: MODES[mode].ways.find((w) => w === o.way) ?? 'ai', el: ELS.find((e) => e === o.el) ?? 'fire' }
}

export const pickMode = (c: HubChoice, mode: HubModeId): HubChoice => normalizeChoice({ ...c, mode })
export const pickWay = (c: HubChoice, way: HubWay): HubChoice => normalizeChoice({ ...c, way })
export const pickElement = (c: HubChoice, el: ElementId): HubChoice => normalizeChoice({ ...c, el })

export function readChoice(): HubChoice {
  try {
    return normalizeChoice(JSON.parse(localStorage.getItem(HUB_KEY) ?? 'null'))
  } catch {
    return normalizeChoice(null)
  }
}

export function saveChoice(c: HubChoice): void {
  try {
    localStorage.setItem(HUB_KEY, JSON.stringify(c))
  } catch {
    /* private mode: kept until the page is closed */
  }
}

// ---- Play -----------------------------------------------------------------------------------------------------------

export type Launch = { kind: 'online' } | { kind: 'match'; mode: ModeId; el: ElementId; setup: Partial<MatchSetup> }

/** What Play does. `last`: the last match setup, whose other choices are kept. `online`: is there a duel server? */
export function launchOf(c: HubChoice, last: unknown, online: boolean): Launch {
  if (c.way === 'online' && online) return { kind: 'online' }
  const { mode, setup } = hubMode(c.mode).play
  const s: Partial<MatchSetup> = { ...lastChoices(mode, last), ...setup, mode }
  // nobody is sent to fight their own element because of what was picked for another one
  if (mode === 'duel' && s.duel?.foe.replace('rival-', '') === c.el) s.duel = { ...s.duel, foe: ELS.find((e) => e !== c.el)! }
  return { kind: 'match', mode, el: c.el, setup: s }
}
