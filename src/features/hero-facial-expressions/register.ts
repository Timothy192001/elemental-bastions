// A living face for the hero: blinking, eyes that are never quite still, a calm face at home, a set one in a fight, a wince
// at a blow and the ghost of a smile after a win. No hook hands out the hero's body, so it is met where it is posed: the
// `update` of `BaseHero` (city, wardrobe, the raid) and of `CaptainAnimator` (matches, the character designer) are wrapped
// while this feature is on, and only looked at after they have done their work. See README.md.
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { CaptainAnimator, CaptainLod, type CaptainState } from '../../game/captain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { HeroFace, rememberParts } from './hero-face.ts'
import { NO_CUE, type Cue } from './mood.ts'

/** At most so many faces at once (a visit has other players' heroes in it). */
const MOST = 4
/** Farther off than this level of detail a face is not redrawn. */
const FAR = 2
/** How near the player's place a fighter's body stands to be theirs, and how far off it is another's (m). */
const NEAR = 0.6
const LOST = 4
/** The share of their health a fighter loses at once for it to be a blow (and not a burn eating away at them). */
const BLOW = 0.015
/** s between two looks at how the fight goes */
const LOOK = 0.2

const rootOf = (a: CaptainAnimator): THREE.Object3D => (a as unknown as { root: THREE.Object3D }).root

function sceneOf(o: THREE.Object3D): THREE.Object3D | null {
  let top = o
  while (top.parent) top = top.parent
  return (top as THREE.Scene).isScene ? top : null
}

interface Raid {
  report(): { phase: string; player: number }
}
interface Flair {
  me: { kind: string; phase: string } | null
}

