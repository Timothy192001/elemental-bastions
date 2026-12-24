import type { FactionId } from '../../core/index.ts'

// Our own marks, drawn in the card's colour (currentColor).
const PATHS: Record<FactionId, string> = {
  stone: '<path d="M32 6 54 20v24L32 58 10 44V20Z" fill="currentColor" fill-opacity=".16"/><path d="M32 6 54 20v24L32 58 10 44V20Z M10 44l14-16 8 9 10-15 12 22"/>',
  tide: '<circle cx="32" cy="32" r="26" fill="currentColor" fill-opacity=".14"/><path d="M7 38c8 0 8-6 13-15 5-8 18-10 24-1 4 7-1 14-7 13-5-1-6-7-2-9M9 45c7 5 13 5 20 0s13-5 26-1M18 53c5 2 9 1 13-1s9-2 14 0"/>',
  flame: '<path d="M33 5c3 11 18 18 18 34 0 11-8 19-19 19S13 50 13 39c0-8 5-12 8-19 4 3 5 6 5 10 6-6 9-14 7-25Z" fill="currentColor" fill-opacity=".16"/><path d="M33 5c3 11 18 18 18 34 0 11-8 19-19 19S13 50 13 39c0-8 5-12 8-19 4 3 5 6 5 10 6-6 9-14 7-25ZM32 58c-6 0-9-4-9-9 0-6 6-8 9-14 3 6 9 8 9 14 0 5-3 9-9 9Z"/>',
  gale: '<circle cx="32" cy="32" r="26" fill="currentColor" fill-opacity=".1"/><path d="M6 24h32c9 0 10-13 1-13-5 0-7 4-6 7M6 33h44c10 0 10 14 0 14-5 0-7-4-6-7M14 42h16c8 0 8 12 0 12-4 0-6-3-5-6"/>',
}

export function emblemSvg(f: FactionId): string {
  return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[f]}</svg>`
}
