// The first minutes in a base, as data and rules (pure: no page): the steps, what counts as having done one, and what
// is kept on the device. guide.ts shows them, practice.ts is the last one. Tests in onboarding.test.ts.
import type { BaseLayout } from '../layout/index.ts'
import { zonePoint, type BaseZoneId, type InteractionPoint } from '../walker/index.ts'

/** Whose hands: the on-screen thumbs, or a keyboard and mouse. */
export type Device = 'touch' | 'keys'

export type StepId = 'faction' | 'walk' | BaseZoneId | 'siege'

export interface GuideStep {
  id: StepId
  title: string
  /** What to do; `[X]` is drawn as a key. */
  text: Readonly<Record<Device, string>>
  /** The place the marker stands on. */
  zone?: BaseZoneId
}

const same = (text: string): Record<Device, string> => ({ touch: text, keys: text })
const at = (zone: BaseZoneId, title: string, what: string): GuideStep => ({
  id: zone,
  zone,
  title,
  text: { touch: `${what} Walk to the marker and tap the button.`, keys: `${what} Walk to the marker and press [E].` },
})

export const GUIDE_STEPS: readonly GuideStep[] = [
  { id: 'faction', title: 'Choose your faction', text: same('Stone, Tide, Flame or Gale. You can change it later in Settings.') },
  {
    id: 'walk',
    title: 'Walk your base',
    text: {
      touch: 'Left thumb walks, push it all the way to run. Drag on the right to look.',
      keys: '[W][A][S][D] walks, [Shift] runs. Drag the mouse to look.',
    },
  },
  at('marketplace', 'Visit the Marketplace', 'Traders set up here.'),
  at('army', 'Visit the Training Ground', 'Train soldiers for your squads.'),
  at('blacksmith', 'Visit the Blacksmith', 'Forge weapons and armor.'),
  at('arena', 'Visit the Arena', 'Fight duels to sharpen your skills.'),
  at('war-gate', 'Go to the War Gate', 'Sieges start here: attack, or defend.'),
  { id: 'siege', title: 'Practice siege', text: same('Four orders to break into a base.') },
]

export const GUIDE = {
  key: 'elemental-bases-onboarding-v1',
  /** metres on foot that count as having walked */
  walk: 8,
  /** further than this between two frames the walker was put somewhere, not walked (m) */
  jump: 2,
  /** the Marketplace has no screen yet: standing this near is a visit (m) */
  near: 3,
  /** a finished step shows its tick this long (s) */
  tick: 0.9,
} as const

/** `'Press [E]'` -> text and keys, in order. */
export function parts(line: string): { text: string; key: boolean }[] {
  return line
    .split(/(\[[^\]]+\])/)
    .filter((s) => s !== '')
    .map((s) => (s.startsWith('[') ? { text: s.slice(1, -1), key: true } : { text: s, key: false }))
}

/** Every place of a base the guide visits, as prompts for `BaseWalker` (the hub's `buildingPoints` and the market's counters). */
export function guidePoints(layout: Pick<BaseLayout, 'interactions'>): InteractionPoint[] {
  const zones: Readonly<Record<string, BaseZoneId>> = { marketplace: 'marketplace', 'training-ground': 'army', workshop: 'blacksmith', arena: 'arena', 'war-gate': 'war-gate' }
  return layout.interactions.flatMap((p) => (Object.hasOwn(zones, p.zone) ? [zonePoint(zones[p.zone], p.x, p.z)] : []))
}

/** The nearest point of a zone; null if this base has none. */
export function nearestOf(points: readonly InteractionPoint[], zone: string, x: number, z: number): InteractionPoint | null {
  let best: InteractionPoint | null = null
  let d = Infinity
  for (const p of points) {
    if (p.zoneId !== zone || p.enabled === false) continue
    const here = Math.hypot(p.x - x, p.z - z)
    if (here < d) {
      best = p
      d = here
    }
  }
  return best
}

// ---- how far a player is ----------------------------------------------------------------------------------------------

export interface Progress {
  /** `over`: gone through or skipped; the guide does not come up by itself again. */
  over: boolean
  done: StepId[]
}

export const newProgress = (): Progress => ({ over: false, done: [] })

/** What was stored, made safe: anything unreadable starts the guide from the beginning. */
export function readProgress(text: string | null): Progress {
  try {
    const v: unknown = JSON.parse(text ?? 'null')
    if (typeof v !== 'object' || v === null) return newProgress()
    const { over, done } = v as { over?: unknown; done?: unknown }
    const had = Array.isArray(done) ? done : []
    return { over: over === true, done: GUIDE_STEPS.map((s) => s.id).filter((id) => had.includes(id)) }
  } catch {
    return newProgress()
  }
}

/** The steps this base can show: a place it does not have is left out, so nobody is sent to nothing. */
export function stepsFor(points: readonly InteractionPoint[]): GuideStep[] {
  return GUIDE_STEPS.filter((s) => !s.zone || points.some((p) => p.zoneId === s.zone && p.enabled !== false))
}

/** The step to show: the first not done. The faction counts as chosen exactly when there is one. Null: all done. */
export function currentStep(steps: readonly GuideStep[], p: Progress, hasFaction: boolean): GuideStep | null {
  if (p.over) return null
  return steps.find((s) => (s.id === 'faction' ? !hasFaction : !p.done.includes(s.id))) ?? null
}

/** Marks a step done, in any order; the last one ends the guide. Whether anything changed. */
export function finishStep(steps: readonly GuideStep[], p: Progress, id: StepId, hasFaction: boolean): boolean {
  if (p.over || p.done.includes(id) || !steps.some((s) => s.id === id)) return false
  p.done.push(id)
  if (!currentStep(steps, p, hasFaction)) p.over = true
  return true
}
