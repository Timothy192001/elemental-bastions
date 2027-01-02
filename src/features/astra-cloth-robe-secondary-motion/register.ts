// Cloth that answers how a body moves: the coat lags the stride and flicks off each thigh, swings past the body at a stop
// and settles, flies out in a turn, floats in the air and is thrown open by a cast in the faction's own way (Flame licks
// up, Tide rolls round, Stone thumps, Gale swirls). Hair and hood bob with each step and whip on a cast.
//
// No hook hands a posed body over, so the two places that pose one are wrapped and given back when the feature goes:
// `CharacterFlair.body` (every captain in a match, after its cloth has been hung) and `BaseHero.update` (the city and
// visits). The legs are only read. See README.md.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import type { Captain, CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Drape, type DrapeInput } from './drape.ts'
import { BODIES, IDLE, NEAR, elementOf } from './rules.ts'

/** Modes whose heroes are `BaseHero`s. */
const HOMES = ['city', 'visit', 'base']
/** `CaptainState`'s field for a move the game times itself (clip, second and a serial a move), by its name. */
const TIMED = ['b', 'e', 'n', 'd'].join('') as keyof CaptainState
/** A fighter this near to where the player stands is the player (m). */
const SAME = 0.02

export interface ClothSway {
  /** the bodies that have it now */
  readonly drapes: ReadonlyMap<THREE.Object3D, Drape>
  /** how many it may have at once */
  readonly most: number
  readonly calm: boolean
}

/** What the wrappers are told, one object for every body and frame. */
const IN: DrapeInput = { dt: 0, element: 'air', casting: false, holding: false, blow: -1, serial: -1, calm: false, fine: true }

