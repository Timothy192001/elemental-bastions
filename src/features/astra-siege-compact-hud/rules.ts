// What the compact siege HUD decides (pure: no page, no Three). Every number of the plugin is here, so the styles, the
// controller and the test read the same ones.
//
//   scene   which battle is on the screen: a base siege stormed or held (War Gate), or none
//   fit     the page's shape: a phone held sideways, a phone held upright, or a wider screen
//   dim     after a few quiet seconds the siege's own clusters fade back, so the field is what is seen

/** Which siege is on the screen. */
export type Scene = 'none' | 'attack' | 'defend'

/** The page's shape. */
export type Fit = 'wide' | 'tall' | 'desk'

/** The orders the drawer's tiles stand for: `orders-drawer`'s four and its walls' toggle, and the two `clean-hud-orders`
 *  adds to an attack. */
export type OrderTile = 'charge' | 'hold' | 'flank' | 'rally' | 'retreat' | 'focus' | 'guns'

export const COMPACT = {
  /** seconds between two looks at the page (never every frame) */
  every: 0.25,
  /** looks after the drawer is found in which the tiles other features add to it are still looked for */
  tileTries: 16,
  /** a finger's least target, px (Apple's and Google's guides: 44 and 48) */
  touch: 44,
  /** the Orders toggle, px: a phone, a wider screen */
  chip: { phone: 46, desk: 44 },
  /** a tile in the open drawer, px high; a phone shows the name alone, a wider screen also a short line */
  tile: { phone: 50, desk: 56 },
  /** the open drawer's width, px (it was 364) */
  drawer: { phone: 292, desk: 316 },
  /** the squad-by-squad view's pieces, px (they were 90 x 46 cards, 52 x 56 roads, 50 x 48 traps, 64 x 48 stances) */
  card: { w: 82, h: 44 },
  lane: { w: 46, h: 46 },
  laneDefend: { w: 64, h: 44 },
  trap: { w: 46, h: 44 },
  stance: { w: 56, h: 44 },
  wheelOpener: { w: 50, h: 46 },
  /** the siege's map on a phone, px (it was 92 sideways, 66 on a short page) */
  map: { phone: 80, short: 62 },
  /** the siege's status card, px wide (it was 132) */
  status: { phone: 112, desk: 124 },
  /** seconds without a touch, a key or a click before the clusters fade back, and how far */
  idle: 4.5,
  faded: 0.58,
  /** seconds the fade takes (none with Reduce motion) */
  fade: 0.35,
  /** seconds a new order's ring runs out from the dot */
  ring: 0.6,
  /** the combat buttons in a siege: this share of the game's own size (`--ebe-u`), drawn closer into their corner */
  pad: 0.84,
  /** ... but the smallest of them (a move, 62 units high) never under this many px */
  padLeast: 52,
} as const

/** The colour of the dot on the Orders toggle for the order that stands: the same as `siege-minimap-orders`' rings
 *  (hold blue, a push amber, a flank green), Rally the horn's gold, the walls' crews pale stone. */
export const ORDER_TINT: Readonly<Record<OrderTile, string>> = {
  charge: '#ffb347',
  hold: '#7cc4ff',
  flank: '#8fd48a',
  rally: '#ffd76a',
  retreat: '#b9a7ff',
  focus: '#ff7a6b',
  guns: '#e8dcc0',
}

/** The tiles in the order a standing one is looked for when several are lit (the toggle is not an order: last). */
export const ORDER_IDS: readonly OrderTile[] = ['charge', 'hold', 'flank', 'rally', 'retreat', 'focus', 'guns']

/** Where each of them is in the open drawer (the drawer's own tiles by `data-id`, the tray's by `data-order`). */
export const TILE_AT: readonly string[] = ORDER_IDS.map((id) => `.ebod-tile[data-id="${id}"],.ebho-order[data-order="${id}"]`)

/** Which siege the page shows. `mode` and `phase` are the game's; `hudShown`: the siege's HUD is on the page and not
 *  hidden; `player`: who the player is in it. */
