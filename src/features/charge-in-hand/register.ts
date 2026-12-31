// The element a hero holds while a move charges, and the hero behind it, are seen again. Several features each lay a glow of
// their own round the same fists, and together they burnt a white hole over arms, chest and face. This one draws nothing: it
// takes most of the brightest away, where they are laid down. Flying shots and impacts stay. README.md.
import { chargeNow } from '../../game/hold-charge.ts'
import { Batch as SpillBatch } from '../astra-cast-vfx-light-spill/batch.ts'
import { Effects as Spill } from '../astra-cast-vfx-light-spill/effects.ts'
import { Batch as CastBatch } from '../astra-ref-ability-cast-vfx/batch.ts'
import { CastEffects } from '../astra-ref-ability-cast-vfx/effects.ts'
import { Pulse } from '../astra-ref-vibrant-lighting/lights.ts'
import { TechniqueLooks } from '../charged-techniques/looks.ts'
import type { FeaturePlugin } from '../types.ts'
import { CAST, FIRE, HELD, Holding, SHOULDER, type Share } from './rules.ts'

/** What light spill's batch calls a ball round a fist and a pool on the ground. */
const BALL = 0
const POOL = 2
/** What charged techniques calls flame, and how many of its bodies are the hands'. */
const FLAME = 1
const HANDS = 2

function mount(): () => void {
  /** whose glare is laid down just now; null: something else's, which is left alone */
  let spill: Share | null = null
  let cast: Share | null = null
  let held = false
  let live = true
  const mine = new Holding()

  const s = Spill.prototype
  const sb = SpillBatch.prototype
  const c = CastEffects.prototype
  const cb = CastBatch.prototype
  const t = TechniqueLooks.prototype
  const l = Pulse.prototype
  const was = { held: s['held'], hands: s['hands'], put: sb.put, draw: c['drawHands'], core: cb.core, strip: cb.strip, body: t['put'], start: l.start }

  const holds = (s['held'] = function (this: Spill, root, el, yaw, power, feet) {
    // (the city also comes this way for the moment after a throw)
    held = (this['base'] ? chargeNow.wall : chargeNow.match).on
    try {
      was.held.call(this, root, el, yaw, power, feet)
    } finally {
      held = false
    }
  })
  const hands = (s['hands'] = function (this: Spill, el, yaw, power, l, r, feet) {
    spill = !live ? null : held ? HELD : CAST
    try {
      was.hands.call(this, el, yaw, power, l, r, feet)
    } finally {
      spill = null
    }
  })
  const put = (sb.put = function (this: SpillBatch, kind, el, power, x, y, z, radius, a, b, d) {
    // (a power of 0 is not drawn at all)
    if (spill && kind === BALL) was.put.call(this, kind, el, power * spill.ball, x, y, z, radius * spill.wide, a, b, d)
    else was.put.call(this, kind, el, spill && kind === POOL ? power * spill.ground : power, x, y, z, radius, a, b, d)
  })
  const draw = (c['drawHands'] = function (this: CastEffects, h, bodies, dt) {
    const share = (cast = !live ? null : h === this['hands'][0] && mine.look(chargeNow.match.on, h.left, dt) ? HELD : CAST)
    const { palm } = this
    const lit = palm.target
    try {
      was.draw.call(this, h, bodies, dt)
      // (one light for everybody's hands, the brightest has it: a pale robe an arm's length from it was one white patch)
      if (share && palm.target > lit) palm.target = Math.max(lit, palm.target * share.light)
    } finally {
      cast = null
    }
  })
  const core = (cb.core = function (this: CastBatch, el, alpha, x, y, z, width, depth) {
    if (!cast) was.core.call(this, el, alpha, x, y, z, width, depth)
    else if (cast.ball > 0) was.core.call(this, el, alpha * cast.ball, x, y, z, width * cast.wide, depth)
  })
  const strip = (cb.strip = function (this: CastBatch, el, alpha, x, y, z, width, bx, by, bz, from) {
    if (!cast) was.strip.call(this, el, alpha, x, y, z, width, bx, by, bz, from)
    else if (cast.arm > 0) was.strip.call(this, el, alpha * cast.arm, x, y, z, width, bx, by, bz, from)
  })

  // (its middle was white-hot, and with the bloom that was a white ball again)
  const body = (t['put'] = function (this: TechniqueLooks, i, kind, alpha, heat, shape, x, y, z) {
    const cool = live && i < HANDS && kind === FLAME
    was.body.call(this, i, kind, cool ? alpha * FIRE.shows : alpha, cool ? heat - FIRE.cooler : heat, shape, x, y, z)
  })
  // (the light behind the shoulder climbs; one that is there at once is an impact's, or the rest of a lost charge, which goes
  // on from where it was)
  const start = (l.start = function (this: Pulse, f, peak, rise, tail) {
    was.start.call(this, f, live && rise > 0 ? peak * SHOULDER : peak, rise, tail)
  })

  return () => {
    // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
    live = false
    if (s['held'] === holds) s['held'] = was.held
    if (s['hands'] === hands) s['hands'] = was.hands
    if (sb.put === put) sb.put = was.put
    if (c['drawHands'] === draw) c['drawHands'] = was.draw
    if (cb.core === core) cb.core = was.core
    if (cb.strip === strip) cb.strip = was.strip
    if (t['put'] === body) t['put'] = was.body
    if (l.start === start) l.start = was.start
  }
}

const plugin: FeaturePlugin = {
  id: 'charge-in-hand',
  label: 'The charged element in the hands',
  mount,
}

export default plugin
