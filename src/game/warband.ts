// The war band (Fortress Siege 10.3, docs/fortress-siege-plan.md "The war band"): the small army you design
// and lead into the Hollow Citadel. Pure rules, no DOM or Three; the Army Builder panel is army-builder.ts.
//
// Up to 4 squads of 2-6 soldiers. Per squad: element, class, size, two armour dyes, a crest, a name, an
// optional champion (a named full captain who leads it), an optional Taishō (one officer whose aura makes the
// squad fight better) and the order it starts with. Command points keep it fair: 30 to spend, +2 for each
// account rank above Ashigaru.

import type { ClassId } from './classes.ts'
import { ORDER, type ElementId } from './elements.ts'
import { RANKS } from './account.ts'

/** The rank and file's class (the Taishō is an officer added to a squad, not a class for all six). */
export type SquadClass = Exclude<ClassId, 'taisho'>
export const SQUAD_CLASSES: readonly SquadClass[] = ['samurai', 'vanguard', 'shinobi']

/** The order a squad starts with (10.10: Follow me / Hold here / Charge the objective). */
export type SquadOrder = 'follow' | 'hold' | 'push'
export const SQUAD_ORDERS: readonly SquadOrder[] = ['follow', 'hold', 'push']
export const ORDER_NAME: Record<SquadOrder, string> = { follow: 'Follow me', hold: 'Hold here', push: 'Push the line' }

export interface Squad {
  name: string
  element: ElementId
  cls: SquadClass
  /** soldiers, the Taishō and the champion included */
  size: number
  /** two dyes: indices into `DYES` (main armour, trim) */
  dyes: [number, number]
  /** index into `CRESTS` */
  crest: number
  champion: boolean
  taisho: boolean
  order: SquadOrder
}

export interface Warband {
  v: 1
  name: string
  /** the war band's banner: index into `CRESTS` */
  banner: number
  squads: Squad[]
}

export const WARBAND = {
  /** command points to spend, and how many more per account rank above the first, up to `maxPoints` */
  points: 30,
  rankBonus: 2,
  maxPoints: 40,
  /** points per soldier by class; the Taishō costs `taisho` instead of his class cost */
  cost: { samurai: 1, shinobi: 1, vanguard: 2 } as Record<SquadClass, number>,
  taisho: 3,
  /** a champion: a named full captain who leads the squad, on top of the soldiers' cost */
  champion: 4,
  squads: 4,
  size: [2, 6] as const,
  /** soldiers of the war band alive at once (the rest wait as reinforcements) */
  cap: { desktop: 24, phone: 16 },
  /** designs kept on the device */
  designs: 3,
  name: { max: 20 },
} as const

/** The dye palette: 12 lacquer and cloth colours, told apart in normal vision and with red-green colour blindness (tested). */
export const DYES: readonly { name: string; hex: number }[] = [
  { name: 'Vermilion', hex: 0xd8432a },
  { name: 'Crimson', hex: 0x8e1b2a },
  { name: 'Persimmon', hex: 0xf08a24 },
  { name: 'Gold', hex: 0xe8c23a },
  { name: 'Moss', hex: 0x3f7a4a },
  { name: 'Jade', hex: 0x46c7b0 },
  { name: 'Indigo', hex: 0x2a3f8f },
  { name: 'Sky', hex: 0x6fb4e8 },
  { name: 'Plum', hex: 0x6e2f6e },
  { name: 'Bone', hex: 0xe9e1cf },
  { name: 'Lacquer', hex: 0x1c1a1e },
  { name: 'Ash', hex: 0x64666c },
]

/** The crests (mon) for squads and banners; army-builder.ts draws each as a small SVG. */
export const CRESTS: readonly string[] = ['Tomoe', 'Bellflower', 'Diamonds', 'Bamboo', 'Paulownia', 'Crane', 'Plum blossom', 'Waves']

/** Element → its usual dyes (main, trim), for new squads. */
const ELEMENT_DYES: Record<ElementId, [number, number]> = { fire: [0, 3], water: [6, 9], earth: [4, 3], air: [7, 9] }

// ---- points ----

/** Command points for an account at `level` (account.ts levels): +2 for each rank above Ashigaru. */
export function warbandPoints(level: number): number {
  const lv = Number.isFinite(level) ? level : 1
  let rank = 0
  RANKS.forEach((r, i) => { if (lv >= r.from) rank = i })
  return Math.min(WARBAND.maxPoints, WARBAND.points + WARBAND.rankBonus * rank)
}

