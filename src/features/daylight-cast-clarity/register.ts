// Daylight cast clarity: on a pale arena floor at noon the game's glows had nothing to stand against. A dark-rimmed backing
// behind thrown moves, sparks with a dark edge, and short scorch, frost, crack and sweep marks where a move is thrown and where
// it lands. Every match, two draws at most, no light, nothing on the page. What other features draw is not done again: README.md.
import { impacts } from '../../game/impact-visuals.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { TechniqueRunner } from '../../game/techniques-run.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import { after } from '../combat-trails-sparks/listen.ts'
import trails from '../combat-trails-sparks/register.ts'
import type { FeaturePlugin } from '../types.ts'
import { Show } from './show.ts'

let on: Show | null = null

/** What runs every frame is written out: no list of arguments is made. Returns what puts it back. */
function perFrame(show: Show): () => void {
  const moves = MoveRunner.prototype
  const older = TechniqueRunner.prototype
  const kit = KitRunner.prototype
  const { draw } = moves
  const { update: fly } = older
  const { update: run } = kit
  let live = true
  const drew = (moves.draw = function (this: MoveRunner): void {
    draw.call(this)
    if (!live || show.broken) return
    try {
      show.draw(this)
    } catch (e) {
      show.stop(e)
    }
  })
  const flew = (older.update = function (this: TechniqueRunner, dt: number): void {
    fly.call(this, dt)
    if (live) show.techniques = this
  })
  const ran = (kit.update = function (this: KitRunner, dt: number): void {
    run.call(this, dt)
    if (live) show.kit = this
  })
  return () => {
    live = false
    // (somebody may have wrapped them again after us: theirs stays, and ours only passes on)
    if (moves.draw === drew) moves.draw = draw
    if (older.update === flew) older.update = fly
    if (kit.update === ran) kit.update = run
  }
}

const plugin: FeaturePlugin & { readonly now: Show | null } = {
  id: 'daylight-cast-clarity',
  label: 'Daylight cast clarity',

  mount(ctx) {
    const show = (on = new Show(ctx))
    const safe = (what: () => void): void => {
      if (show.broken) return
      try {
        what()
      } catch (e) {
        show.stop(e)
      }
    }
    show.calm = getSettings().reduceMotion
    show.pace = () => trails.now?.feel?.timeScale() ?? 1
    const bus = impacts()
    const offs = [
      onSettingsChange((s) => void (show.calm = s.reduceMotion)),
      perFrame(show),
      // (this look is told of every move's events, in every match)
      after(SeismicSlamVisuals.prototype, 'event', (_v, e, bodies) => safe(() => show.told(e, bodies))),
      after(KitRunner.prototype, 'jab', (_k, c, el, yaw) => safe(() => show.thrown(el, c.x, c.z, yaw, false))),
      after(TechniqueRunner.prototype, 'start', (_t, c, _id, yaw) => safe(() => show.thrown(c.faction, c.x, c.z, yaw, true))),
      // (a flash that is held back is a fist's own small one)
      ...(bus ? [after(bus, 'blast', (_b, el, x, y, z, size, flash = 1) => { if (flash >= 1) safe(() => show.burst(el, x, y, z, size)) })] : []),
    ]
    return () => {
      for (const off of offs) off()
      show.dispose()
      if (on === show) on = null
    }
  },

  update(_ctx, dt) {
    if (!on || on.broken) return
    try {
      on.update(dt)
    } catch (e) {
      on.stop(e)
    }
  },

  /** For checks. */
  get now() {
    return on
  },
}

export default plugin
