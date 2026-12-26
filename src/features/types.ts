// What a feature plugin is and what the game hands it. A feature lives in `src/features/<name>/` and is found by its
// `register.ts` (registry.ts), so it never needs a line in `src/game/game.ts`. Rules for writing one: AGENTS.md.
import type * as THREE from 'three'
import type { ElementId } from '../game/elements.ts'

/** The game as a feature sees it. Everything is read anew at each access: keep the context, not what it returned. */
export interface FeatureContext {
  /** the match field; a feature takes out and frees whatever it adds */
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGLRenderer
  /** the match HUD's layer on the page; hidden outside a match (use `document.body` for what is not part of it) */
  readonly hud: HTMLElement
  /** 'menu', 'intro', 'play', 'ending' or 'ended' */
  readonly phase: string
  /** what is on the screen: 'menu', 'city' (the walkable base), 'visit', 'base' (its screens), or a match's `ModeId` ('duel') */
  readonly mode: string
  /** the element being played, or the last one that was */
  readonly element: ElementId
  readonly paused: boolean
  /** Where the player's fighter stands, `y` metres above the ground under them; null when there is none. */
  player(): { x: number; y: number; z: number; yaw: number; hp: number; maxHp: number } | null
  /** Calls one of the game's hooks (`window.__bastions`, listed in CLAUDE.md) by name. Throws if there is none of that name. */
  hook<T = unknown>(name: string, ...args: unknown[]): T
}

/** The default export of `src/features/<name>/register.ts`. */
export interface FeaturePlugin {
  /** unique among all features; the folder's name */
  id: string
  /** what a person calls it */
  label: string
  /** Once, when the game has been built (behind the loading screen). What it returns takes everything away again. */
  mount?: (ctx: FeatureContext) => void | (() => void)
  /** The values of `ctx.mode` in which `update` runs. Left out: the rule for the start of the folder's name, if registry.ts
   *  has one (`city-`, `siege-`, `duel-` ...), else every mode. It holds back `update` only: `mount` and `onModeChange` always run. */
  modes?: readonly string[]
  /** Every frame in the feature's `modes`, and once more in the frame in which the mode changes, whatever it changes to, so
   *  that what is watched here can still be put away. `dt`: real seconds since the last frame, at most 0.1; it runs on while
   *  a match is paused. */
  update?: (ctx: FeatureContext, dt: number) => void
  /** Once after `mount`, then whenever `ctx.mode` has changed. */
  onModeChange?: (ctx: FeatureContext, mode: string) => void
}
