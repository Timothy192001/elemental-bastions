// The shapes the parts of this feature share. An `Arena` is a fight that is going on, whichever part of the game runs it: a
// one-on-one match (`arena-duel.ts`) or the raid on the walkable city (`arena-defense.ts`). The adapters only know arenas.
import type * as THREE from 'three'
import type { Cue } from '../../game/element-sfx.ts'
import type { FxBus } from '../../game/fx.ts'
import type { BaseHero } from '../../bases/hero/index.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** What a feature hands the game. Every wave's folder declares it for itself; they only have to fit each other. */
export interface FeaturePlugin {
  id: string
  label: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mount?: (ctx: any) => void | (() => void)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  update?: (ctx: any, dt: number) => void
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onModeChange?: (ctx: any, mode: string) => void
}

export type Tier = 'low' | 'medium' | 'high'
export type ArenaKind = 'duel' | 'defense'

export interface Fighter {
  id: number
  faction: FactionId
  x: number
  /** the feet, in the world */
  y: number
  z: number
  /** 0 faces +Z */
  yaw: number
  /** how thick (m) */
  r: number
  alive: boolean
}

/** What happened since the last look. `who`: the fighter it happened to or who did it. */
export type Signal =
  /** a clean blow landed on `who`; `mine`: the player struck it */
  | { type: 'struck'; who: number; mine: boolean }
  /** the last blow of `who`'s chain lands */
  | { type: 'finisher'; who: number }
  | { type: 'parry'; who: number; perfect: boolean }
  | { type: 'flip'; who: number; dir: 'front' | 'back' | 'left' | 'right' }
  | { type: 'flip-landed'; who: number }
  | { type: 'stagger'; who: number }
  /** raiders that fell, however they did */
  | { type: 'felled'; count: number }
  /** something heavy strikes the gate */
  | { type: 'gate'; x: number; y: number; z: number }

export interface Blow {
  /** in blows of the player's own */
  damage: number
  /** thrown this way (m/s) */
  pushX?: number
  pushZ?: number
  lift?: number
  stun?: number
}

/** A blow about to land on the player; whoever shields them says what gets through. */
export interface HeroAttack {
  damage: number
  fromX: number
  fromZ: number
  attacker?: number
  unblockable?: boolean
}

export interface Arena {
  readonly kind: ArenaKind
  readonly scene: THREE.Scene
  readonly hud: HTMLElement | null
  /** the player's */
  readonly faction: FactionId
  /** The mode has a surge meter and ultimates of its own: ours stays away. */
  readonly ownSurge: boolean
  readonly me: Fighter | null
  readonly foes: readonly Fighter[]
  readonly signals: readonly Signal[]
  /** asked before the player is hurt, where the arena lets us (the city's raid) */
  readonly shields: ((a: HeroAttack) => number)[]
  /** the game's own pools of small particles, where there are any */
  readonly pools: { fx: FxBus; smoke: FxBus } | null
  /** still the fight it was made for */
  valid(): boolean
  /** the world stands still: a pause, a card over the picture, the count before a round */
  held(): boolean
  tier(): Tier
  /** Once a tick, before the adapters. */
  read(dt: number): void
  ground(x: number, z: number): number
  hurt(id: number, blow: Blow): void
  /** pulls a foe along at this speed (m/s), through the arena's own walls */
  draw(id: number, vx: number, vz: number): void
  /** hand or foot `i` (0 foot_l, 1 foot_r, 2 hand_l, 3 hand_r) of a fighter, in the world */
  limb(id: number, i: number, out: THREE.Vector3): boolean
  sound(cue: Cue, size: number, at: { x: number; z: number }): void
  dispose(): void
}

export interface Adapter {
  readonly id: AdapterId
  /** One tick of a running fight. */
  update(dt: number): void
  setTier?(tier: Tier): void
  /** Everything it made is out of the scene and the page, everything it wrote elsewhere put back. */
  dispose(): void
}

export type AdapterId = 'combo-chains' | 'counter-guard' | 'surge-ultimates' | 'flips-and-cloth' | 'defense-traps' | 'siege-champion' | 'wave-director' | 'trails-and-sparks'

/** What the adapters of one arena have in common. */
export interface Stage {
  readonly arena: Arena
  /** everything the adapters draw hangs from here */
  readonly root: THREE.Group
  readonly tier: Tier
  /** the last tier was still too much: nothing that is only pretty is made any more */
  readonly lean: boolean
  readonly camera: THREE.Camera | null
  /** the hero of the city's raid; null in a match, whose bodies are the game's alone */
  readonly hero: HeroSeat | null
  /** a short line for the player */
  say(text: string): void
  /** Down since the last tick / held now. */
  pressed(act: Act): boolean
  holding(act: Act): boolean
  /** which of the buttons mean something now */
  offer(act: Act, on: boolean): void
  /** where the adapters meet: each sets its own, the others ask for it */
  readonly links: Links
}

export type Act = 'surge' | 'strike' | 'guard' | 'flip' | 'trap'

/** The city's hero and who moves them: the walker, or a strike, a flip, an ultimate. */
export interface HeroSeat {
  /** the body, once it is known */
  readonly body: BaseHero | null
  /** out on the gate road, on their own feet */
  readonly afield: boolean
  /** at a cannon: the hands are full */
  readonly manning: boolean
  /** Called round the body's own `update`: `before` tells it what to play, `after` goes over what it played. */
  readonly before: Set<(body: BaseHero, dt: number) => void>
  readonly after: Set<(body: BaseHero, dt: number) => void>
  /** Moves them over the ground, as far as the walls let them. */
  shift(dx: number, dz: number): void
  /** Puts them there, on nothing (a dive). */
  put(x: number, y: number, z: number, vy: number): void
  /** Turns them there, quickly but not at once. */
  face(yaw: number): void
  /** The height they would stand at. */
  floor(x: number, z: number): number
}

export interface Links {
  /** heavy or bright things that happen: sparks, and a tremble where it is allowed */
  impact?: (kind: 'gate' | 'slam' | 'finisher' | 'strike', at: { x: number; y: number; z: number; faction: FactionId; mine?: boolean }) => void
  /** a ribbon behind a limb: the finisher of a chain, a flip */
  ribbon?: (id: number, faction: FactionId, move: 'backflip' | 'sideflip' | 'finisher', limb?: 'foot_l' | 'foot_r' | 'hand_l' | 'hand_r') => void
  ribbonEnd?: (id: number) => void
  /** what the strike that begins now is worth out of a counter-stance (1: nothing more) */
  counter?: () => number
  guarding?: () => boolean
  flipping?: () => boolean
  /** the surge gauge: what the player did */
  deed?: (source: 'blow' | 'finisher' | 'parry' | 'perfectParry' | 'flip' | 'flipEvade', combo?: number, foes?: number) => void
  /** the ultimate has the body */
  surging?: () => boolean
  /** the flip under way, as the strike chain wants it */
  flip?: () => { dir: 'back' | 'left' | 'right'; turned: number } | null
  letGoOfFlip?: () => void
  striking?: () => boolean
}
