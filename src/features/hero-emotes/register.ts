// The emote wheel of the walkable city: bow, salute, meditate, flex and the faction's own gesture, on the hero as they
// are. No hook hands out that hero, so they are met where they are posed: `BaseHero.update` and `dispose` are wrapped
// while this feature is on. See README.md.
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { emotesOf } from './emotes.ts'
import { EMOTE, Performer } from './performer.ts'
import { EmoteWheel } from './wheel.ts'

/** The hero of a view of the city: the Wardrobe and other rooms have a hero of their own. */
export function walksInCity(hero: Pick<BaseHero, 'root'>): boolean {
  return !!hero.root.parent?.children.some((o) => o.name === 'outpost' || o.name === 'city' || o.name === 'defend')
}

export function createHeroEmotes(): FeaturePlugin & { readonly stage: { performer: Performer; wheel: EmoteWheel | null } | null } {
  let stage: { hero: BaseHero; performer: Performer; wheel: EmoteWheel | null } | null = null

  const leave = (): void => {
    const was = stage
    stage = null
    was?.wheel?.dispose()
    was?.performer.dispose()
  }

  return {
    id: 'hero-emotes',
    label: 'Hero emotes',

    mount(ctx: FeatureContext) {
      let on = true
      const proto = BaseHero.prototype
      const { update, dispose } = proto
      const posed = (proto.update = function (this: BaseHero, dt: number, level = 0): void {
        if (on && dt > 0 && ctx.mode === 'city' && (stage?.hero === this || walksInCity(this))) {
          if (stage?.hero !== this) {
            leave()
            stage = { hero: this, performer: new Performer(this), wheel: null }
          }
          stage!.performer.before(dt)
        }
        update.call(this, dt, level)
        if (stage?.hero === this) stage.performer.after()
      })
      const gone = (proto.dispose = function (this: BaseHero): void {
        if (this === stage?.hero) leave()
        dispose.call(this)
      })
      // (here and not with the wheel: the city listens on the window too, and Escape would leave it if it had been first)
      const key = (e: KeyboardEvent): void => {
        if (!stage?.wheel?.key(e)) return
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      addEventListener('keydown', key, true)
      return () => {
        on = false
        leave()
        removeEventListener('keydown', key, true)
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (proto.update === posed) proto.update = update
        if (proto.dispose === gone) proto.dispose = dispose
      }
    },

    update(ctx) {
      if (!stage || ctx.mode !== 'city') return
      const { hero, performer } = stage
      if (!stage.wheel) {
        const city = document.querySelector<HTMLElement>('.ebct-root')
        if (!city) return
        stage.wheel = new EmoteWheel({ emotes: emotesOf(hero.look.faction), city, pick: (e) => performer.play(e), playing: () => performer.playing })
      }
      const { wheel } = stage
      wheel.update()
      if (wheel.open && hero.state.speed > EMOTE.walking) wheel.show(false)
      if (performer.playing && /\bebct-(defend|building|manning)\b/.test(wheel.button.parentElement?.className ?? '')) performer.stop()
    },

    onModeChange(_ctx, mode) {
      if (mode !== 'city') leave()
    },

    /** Who performs what, for checks. */
    get stage() {
      return stage
    },
  }
}

export default createHeroEmotes()