export function createHeroFacialExpressions(): FeaturePlugin & { readonly faces: readonly HeroFace[] } {
  const heroes = new Map<BaseHero, HeroFace>()
  /** bodies whose face is none of ours */
  let other = new WeakSet<object>()
  /** the fighter of the match, or the one in the character designer */
  let lone: { animator: CaptainAnimator; face: HeroFace; idle: number } | null = null
  /** a `BaseHero` is being posed: its animator's own `update` is not a fighter's */
  let inside = false
  const place = { on: false, x: 0, z: 0 }
  const city: Cue = { ...NO_CUE }
  const match: Cue = { ...NO_CUE }
  let health = 1
  /** the player's in a match; null: not seen yet */
  let hp: number | null = null
  let look = 0
  let seed = 1
  const at = new THREE.Vector3()

  const alone = (): void => {
    lone?.face.dispose()
    lone = null
  }
  const everybody = (): void => {
    alone()
    for (const f of heroes.values()) f.dispose()
    heroes.clear()
    other = new WeakSet()
  }

  /** Never throws: it runs inside the game's own frame. */
  const safely = (who: object, what: () => void): void => {
    try {
      what()
    } catch (e) {
      console.warn('A face could not be moved:', e)
      other.add(who)
      if (who instanceof BaseHero) {
        heroes.get(who)?.dispose()
        heroes.delete(who)
      } else alone()
    }
  }

  const meetHero = (hero: BaseHero, dt: number, level: number): void => {
    if (other.has(hero)) return
    let face = heroes.get(hero)
    if (!face) {
      // (keepers and visitors with an `update` of their own have work to do, and no close-ups)
      if (heroes.size >= MOST || level >= FAR || Object.hasOwn(hero.captain.animator, 'update') || !sceneOf(hero.root)) return
      for (const p of hero.captain.lod.parts()) rememberParts(p.geo)
      const found = HeroFace.find(hero.captain.root, seed++)
      if (!found) return void other.add(hero)
      heroes.set(hero, (face = found))
    }
    face.update(dt, hero.state, city, level < FAR)
  }

  const meetFighter = (ctx: FeatureContext, a: CaptainAnimator, dt: number, s: CaptainState): void => {
    if (other.has(a) || Object.hasOwn(a, 'update')) return
    const root = rootOf(a)
    const ours = lone?.animator === a
    const scene = sceneOf(root)
    const fights = scene === ctx.scene
    if (fights) {
      if (!place.on || !root.parent) return
      at.setFromMatrixPosition(root.parent.matrixWorld)
      const off = Math.hypot(at.x - place.x, at.z - place.z)
      if (ours ? off > LOST : off > NEAR || (lone && lone.idle < LOOK)) return
    } else if (!scene || !document.getElementById('ebcd-overlay')) return
    if (!ours) {
      alone()
      const face = HeroFace.find(root, seed++)
      if (!face) return void other.add(a)
      lone = { animator: a, face, idle: 0 }
    }
    lone!.idle = 0
    lone!.face.update(dt, s, fights ? match : NO_CUE)
  }

  const watch = (ctx: FeatureContext): void => {
    match.won = match.fight = city.won = city.fight = false
    if (ctx.mode === 'city') {
      const r = ctx.hook<Raid | null>('cityRaid')?.report()
      if (!r) return void (health = 1)
      city.fight = r.phase === 'wave'
      city.won = r.phase === 'held'
      if (r.player < health - 1e-3) city.blows++
      health = r.player
    } else if (place.on) {
      const me = ctx.hook<Flair | null>('flairInfo')?.me
      match.won = me?.kind === 'victory' && /^(rise|hold)$/.test(me.phase)
    }
  }

  return {
    id: 'hero-facial-expressions',
    label: 'Hero facial expressions',

    mount(ctx) {
      let on = true
      const h = BaseHero.prototype
      const a = CaptainAnimator.prototype
      const l = CaptainLod.prototype
      const was = { posed: h.update, gone: h.dispose, moved: a.update, level: l.set }
      const read = new WeakSet<CaptainLod>()
      const posed = (h.update = function (this: BaseHero, dt: number, level = 0): void {
        const outer = inside
        inside = true
        try {
          was.posed.call(this, dt, level)
        } finally {
          inside = outer
        }
        if (on && dt > 0) safely(this, () => meetHero(this, dt, level))
      })
      const gone = (h.dispose = function (this: BaseHero): void {
        heroes.get(this)?.dispose()
        heroes.delete(this)
        was.gone.call(this)
      })
      const moved = (a.update = function (this: CaptainAnimator, dt: number, s: CaptainState): void {
        was.moved.call(this, dt, s)
        if (on && dt > 0 && !inside) safely(this, () => meetFighter(ctx, this, dt, s))
      })
      const level = (l.set = function (this: CaptainLod, n: number): void {
        was.level.call(this, n)
        if (!on || read.has(this)) return
        read.add(this)
        for (const p of this.parts()) rememberParts(p.geo)
      })
      return () => {
        on = false
        everybody()
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (h.update === posed) h.update = was.posed
        if (h.dispose === gone) h.dispose = was.gone
        if (a.update === moved) a.update = was.moved
        if (l.set === level) l.set = was.level
      }
    },

    update(ctx, dt) {
      const p = ctx.mode === 'city' || ctx.mode === 'menu' ? null : ctx.player()
      place.on = !!p
      if (p) {
        place.x = p.x
        place.z = p.z
        // (combat/hit-reactions keeps light blows from `CaptainState.hits` while a body is posed)
        if (hp !== null && hp - p.hp > p.maxHp * BLOW) match.blows++
        hp = p.hp
      } else hp = null
      if (lone && !ctx.paused && (lone.idle += dt) > 2) alone()
      if ((look -= dt) > 0) return
      look = LOOK
      watch(ctx)
    },

    onModeChange() {
      hp = null
      alone()
    },

    /** Whose face moves now, for checks. */
    get faces() {
      return lone ? [...heroes.values(), lone.face] : [...heroes.values()]
    },
  }
}

export default createHeroFacialExpressions()
