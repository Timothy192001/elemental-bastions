// Where everything in a Marketplace stands (pure): five stalls in a horseshoe round a well, open to the street (+z).
// Metres round the market's own middle; yaw is the game's (0 looks along +z). `placed` moves it into a city.

import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../walker/index.ts'
import { MERCHANTS, MERCHANT_IDS, type MerchantId } from './goods.ts'

export const PLAZA = {
  /** The paved round, and the ring the stalls stand on. */
  radius: 13.2,
  ring: 8.9,
  /** Between two neighbours on the ring (radians): room for a stall and a way through behind the counters. */
  step: 0.93,
  /** Half a stall's footprint across; its back and its counter's front from the stall's middle. */
  half: 2.15,
  back: -1.6,
  front: 1.1,
  /** Where a customer stands, and from how far the prompt shows. */
  counter: 2.15,
  reach: 2.4,
  /** Where the merchant stands. */
  keeper: 0.12,
  well: 1.35,
  /** The gate's two posts. */
  gateZ: 11.4,
  gateHalf: 3.1,
  post: 0.34,
} as const

export interface StallPlace {
  readonly merchant: MerchantId
  readonly x: number
  readonly z: number
  readonly yaw: number
  /** The stall's own dice, for its props and cloth. */
  readonly seed: number
  /** Which side its goods are stacked on: 1 is +x of the stall. */
  readonly side: 1 | -1
}

export interface MarketLayout {
  readonly faction: FactionId
  readonly seed: number
  readonly stalls: readonly StallPlace[]
  readonly well: { readonly x: number; readonly z: number }
  /** Just inside the gate, looking in. */
  readonly entrance: { readonly x: number; readonly z: number; readonly yaw: number }
}

export interface Placement {
  readonly x: number
  readonly z: number
  readonly yaw: number
}
export const HERE: Placement = { x: 0, z: 0, yaw: 0 }

/** A point of something that stands at `at` and is turned by its yaw. */
export function placed(at: Placement, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw)
  return { x: at.x + x * c + z * s, z: at.z - x * s + z * c }
}

/** The same faction and seed always give the same market; another seed swaps the merchants' places and shifts the stalls. */
export function marketLayout(faction: FactionId, seed: number): MarketLayout {
  const rng = makeRng((Math.imul((seed >>> 0) + 1, 0x9e3779b1) ^ Math.imul(FACTION_IDS.indexOf(faction) + 7, 0x85ebca6b)) >>> 0)
  const order = [...MERCHANT_IDS]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const off = (most: number): number => (rng() * 2 - 1) * most
  const stalls = order.map((merchant, i): StallPlace => {
    const a = (i - 2) * PLAZA.step + off(0.035)
    const r = PLAZA.ring + off(0.35)
    return { merchant, x: r * Math.sin(a), z: -r * Math.cos(a), yaw: -a + off(0.05), seed: Math.floor(rng() * 2 ** 32), side: rng() < 0.5 ? -1 : 1 }
  })
  return { faction, seed: seed >>> 0, stalls, well: { x: off(0.4), z: off(0.4) }, entrance: { x: 0, z: PLAZA.gateZ - 1.6, yaw: Math.PI } }
}

const round = (x: number, z: number, r: number, sides: number): [number, number][] =>
  Array.from({ length: sides }, (_, i) => [x + r * Math.cos((i / sides) * Math.PI * 2), z + r * Math.sin((i / sides) * Math.PI * 2)])

/** What the walker cannot walk through, in the city's own coordinates: hand it to `BaseWalker`. */
export function marketColliders(l: MarketLayout, at: Placement = HERE): PolyCollider[] {
  const world = (points: readonly (readonly [number, number])[], height: number): PolyCollider => ({
    kind: 'poly',
    points: points.map(([x, z]) => { const p = placed(at, x, z); return [p.x, p.z] as const }),
    height,
  })
  const { half, back, front, well, gateHalf, gateZ, post } = PLAZA
  return [
    ...l.stalls.map((s) => world(
      // (the goods stacked beside the stall are part of its outline)
      ([[-half, back], [half, back], [half, front], [-half, front]] as const).map(([x, z]) => {
        const p = placed(s, x + (Math.sign(x) === s.side ? s.side * 0.75 : 0), z)
        return [p.x, p.z] as const
      }), 2.4)),
    world(round(l.well.x, l.well.z, well, 10), 1),
    ...[-1, 1].map((k) => world(round(k * gateHalf, gateZ, post, 6), 4.6)),
  ]
}

/** The walker's prompt for a merchant. */
export const merchantZone = (id: MerchantId): string => `market-${id}`
export function merchantOfZone(zoneId: string): MerchantId | null {
  return MERCHANT_IDS.find((id) => merchantZone(id) === zoneId) ?? null
}

export function marketPoints(l: MarketLayout, at: Placement = HERE): InteractionPoint[] {
  return l.stalls.map((s) => {
    const local = placed(s, 0, PLAZA.counter)
    return { zoneId: merchantZone(s.merchant), label: `Trade: ${MERCHANTS[s.merchant].name}`, ...placed(at, local.x, local.z), range: PLAZA.reach }
  })
}
