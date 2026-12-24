// One call for a blow that landed: `impacts.strike(...)`. Pure (no DOM, no three.js), so rules, combat and siege modules can
// call it without knowing who shows it; the visuals (`ElementalHitReactions`), sounds or a test listen with `on`.
import type { Object3D } from 'three'
import type { ElementId } from '../../../game/elements.ts'
import { HIT_FEEL, hitTier, kickOnScreen, type HitTier } from '../../../game/hit-feel.ts'
import { hitWeight } from '../../../game/hurt.ts'
import { FACTION_IDS, clamp, toFaction, type FactionId } from '../../core/index.ts'
import { CURVES, kindOf, type ReactionKind } from './hitReactionCurves.ts'

export type ImpactId = string | number

/** Whoever or whatever was struck. A live fighter or soldier can be passed as it is. */
export interface ImpactTarget {
  readonly id: ImpactId
  /** where it stands (`y`: its feet; the ground under it if left out) */
  readonly x: number
  readonly z: number
  readonly y?: number
  /** which way it faces, along (sin yaw, cos yaw) */
  readonly yaw?: number
  /** metres, 1.8 if left out */
  readonly height?: number
  /** a brute gives less: force is divided by this (1) */
  readonly mass?: number
  /** its body, for the pose and the glow or frost on it; none (a wall, a crowd soldier): only the effects show */
  readonly root?: Object3D | null
  /** false: another system already poses this body (`animateWithReactions`), only the surface and the effects are wanted */
  readonly pose?: boolean
  /** drives it back by this much this frame (m, in the world); left out: whoever moves it does that already */
  readonly move?: (dx: number, dz: number) => void
}

export interface ImpactHit {
  /** 'flame' or the game's 'fire', and so on */
  readonly element: FactionId | ElementId
  readonly target: ImpactTarget
  /** as hurt.ts `hitWeight` (`forceOf`): 0.3 a jab, 1 a stagger, 1.6 off its feet, 3 the most */
  readonly force: number
  /** where the blow came from, or the way it goes; neither: from ahead of the target */
  readonly from?: { readonly x: number; readonly z: number }
  readonly dir?: { readonly x: number; readonly z: number }
  /** where it landed; left out: the chest, on the side it came from */
  readonly point?: { readonly x: number; readonly y: number; readonly z: number }
  /** who struck, so their own blows are felt on their screen */
  readonly by?: ImpactId
  /** caught on a guard: a third of the force, and no glow or frost */
  readonly blocked?: boolean
  readonly finisher?: boolean
}

export interface ImpactEvent {
  readonly faction: FactionId
  readonly target: ImpactTarget
  readonly by: ImpactId | null
  /** what the body feels, after its mass and its guard */
  readonly force: number
  readonly kind: ReactionKind
  /** the way it goes, in the world (length 1) */
  readonly dirX: number
  readonly dirZ: number
  readonly x: number
  /** null: `y` of the target was left out, so this is not known yet; `up` is metres above its feet */
  readonly y: number | null
  readonly z: number
  readonly up: number
  readonly blocked: boolean
  readonly finisher: boolean
}

interface Heard {
  /** a blow landed */
  strike: ImpactEvent
  /** a body thrown off its feet came down */
  land: ImpactEvent
  /** it has its feet again */
  ready: ImpactEvent
}
export type ImpactMoment = keyof Heard

export const IMPACT = { blocked: 0.34, chest: 0.72, height: 1.8, radius: 0.3 } as const

/** A blow's force from what the rules know of it. */
export const forceOf = hitWeight

export const factionOf = (e: FactionId | ElementId): FactionId => ((FACTION_IDS as readonly string[]).includes(e) ? (e as FactionId) : toFaction(e as ElementId))

