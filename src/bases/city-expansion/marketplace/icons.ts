// Small two-tone drawings for the trading screen (currentColor over a softer fill). Original.
import type { MerchantId, WareArt } from './goods.ts'

const svg = (inner: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`
const F = 'fill="currentColor" fill-opacity=".28"'

const WARES: Readonly<Record<WareArt, string>> = {
  ration: `<path ${F} d="M12 41c-5-8-3-18 6-24h12c9 6 11 16 6 24z"/><path d="M16 17c3-3 1-7-1-9 6 2 12 2 18 0-2 2-4 6-1 9M15 17h18"/><path d="M19 28h10M24 23v10"/>`,
  bandage: `<ellipse ${F} cx="24" cy="14" rx="13" ry="6"/><path d="M11 14v18c0 3 6 6 13 6s13-3 13-6V14M24 14a4 2 0 1 0 4 1M37 24c4 1 6 6 5 14l-7-3"/>`,
  drill: `<path ${F} d="M24 13c-5-4-11-4-17-3v27c6-1 12-1 17 3 5-4 11-4 17-3V10c-6-1-12-1-17 3z"/><path d="M24 13v27M12 18l7 1M12 24l7 1M30 19l6-1M30 25l6-1"/>`,
  contract: `<path ${F} d="M12 7h20l5 5v24H12z"/><path d="M32 7v5h5M18 17h12M18 23h12"/><circle ${F} cx="30" cy="35" r="5"/><path d="m27 39-1 5 4-2 4 2-1-5"/>`,
  whetstone: `<path ${F} d="M8 32l22-6 10 4-22 7z"/><path d="M8 32v4l10 5v-4M18 41l22-7v-4M20 24 36 8l4-1-1 4-13 13"/>`,
  padding: `<path ${F} d="M16 8c4 4 12 4 16 0l9 6-4 9-4-2v20H15V21l-4 2-4-9z"/><path d="m16 22 16 14M16 32l7 6M23 19l9 8M32 22 16 36M25 19l-9 8"/>`,
  ingot: `<path ${F} d="M16 24h16l4 10H12zM5 34h14l3 8H2zM29 34h14l3 8H26z" transform="translate(0 -4)"/><path d="M20 24h8" transform="translate(0 -12)"/>`,
  oil: `<path ${F} d="M14 20h20l3 5v16H11V25z"/><path d="M18 20v-7h9v7M27 15l9-5 2 3M24 27c-3 4-4 5-4 7a4 4 0 0 0 8 0c0-2-1-3-4-7z"/>`,
  timber: `<path ${F} d="M13 26 33 14l9 4-20 13zM13 26v9l9 5v-9M22 40l20-13v-9"/><path d="M6 20 26 9l7 5M6 20v8l7 4"/>`,
  hide: `<path ${F} d="M24 7c3 0 4 3 8 3 3 0 5-3 8-2 1 5-3 7-3 12 0 6 5 9 4 15-4 2-7-2-10-1-3 1-3 6-7 6s-4-5-7-6c-3-1-6 3-10 1-1-6 4-9 4-15 0-5-4-7-3-12 3-1 5 2 8 2 4 0 5-3 8-3z"/><path d="M24 14v18"/>`,
  plan: `<path ${F} d="M10 10h28v28H10z"/><path d="M10 10c-4 0-4 6 0 6M38 38c4 0 4-6 0-6M16 32l8-15 8 15zM19 27h10M24 17v15"/>`,
  vial: `<path d="M20 7h8M21 7v28a3 3 0 0 0 6 0V7"/><path ${F} d="M21 20h6v15a3 3 0 0 1-6 0z"/>`,
  flask: `<path d="M19 7h10M21 7v12L10 35c-2 3 0 6 3 6h22c3 0 5-3 3-6L27 19V7"/><path ${F} d="M16 27h16l6 9c1 3 0 5-3 5H13c-3 0-4-2-3-5z"/>`,
  carboy: `<path d="M20 6h8M21 6v7c-8 2-12 8-12 15 0 6 2 10 5 13h20c3-3 5-7 5-13 0-7-4-13-12-15V6"/><path ${F} d="M10 24h28c2 7 0 13-4 17H14c-4-4-6-10-4-17z"/><path d="M10 33h28"/>`,
  essence: `<path ${F} d="M24 6 36 24 24 42 12 24z"/><path d="M24 6v36M12 24h24M18 15l6 9 6-9"/>`,
}

const MERCHANTS: Readonly<Record<MerchantId | 'ledger', string>> = {
  quartermaster: `<path ${F} d="M8 10c10 3 22 3 32 0 1 14-4 24-16 31C12 34 7 24 8 10z"/><path d="M24 17v14M18 23h12"/>`,
  broker: `<path ${F} d="M8 10h22l9 6-9 6H8z"/><path d="M16 22v19h6V22"/>`,
  alchemist: WARES.flask,
  weaver: `<path d="M9 8h30"/><path ${F} d="M13 8h22v33l-11-8-11 8z"/>`,
  trader: `<path d="M24 7v33M15 41h18M9 13h30"/><path ${F} d="M3 27h12a6 6 0 0 1-12 0zM33 27h12a6 6 0 0 1-12 0z"/><path d="M9 13 3 27M9 13l6 14M39 13l-6 14M39 13l6 14"/>`,
  ledger: WARES.drill,
}

const COINS = {
  gold: '<circle cx="24" cy="24" r="16" fill="#d9a83f" stroke="#8a6420"/><circle cx="24" cy="24" r="10" stroke="#8a6420"/><path d="M20 24h8M24 20v8" stroke="#8a6420"/>',
  essence: '<path d="M24 5 37 24 24 43 11 24z" fill="var(--glow)" stroke="#f3e6c8" stroke-opacity=".7"/><path d="M24 5v38M11 24h26" stroke="#14110e" stroke-opacity=".35"/>',
  shards: '<path d="m18 6 9 6 2 14-8 16-9-14zM31 14l7 5 1 12-7 8-3-13z" fill="#c9a6e8" stroke="#6d4a8f"/>',
} as const

export const wareIcon = (art: WareArt): string => svg(WARES[art])
export const merchantIcon = (id: MerchantId | 'ledger'): string => svg(MERCHANTS[id])
export const coinIcon = (c: keyof typeof COINS): string => svg(COINS[c])