/** Points one squad costs. */
export function squadCost(s: Squad): number {
  const soldiers = s.size - (s.taisho ? 1 : 0)
  return soldiers * WARBAND.cost[s.cls] + (s.taisho ? WARBAND.taisho : 0) + (s.champion ? WARBAND.champion : 0)
}

export function warbandCost(w: Warband): number {
  return w.squads.reduce((a, s) => a + squadCost(s), 0)
}

/** Soldiers in the whole war band. */
export function warbandSize(w: Warband): number {
  return w.squads.reduce((a, s) => a + s.size, 0)
}

/** Why the war band cannot be used as it is, or null. `points` = what the player may spend. */
export function warbandProblem(w: Warband, points: number): string | null {
  if (!tidyBandName(w.name)) return 'Give your war band a name.'
  if (w.squads.length === 0) return 'Add at least one squad.'
  if (w.squads.length > WARBAND.squads) return `At most ${WARBAND.squads} squads.`
  for (const s of w.squads) {
    if (!tidyBandName(s.name)) return 'Every squad needs a name.'
    if (s.size < WARBAND.size[0] || s.size > WARBAND.size[1]) return `${s.name}: a squad is ${WARBAND.size[0]}-${WARBAND.size[1]} soldiers.`
    if (s.taisho && s.size < 2) return `${s.name}: a Taishō needs soldiers to lead.`
  }
  const cost = warbandCost(w)
  if (cost > points) return `${cost - points} point${cost - points === 1 ? '' : 's'} over: ${cost} of ${points}.`
  return null
}

// ---- tidying anything read from storage, a code or the panel ----

/** A war band or squad name: trimmed, single spaces, letters / digits / space - ' . only, at most 20 characters. */
export function tidyBandName(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[^\p{L}\p{N} \-'.]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, WARBAND.name.max)
    .trim()
}

const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback)
const index = (v: unknown, n: number, fallback: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n ? v : fallback)

function normalizeSquad(v: unknown, k: number): Squad | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const element = pick(o.element, ORDER, ORDER[k % ORDER.length])
  const base = ELEMENT_DYES[element]
  const dyes = Array.isArray(o.dyes) ? o.dyes : []
  const size = typeof o.size === 'number' && Number.isFinite(o.size) ? Math.round(o.size) : WARBAND.size[1]
  return {
    name: tidyBandName(o.name) || `Squad ${k + 1}`,
    element,
    cls: pick(o.cls, SQUAD_CLASSES, 'samurai'),
    size: Math.max(WARBAND.size[0], Math.min(WARBAND.size[1], size)),
    dyes: [index(dyes[0], DYES.length, base[0]), index(dyes[1], DYES.length, base[1])],
    crest: index(o.crest, CRESTS.length, k % CRESTS.length),
    champion: o.champion === true,
    taisho: o.taisho === true,
    order: pick(o.order, SQUAD_ORDERS, 'follow'),
  }
}

/** Any value → a war band of the right shape (it may still be over budget: ask `warbandProblem`). Null if hopeless. */
export function normalizeWarband(v: unknown): Warband | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (!Array.isArray(o.squads)) return null
  const squads: Squad[] = []
  for (const s of o.squads) {
    if (squads.length >= WARBAND.squads) break
    const n = normalizeSquad(s, squads.length)
    if (n) squads.push(n)
  }
  return { v: 1, name: tidyBandName(o.name) || 'War band', banner: index(o.banner, CRESTS.length, 0), squads }
}

/** A new squad of `element` (the next free crest, the element's dyes). */
export function newSquad(element: ElementId, k: number): Squad {
  return {
    name: SQUAD_NAMES[element][k % SQUAD_NAMES[element].length],
    element,
    cls: 'samurai',
    size: 4,
    dyes: [...ELEMENT_DYES[element]] as [number, number],
    crest: k % CRESTS.length,
    champion: false,
    taisho: false,
    order: 'follow',
  }
}

const SQUAD_NAMES: Record<ElementId, readonly string[]> = {
  fire: ['Red Lanterns', 'Ember Spears', 'Ash Wolves'],
  water: ['Tide Guard', 'Blue Herons', 'Mist Walkers'],
  earth: ['Stone Oxen', 'Iron Pines', 'Mountain Gate'],
  air: ['Grey Cranes', 'Kite Runners', 'Wind Bells'],
}

/**
 * The war band a new player starts with, led by squads of their own element: four squads, within the points
 * of their rank (30 at the first).
 */
