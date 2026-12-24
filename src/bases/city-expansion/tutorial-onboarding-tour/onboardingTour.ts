// The tour in a base: it only watches where the player walks. The host calls `update` every walked frame and `used` when
// a place's prompt is pressed. The rules are in onboardingSteps.ts, the card in onboardingToastHud.ts.
import type { BaseLayout } from '../../layout/index.ts'
import {
  TOUR, nearestPlace, newTour, nextStep, readTour, stepAt, stepsIn, tourSpots, turnTo, visit,
  type TourCamera, type TourEnd, type TourProgress, type TourStepId,
} from './onboardingSteps.ts'
import { OnboardingToastHud } from './onboardingToastHud.ts'

export interface OnboardingTourProps {
  layout: Pick<BaseLayout, 'interactions' | 'walls'>
  /** A positioned element over the base; gone from the page with the base. */
  parent: HTMLElement
  reduceMotion?: () => boolean
  /** Once, when the last place is ticked off or Skip Tour is pressed. */
  onEnd?: (how: TourEnd) => void
}

export interface OnboardingTour {
  /** Every frame the player walks the base, after the camera is placed. Not while a building's screen is open. */
  update(dt: number, at: { x: number; z: number; camera: TourCamera }): void
  /** A place's prompt was used: the walker's `onInteract`. */
  used(zoneId: string): void
  skip(): void
  /** From the beginning again (a new game, or Settings). */
  restart(): void
  /** Not gone through, not skipped. */
  readonly active: boolean
  readonly step: TourStepId | null
  destroy(): void
}

/** Kept here too, for a device that stores nothing. */
let kept: string | null = null

function load(): TourProgress {
  try {
    return readTour(localStorage.getItem(TOUR.key) ?? kept)
  } catch {
    return readTour(kept)
  }
}

function save(p: TourProgress): void {
  kept = JSON.stringify(p)
  try {
    localStorage.setItem(TOUR.key, kept)
  } catch {
    // no storage: it lasts until the page closes
  }
}

export function createOnboardingTour(props: OnboardingTourProps): OnboardingTour {
  const spots = tourSpots(props.layout)
  const steps = stepsIn(spots)
  let p = load()
  /** the list on the card is not what `p` says */
  let stale = true
  let at: TourStepId | null = null
  let stood = 0
  let bye = 0

  const hud = new OnboardingToastHud(props.parent, steps, skip)

  function tick(id: TourStepId): void {
    if (!visit(steps, p, id)) return
    save(p)
    stale = true
    if (!p.ended) return
    bye = TOUR.bye
    hud.finish()
    props.onEnd?.(p.ended)
  }

  function skip(): void {
    if (p.ended) return
    p.ended = 'skipped'
    save(p)
    hud.show(false)
    props.onEnd?.(p.ended)
  }

  return {
    update(dt, { x, z, camera }) {
      if (!p.ended) {
        const here = stepAt(steps, spots, x, z)
        stood = here === at ? stood + dt : 0
        at = here
        if (here && stood >= TOUR.stay) tick(here)
      }
      const next = nextStep(steps, p)
      if (next) {
        if (stale) hud.steps(p.done, next)
        stale = false
        const { place, far } = nearestPlace(spots[next.id].to, x, z)
        if (place) hud.lead(far, turnTo(camera, place.x - x, place.z - z))
        if (!hud.shown) hud.show(true, props.reduceMotion?.() ?? false)
      } else if (bye > 0) {
        if (!hud.shown) hud.show(true, props.reduceMotion?.() ?? false)
        bye -= dt
        if (bye <= 0.5) hud.fade(true)
        if (bye <= 0) hud.show(false)
      }
    },
    used(zoneId) {
      const s = steps.find((q) => q.zone === zoneId)
      if (s) tick(s.id)
    },
    skip,
    restart() {
      p = newTour()
      save(p)
      stale = true
      at = null
      stood = bye = 0
    },
    get active() { return !p.ended && steps.length > 0 },
    get step() { return nextStep(steps, p)?.id ?? null },
    destroy: () => hud.destroy(),
  }
}