function mount(ctx: FeatureContext): ClothSway & { frame(dt: number): void; leave(): void; tier(): void; dispose(): void } {
  const drapes = new Map<THREE.Object3D, Drape>()
  /** bodies without anything loose, not looked over again */
  const bare = new WeakSet<THREE.Object3D>()
  let live = true
  let calm = getSettings().reduceMotion
  let quality = getSettings().quality
  let most: number = BODIES.high
  let me: { x: number; z: number } | null = null
  let seen = false
  let mine: THREE.Object3D | null = null
  let dtNow = 0

  const settings = (s: Settings): void => {
    calm = s.reduceMotion
    if (s.quality !== quality) {
      quality = s.quality
      tier()
    }
  }
  const unsubscribe = onSettingsChange(settings)

  /** How many bodies, by quality; Auto asks the game what it runs at. */
  function tier(): void {
    let q: string = quality
    if (q === 'auto') {
      try {
        q = ctx.hook<{ tier?: string }>('perfInfo').tier ?? 'medium'
      } catch {
        q = 'medium'
      }
    }
    most = q === 'low' ? BODIES.low : q === 'high' ? BODIES.high : BODIES.medium
    while (drapes.size > most) drop(farthest())
  }

  function farthest(): THREE.Object3D {
    let pick: THREE.Object3D | null = null
    let far = -1
    const eye = ctx.camera.position
    for (const root of drapes.keys()) {
      if (root === mine) continue
      const e = root.matrixWorld.elements
      const d = (e[12] - eye.x) * (e[12] - eye.x) + (e[14] - eye.z) * (e[14] - eye.z)
      if (d > far) {
        far = d
        pick = root
      }
    }
    return pick ?? drapes.keys().next().value!
  }

  function drop(root: THREE.Object3D): void {
    const d = drapes.get(root)
    drapes.delete(root)
    d?.release()
    if (root === mine) mine = null
  }

  /** The drape of a body about to be posed, or null (and any it had given back). `player`: it is the one played. */
  function drapeFor(cap: Captain, player: boolean): Drape | null {
    const root = cap.root
    const had = drapes.get(root) ?? null
    if (!live || cap.animator.lite || cap.lod.level >= 2 || bare.has(root)) {
      if (had) drop(root)
      return null
    }
    if (!player) {
      const e = root.matrixWorld.elements
      const eye = ctx.camera.position
      const dx = e[12] - eye.x
      const dz = e[14] - eye.z
      if (dx * dx + dz * dz > NEAR * NEAR) {
        if (had) drop(root)
        return null
      }
    }
    if (had) return had
    // (the player's place is always kept; others take what is left)
    const room = player ? most : most - (mine ? 0 : 1)
    if (drapes.size >= room) {
      if (!player) return null
      drop(farthest())
    }
    const made = Drape.find(root)
    if (!made) {
      bare.add(root)
      return null
    }
    drapes.set(root, made)
    if (player) mine = root
    return made
  }

  function stepOf(d: Drape, cap: Captain, s: CaptainState, element: string, dt: number): void {
    IN.dt = dt
    IN.element = elementOf(element)
    // (a move the game times itself, every mode's own moves since 23 Dec, is shown through one field of the state)
    const shown = s[TIMED] as unknown as { serial: number } | null
    IN.casting = !!cap.animator.motion?.casting || s.cast !== '' || !!shown
    IN.serial = shown ? shown.serial : -1
    IN.holding = s.charging
    IN.blow = s.comboStep
    IN.calm = calm
    IN.fine = most > 1 || d.root === mine
    d.step(IN)
  }

  const flair = CharacterFlair.prototype
  const hero = BaseHero.prototype
  const own = { body: flair.body, update: hero.update, dispose: hero.dispose }

  const body = (flair.body = function (this: CharacterFlair, cap: Captain, element: ElementId, dt: number, s: CaptainState, yaw: number): void {
    if (!(dt > 0) || !live || HOMES.includes(ctx.mode)) return own.body.call(this, cap, element, dt, s, yaw)
    if (!seen) {
      seen = true
      me = ctx.player()
    }
    const d = drapeFor(cap, !!me && stands(cap.root, me.x, me.z))
    d?.lift()
    own.body.call(this, cap, element, dt, s, yaw)
    if (d) stepOf(d, cap, s, element, dt)
  })

  const update = (hero.update = function (this: BaseHero, dt: number, level = 0): void {
    if (!(dt > 0) || !live || !this.root.parent || !HOMES.includes(ctx.mode) || level >= 2) {
      if (live && level >= 2 && drapes.has(this.captain.root)) drop(this.captain.root)
      return own.update.call(this, dt, level)
    }
    const d = drapeFor(this.captain, true)
    d?.lift()
    own.update.call(this, dt, level)
    if (d) stepOf(d, this.captain, this.state, this.look.outfit.element, dt)
  })

  const dispose = (hero.dispose = function (this: BaseHero): void {
    if (drapes.has(this.captain.root)) drop(this.captain.root)
    own.dispose.call(this)
  })

  const forget = (d: Drape, root: THREE.Object3D): void => {
    d.idle += dtNow
    if (d.idle > IDLE) drop(root)
  }

  const leave = (): void => {
    for (const root of [...drapes.keys()]) drop(root)
    mine = null
  }

  tier()

  return {
    drapes,
    get most() {
      return most
    },
    get calm() {
      return calm
    },
    frame(dt) {
      seen = false
      me = null
      dtNow = dt
      drapes.forEach(forget)
    },
    leave,
    tier,
    dispose() {
      leave()
      live = false
      unsubscribe()
      // (somebody may have wrapped them again since: theirs stays, and ours only passes on)
      if (flair.body === body) flair.body = own.body
      if (hero.update === update) hero.update = own.update
      if (hero.dispose === dispose) hero.dispose = own.dispose
      ctx = GONE
    },
  }
}

/** Does this body stand there? (A captain hangs in groups of the game's; only the outer one is ever moved.) */
function stands(root: THREE.Object3D, x: number, z: number): boolean {
  for (let o = root.parent; o; o = o.parent) {
    x -= o.position.x
    z -= o.position.z
  }
  return Math.abs(x) < SAME && Math.abs(z) < SAME
}

/** For wrappers that outlive the feature. */
const GONE = { mode: '', player: () => null, camera: { position: { x: 0, y: 0, z: 0 } }, hook: () => ({}) } as unknown as FeatureContext

let live: ReturnType<typeof mount> | null = null

const plugin: FeaturePlugin & { readonly sway: ClothSway | null } = {
  id: 'astra-cloth-robe-secondary-motion',
  label: 'Cloth and hair that answer the stride and the cast',

  mount(ctx) {
    live?.dispose()
    const made = (live = mount(ctx))
    return () => {
      made.dispose()
      if (live === made) live = null
    }
  },

  update(_ctx, dt) {
    live?.frame(dt)
  },

  // (a match's fighters go back to a pool anybody may be dressed from; the quality may differ in the new mode)
  onModeChange() {
    live?.leave()
    live?.tier()
  },

  /** Who has it now, for checks. */
  get sway() {
    return live
  },
}

export default plugin
