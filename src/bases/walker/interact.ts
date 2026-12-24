// The prompts of a base (pure): which building the walker stands at, and a press or tap that goes in.

/** The places every base has, with the words on their prompts. A base may add others with ids of its own. */
export const BASE_ZONES = {
  marketplace: 'Enter Marketplace',
  army: 'Train Army',
  blacksmith: 'Blacksmith',
  arena: 'Enter Arena',
  'war-gate': 'War Gate',
} as const
export type BaseZoneId = keyof typeof BASE_ZONES

export interface InteractionPoint {
  zoneId: string
  label: string
  x: number
  z: number
  /** metres from which it can be used (left out: `INTERACT.range`) */
  range?: number
  /** false: no prompt for now */
  enabled?: boolean
}

export const INTERACT = {
  range: 2.6,
  /** the prompt that shows stays this much longer, and until another is this much nearer (m): no flicker on the line */
  stay: 0.3,
  stick: 0.25,
} as const

/** A point for one of the base's own places. */
export function zonePoint(zoneId: BaseZoneId, x: number, z: number, range?: number): InteractionPoint {
  return { zoneId, label: BASE_ZONES[zoneId], x, z, range }
}

/** The point to prompt for at `x, z`: the nearest in range, or the one that shows already (`shown`) while it is close. */
export function nearestInteraction(points: readonly InteractionPoint[], x: number, z: number, shown: string | null = null): InteractionPoint | null {
  let best: InteractionPoint | null = null
  let bestD = Infinity
  for (const p of points) {
    if (p.enabled === false) continue
    const d = Math.hypot(p.x - x, p.z - z)
    const mine = p.zoneId === shown
    if (d > (p.range ?? INTERACT.range) + (mine ? INTERACT.stay : 0)) continue
    const score = d - (mine ? INTERACT.stick : 0)
    if (score < bestD) {
      best = p
      bestD = score
    }
  }
  return best
}

export interface InteractionEvents {
  onInteract: (zoneId: string) => void
  /** the prompt to show changed (null: none) */
  onPrompt?: (prompt: InteractionPoint | null) => void
}

export class Interactions {
  prompt: InteractionPoint | null = null
  private points: readonly InteractionPoint[]
  private readonly events: InteractionEvents

  constructor(points: readonly InteractionPoint[], events: InteractionEvents) {
    this.points = points
    this.events = events
  }

  setPoints(points: readonly InteractionPoint[]): void {
    this.points = points
  }

  /** Once a frame: where the walker is, and whether the button went down since the last one. */
  update(x: number, z: number, pressed: boolean): void {
    const next = nearestInteraction(this.points, x, z, this.prompt?.zoneId ?? null)
    if (next !== this.prompt) {
      this.prompt = next
      this.events.onPrompt?.(next)
    }
    if (pressed) this.tap()
  }

  /** A tap on the prompt. False when there is none. */
  tap(): boolean {
    if (!this.prompt) return false
    this.events.onInteract(this.prompt.zoneId)
    return true
  }
}
