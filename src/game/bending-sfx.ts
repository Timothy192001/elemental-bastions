// Trial 2: which sounds a happening in the bending world makes, and how big. Pure; element-sfx.ts names the sounds and
// audio.ts makes them. Every happening is heard: what the player cannot see behind their own wall they can hear.

import type { Cue, CueAt } from './element-sfx.ts'
import type { BendFx } from './bending-world.ts'
import { signCues } from './bending-signature-sfx.ts'

const c = (cue: Cue, size: number, delay = 0): CueAt => ({ cue, size, delay })

/** The sounds of one happening, biggest first (none for a repeat that would only blur the first). */
export function bendCues(e: BendFx): CueAt[] {
  const sign = signCues(e)
  if (sign) return sign
  const earth = e.el === 'earth'
  const k = Math.min(1.5, Math.max(0.3, e.size))
  if (e.el === 'fire' || e.el === 'air') return flowCues(e, k)
  switch (e.type) {
    case 'gather': return e.n ? [] : [earth ? c('crumble', 0.35) : c('pull', 0.7)]
    case 'plant': return [c('quake', 0.35 * k + 0.1)]
    case 'stomp': return [c('quake', 0.85 * k), c('crumble', 0.5, 0.05)]
    case 'rise':
      if (!earth) return [c('wave', 0.7)]
      // a march of rock spikes: the first of each wave groans, the rest crack out after it
      if (e.kind === 'spikes') return e.n % 3 === 0 ? [c('groan', 0.75), c('crumble', 0.5, 0.03)] : [c('crumble', 0.5)]
      if (e.kind === 'gauntlets') return [c('crumble', 0.6)]
      return [c('groan', Math.min(1.3, 0.45 * k + 0.35)), c('crumble', 0.5, 0.08)]
    case 'launch':
      switch (e.kind) {
        case 'jet': return [c('hiss', 1)]
        case 'iceline': return [c('crack', e.n === 2 ? 1 : 0.7)]
        case 'spout': return [c('wave', 1), c('splash', 1.3)]
        case 'whip': return [c('blade', 0.7 * k), c('splash', 0.6, 0.05)]
        case 'icewall': return e.move === 'water-wall' ? [c('wave', 1.1), c('splash', 0.8, 0.05)] : [c('crack', 1), c('grind', 0.7, 0.04)]
        case 'tide': return [c('wave', 1.4), c('splash', 1.1, 0.06)]
        case 'ride': return [c('grind', 1.1)]
        case 'half': return [c('quake', 0.9), c('groan', 0.9), c('grind', 0.8, 0.04)]
        default: return [c('quake', 0.6), c('grind', 0.8)]
      }
    case 'swing': return [c('blade', e.n ? 0.8 : 0.6), c('crumble', 0.4, 0.04)]
    case 'slam': return [c('quake', 1), c('crumble', 0.8, 0.05)]
    case 'hit':
      if (earth) return [c('quake', 0.5 * k), c('crumble', 0.5 * k)]
      return e.kind === 'iceline' ? [c('shatter', 0.5)] : [c('splash', 0.7 * k)]
    case 'block': return [earth ? c('crumble', 0.55 * k) : e.move === 'water-wall' ? c('splash', 0.6 * k) : c('crack', 0.5 * k)]
    case 'break': return k > 0.5 ? [c('quake', 0.5 * k), c('crumble', 0.9 * k)] : [c('crumble', 0.45)]
    case 'crumble': return [c('crumble', 0.5 * k)]
    case 'freeze': return [c('crack', 1)]
    case 'shatter': return [c('shatter', 0.8 * k)]
    case 'splash': return [c('splash', 0.7 * k)]
    case 'spin': return [c('blade', 0.45)]
    case 'crack': return [c('crack', 0.6)]
    case 'burst': return e.kind === 'iceline' ? [c('crack', 1.2), c('quake', 0.5)] : [c('shatter', 1.2), c('splash', 0.7, 0.03)]
  }
}

/** Fire and air. (For the numbers a bolt and a stream go by see bending-fireair-world.ts: 1 = a fireball, lightning.) */
function flowCues(e: BendFx, k: number): CueAt[] {
  const hot = e.el === 'fire'
  switch (e.type) {
    case 'gather': return e.n ? [] : [hot ? c('flame', 0.6) : c('rustle', 0.7)]
    case 'plant': return [c('thump', 0.3 * k + 0.1)]
    case 'stomp': return [c('thump', 0.8 * k)]
    case 'swing': return e.kind === 'arc' ? [hot ? c('ignite', 0.9) : c('blade', 1), c(hot ? 'flame' : 'rustle', 0.6, 0.04)] : [hot ? c('ignite', 0.6) : c('blade', 0.7)]
    case 'slam': return [c('thump', Math.min(1.3, 0.35 * e.size)), hot ? c('ignite', Math.min(1.3, 0.4 * e.size), 0.03) : c('rustle', 1, 0.05)]
    case 'rise': return hot ? [c('ignite', 1.2), c('flame', 1.1, 0.06)] : [c('thump', 0.6), c('rustle', 0.8, 0.05)]
    case 'launch':
      if (e.kind === 'stream') return e.n === 1 ? [c('boom', 1), c('crack', 1.2)] : hot ? [c('ignite', 1.4), c('flame', 1.5, 0.05)] : [c('thump', 0.9), c('rustle', 1.2, 0.05)]
      if (e.kind === 'blastwave') return [c('boom', 1.2), c('fireHit', 1, 0.03)]
      if (hot && e.kind === 'updraft') return [c('boom', 1.3), c('crack', 1.3)] // a thunderbolt
      if (e.kind === 'firewall') return hot ? [c('ignite', 1.2), c('flame', 1.1, 0.05)] : [c('thump', 1.1), c('rustle', 1.3, 0.04)]
      if (e.kind === 'twister' || e.kind === 'updraft') return [c('thump', 1.3), c('rustle', 1.2, 0.06)]
      return hot ? [c('ignite', e.n === 1 ? 0.9 : 0.5)] : [c(e.n === 3 || e.n === 2 ? 'blade' : 'thump', 0.8)]
    case 'hit': return hot ? [c('fireHit', 0.7 * k)] : [c('thump', 0.7 * k)]
    case 'block': return [hot ? c('fireHit', 0.45 * k) : c('thump', 0.4 * k)]
    case 'break': return k > 0.4 ? [hot ? c('fireHit', 0.6 * k) : c('thump', 0.4 * k)] : []
    case 'crumble': return [c(hot ? 'sizzle' : 'rustle', 0.6 * k)]
    default: return []
  }
}
