import type { ProgressItem } from './view.ts'

// Our own marks, drawn in the cell's colour (currentColor).
const PATHS: Record<ProgressItem, string> = {
  // A coin stamped with battlements.
  gold: '<circle cx="12" cy="12" r="9.5" fill="currentColor" fill-opacity=".22"/><path d="M7.5 15.5v-7h2.4v2h1.1v-2h2v2h1.1v-2h2.4v7Z" fill="currentColor"/>',
  // One drop with a spark inside.
  essence: '<path d="M12 2.5c4 4.6 6.8 7.9 6.8 11.7a6.8 6.8 0 0 1-13.6 0C5.2 10.4 8 7.1 12 2.5Z" fill="currentColor" fill-opacity=".22"/><path d="m12 9.5 1.2 3.3 3.3 1.2-3.3 1.2L12 18.5l-1.2-3.3L7.5 14l3.3-1.2Z" fill="currentColor" stroke="none"/>',
  // Two splinters of glass.
  shards: '<path d="m9.5 2.5 5 7.5-4.5 11.5L4.5 11Z" fill="currentColor" fill-opacity=".22"/><path d="m9.5 2.5.5 19M4.5 11l5.2 1.5L14.5 10M17.5 9l3 4.5-3.5 7-2-4.5Z"/>',
  // A shield with a battlement for its top edge.
  league: '<path d="M4 3.5h3.7v2h2.5v-2h3.6v2h2.5v-2H20V12c0 4.7-3.2 7.7-8 9.5C7.2 19.7 4 16.7 4 12Z" fill="currentColor" fill-opacity=".28"/><path d="m8 12.5 4-3 4 3M8 16l4-3 4 3"/>',
  // A crested helm.
  hero: '<path d="M4.5 20v-7a7.5 7.5 0 0 1 15 0v7h-5v-5h-5v5Z" fill="currentColor" fill-opacity=".22"/><path d="M12 5.5v-3M7.5 12h9"/>',
  // Three soldiers' heads and shoulders.
  army: '<circle cx="12" cy="8" r="3.2" fill="currentColor" fill-opacity=".22"/><path d="M6.5 20c0-4 2.2-6.3 5.5-6.3s5.5 2.3 5.5 6.3ZM5.8 6.8a2.3 2.3 0 0 0 0 4.5M2 18c0-2.5 1-4.2 2.8-4.9M18.2 6.8a2.3 2.3 0 0 1 0 4.5M22 18c0-2.5-1-4.2-2.8-4.9"/>',
}

export function iconSvg(item: ProgressItem): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[item]}</svg>`
}
