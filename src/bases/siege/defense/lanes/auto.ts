// How the computer lays out a defense: every lane gets somebody first, then the rest goes where it is needed most. Pure
// and without chance: the same squads and the same threat always give the same defense.
import type { StanceId } from '../../../war-gate/index.ts'
import { LANE_IDS, slotsOn, type LaneId, type LineId } from './ground.ts'
import { budgetLeft, deploySquad, headCount, laneStrengths, squadsOn, troopCost, type DefenseSquad, type LaneDefense } from './lanes.ts'

export const AUTO = {
  /** How much of the defense each lane should get while nothing is known of the attackers: the gate a little more. */
  weight: { left: 1, center: 1.25, right: 1 } as Readonly<Record<LaneId, number>>,
  /** What the whole attack coming down one lane adds to its weight. */
  threat: 3,
  /** Share of the budget kept back once every lane has somebody. */
  reserve: { sally: 0.1, lockdown: 0.25 } as Readonly<Record<StanceId, number>>,
  /** A squad with at least this share of ranged soldiers takes the wall. */
  ranged: 0.5,
} as const

export interface AutoOptions {
  /** The War Gate's choice. Default 'lockdown'. */
  stance?: StanceId
  /** How strong the attackers are on each lane, in any unit. */
  threat?: Readonly<Partial<Record<LaneId, number>>>
  /** Overrides `AUTO.reserve`; 0 sends out everyone the budget allows. */
  reserve?: number
}

export interface AutoMove {
  squad: string
  lane: LaneId
  line: LineId
}

/** The line a squad is best on: as its own orders say, else ranged soldiers up on the wall, else by the stance. */
function lineFor(s: DefenseSquad, stance: StanceId): LineId {
  if (s.order) return s.order === 'sally' ? 'road' : 'wall'
  const ranged = s.troops.reduce((n, t) => n + (t.role === 'ranged' ? t.count : 0), 0)
  if (ranged >= headCount(s.troops) * AUTO.ranged) return 'wall'
  return stance === 'sally' ? 'road' : 'wall'
}

/** Sends squads out of the reserve. Again later, with a new `threat`, it reinforces with whoever is left. */
export function autoDeploy(d: LaneDefense, o: AutoOptions = {}): AutoMove[] {
  const stance = o.stance ?? 'lockdown'
  const keep = d.budget * (o.reserve ?? AUTO.reserve[stance])
  const threatOf = (lane: LaneId): number => Math.max(0, o.threat?.[lane] ?? 0)
  const allThreat = LANE_IDS.reduce((n, lane) => n + threatOf(lane), 0)
  const need = (lane: LaneId): number => AUTO.weight[lane] + (allThreat > 0 ? (AUTO.threat * threatOf(lane)) / allThreat : 0)
  const moves: AutoMove[] = []
  const waiting = d.squads.filter((s) => s.phase === 'reserve').sort((a, b) => troopCost(b.troops) - troopCost(a.troops))
  for (const s of waiting) {
    const lanes = laneStrengths(d)
    const best = lineFor(s, stance)
    const open = (lane: LaneId, line: LineId): boolean => squadsOn(d, lane, line).length < slotsOn(line)
    // least held for its need; an empty lane before any other, and of those the one that needs it most
    const lane = LANE_IDS.filter((l) => open(l, 'road') || open(l, 'wall')).sort(
      (a, b) => lanes[a].strength / need(a) - lanes[b].strength / need(b) || need(b) - need(a),
    )[0]
    if (!lane) break
    if (lanes[lane].strength > 0 && budgetLeft(d) - troopCost(s.troops) < keep) continue
    const line = open(lane, best) ? best : best === 'road' ? 'wall' : 'road'
    if (deploySquad(d, s.id, lane, line) === null) moves.push({ squad: s.id, lane, line })
  }
  return moves
}

