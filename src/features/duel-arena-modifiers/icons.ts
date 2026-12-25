// The four modifiers' signs, drawn for this game.
import type { ModifierId } from './rules.ts'

const PATHS: Readonly<Record<ModifierId, string>> = {
  'high-wind': 'M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7',
  'molten-floor': 'M3 20h18M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-2 0-5 1-9',
  'frost-slick': 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5',
  'heavy-gravity': 'M12 3v11M7.5 10 12 14.5 16.5 10M4 18h16M7 21h10',
}

export const icon = (id: ModifierId): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[id]}"/></svg>`
