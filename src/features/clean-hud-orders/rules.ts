// What the two added orders of an attack mean (pure: no page, no Three). They are the siege's own commands, so wall, squads
// and turrets keep their rules; only where a retreat ends and what a focus is aimed at is picked here.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { PROBLEM_TEXT, type CommandId, type CommandResult } from '../../bases/siege/commands/index.ts'
import { orderUnit, zoneState, type InnerOrder } from '../../bases/siege/inner/index.ts'

export type ExtraId = 'retreat' | 'focus'

export interface Extra {
  id: ExtraId
  name: string
  does: string
  /** pressed while the tray is open; the tray's own orders have 1 to 4 */
  key: string
}

export const EXTRAS: readonly Extra[] = [
  { id: 'retreat', name: 'Retreat', does: 'Back to camp', key: 'Digit5' },
  { id: 'focus', name: 'Focus Target', does: 'All on one target', key: 'Digit6' },
]

export const HUD = {
  /** seconds between two looks at the page and the battle */
  every: 0.15,
  /** px a finger may slide in a tap */
  slip: 14,
} as const

/** An order that stands: until another is given, or the fight moves inside the walls. */
export interface Given {
  id: ExtraId
  stage: SiegeMatch['stage']
  /** outside: the siege's own note of the last order */
  order: unknown
  /** inside: where everybody was sent */
  goal: InnerOrder | null
}

/** (the siege keeps it to itself; it is only read, to see whether somebody has given another order since) */
const lastOrder = (m: SiegeMatch): { command: CommandId } | null => (m as unknown as { last: { command: CommandId } | null }).last ?? null

/** `give` passes a command on as the siege's own button would, with its voice. Null: taken; else why not. */
export type Give = (command: CommandId) => string | null

const said = (r: CommandResult): string | null => (r.ok ? null : PROBLEM_TEXT[r.reason])

function retreat(m: SiegeMatch, give: Give): string | null {
  // Hold Line gathers at the nearest place on a road; a retreat goes all the way back to where the roads begin
  const { ground } = m.commander
  const near = ground.rally
  const camp: string[] = []
  for (const w of m.ground.field.waypoints) if (w.kind === 'muster') camp.push(w.id)
  ground.rally = camp
  try {
    return give('regroup')
  } finally {
    ground.rally = near
  }
}

/** The section that will fall first: the most worn of those that stand. */
export function weakest(m: Pick<SiegeMatch, 'ground' | 'sectionShare'>): string | null {
  const { lanes } = m.ground.field
  let best: string | null = null
  let least = Infinity
  for (const lane of [lanes.center, lanes.left, lanes.right]) {
    const share = m.sectionShare(lane.goal)
    if (share <= 0 || share >= least) continue
    best = lane.goal
    least = share
  }
  return best
}

/** Inside: the plaza, which opens the citadel; then the heart of the base itself. */
const innerGoal = (m: SiegeMatch): InnerOrder => (m.inner && zoneState(m.inner, 'citadel').open ? 'core' : 'plaza')

function sendInside(m: SiegeMatch, goal: InnerOrder): boolean {
  let n = 0
  for (const u of m.inner!.units) if (u.side === 'attacker' && orderUnit(m.inner!, u.id, goal)) n++
  return n > 0
}

/** Null: given; else why not. */
export function giveExtra(m: SiegeMatch, id: ExtraId, give: Give): Given | string {
  const { stage } = m
  if (stage === 'closed') return PROBLEM_TEXT['not-now']
  if (stage === 'inner') {
    const goal = id === 'retreat' ? 'gate-court' : innerGoal(m)
    return sendInside(m, goal) ? { id, stage, order: null, goal } : PROBLEM_TEXT['no-squads']
  }
  let no: string | null
  if (id === 'retreat') no = retreat(m, give)
  else if (m.turrets.turrets.some((t) => t.hp > 0)) no = give('focus-turrets')
  else {
    const target = weakest(m)
    no = target ? said(m.command({ command: 'attack-wall', target })) : PROBLEM_TEXT['no-target']
  }
  return no ?? { id, stage, order: lastOrder(m), goal: null }
}

/** Does it still stand? Once the citadel opens, a focus inside goes on from the plaza to the heart. */
export function stands(m: SiegeMatch, g: Given): boolean {
  if (m.stage !== g.stage) return false
  if (g.stage === 'outer') return lastOrder(m) === g.order
  if (!m.inner) return false
  let n = 0
  for (const u of m.inner.units) {
    // (a reserve that came in since goes its own way)
    if (u.side === 'attacker' && u.soldiers > 0 && u.order === g.goal) n++
  }
  if (!n) return false
  if (g.id === 'focus' && g.goal !== innerGoal(m)) {
    const was = g.goal
    g.goal = innerGoal(m)
    for (const u of m.inner.units) if (u.side === 'attacker' && u.order === was) orderUnit(m.inner, u.id, g.goal)
  }
  return true
}

const TILE_OF: Partial<Record<CommandId, string>> = {
  'attack-wall': 'charge', regroup: 'hold', 'flank-left': 'flank', 'flank-right': 'flank', scatter: 'flank', 'follow-hero': 'rally',
}

/** The tray's own tile for what was ordered last, or null. */
export const tileNow = (m: SiegeMatch): string | null => TILE_OF[lastOrder(m)?.command as CommandId] ?? null
