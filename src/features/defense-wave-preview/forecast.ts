// What the scouts know of a raid before it comes (pure: no page, no Three): who and which engines march in each wave, the
// way each kind takes, and the order worth giving first. The raid's own rules say how many (`raid.ts`); what other
// features lay over them (a wave director with a champion, ladders on the wall) comes in as `Siblings`, if they are there.
import { ORDER_INFO, SOLDIER_ORDERS, type SoldierOrder } from '../../bases/city-expansion/wall-defense/soldierOrders.ts'
import { RAID, waveMen, waveRams, type RaiderKind } from '../../bases/integration/city-defense/raid.ts'

export type FoeKind = 'blade' | 'torch' | 'champion' | 'ram' | 'trebuchet' | 'ladder' | 'rope'
/** The middle of the gate road, the line they throw from, or the wall on both sides of the gate. */
export type Lane = 'gate' | 'line' | 'wall'

export interface Foe {
  kind: FoeKind
  name: string
  engine: boolean
  lane: Lane
  /** where it goes and what it does there, in a few words */
  way: string
}

/** How far before the gate the throwers stop (m). */
const SHORT = Math.round(RAID.throwAt - RAID.gate)

/** In the order of the report. */
export const FOES: readonly Foe[] = [
  { kind: 'blade', name: 'Blades', engine: false, lane: 'gate', way: 'Gate road, hack at the gate' },
  { kind: 'torch', name: 'Fire throwers', engine: false, lane: 'line', way: `Stop ${SHORT} m short, burn walls and yard` },
  { kind: 'champion', name: 'Siege champion', engine: false, lane: 'gate', way: 'Middle of the road, breaks the gate' },
  { kind: 'ram', name: 'Battering rams', engine: true, lane: 'gate', way: 'Middle of the road, break the gate' },
  { kind: 'trebuchet', name: 'Trebuchets', engine: true, lane: 'line', way: 'Far off beside the road, throw at the wall' },
  { kind: 'ladder', name: 'Siege ladders', engine: true, lane: 'wall', way: 'Up the wall beside the gate' },
  { kind: 'rope', name: 'Grappling lines', engine: true, lane: 'wall', way: 'Up the wall beside the gate' },
]

export type Wave = Readonly<Record<FoeKind, number>>

/** Whatever other features add to a raid. Each part may be missing. */
export interface Siblings {
  /** who marches in a wave (from 1), and whether a champion leads it: takes the place of the raid's own numbers */
  muster?: (wave: number) => { men: readonly RaiderKind[]; champion: boolean }
  /** a champion leads this wave (from 1), whoever makes up its ranks */
  leads?: (wave: number) => boolean
  /** trebuchets of a wave */
  trebuchets?: (wave: number) => number
  /** [ladders, grappling lines] of each wave */
  climbs?: readonly (readonly [number, number])[]
  /** the orders as the player sees them (the Orders drawer, else the command bar), in the order of their keys */
  orders?: readonly { order: SoldierOrder; name: string }[]
}

/** The raid's own wave: as `Raid.begin` makes it. */
export function ownWave(wave: number): { men: RaiderKind[]; champion: boolean } {
  const n = waveMen(wave)
  const every = Math.ceil(n / Math.round(n * RAID.torches))
  const men = Array.from({ length: n }, (_, i): RaiderKind => (i % every === 2 ? 'torch' : 'blade'))
  return { men: [...men, ...Array.from({ length: waveRams(wave) }, (): RaiderKind => 'ram')], champion: false }
}

export function forecast(s: Siblings = {}): Wave[] {
  return Array.from({ length: RAID.waves }, (_, i) => {
    const { men, champion } = (s.muster ?? ownWave)(i + 1)
    const count = (k: RaiderKind): number => men.reduce((n, m) => n + (m === k ? 1 : 0), 0)
    const [ladder, rope] = s.climbs?.[i] ?? [0, 0]
    return { blade: count('blade'), torch: count('torch'), champion: champion || s.leads?.(i + 1) ? 1 : 0, ram: count('ram'), trebuchet: s.trebuchets?.(i + 1) ?? 0, ladder, rope }
  })
}

/** Those who come at all. */
export const coming = (waves: readonly Wave[]): Foe[] => FOES.filter((f) => waves.some((w) => w[f.kind] > 0))

export interface Tip {
  order: SoldierOrder
  name: string
  /** its number key */
  key: number
  why: string
}

/**
 * Cannons, whoever comes: in raids played out without a picture, one order a raid (all four cities, combat-siege on), only
 * they and a sally kept the gate whole through the first wave, and the sally cost a third of the garrison. Every
 * other order let the gate fall to between 0.86 and 0.52 of its strength. What changes is what the player should do next.
 */
export function advise(waves: readonly Wave[], s: Siblings = {}): Tip {
  const order: SoldierOrder = 'man-cannons'
  const at = s.orders?.findIndex((o) => o.order === order) ?? -1
  const rams = waves.findIndex((w) => w.ram > 0) + 1
  return {
    order,
    name: at >= 0 ? s.orders![at].name : ORDER_INFO.defend[order].name,
    key: (at >= 0 ? at : SOLDIER_ORDERS.indexOf(order)) + 1,
    why: `They bunch up on one open road: thin them out before they reach the gate.${rams ? ` Brace the doors before the rams ${rams === 1 ? 'arrive' : `of wave ${rams}`}.` : ''}`,
  }
}
