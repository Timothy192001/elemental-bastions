// The four modes and four elements as players know them, and how the game's own ids map onto them. Pure.

export const PLAY_MODES = ['arena-1v1', 'arena-3v3', 'large-3v3', 'city-stand'] as const
export type PlayMode = (typeof PLAY_MODES)[number]
export const PLAY_MODE_NAME: Record<PlayMode | 'other', string> = {
  'arena-1v1': '1v1 Arena',
  'arena-3v3': '3v3 Arena',
  'large-3v3': '3v3 Large-Scale',
  'city-stand': 'City Last Stand',
  other: 'Other modes',
}

export const PLAY_ELEMENTS = ['flame', 'tide', 'stone', 'gale'] as const
export type PlayElement = (typeof PLAY_ELEMENTS)[number]
export const PLAY_ELEMENT_NAME: Record<PlayElement, string> = { flame: 'Flame', tide: 'Tide', stone: 'Stone', gale: 'Gale' }

/** `modes.ts` ids, plus Online 1v1. Anything not listed here is never recorded by name. */
export const GAME_MODES = ['siege', 'conquest', 'stand', 'assault', 'duel', 'depth', 'trial', 'trial2', 'online'] as const
export type GameMode = (typeof GAME_MODES)[number]

/** The game has no 3v3 mode yet, so its big-army modes count as 'other' and not as something they are not. */
const MODE_OF: Record<GameMode, PlayMode | 'other'> = {
  duel: 'arena-1v1',
  trial: 'arena-1v1',
  trial2: 'arena-1v1',
  online: 'arena-1v1',
  stand: 'city-stand',
  siege: 'other',
  conquest: 'other',
  assault: 'other',
  depth: 'other',
}
const ELEMENT_OF: Record<string, PlayElement> = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }

const isIn = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)
export const isPlayMode = (v: unknown): v is PlayMode => isIn(PLAY_MODES, v)
export const isPlayElement = (v: unknown): v is PlayElement => isIn(PLAY_ELEMENTS, v)
export const isGameMode = (v: unknown): v is GameMode => isIn(GAME_MODES, v)

/** One of the four modes from either name for it (`arena-3v3` or `duel`); 'other' for everything else. */
export function playMode(id: string): PlayMode | 'other' {
  return isPlayMode(id) ? id : isGameMode(id) ? MODE_OF[id] : 'other'
}

/** One of the four elements from either name for it (`flame` or `fire`); null for anything else. */
export function playElement(id: string): PlayElement | null {
  return isPlayElement(id) ? id : Object.hasOwn(ELEMENT_OF, id) ? ELEMENT_OF[id] : null
}