/** Everything a listener needs, worked out once. */
export function resolveImpact(h: ImpactHit): ImpactEvent {
  const t = h.target
  let dx = h.dir ? h.dir.x : h.from ? t.x - h.from.x : 0
  let dz = h.dir ? h.dir.z : h.from ? t.z - h.from.z : 0
  let d = Math.hypot(dx, dz)
  if (!(d > 1e-4)) {
    // (from ahead of it: also for a blow from the very spot it stands on)
    dx = -Math.sin(t.yaw ?? 0)
    dz = -Math.cos(t.yaw ?? 0)
    d = 1
  }
  dx /= d
  dz /= d
  const raw = Number.isFinite(h.force) ? h.force : 0
  const force = clamp((raw / Math.max(0.1, t.mass ?? 1)) * (h.blocked ? IMPACT.blocked : 1), 0, CURVES.most)
  const tall = t.height ?? IMPACT.height
  const up = h.point && t.y !== undefined ? h.point.y - t.y : tall * IMPACT.chest
  return {
    faction: factionOf(h.element),
    target: t,
    by: h.by ?? null,
    force,
    kind: kindOf(force),
    dirX: dx,
    dirZ: dz,
    x: h.point ? h.point.x : t.x - dx * IMPACT.radius,
    y: h.point ? h.point.y : t.y === undefined ? null : t.y + up,
    z: h.point ? h.point.z : t.z - dz * IMPACT.radius,
    up,
    blocked: h.blocked === true,
    finisher: h.finisher === true,
  }
}

export class ImpactFeedbackBus {
  private readonly heard: { [M in ImpactMoment]: Set<(e: ImpactEvent) => void> } = { strike: new Set(), land: new Set(), ready: new Set() }

  /** The one call. Costs next to nothing while nobody listens. */
  strike(hit: ImpactHit): ImpactEvent {
    const e = resolveImpact(hit)
    this.tell('strike', e)
    return e
  }

  /** Returns what stops the listening. */
  on(moment: ImpactMoment, fn: (e: ImpactEvent) => void): () => void {
    this.heard[moment].add(fn)
    return () => void this.heard[moment].delete(fn)
  }

  tell(moment: ImpactMoment, e: ImpactEvent): void {
    for (const fn of this.heard[moment]) fn(e)
  }
}

/** The bus everybody shares unless they are given another. */
export const impacts = new ImpactFeedbackBus()

/** How each element's blow is felt, against the game's plain one (hit-feel.ts): the hold, the knock of the picture, how
 *  much of that goes straight down, and a shake a middling blow would not have by itself (trauma). */
export const FELT: Readonly<Record<FactionId, { stop: number; shake: number; down: number; thud: number }>> = {
  flame: { stop: 1, shake: 0.9, down: 0, thud: 0 },
  tide: { stop: 0.9, shake: 0.85, down: 0, thud: 0 },
  stone: { stop: 1.3, shake: 1.6, down: 0.85, thud: 0.34 },
  gale: { stop: 0.75, shake: 0.8, down: 0, thud: 0 },
}

export interface Felt {
  tier: HitTier
  /** which way the picture is knocked (length at most 1) */
  right: number
  up: number
  /** for `GameFeel.onHit` */
  k: { shake: number; stop: number }
  thud: number
}

/** What the screen does about a blow, seen by a camera looking along (sin camYaw, cos camYaw). */
export function feltOf(e: ImpactEvent, camYaw: number): Felt {
  const f = FELT[e.faction]
  const tier = hitTier(e.force, { finisher: e.finisher })
  const [r, u] = kickOnScreen(camYaw, e.dirX, e.dirZ)
  return { tier, right: r * (1 - f.down * 0.6), up: u * (1 - f.down) - f.down, k: { shake: f.shake, stop: f.stop }, thud: tier === 'medium' ? f.thud : 0 }
}

/** Seconds the world should hold for a blow, for a host that does its own hit-stop. */
export function microStop(e: ImpactEvent): number {
  return HIT_FEEL[hitTier(e.force, { finisher: e.finisher })].stop * FELT[e.faction].stop
}
