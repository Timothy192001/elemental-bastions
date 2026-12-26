// How a wave of the raid marches (pure): four formations, who walks in which rank of them and where each one stands.
// Nobody is added or taken away, and nobody gets more health or a harder blow: a formation is only order and time.
import { RAID, type RaiderKind } from '../../bases/integration/city-defense/raid.ts'

export type FormationId = 'skirmishers' | 'shield-wall' | 'siege-push' | 'champion-assault'

export interface Formation {
  name: string
  /** What it does, and what helps against it. */
  hint: string
  /** Said when its next squad sets out. */
  next: string
  /** Ranks of `RAID.rank` that go out together. */
  ranks: number
  /** Seconds from one squad to the next, before the tension has its say. */
  beat: number
  /** How fast it marches (m/s), and how near the gate (z) it breaks up and everybody runs for themselves. */
  pace: number
  breaks: number
  /** It keeps its lines: whoever is ahead waits for the slowest. */
  close: boolean
}

export const FORMATIONS: Readonly<Record<FormationId, Formation>> = {
  skirmishers: {
    name: 'Skirmishers', hint: 'Loose and quick, across the whole road. Pick them off early.', next: 'More skirmishers on the road',
    ranks: 1, beat: 5, pace: 3, breaks: 62, close: false,
  },
  'shield-wall': {
    name: 'Shield Wall', hint: 'Slow and shoulder to shoulder. Cannons strike many at once.', next: 'Another shield wall advances',
    ranks: 2, beat: 8, pace: 2.3, breaks: 57, close: true,
  },
  'siege-push': {
    name: 'Siege Push', hint: 'A ram under escort. Brace the doors, break it on the road.', next: 'The push goes on',
    ranks: 2, beat: 9, pace: RAID.speed.ram, breaks: 52, close: true,
  },
  'champion-assault': {
    name: 'Champion Assault', hint: 'Their champion and a wedge of guards. Hold nothing back.', next: 'The champion’s guard charges',
    ranks: 1, beat: 7, pace: 2.7, breaks: 60, close: true,
  },
}

/** Light feet first, then shields, then engines; the champion comes last. In a short raid the engines come before the shields
    have had a wave of their own: a wave with a ram is told as what it is. */
export function formationOf(wave: number, waves: number, rams: number): FormationId {
  if (wave >= waves) return 'champion-assault'
  if (rams > 0 && (wave > 2 || waves < 5)) return 'siege-push'
  return wave % 2 ? 'skirmishers' : 'shield-wall'
}

export type Counts = Record<RaiderKind, number>

export function count(list: readonly RaiderKind[]): Counts {
  const n: Counts = { blade: 0, torch: 0, ram: 0 }
  for (const k of list) n[k]++
  return n
}

/** Ranks of the next squad: a handful left over goes with it, for two men are no wave of their own. */
export function squadRanks(id: FormationId, left: number): number {
  const { ranks } = FORMATIONS[id]
  const after = left - ranks * RAID.rank
  return Math.max(1, Math.ceil(Math.min(left, ranks * RAID.rank) / RAID.rank) + (after > 0 && after <= 3 ? 1 : 0))
}

/** Men beside each ram, at the least. */
const BESIDE = 4

/** Ranks of the next squad while its `rams` must stay behind: full ones only, and never the men who are to walk beside them. */
export function ranksBefore(id: FormationId, men: number, rams: number): number {
  return Math.max(0, Math.min(FORMATIONS[id].ranks, Math.floor((men - rams * BESIDE) / RAID.rank)))
}

/**
 * Who walks in the next squad, rank by rank, taken out of `left`. Throwers keep the share they have of the wave, so no squad
 * is left with nothing else; in closed ranks they walk in the last ones. One ram a squad, at its head, as long as there is
 * somebody to walk beside it.
 */
export function compose(id: FormationId, left: Counts, ranks: number): RaiderKind[] {
  const size = Math.min(ranks * RAID.rank, left.blade + left.torch + left.ram)
  const ram = left.ram > 0 ? 1 : 0
  const men = left.blade + left.torch
  const soldiers = Math.min(men, size - ram)
  const torch = Math.min(left.torch, Math.max(soldiers - left.blade, men ? Math.round((soldiers * left.torch) / men) : 0))
  const blade = soldiers - torch
  left.ram -= ram
  left.torch -= torch
  left.blade -= blade
  const out: RaiderKind[] = ram ? ['ram'] : []
  if (FORMATIONS[id].close) out.push(...Array<RaiderKind>(blade).fill('blade'), ...Array<RaiderKind>(torch).fill('torch'))
  else for (let i = 0; i < soldiers; i++) out.push(Math.floor(((i + 1) * torch) / soldiers) > Math.floor((i * torch) / soldiers) ? 'torch' : 'blade')
  // (only engines left, and room for them)
  for (; out.length < size; left.ram--) out.push('ram')
  return out
}

export interface Slot {
  /** metres beside the middle of the road, and behind the squad's front */
  x: number
  back: number
}

const SKIRMISH = [-9, 9, -3.6, 3.6, -6.4, 6.4]
const WEDGE: readonly (readonly [number, number])[] = [[0, 0], [-1.4, 1.2], [1.4, 1.2], [-2.8, 2.4], [2.8, 2.4], [0, 2.9]]
/** Beside the ram's middle: two files along it, then behind. */
const ESCORT: readonly (readonly [number, number])[] = [[-2.5, 0], [2.5, 0], [-2.5, 2.4], [2.5, 2.4], [0, 3.2], [-1.2, 4.4], [1.2, 4.4]]
/** The raid lets nobody stand further out than 8 m behind where they come from. */
export const DEEP = 7.8

/**
 * Where a rank stands. `ram`: metres beside the middle of the squad's ram; null without one, and then a siege push walks as
 * a shield wall does. In the order of `kinds`.
 */
export function slots(id: FormationId, kinds: readonly RaiderKind[], rank: number, ram: number | null, rnd: () => number): Slot[] {
  let men = 0
  let rams = 0
  // shields to the front, throwers behind them
  const order = kinds.map((k, i) => ({ k, i })).sort((a, b) => Number(a.k === 'torch') - Number(b.k === 'torch') || a.i - b.i)
  const out: Slot[] = new Array(kinds.length)
  const n = kinds.filter((k) => k !== 'ram').length
  for (const { k, i } of order) {
    let x: number
    let back: number
    if (k === 'ram') {
      x = (ram ?? 2) * (rams++ % 2 ? -1 : 1)
      back = 0
    } else {
      const at = men++
      if (id === 'skirmishers') {
        x = SKIRMISH[at % SKIRMISH.length] + (rnd() - 0.5) * 2
        back = rnd() * 6
      } else if (ram !== null) {
        const [ex, eb] = rank === 0 ? ESCORT[at % ESCORT.length] : [(at - (n - 1) / 2) * 1.35, 5.8]
        x = ram + ex
        back = eb
      } else if (id === 'champion-assault') {
        const [wx, wb] = WEDGE[at % WEDGE.length]
        x = wx * (1 + rank * 0.5)
        back = wb + rank * 3
      } else {
        x = (at - (n - 1) / 2) * 1.25
        back = rank * 2.4
      }
    }
    out[i] = { x, back: Math.min(DEEP, back) }
  }
  return out
}

/** The lane that keeps somebody straight on at `x`: the raid's own rules draw blades in towards the gate. */
export const laneOf = (kind: RaiderKind, x: number): number => (kind === 'blade' ? x / 0.68 : x)
