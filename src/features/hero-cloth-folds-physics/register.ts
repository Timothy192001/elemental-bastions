// Hero cloth: weave, creases and stitches on the hero's robe, and cloth that follows how they run, turn and stand in the
// wind. No hook hands a hero over, so they are met where the game poses them; the three methods wrapped here are given
// back when the feature goes. See README.md.
import type * as THREE from 'three'
import { Surfaces } from '../../art/astra-3d/surfaces.ts'
import { toFaction } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { SecondaryRig } from '../../character/secondary-motion/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { HeroRobe, type Figure } from './robe.ts'

/** Heroes dressed at once: the player's own, and guests in a visited city. */
const MOST = 4
/** A fighter this near to where the player stands is the player (m): both come from the same two numbers. */
const SAME = 0.02

/** Modes whose heroes are `BaseHero`s; everywhere else but in the menu the player is a captain of the match. */
const HOMES = ['city', 'visit', 'base']

export interface HeroCloth {
  readonly robes: ReadonlyMap<THREE.Object3D, HeroRobe>
}

function mount(ctx: FeatureContext): HeroCloth & { frame(dt: number): void; leave(): void; dispose(): void } {
  const robes = new Map<THREE.Object3D, HeroRobe>()
  let surfaces: Surfaces | null = null
  /** whose body is being posed right now */
  let now: HeroRobe | null = null
  let me: { x: number; z: number } | null | undefined
  let calm = getSettings().reduceMotion
  let asked = 0

  const drop = (root: THREE.Object3D): void => {
    const r = robes.get(root)
    robes.delete(root)
    r?.undress()
  }

  const robeOf = (figure: Figure, faction: HeroRobe['faction']): HeroRobe | null => {
    const had = robes.get(figure.root)
    if (had && had.faction === faction) return had
    if (had) drop(figure.root)
    if (robes.size >= MOST) {
      // (whoever has not been seen for a while makes room)
      let old: HeroRobe | null = null
      for (const r of robes.values()) if (r.idle > 1 && r.idle > (old?.idle ?? 0)) old = r
      if (!old) return null
      drop(old.figure.root)
    }
    const r = new HeroRobe(figure, faction)
    robes.set(figure.root, r)
    try {
      if (finely(ctx)) r.dress((surfaces ??= new Surfaces()).weave().normalMap)
    } catch (e) {
      console.warn('The hero keeps the plain cloth:', e)
    }
    return r
  }

  /** Runs the game's own step with `r` in charge of what swings loose on that body. */
  const during = (r: HeroRobe | null, step: () => void): void => {
    const before = now
    now = r
    try {
      step()
    } finally {
      now = before
    }
  }

  const hero = BaseHero.prototype
  const flair = CharacterFlair.prototype
  const rig = SecondaryRig.prototype
  const own = { update: hero.update, dispose: hero.dispose, body: flair.body, swing: rig.update }

  const update = (hero.update = function (this: BaseHero, dt: number, level = 0): void {
    during(this.root.parent && HOMES.includes(ctx.mode) ? robeOf(this.captain, this.look.faction) : null, () => own.update.call(this, dt, level))
  })
  const dispose = (hero.dispose = function (this: BaseHero): void {
    drop(this.captain.root)
    own.dispose.call(this)
  })
  const body = (flair.body = function (this: CharacterFlair, cap, element, dt, s, yaw): void {
    if (me === undefined) me = ctx.player()
    const mine = !!me && stands(cap.root, me.x, me.z)
    during(mine ? robeOf(cap, toFaction(element)) : null, () => own.body.call(this, cap, element, dt, s, yaw))
  })
  const swing = (rig.update = function (this: SecondaryRig, dt, wind): void {
    const r = now
    if (!r) return own.swing.call(this, dt, wind)
    now = null // (it may ask the rig itself, on a body without a robe)
    r.wind.reduceMotion = calm
    r.move(this, dt, wind)
  })

  const leave = (): void => {
    for (const root of [...robes.keys()]) drop(root)
  }

  return {
    robes,
    frame(dt) {
      me = undefined
      for (const r of robes.values()) r.idle += dt
      if ((asked -= dt) > 0) return
      asked = 2
      calm = getSettings().reduceMotion
    },
    leave,
    dispose() {
      leave()
      // (somebody may have wrapped them again since: theirs stays, and ours only passes on)
      if (hero.update === update) hero.update = own.update
      if (hero.dispose === dispose) hero.dispose = own.dispose
      if (flair.body === body) flair.body = own.body
      if (rig.update === swing) rig.update = own.swing
      ctx = GONE
      surfaces?.dispose()
      surfaces = null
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

/** For wrappers that outlive the feature: nobody is anybody's hero any more. */
const GONE = { mode: '', player: () => null } as unknown as FeatureContext

/** On the game's Low the robe moves but keeps its plain shader. Decided once a hero: a change would compile in a fight. */
function finely(ctx: FeatureContext): boolean {
  if (getSettings().quality === 'low') return false
  return HOMES.includes(ctx.mode) || ctx.hook<{ tier: string }>('perfInfo').tier !== 'low'
}

let live: ReturnType<typeof mount> | null = null

const plugin: FeaturePlugin & { readonly cloth: HeroCloth | null } = {
  id: 'hero-cloth-folds-physics',
  label: 'Hero cloth: folds, weave and wind',

  mount(ctx) {
    live?.dispose()
    const mine = (live = mount(ctx))
    return () => {
      mine.dispose()
      if (live === mine) live = null
    }
  },

  update(_ctx, dt) {
    live?.frame(dt)
  },

  // (a match's fighters go back to a pool that anybody may be dressed from)
  onModeChange() {
    live?.leave()
  },

  /** Who is dressed, for checks. */
  get cloth() {
    return live
  },
}

export default plugin
