// The game's name, wherever the menus say it. `applyBrand` renames what is already on the page (the live main menu of
// src/hub, the classic menu under it, the tab); index.html and the manifest are files, so their words are only suggested.
import type { HubModeId } from '../../hub/modes.ts'

export const GAME_NAME = 'Elemental Bases'
export const TAGLINE = 'Raise your base. Command your army. Break theirs.'

/** For public/manifest.webmanifest. `start_url` and `scope` stay as they are, so installed copies are renamed in place.
 *  (Under an icon a phone shows about 12 letters.) */
export const MANIFEST_SUGGESTION = {
  name: GAME_NAME,
  short_name: 'Bases',
  description: 'Choose Stone, Tide, Flame or Gale. Raise your base, train your army and take the enemy citadel.',
} as const

/** The hub's lines in the words of this game. A mode left out keeps its own line. */
export const MODE_LINES: Readonly<Partial<Record<HubModeId, string>>> = {
  arena1: 'You against one rival, in rounds.',
  arena3: 'Three fighters a side. No armies.',
  city: 'Hold a faction city with two teammates.',
}

/** Rename the page. Safe to call again. */
export function applyBrand(menu: HTMLElement): void {
  document.title = GAME_NAME
  for (const h of menu.querySelectorAll('.ebhub-head h1, .panel > h1')) h.textContent = GAME_NAME
  for (const [id, line] of Object.entries(MODE_LINES)) {
    const span = menu.querySelector(`.ebhub-mode[data-mode="${id}"] > span`)
    if (span) span.textContent = line
  }
}
