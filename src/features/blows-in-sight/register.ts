// A skill is seen as it flies and as it lands. Two features each lay a white-hot ball round every shot, and a ball, a hoop and a
// glow over every contact, up to four metres wide: a fight by day went white in it. This one draws nothing: it takes most of
// that away, where it is laid down. Hands, trails, fire, rock and dust stay. README.md.
import { Batch as SpillBatch } from '../astra-cast-vfx-light-spill/batch.ts'
import { Effects as Spill } from '../astra-cast-vfx-light-spill/effects.ts'
import { Batch as CastBatch } from '../astra-ref-ability-cast-vfx/batch.ts'
import { CastEffects } from '../astra-ref-ability-cast-vfx/effects.ts'
import type { FeaturePlugin } from '../types.ts'
import { FLIES, LANDS, LIGHT, type Share } from './rules.ts'

/** What light spill's batch calls a ball, a streak and a glow on the ground. */
const BALL = 0
const STREAK = 1

function mount(): () => void {
  let live = true
  /** whose light is laid down just now; null: somebody's hands, which are left alone */
  let spill: Share | null = null
  let cast: Share | null = null

  const s = Spill.prototype
  const sb = SpillBatch.prototype
  const c = CastEffects.prototype
  const cb = CastBatch.prototype
  const was = { fly: s['fly'], finish: s['finish'], put: sb.put, sync: c.sync, hands: c['drawHands'], impact: c['impact'], core: cb.core, ring: cb.ring }

  const fly = (s['fly'] = function (this: Spill, el, x, y, z, floor, r, vx, vy, vz, age) {
    spill = live ? FLIES : null
    try {
      was.fly.call(this, el, x, y, z, floor, r, vx, vy, vz, age)
    } finally {
      spill = null
    }
  })
  // (the last thing it does in a tick: its contacts, then the draw)
  const finish = (s['finish'] = function (this: Spill, dt) {
    spill = live ? LANDS : null
    try {
      was.finish.call(this, dt)
    } finally {
      spill = null
    }
  })
  const put = (sb.put = function (this: SpillBatch, kind, el, power, x, y, z, radius, a, b, front) {
    const share = spill?.spill
    if (!share) return was.put.call(this, kind, el, power, x, y, z, radius, a, b, front)
    // (a power of 0 is not drawn at all)
    const of = kind === BALL ? share.ball : kind === STREAK ? share.streak : share.ground
    was.put.call(this, kind, el, power * of, x, y, z, radius, a, b, kind > STREAK && !share.hoop ? 0 : front)
  })

  // All that is not somebody's hands or a contact is a shot (a stream's end and a flying stone both).
  const sync = (c.sync = function (this: CastEffects, things, bodies, dt) {
    cast = live ? FLIES : null
    try {
      was.sync.call(this, things, bodies, dt)
    } finally {
      cast = null
    }
  })
  const hands = (c['drawHands'] = function (this: CastEffects, h, bodies, dt) {
    const outer = cast
    cast = null
    try {
      was.hands.call(this, h, bodies, dt)
    } finally {
      cast = outer
    }
  })
  const impact = (c['impact'] = function (this: CastEffects, w, dt) {
    if (!live) return was.impact.call(this, w, dt)
    // One light for shots and contacts, the brightest has it. The bar is raised by as much as the contact is turned down, so a
    // shot in the air keeps it from a contact that is now the weaker of the two.
    const { flight } = this
    const lit = flight.target
    const bar = (flight.target = lit / LIGHT)
    const outer = cast
    cast = LANDS
    try {
      was.impact.call(this, w, dt)
    } finally {
      cast = outer
      flight.target = flight.target > bar ? flight.target * LIGHT : lit
    }
  })
  const core = (cb.core = function (this: CastBatch, el, alpha, x, y, z, width, depth) {
    const share = cast?.cast
    if (share) was.core.call(this, el, alpha * share.ball, x, y, z, width * share.wide, depth)
    else was.core.call(this, el, alpha, x, y, z, width, depth)
  })
  const ring = (cb.ring = function (this: CastBatch, el, alpha, x, y, z, width, dx, dz) {
    was.ring.call(this, el, cast ? alpha * cast.cast.ring : alpha, x, y, z, width, dx, dz)
  })

  return () => {
    // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
    live = false
    if (s['fly'] === fly) s['fly'] = was.fly
    if (s['finish'] === finish) s['finish'] = was.finish
    if (sb.put === put) sb.put = was.put
    if (c.sync === sync) c.sync = was.sync
    if (c['drawHands'] === hands) c['drawHands'] = was.hands
    if (c['impact'] === impact) c['impact'] = was.impact
    if (cb.core === core) cb.core = was.core
    if (cb.ring === ring) cb.ring = was.ring
  }
}

const plugin: FeaturePlugin = {
  id: 'blows-in-sight',
  label: 'Skills and blows that do not white out the fight',
  mount,
}

export default plugin
