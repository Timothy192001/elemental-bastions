// The champion of a siege has a body: the hero cannot walk into it, and is seen through it when it stands before them.
// Attack and Defend at the War Gate. Nothing on the page and nothing to press; its strikes and its health are not touched. README.md.
import { joinSieges, type Followers, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { SEE } from '../../game/see-through.ts'
import { CHAMPIONS, radiusOf } from '../siege-champions/rules.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Seen } from './body.ts'
import { ON } from './glass.ts'
import { HOLD, Hold } from './rules.ts'

/** Holds the hero of one siege at the champion's surface, before their own step of the same tick. */
class Keeper implements Followers {
  readonly figures = []
  private readonly m: SiegeMatch
  private readonly seen: Seen
  private readonly ctx: Pick<FeatureContext, 'hook' | 'player'>
  private readonly hold = new Hold()

  constructor(m: SiegeMatch, seen: Seen, ctx: Pick<FeatureContext, 'hook' | 'player'>) {
    this.m = m
    this.seen = seen
    this.ctx = ctx
  }

  step(dt: number): void {
    const { hero } = this.m
    const { model, y, state } = this.seen
    // (one that is coming down or falling apart is in nobody's way)
    if (!hero?.up || !model?.root.visible || y > HOLD.leap || state === 'enter' || state === 'dying' || state === 'gone') return this.hold.free()
    const at = model.root.position
    if (!this.hold.press(dt, hero.x, hero.z, at.x, at.z, radiusOf(model.faction), model.root.rotation.y)) return
    const height = SIEGE_BOSSES[model.faction].height * CHAMPIONS[model.faction].scale
    if ((this.ctx.player()?.y ?? 0) > height * HOLD.over) return this.hold.free()
    hero.x = this.hold.x
    hero.z = this.hold.z
    this.ctx.hook('warp', hero.x, hero.z)
  }
}

let fetch: (() => void) | null = null

const plugin: FeaturePlugin = {
  id: 'siege-champion-body',
  label: 'Siege champion body',

  mount(ctx) {
    const seen: Seen = { model: null, y: 0, state: 'enter' }
    let live = true
    let undo: (() => void) | null = null
    let asked = false
    fetch = () => {
      if (asked) return
      asked = true
      import('./body.ts').then(({ watch }) => {
        // (a raid on the walkable city has champions too, but a camera and a hero of its own)
        if (live) undo = watch(seen, () => { ON.value = ctx.mode === 'siege' ? SEE.on.value : 0 })
      }).catch((e) => {
        asked = false
        console.warn('siege-champion-body: the champion stays as it was.', e)
      })
    }
    const leave = joinSieges((m) => {
      seen.model = null
      fetch?.()
      return m.o.player ? new Keeper(m, seen, ctx) : null
    })
    return () => {
      live = false
      fetch = null
      ON.value = 0
      leave()
      undo?.()
    }
  },

  onModeChange(_ctx, mode) {
    if (mode === 'siege' || mode === 'base' || mode === 'city') fetch?.()
  },
}

export default plugin
