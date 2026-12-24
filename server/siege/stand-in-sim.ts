// A small siege to run the rooms with until the real rules (Stage 3) are put behind `SiegeSim`. Three wall sections, a
// core behind them, three squads against turrets and repairs. Its numbers are for trying the wire out, not for play.

import type { SiegeCommand, SiegeRole } from './protocol.ts'
import type { SiegeSim } from './sim.ts'

const LANES = ['left', 'middle', 'right'] as const
type Lane = (typeof LANES)[number]

export const STAND_IN = { seconds: 180, wall: 100, core: 150, squad: 12, strike: 0.8, volley: 3, volleyWait: 2, repair: 20, repairWait: 6 } as const

export interface StandInState {
  left: number
  walls: Record<Lane, number>
  core: number
  squads: { id: string; soldiers: number; lane: Lane | null }[]
}

export type StandInEvent = { type: 'breach'; lane: Lane } | { type: 'volley'; squad: string; fallen: number } | { type: 'squad-lost'; squad: string } | { type: 'repair'; lane: Lane }

const laneOf = (v: string | undefined): Lane | undefined => LANES.find((l) => l === v)

export function standInSim(): SiegeSim {
  const s: StandInState = {
    left: STAND_IN.seconds,
    walls: { left: STAND_IN.wall, middle: STAND_IN.wall, right: STAND_IN.wall },
    core: STAND_IN.core,
    squads: [1, 2, 3].map((n) => ({ id: `squad-${n}`, soldiers: STAND_IN.squad, lane: null })),
  }
  const events: StandInEvent[] = []
  let volleyIn = 0
  let repairIn = 0

  const attack = (c: SiegeCommand): string | null => {
    const squads = s.squads.filter((q) => q.soldiers > 0 && (!c.squads || c.squads.includes(q.id)))
    if (!squads.length) return 'no-squads'
    if (c.command === 'regroup') {
      for (const q of squads) q.lane = null
      return null
    }
    if (c.command !== 'attack-wall') return 'bad-request'
    const lane = laneOf(c.target)
    if (!lane) return 'unknown-target'
    for (const q of squads) q.lane = lane
    return null
  }

  const defend = (c: SiegeCommand): string | null => {
    if (c.command === 'volley') {
      const q = s.squads.find((e) => e.id === c.target && e.soldiers > 0)
      if (!q) return 'unknown-target'
      if (volleyIn > 0) return 'cooldown'
      volleyIn = STAND_IN.volleyWait
      const fallen = Math.min(q.soldiers, STAND_IN.volley)
      q.soldiers -= fallen
      events.push({ type: 'volley', squad: q.id, fallen })
      if (!q.soldiers) events.push({ type: 'squad-lost', squad: q.id })
      return null
    }
    if (c.command !== 'repair') return 'bad-request'
    const lane = laneOf(c.target)
    if (!lane) return 'unknown-target'
    if (s.walls[lane] <= 0) return 'target-down'
    if (repairIn > 0) return 'cooldown'
    repairIn = STAND_IN.repairWait
    s.walls[lane] = Math.min(STAND_IN.wall, s.walls[lane] + STAND_IN.repair)
    events.push({ type: 'repair', lane })
    return null
  }

  return {
    command: (by, c) => (by === 'attack' ? attack(c) : defend(c)),
    step(dt) {
      s.left = Math.max(0, s.left - dt)
      volleyIn -= dt
      repairIn -= dt
      for (const q of s.squads) {
        if (!q.lane || !q.soldiers) continue
        const blow = q.soldiers * STAND_IN.strike * dt
        if (s.walls[q.lane] > 0) {
          s.walls[q.lane] = Math.max(0, s.walls[q.lane] - blow)
          if (!s.walls[q.lane]) events.push({ type: 'breach', lane: q.lane })
        } else s.core = Math.max(0, s.core - blow)
      }
      return events.splice(0)
    },
    snapshot: () => s,
    outcome() {
      const winner: SiegeRole | null = s.core <= 0 ? 'attack' : s.left <= 0 || s.squads.every((q) => !q.soldiers) ? 'defend' : null
      return winner && { winner, detail: { core: s.core, soldiers: s.squads.reduce((n, q) => n + q.soldiers, 0) } }
    },
  }
}
