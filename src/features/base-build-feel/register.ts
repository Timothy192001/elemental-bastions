// Building in the walkable base, felt: a ghost of what would stand there clicks onto the chosen plot, what is built comes up
// out of the ground, and whatever stands has its faction's pennants and air about it. No controls, nothing on the page.
// See README.md.
import { BuildHud } from '../../bases/integration/city-details/build-hud.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { BuildFeel, type Wishes } from './feel.ts'

const wishes: Wishes = {
  calm: () => getSettings().reduceMotion,
  buzz(pattern) {
    if (!getSettings().vibration || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
    try {
      navigator.vibrate([...pattern])
    } catch {
      // (a page nobody has touched yet may not)
    }
  },
}

let feel: BuildFeel | null = null

const plugin: FeaturePlugin & { readonly feel: BuildFeel | null } = {
  id: 'base-build-feel',
  label: 'Building feels alive',

  mount(ctx) {
    let live = true
    const undo: (() => void)[] = []
    /** Somebody may have wrapped a method again after us: then theirs stays, and ours only passes on. */
    const wrap = <T extends object, K extends keyof T>(on: T, name: K, make: (old: T[K]) => T[K]): void => {
      const old = on[name]
      const mine = (on[name] = make(old))
      undo.push(() => { if (on[name] === mine) on[name] = old })
    }
    /** This runs inside the city's own frame and buttons, which must never stop: what fails is given up for this visit. */
    const give = (e?: unknown): void => {
      if (e) console.warn('base build feel', e)
      const was = feel
      feel = null
      try {
        was?.dispose()
      } catch (more) {
        console.warn('base build feel', more)
      }
    }
    const tell = (world: CityWorld, what: (f: BuildFeel) => void): void => {
      if (!live || feel?.world !== world) return
      try {
        what(feel)
      } catch (e) {
        give(e)
      }
    }

    // A base is met as soon as it has been built, behind its loading page: its shaders are compiled right after that, ours
    // with them. (Visitors see the Giant City only, which has no plots.)
    wrap(CityWorld.prototype, 'build', (build) => async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (!whole || !live || ctx.mode === 'visit') return whole
      give()
      try {
        feel = new BuildFeel(this, wishes)
      } catch (e) {
        give(e)
      }
      return whole
    })
    wrap(CityWorld.prototype, 'update', (update) => function (this: CityWorld, dt, player, camera, renderer) {
      update.call(this, dt, player, camera, renderer)
      if (!live || feel?.world !== this) return
      // (no closure in a frame)
      try {
        feel.update(dt > 0.1 ? 0.1 : dt, player, camera)
      } catch (e) {
        give(e)
      }
    })
    wrap(CityWorld.prototype, 'place', (place) => function (this: CityWorld, plot, b, player) {
      let was = 0
      tell(this, (f) => (was = f.reach(plot)))
      const said = place.call(this, plot, b, player)
      tell(this, (f) => {
        // (what it says is for people; whether it was done shows in what stands there)
        if ((this.settlement.buildings[plot] ?? null) !== b) f.refused()
        else if (b) f.built(plot, b, was)
        else f.cleared(plot, was)
      })
      return said
    })
    wrap(CityWorld.prototype, 'switchView', (turn) => function (this: CityWorld, next, player) {
      turn.call(this, next, player)
      tell(this, (f) => f.turned())
    })
    wrap(CityWorld.prototype, 'dispose', (dispose) => function (this: CityWorld) {
      if (feel?.world === this) give()
      dispose.call(this)
    })

    // The panel paints itself whenever another plot or structure is chosen, or something was built.
    const panel = BuildHud.prototype as unknown as { paint(this: BuildHud, status?: string): void }
    wrap(panel, 'paint', (paint) => function (this: BuildHud, status) {
      paint.call(this, status)
      if (this.open) tell(this['world'], (f) => f.aim(this['index'], this['kind']))
    })
    wrap(BuildHud.prototype, 'show', (show) => function (this: BuildHud, on) {
      show.call(this, on)
      if (!on) tell(this['world'], (f) => f.leave())
    })

    undo.push(onSettingsChange(() => {
      if (feel) tell(feel.world, (f) => f.wished())
    }))
    return () => {
      live = false
      give()
      for (const off of undo.reverse()) off()
    }
  },

  /** The open base's, for checks. */
  get feel() {
    return feel
  },
}

export default plugin
