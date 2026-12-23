// Move pages: the five moves under the fingers, as the player ordered them, for each bender. A page is five moves; the
// Switch Set button (Tab, the right stick, the phone's Set button) goes on to the next page and round to the first.
// The Dodge is on no page: it has its own button in every one of them.
//
// Pure but for the last part, which keeps the pages on this device (localStorage `eb_loadouts`). The editor is
// loadout-panel.ts, the buttons bending-input.ts, the screen bending-hud.ts. Tests in loadouts.test.ts.

import { BEND_KITS, type BendKitId, type BendMoveId } from './bending-moves.ts'

export const LOADOUT = { size: 5, maxPages: 6, key: 'eb_loadouts' } as const

/** A bender's pages, each of exactly five different moves. */
export type MovePages = BendMoveId[][]
export type Loadouts = Record<BendKitId, MovePages>

export const KIT_IDS: readonly BendKitId[] = ['earth', 'water', 'fire', 'air']

/** Every move a page may hold: the bender's whole list but the Dodge. */
export const pageMoves = (kit: BendKitId): BendMoveId[] => BEND_KITS[kit].order.filter((id) => id !== 'dodge')

/** What a new player starts with: a shot, a wall, a control and a finisher on the first page, the rest close behind. */
const DEFAULTS: Record<BendKitId, readonly (readonly BendMoveId[])[]> = {
  earth: [
    ['slab-shot', 'stone-wall', 'splitstone', 'mountain-spikes', 'seismic-slam'],
    ['rock-gauntlets', 'earth-block', 'stone-kick', 'stone-ride', 'slab-shot'],
    ['stone-jaws', 'falling-mountain', 'magma-rift', 'stone-wall', 'seismic-slam'],
  ],
  water: [
    ['water-jet', 'water-wall', 'water-whip', 'ice-spikes', 'tidal-rush'],
    ['ice-prison', 'ice-wall', 'frost-nova', 'water-spout', 'water-jet'],
    ['serpent-tide', 'hail-lances', 'maelstrom', 'water-wall', 'tidal-rush'],
  ],
  fire: [
    ['fire-ball', 'fire-wall', 'fire-jabs', 'fire-lightning', 'fire-dash'],
    ['fire-whip', 'fire-roundhouse', 'fire-axe', 'fire-spin', 'fire-arc'],
    ['fire-finisher', 'fire-barrage', 'fire-combustion', 'fire-hover', 'fire-ball'],
    ['fire-thunder', 'fire-chain', 'fire-static', 'fire-lightning', 'fire-finisher'],
    ['twin-dragons', 'ball-lightning', 'fire-whirl', 'fire-wall', 'fire-dash'],
  ],
  air: [
    ['air-blade', 'air-wall', 'air-push', 'air-tunnel', 'air-scooter'],
    ['air-vacuum', 'air-shield', 'air-crescent', 'air-butterfly', 'air-double'],
    ['air-hurricane', 'air-volley', 'air-cyclone', 'air-updraft', 'air-leap'],
    ['air-deflect', 'air-glide', 'air-blade', 'air-wall', 'air-tunnel'],
    ['downburst', 'sky-prison', 'thunderclap', 'air-wall', 'air-leap'],
  ],
}

export const defaultPages = (kit: BendKitId): MovePages => DEFAULTS[kit].map((p) => [...p])

export const defaultLoadouts = (): Loadouts => ({ earth: defaultPages('earth'), water: defaultPages('water'), fire: defaultPages('fire'), air: defaultPages('air') })

/** Pages out of storage: unknown, foreign and doubled moves go, holes are filled with moves the page has not got yet. */
export function normalizePages(kit: BendKitId, raw: unknown): MovePages {
  if (!Array.isArray(raw)) return defaultPages(kit)
  const all = pageMoves(kit)
  const known = new Set<string>(all)
  const out: MovePages = []
  for (const p of raw.slice(0, LOADOUT.maxPages)) {
    if (!Array.isArray(p)) continue
    const page: BendMoveId[] = []
    for (const id of p) if (typeof id === 'string' && known.has(id) && !page.includes(id as BendMoveId) && page.length < LOADOUT.size) page.push(id as BendMoveId)
    if (!page.length) continue
    for (const id of [...DEFAULTS[kit][0], ...all]) if (page.length < LOADOUT.size && !page.includes(id)) page.push(id)
    out.push(page)
  }
  return out.length ? out : defaultPages(kit)
}

export function normalizeLoadouts(raw: unknown): Loadouts {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { earth: normalizePages('earth', o.earth), water: normalizePages('water', o.water), fire: normalizePages('fire', o.fire), air: normalizePages('air', o.air) }
}

/** Puts a move on a button. If the page has it already the two buttons change places, so a page never doubles a move. */
export function placeMove(pages: MovePages, page: number, at: number, id: BendMoveId): MovePages {
  const out = pages.map((p) => [...p])
  const p = out[page]
  if (!p || at < 0 || at >= p.length) return out
  const was = p.indexOf(id)
  if (was >= 0) p[was] = p[at]
  p[at] = id
  return out
}

/** One more page, filled with moves that are on no page yet, then the favourites; the same pages when there is no room. */
export function addPage(kit: BendKitId, pages: MovePages): MovePages {
  if (pages.length >= LOADOUT.maxPages) return pages
  const page: BendMoveId[] = []
  for (const id of [...unplaced(kit, pages), ...pages[0], ...pageMoves(kit)]) if (page.length < LOADOUT.size && !page.includes(id)) page.push(id)
  return [...pages.map((p) => [...p]), page]
}

/** Takes a page away; the last one stays. */
export function removePage(pages: MovePages, page: number): MovePages {
  return pages.length <= 1 ? pages : pages.filter((_, i) => i !== page)
}

/** Moves a page one place earlier or later. */
export function shiftPage(pages: MovePages, page: number, by: 1 | -1): MovePages {
  const to = page + by
  if (!pages[page] || !pages[to]) return pages
  const out = [...pages]
  ;[out[page], out[to]] = [out[to], out[page]]
  return out
}

/** The bender's moves that are on none of the pages. */
export const unplaced = (kit: BendKitId, pages: MovePages): BendMoveId[] => pageMoves(kit).filter((id) => !pages.some((p) => p.includes(id)))

/** The next page, round to the first (or back round to the last). */
export const turnPage = (page: number, count: number, step: 1 | -1 = 1): number => (count < 1 ? 0 : (((page + step) % count) + count) % count)

// ---- on this device -------------------------------------------------------------------------------------------------

let now: Loadouts | null = null
/** goes up with every change, so the HUD knows to dress its buttons again */
let version = 0

function read(): Loadouts {
  try {
    const s = localStorage.getItem(LOADOUT.key)
    return normalizeLoadouts(s ? JSON.parse(s) : null)
  } catch {
    return defaultLoadouts()
  }
}

/** The pages of one bender (do not change them: `setPages`). */
export function getPages(kit: BendKitId): MovePages {
  return (now ??= read())[kit]
}

export const loadoutVersion = (): number => version

export function setPages(kit: BendKitId, pages: MovePages): void {
  now = { ...(now ?? read()), [kit]: normalizePages(kit, pages) }
  version++
  try {
    localStorage.setItem(LOADOUT.key, JSON.stringify({ v: 1, ...now }))
  } catch {
    /* private mode: kept until the page is closed */
  }
}

/** Reset to Default, for one bender. */
export const resetPages = (kit: BendKitId): void => setPages(kit, defaultPages(kit))