export function sceneOf(mode: string, phase: string, hudShown: boolean, player: string | null): Scene {
  if (mode !== 'siege' || !hudShown) return 'none'
  if (phase !== 'play' && phase !== 'intro') return 'none'
  return player === 'defender' ? 'defend' : 'attack'
}

/** The page's shape. `coarse`: the main pointer is a finger (`body.eb-phone`). */
export function fitOf(width: number, height: number, coarse: boolean): Fit {
  if (!coarse && width > 900 && height > 560) return 'desk'
  return width >= height ? 'wide' : 'tall'
}

/** Is `id` one of the drawer's order tiles? */
export function isOrderTile(id: string | undefined): id is OrderTile {
  if (!id) return false
  for (let i = 0; i < ORDER_IDS.length; i++) if (ORDER_IDS[i] === id) return true
  return false
}

/** The order that stands, from what the drawer lit: an order before the walls' toggle; '' for none. `lit(i)` says
 *  whether `ORDER_IDS[i]` is lit (so a caller needs no array for it). */
export function standingOf(lit: (i: number) => boolean): OrderTile | '' {
  for (let i = 0; i < ORDER_IDS.length; i++) if (lit(i)) return ORDER_IDS[i]
  return ''
}

/** The fade: seconds since the last touch, a key or a click. */
export interface Idle {
  quiet: number
  faded: boolean
}

export const newIdle = (): Idle => ({ quiet: 0, faded: false })

/** One step. `busy`: a drawer, the squads' view or the order wheel is open, or the siege is not being played (never
 *  faded then). True when `faded` changed. */
export function stepIdle(s: Idle, dt: number, busy: boolean): boolean {
  s.quiet = busy ? 0 : s.quiet + Math.max(0, dt)
  const faded = !busy && s.quiet >= COMPACT.idle
  if (faded === s.faded) return false
  s.faded = faded
  return true
}

/** A touch, a key or a click: the clusters are back at once. True when `faded` changed. */
export function touchIdle(s: Idle): boolean {
  s.quiet = 0
  if (!s.faded) return false
  s.faded = false
  return true
}

/** The smallest move button, in the game's units (the phone pad's `PHONE_PAD`: a move is 68 x 62). */
export const SMALLEST_PAD = 62

/** The combat buttons' unit in a siege, px a unit, from the game's own: `pad` of it, never so small that the smallest
 *  button is under `padLeast` px, never bigger than it was. 0 when the game has none (no touch screen). */
export function padUnit(u: number): number {
  if (!(u > 0)) return 0
  return Math.min(u, Math.max(COMPACT.padLeast / SMALLEST_PAD, u * COMPACT.pad))
}

/** `--ebe-u` as the game writes it ("1.000px"), as a number; 0 when it is not there. */
export function unitOf(css: string): number {
  const n = parseFloat(css)
  return n > 0 && n < 10 ? n : 0
}

/** The round Dodge in a siege, in the game's units: `duel-footwork-camera`'s (its middle from the bottom right, its
 *  size); the game's own (133, 122, 72 across) has its box in the move's over it and in Punch's. */
export const DODGE = { x: 136, y: 116, w: 62 } as const

/** How far the combat buttons reach from their corner, in the game's units (the phone pad's `PHONE_REACH`). */
export const PAD_REACH = { x: 322, y: 254 } as const

/** Area on the page, px², of the siege's controls at rest before and with the plugin: the Orders button (104 x 48 as the
 *  drawer draws it) against the small square, and the box the combat buttons fill from their corner at the game's unit
 *  `u` (0: a screen without them) against the siege's. */
export function restArea(fit: Fit, u: number): { before: number; after: number } {
  const chip = fit === 'desk' ? COMPACT.chip.desk : COMPACT.chip.phone
  const p = padUnit(u)
  return {
    before: 104 * 48 + PAD_REACH.x * u * PAD_REACH.y * u,
    after: chip * chip + PAD_REACH.x * p * PAD_REACH.y * p,
  }
}
