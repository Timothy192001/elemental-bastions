// Small line marks for the shop's cards, drawn in the text's colour.
import type { BuildingId } from '../../economy/upgrades/index.ts'
import type { SaleId } from './trade.ts'

const PATHS: Readonly<Record<BuildingId | SaleId, string>> = {
  'outer-walls': 'M3 20V8h3v3h4V8h4v3h4V8h3v12zM3 15h18M9 15v5M15 11v4',
  'elemental-turrets': 'M7 21l1-9h8l1 9zM6 12V7h3v2h6V7h3v5M12 3v3',
  blacksmith: 'M3 9h13c2 0 4-1 5-2v3c-1 3-4 4-7 4v3h3v3H7v-3h3v-3C6 14 4 12 3 9z',
  'training-ground': 'M5 4l11 11M19 4L8 15M4 15l5 5M20 15l-5 5M6 18l-2 2M18 18l2 2',
  'citadel-vault': 'M4 5h16v14H4zM12 9a3 3 0 100 6 3 3 0 000-6M12 7v2M12 15v2M7 12h2M15 12h2',
  timber: 'M4 14l12-7 4 2-12 7zM4 14v4l4 2v-4M8 20l12-7V9',
  stone: 'M3 19v-6h8v6zM13 19v-6h8v6zM8 11V5h8v6z',
  iron: 'M7 9h10l4 9H3zM7 9l2-3h6l2 3M9 13h6',
  essence: 'M12 3l6 9-6 9-6-9zM6 12h12M12 3l-2 9 2 9 2-9z',
  'shatter-boulder': 'M8 5l7-1 5 6-2 8-8 2-6-6zM8 5l3 6 9-1M11 11l-1 9',
  'quake-mortar': 'M12 3a4 4 0 100 8 4 4 0 000-8M2 17l4-3 3 4 3-5 3 5 3-4 4 3M5 21h14',
  'frost-lance': 'M12 2v20M7 5l5 4 5-4M7 19l5-4 5 4M4 9l16 6M20 9L4 15',
  'surge-wave': 'M3 16c0-7 5-11 10-10 4 1 5 5 2 7-2 1-4 0-4-2M3 16c3 0 3 3 6 3s3-3 6-3 3 3 6 3',
  'magma-mortar': 'M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9M4 21h16',
  'ember-scattershot': 'M4 12h4M10 12l9-6M10 12h10M10 12l9 6M19 6h1M20 12h1M19 18h1',
  'cyclone-push': 'M4 6h16M6 10h12M8 14h8M10 18h5M12 21h1',
  'razor-volley': 'M3 8c6-4 12-4 18 0-6-1-12-1-18 0M3 14c6-4 12-4 18 0-6-1-12-1-18 0M3 20c6-4 12-4 18 0-6-1-12-1-18 0',
}

export const iconSvg = (id: BuildingId | SaleId): string =>
  `<svg class="ebmk-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[id]}"/></svg>`