export function defaultWarband(element: ElementId, level = 1): Warband {
  const others = ORDER.filter((e) => e !== element)
  const s1: Squad = { ...newSquad(element, 0), size: 6, champion: true, order: 'follow' } // 6 + 4
  const s2: Squad = { ...newSquad(others[0], 1), cls: 'vanguard', size: 4, order: 'push' } // 8
  const s3: Squad = { ...newSquad(others[1], 2), cls: 'shinobi', size: 5, order: 'push' } // 5
  const s4: Squad = { ...newSquad(others[2], 3), size: 4, taisho: true, order: 'hold' } // 3 + 3
  const w: Warband = { v: 1, name: `${SQUAD_NAMES[element][0].split(' ')[0]} Host`, banner: 0, squads: [s1, s2, s3, s4] }
  // a higher rank's extra points go into bigger squads (never past the cap)
  let spare = warbandPoints(level) - warbandCost(w)
  for (const s of [s2, s4, s3]) {
    while (s.size < WARBAND.size[1] && spare >= WARBAND.cost[s.cls]) {
      s.size++
      spare -= WARBAND.cost[s.cls]
    }
  }
  return w
}

/** The squads that are alive at once on this device: `cap` soldiers shared in order, at least 2 each. */
export function fieldShares(w: Warband, cap: number): number[] {
  const out = w.squads.map(() => 0)
  let left = Math.max(0, Math.floor(cap))
  // round-robin, so every squad fields soldiers before any squad fields all of its own
  for (let pass = 0; left > 0; pass++) {
    let gave = false
    for (let k = 0; k < w.squads.length && left > 0; k++) {
      if (out[k] < w.squads[k].size) {
        out[k]++
        left--
        gave = true
      }
    }
    if (!gave) break
  }
  return out
}

// ---- share codes (like the account's EB1- codes) ----

const CODE = 'EBW1-'

function checksum(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return (h % 1679616).toString(36).padStart(4, '0')
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(code: string): string {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

/** A short code to share a war band design. */
export function encodeWarband(w: Warband): string {
  // compact: one array a squad
  const body = toBase64Url(
    JSON.stringify([w.name, w.banner, w.squads.map((s) => [s.name, ORDER.indexOf(s.element), SQUAD_CLASSES.indexOf(s.cls), s.size, s.dyes[0], s.dyes[1], s.crest, s.champion ? 1 : 0, s.taisho ? 1 : 0, SQUAD_ORDERS.indexOf(s.order)])]),
  )
  return `${CODE}${body}.${checksum(body)}`
}

/** The war band in a share code, or why it cannot be read. */
export function decodeWarband(raw: string): { warband: Warband } | { error: string } {
  const code = String(raw ?? '').replace(/\s+/g, '')
  if (!code.startsWith(CODE)) return { error: 'That is not a war band code (they start EBW1-).' }
  const dot = code.lastIndexOf('.')
  if (dot < 0) return { error: 'The code is cut short. Copy all of it.' }
  const body = code.slice(CODE.length, dot)
  if (checksum(body) !== code.slice(dot + 1)) return { error: 'The code has a typo or is cut short. Copy all of it.' }
  try {
    const a = JSON.parse(fromBase64Url(body))
    if (!Array.isArray(a) || !Array.isArray(a[2])) return { error: 'The code does not hold a war band.' }
    const squads = (a[2] as unknown[]).map((s) => {
      const q = Array.isArray(s) ? s : []
      return { name: q[0], element: ORDER[q[1]], cls: SQUAD_CLASSES[q[2]], size: q[3], dyes: [q[4], q[5]], crest: q[6], champion: q[7] === 1, taisho: q[8] === 1, order: SQUAD_ORDERS[q[9]] }
    })
    const warband = normalizeWarband({ name: a[0], banner: a[1], squads })
    return warband && warband.squads.length > 0 ? { warband } : { error: 'The code does not hold a war band.' }
  } catch {
    return { error: 'The code could not be read.' }
  }
}

// ---- the designs kept on the device (army-builder.ts stores them under `eb_warband`) ----

export interface WarbandStore {
  designs: Warband[]
  use: number
}

export function normalizeStore(v: unknown, element: ElementId = 'fire'): WarbandStore {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const designs = (Array.isArray(o.designs) ? o.designs : [])
    .map(normalizeWarband)
    .filter((w): w is Warband => !!w && w.squads.length > 0)
    .slice(0, WARBAND.designs)
  if (designs.length === 0) designs.push(defaultWarband(element))
  return { designs, use: index(o.use, designs.length, 0) }
}
