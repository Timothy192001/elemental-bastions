// What the plugin is handed, and what it makes of it. The game's own host hands it a `FeatureContext`
// (src/features/types.ts), which `match-view.ts` reads a match through; a test or a script may hand it the parts themselves.
import type * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { BaseHero } from '../../bases/hero/index.ts'
import type { MoveState } from '../../game/move.ts'
import type { ElementId } from '../../game/elements.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { FxBus } from '../../game/fx.ts'
import { matchView } from './match-view.ts'
import type { Tier } from './types.ts'

/** What may be handed over in place of, or beside, a `FeatureContext`. */
export interface CombatSiegeContext {
  /** a running match, whole */
  game?: unknown
  /** the raid on the walkable city; left out: `window.__bastions.cityRaid()` */
  raid?: CityDefense | null
  /** the city's hero; left out: found as it is moved */
  hero?: BaseHero | null
  /** the registry's own */
  mode?: string
  hook?: (name: string, ...args: unknown[]) => unknown
  /** left out: the game's own quality */
  tier?: Tier
}

/** A fighter of the running game, as far as it is read here (`interface Fighter` in game.ts). */
export interface GameFighter {
  id: number
  role: string
  faction: ElementId
  bendEl: ElementId
  x: number
  z: number
  yaw: number
  hp: number
  damage: number
  radius: number
  alive: boolean
  kx: number
  kz: number
  hitsN: number
  staggersN: number
  parries: number
  swing: number
  swingStep: number
  combo: { step: number; t: number }
  grd?: { perfect: boolean }
  mv: Pick<MoveState, 'y' | 'grounded' | 'flipT' | 'flipDir'>
  figure?: { anim?: { animator?: { limbEnd(i: number, out: THREE.Vector3): boolean } } | null }
}

export interface GameLike {
  scene: THREE.Scene
  camera?: THREE.Camera
  renderer?: THREE.WebGLRenderer
  post?: { sceneTarget?(): THREE.WebGLRenderTarget | null }
  fighters: GameFighter[]
  mode: { id: string }
  phase: string
  paused?: boolean
  countT?: number
  hud?: HTMLElement
  perf?: { tier?: string }
  audio?: { element?(cue: Cue, size: number, at?: unknown): void }
  fx?: FxBus
  smokeFx?: FxBus
  overlayOpen?(): boolean
  /** a match that is only a view of one: brings it up to now */
  look?(dt: number): void
  readTier?(): string
  /** sets the foe going (m/s); without it their own `kx` and `kz` are set */
  pull?(vx: number, vz: number): void
  drop?(): void
  hurtFighter(victim: GameFighter, attacker: GameFighter | null, strike: { damage: number; burn: number; burnDps: number; slow: number; knock: number }, from?: { x: number; z: number } | null, unblockable?: boolean): void
}

const isGame = (g: unknown): g is GameLike => {
  const o = g as Partial<GameLike> | null | undefined
  return !!o && typeof o === 'object' && Array.isArray(o.fighters) && typeof o.hurtFighter === 'function' && !!o.scene && !!o.mode
}

export function gameOf(ctx: unknown): GameLike | null {
  const c = ctx as CombatSiegeContext | null | undefined
  return isGame(c?.game) ? c.game : matchView(ctx)
}

/** The raid that is being fought in the walkable city, or null. */
export function raidOf(ctx: unknown): CityDefense | null {
  const c = ctx as CombatSiegeContext | null | undefined
  if (c?.raid !== undefined) return c.raid
  if (typeof c?.hook === 'function') return c.mode === 'city' ? (c.hook('cityRaid') as CityDefense | null) : null
  const hooks = (globalThis as { __bastions?: { cityRaid?: () => CityDefense | null } }).__bastions
  return hooks?.cityRaid?.() ?? null
}

/** The modes that are one against one. */
const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
/** ... and those of them that play Combat Depth, which has a surge meter and ultimates of its own (surge.ts, ultimate.ts). */
const OWN_SURGE: ReadonlySet<string> = new Set(['duel', 'trial'])
export const isDuel = (mode: string): boolean => DUELS.has(mode)
export const hasOwnSurge = (mode: string): boolean => OWN_SURGE.has(mode)

export const isTier = (t: unknown): t is Tier => t === 'low' || t === 'medium' || t === 'high'
export const onPhone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
