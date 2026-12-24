// The four resources' own marks, drawn in the pill's colour (currentColor). Readable at 16 px.
import type { ResourceId } from './rules.ts'

const PATHS: Record<ResourceId, string> = {
  // a coin stamped with battlements
  gold: '<circle cx="12" cy="12" r="9.5" fill="currentColor" fill-opacity=".25"/><path d="M7.5 15.5v-7h2.4v2h1.1v-2h2v2h1.1v-2h2.4v7Z" fill="currentColor"/>',
  // three dressed blocks, one on two
  stone: '<path d="M7 4.5h10v7H7Z" fill="currentColor" fill-opacity=".5"/><path d="M2.5 11.5H12v8H2.5ZM12 11.5h9.5v8H12Z" fill="currentColor" fill-opacity=".22"/>',
  // two logs, their cut ends to the front
  timber: '<path d="M7.5 3.5 18 3.5a4 4 0 0 1 0 8H7.5M7.5 12.5H18a4 4 0 0 1 0 8H7.5" fill="currentColor" fill-opacity=".22"/><circle cx="7" cy="7.5" r="4" fill="currentColor" fill-opacity=".4"/><circle cx="7" cy="16.5" r="4" fill="currentColor" fill-opacity=".4"/><path d="M7 7.5h.01M7 16.5h.01" stroke-width="2.6"/>',
  // a cut crystal and a splinter
  elementalShards: '<path d="m9.5 2.5 5 7.5-4.5 11.5L4.5 11Z" fill="currentColor" fill-opacity=".3"/><path d="m9.5 2.5.5 19M4.5 11l5.2 1.5L14.5 10M17.5 9l3 4.5-3.5 7-2-4.5Z"/>',
}

export function resourceIcon(id: ResourceId): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[id]}</svg>`
}
