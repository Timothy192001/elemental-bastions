// "Inspect Hero": a look at the hero up close, in the walkable city and in its Wardrobe. Face, hands or the whole figure, a
// drag turns, a pinch zooms, and a soft studio light lies on their edges. No hook hands out the hero, so they are met where
// they are posed: `BaseHero.update` and `dispose` are wrapped while this feature is on. See README.md.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, buildShapes, castLine, noInput, type BaseCollider } from '../../bases/walker/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Bar, Opener } from './page.ts'
import { HeroCloseup, type Figure } from './session.ts'
import { addStyles } from './styles.ts'

/** Seconds between two looks at the page. */
const BEAT = 0.25

const topOf = (o: THREE.Object3D): THREE.Object3D => {
  let top = o
  while (top.parent) top = top.parent
  return top
}

/** The scene of a hero who is on the screen: whether it is a view of the city (`CityWorld` names their groups) or a room. */
export function whereIs(hero: Pick<Figure, 'root'>): { scene: THREE.Scene; city: boolean } | null {
  const scene = topOf(hero.root) as THREE.Scene
  if (!scene.isScene) return null
  return { scene, city: scene.children.some((o) => o.name === 'outpost' || o.name === 'city' || o.name === 'defend') }
}

export function createHeroCloseupFeature(): FeaturePlugin & { readonly session: HeroCloseup | null } {
  let ctx: FeatureContext | null = null
  /** the one who walks the city, and the one who stands in the Wardrobe */
  let walker: BaseHero | null = null
  let model: BaseHero | null = null
  let solids: readonly BaseCollider[] = []
  let session: HeroCloseup | null = null
  let bar: Bar | null = null
  let opener: Opener | null = null
  let wait = 0

  /** Off the page at once; the camera may still be on its way back. */
  const clear = (): void => {
    const was = bar
    bar = null
    was?.remove(opener?.host.classList.contains('ebcs-studio') ? opener.button : null)
    wait = 0
  }
  /** Gone, with no way back shown. */
  const drop = (): void => {
    session?.dispose()
    session = null
    clear()
  }

  const open = (hero: BaseHero | null, host: HTMLElement): void => {
    if (bar || !hero) return
    const at = whereIs(hero)
    if (!at) return
    session?.dispose()
    const shapes = at.city ? buildShapes(solids) : null
    const mine = (session = new HeroCloseup(hero, at.scene, {
      host,
      calm: getSettings().reduceMotion,
      room: shapes ? (x, y, z, dx, dz, rise, most) => castLine(shapes, x, z, dx, dz, most, y - hero.root.position.y, rise) : undefined,
    }))
    const look = (id: HeroCloseup['shot']): void => {
      mine.look(id)
      bar?.show(id)
    }
    bar = new Bar(host, {
      turn: (dx, dy) => mine.turn(dx, dy),
      zoom: (by) => mine.zoomBy(by),
      shot: look,
      done: () => {
        mine.leave()
        clear()
      },
    })
    bar.show(mine.shot)
    mine.free = bar.free()
  }

  /** The button, on whichever of the two pages is there. */
  const survey = (): void => {
    const room = document.querySelector<HTMLElement>('.ebcs-studio')
    const wardrobe = room && document.querySelector('.ebwo-root:not([hidden])') ? room : null
    const host = wardrobe ?? (room ? null : document.querySelector<HTMLElement>('.ebct-root'))
    const hero = wardrobe ? model : walker
    if (opener && (opener.host !== host || !hero)) {
      opener.remove()
      opener = null
    }
    if (!host || !hero) return
    opener ??= new Opener(host, () => {
      opener?.button.blur()
      open(wardrobe ? model : walker, host)
    })
    if (!wardrobe) opener.place()
  }

  return {
    id: 'hero-portrait-closeup-cam',
    label: 'Inspect hero',

    mount(c) {
      ctx = c
      let on = true
      const unstyle = addStyles()
      const hero = BaseHero.prototype
      const { update, dispose } = hero
      const posed = (hero.update = function (this: BaseHero, dt: number, level = 0): void {
        if (on && c.mode === 'city' && this !== walker && this !== model) {
          const at = whereIs(this)
          if (at?.city) walker = this
          else if (at) model = this
        }
        if (on && session?.hero === this) session.posed(() => update.call(this, dt, level))
        else update.call(this, dt, level)
      })
      const gone = (hero.dispose = function (this: BaseHero): void {
        if (session?.hero === this) drop()
        if (walker === this) walker = null
        if (model === this) model = null
        dispose.call(this)
      })
      // The hero stands still meanwhile, whatever a controller's stick or a waypoint says; and the walls are heard of here.
      const walk = BaseWalker.prototype
      const { update: step, setColliders } = walk
      const steps = (walk.update = function (this: BaseWalker, dt, input): void {
        step.call(this, dt, on && bar ? noInput() : input)
      })
      const hears = (walk.setColliders = function (this: BaseWalker, all): void {
        if (on) solids = all
        setColliders.call(this, all)
      })
      // (here and not when it opens: it has to be on the window before the city and the Wardrobe are)
      const key = (e: KeyboardEvent): void => bar?.key(e)
      addEventListener('keydown', key, true)
      return () => {
        on = false
        removeEventListener('keydown', key, true)
        drop()
        opener?.remove()
        opener = walker = model = ctx = null
        solids = []
        unstyle()
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (hero.update === posed) hero.update = update
        if (hero.dispose === gone) hero.dispose = dispose
        if (walk.update === steps) walk.update = step
        if (walk.setColliders === hears) walk.setColliders = setColliders
      }
    },

    update(_ctx, dt) {
      if (session) {
        // (closed from under us)
        if (!session.hero.root.parent) return drop()
        if (bar) {
          session.held = bar.held
          session.free = bar.free()
        }
        session.update(dt)
        if (session.done) session = null
      }
      if (ctx?.mode !== 'city' || bar || (wait -= dt) > 0) return
      wait = BEAT
      survey()
    },

    onModeChange(_ctx, mode) {
      if (mode === 'city') return
      drop()
      opener?.remove()
      opener = walker = model = null
      solids = []
    },

    /** The look that is on, for checks. */
    get session() {
      return session
    },
  }
}

export default createHeroCloseupFeature()
