// The first minute on foot in a starter base, as data and rules (pure: no page): the four places, what counts as having
// walked up to one, which way it lies, and what is kept on the device. onboardingToastHud.ts shows it.
import type { BaseLayout } from '../../layout/index.ts'

export type TourStepId = 'blacksmith' | 'marketplace' | 'training' | 'gate'
export type TourEnd = 'done' | 'skipped'

export interface TourStep {
  id: TourStepId
  title: string
  /** what is there, shown while it is the next to visit */
  text: string
  /** the walker's own name for the place: using its prompt is a visit too */
  zone: string
}

export const TOUR_STEPS: readonly TourStep[] = [
  { id: 'blacksmith', zone: 'blacksmith', title: 'Blacksmith', text: 'Forge weapons and armor.' },
  { id: 'marketplace', zone: 'marketplace', title: 'Marketplace', text: 'See what merchants bring.' },
  { id: 'training', zone: 'army', title: 'Training Yard', text: 'Train your squads.' },
  { id: 'gate', zone: 'war-gate', title: 'War Gate or rampart stairs', text: 'Every siege begins here.' },
]

export const TOUR = {
  key: 'elemental-bases-tour-v1',
  /** standing this near a place (m), this long (s), is a visit: a run past the corner of one is not */
  near: 3.2,
  stay: 0.25,
  /** seconds the last words stay */
  bye: 5,
  /** the foot of a rampart stair: this far to either side of the gate's middle, and this far in from the front wall (m).
   *  The city wall's own stairs (walls-gates-towers); the test compares them */
  stairX: 22.82,
  stairIn: 0.75,
} as const

export interface Place {
  x: number
  z: number
}

export interface TourSpots {
  /** where the arrow leads: the nearest of these */
  to: readonly Place[]
  /** places that count as well */
  also: readonly Place[]
}

/** Where each step is in a base. */
export function tourSpots(layout: Pick<BaseLayout, 'interactions' | 'walls'>): Record<TourStepId, TourSpots> {
  const uses = (zone: string): Place[] => layout.interactions.filter((p) => p.zone === zone).map(({ x, z }) => ({ x, z }))
  const z = layout.walls.inner.maxZ - TOUR.stairIn
  return {
    blacksmith: { to: uses('workshop'), also: [] },
    marketplace: { to: uses('marketplace'), also: [] },
    training: { to: uses('training-ground'), also: [] },
    gate: { to: uses('war-gate'), also: [{ x: -TOUR.stairX, z }, { x: TOUR.stairX, z }] },
  }
}

/** The steps this base has: nobody is sent to a place that is not there. */
export const stepsIn = (spots: Readonly<Record<TourStepId, TourSpots>>): TourStep[] => TOUR_STEPS.filter((s) => spots[s.id].to.length > 0)

export function nearestPlace(places: readonly Place[], x: number, z: number): { place: Place | null; far: number } {
  let place: Place | null = null
  let far = Infinity
  for (const p of places) {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < far) {
      place = p
      far = d
    }
  }
  return { place, far }
}

/** The step whose place somebody at `x, z` stands at, or null. */
export function stepAt(steps: readonly TourStep[], spots: Readonly<Record<TourStepId, TourSpots>>, x: number, z: number): TourStepId | null {
  let best: TourStepId | null = null
  let bestFar: number = TOUR.near
  for (const { id } of steps) {
    const far = Math.min(nearestPlace(spots[id].to, x, z).far, nearestPlace(spots[id].also, x, z).far)
    if (far <= bestFar) {
      best = id
      bestFar = far
    }
  }
  return best
}

/** A three.js camera, as far as the arrow needs it (column by column). */
export interface TourCamera {
  matrixWorldInverse: { elements: ArrayLike<number> }
}

/** Which way `dx, dz` lies for whoever looks through the camera: radians clockwise from straight ahead. */
export function turnTo(cam: TourCamera, dx: number, dz: number): number {
  const e = cam.matrixWorldInverse.elements
  return Math.atan2(e[0] * dx + e[8] * dz, -(e[2] * dx + e[10] * dz))
}

// ---- how far a player is ----------------------------------------------------------------------------------------------

export interface TourProgress {
  done: TourStepId[]
  /** gone through or skipped: the tour does not come up by itself again */
  ended: TourEnd | null
}

export const newTour = (): TourProgress => ({ done: [], ended: null })

/** What was stored, made safe: anything unreadable is a new player. */
export function readTour(text: string | null): TourProgress {
  try {
    const v: unknown = JSON.parse(text ?? 'null')
    if (typeof v !== 'object' || v === null) return newTour()
    const { done, ended } = v as { done?: unknown; ended?: unknown }
    const had: unknown[] = Array.isArray(done) ? done : []
    return { done: TOUR_STEPS.map((s) => s.id).filter((id) => had.includes(id)), ended: ended === 'done' || ended === 'skipped' ? ended : null }
  } catch {
    return newTour()
  }
}

/** The next to visit: the first not visited yet. */
export const nextStep = (steps: readonly TourStep[], p: Readonly<TourProgress>): TourStep | null =>
  p.ended ? null : (steps.find((s) => !p.done.includes(s.id)) ?? null)

/** Ticks a step off, in any order; the last one ends the tour. Whether anything changed. */
export function visit(steps: readonly TourStep[], p: TourProgress, id: TourStepId): boolean {
  if (p.ended || p.done.includes(id) || !steps.some((s) => s.id === id)) return false
  p.done.push(id)
  if (steps.every((s) => p.done.includes(s.id))) p.ended = 'done'
  return true
}
