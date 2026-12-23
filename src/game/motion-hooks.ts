/**
 * What a clip sets off besides the body's own movement, for all 100 of them (pure, no DOM, no three.js):
 *
 *  - cues: effect names any clip may carry (`dust`, `flame`, `splash`, `gust`, `shake` ...). The game sets them off on the
 *    very frame the export marks, at the hands or at the feet. A move's own marks (`wall`, `jet`, `rush` ...) are not cues:
 *    those are its timing (motion-plans.ts).
 *  - feel: what each move costs and how hard it is felt (stamina, cooldown, camera shake, hit-stop). An export that names
 *    its own numbers is measured against these, so an animator can make a move heavier or cheaper without any code.
 *
 * To give a new clip an effect: mark it in the manifest with one of the names below. To add a name: a line in CUES, and
 * its look in `Game.motionCue`.
 */
import type { ElementId } from './elements.ts'
import type { RoleId } from './motion-roles.ts'
import type { ClipMark, MotionClip } from './motion-types.ts'

// ---- cues ----------------------------------------------------------------------------------------------------

export type CueKind = 'dust' | 'grit' | 'crack' | 'flame' | 'spark' | 'splash' | 'ice' | 'mist' | 'gust' | 'leaves' | 'swish' | 'step' | 'shake' | 'stop' | 'column'
/** where on the body a cue goes off when its name does not say */
export type CueSpot = 'feet' | 'handL' | 'handR' | 'hands' | 'body'

export interface Cue {
  kind: CueKind
  spot: CueSpot
  /** 0..1+, from the name (`big dust`, `small splash`) */
  size: number
}

/** kind, where it usually is, the words that mean it */
const CUES: readonly (readonly [CueKind, CueSpot, string])[] = [
  ['dust', 'feet', 'dust|puff|skid|scuff|slide'],
  ['grit', 'feet', 'grit|gravel|pebbles|debris|rubble'],
  ['crack', 'feet', 'crack ground|ground crack|crater|fracture'],
  ['flame', 'hands', 'flame|flames|fire|ember|embers|burn|ignite'],
  ['spark', 'hands', 'spark|sparks|lightning|electric|zap'],
  ['splash', 'hands', 'splash|spray|droplets|drops|drip'],
  ['column', 'feet', 'column|water column|spout|water spout|geyser'],
  ['ice', 'hands', 'frost|shards|ice shards|ice dust|snow'],
  ['mist', 'body', 'mist|steam|vapour|vapor|fog'],
  ['gust', 'hands', 'gust|wind|air burst|whoosh air|breeze'],
  ['leaves', 'body', 'leaves|leaf|petals'],
  ['swish', 'hands', 'swish|whoosh|swing sound|cloth'],
  ['step', 'feet', 'step|footstep|foot|footfall|foot plant'],
  ['shake', 'body', 'shake|camera shake|screen shake|rumble'],
  ['stop', 'body', 'hit stop|hitstop|hit pause|freeze frame'],
]

const BY_WORD = new Map<string, Cue>()
for (const [kind, spot, words] of CUES) for (const w of words.split('|')) BY_WORD.set(w, { kind, spot, size: 0.6 })

const SPOTS: readonly (readonly [RegExp, CueSpot])[] = [
  [/\b(left hand|hand l|l hand|hand left|fist l|left fist)\b/, 'handL'],
  [/\b(right hand|hand r|r hand|hand right|fist r|right fist)\b/, 'handR'],
  [/\b(both hands|hands)\b/, 'hands'],
  [/\b(left foot|right foot|foot l|foot r|feet|ground)\b/, 'feet'],
]
const SIZES: readonly (readonly [RegExp, number])[] = [
  [/\b(tiny|light|small|soft|minor)\b/, 0.35],
  [/\b(big|heavy|large|strong|major|hard)\b/, 1],
]

const read = new Map<string, Cue | null>()

/** The cue an effect name means, or null for a move's own mark. `Big_Dust_Foot.L`, `fx.flame hand r`, `cameraShake` all read. */
export function cueOf(name: string): Cue | null {
  let c = read.get(name)
  if (c !== undefined) return c
  let s = ` ${name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z]+/g, ' ')} `.replace(/ (fx|vfx|sfx|effect|spawn|emit|cue|play) /g, ' ')
  let size = 0
  let spot: CueSpot | null = null
  for (const [re, v] of SIZES) if (re.test(s)) {
    size = v
    s = s.replace(re, ' ')
  }
  const bare = (t: string): string => t.replace(/\s+/g, ' ').trim()
  // (`foot plant` is a step, not dust at a foot: the whole name goes first)
  let hit = BY_WORD.get(bare(s))
  if (!hit) {
    for (const [re, v] of SPOTS) if (re.test(s)) {
      spot = v
      s = s.replace(re, ' ')
      break
    }
    hit = BY_WORD.get(bare(s))
  }
  c = hit ? { kind: hit.kind, spot: spot ?? hit.spot, size: size || hit.size } : null
  read.set(name, c)
  return c
}

const OWN: Record<ElementId, CueKind> = { earth: 'grit', water: 'splash', fire: 'flame', air: 'gust' }
const OF: Partial<Record<CueKind, ElementId>> = { flame: 'fire', spark: 'fire', splash: 'water', ice: 'water', column: 'water', gust: 'air', leaves: 'air' }

/** The cue as this fighter shows it: a kick drawn with flame throws grit on an Earth bender, spray on a Water bender. */
export function ownCue(kind: CueKind, el: ElementId): CueKind {
  const of = OF[kind]
  return of && of !== el ? OWN[el] : kind
}

/** Every name a cue may have, for the guide and the checker. */
export const cueNames = (): string[] => CUES.map(([, , words]) => words.split('|')[0])

/** Watches one body's clip and says which marks it has just passed, each once. */
export class MarkWatch {
  private clip: MotionClip | null = null
  private t = 0

  /** Once a tick with the clip that leads and its second; `each` gets the marks passed since the last one. */
  step(clip: MotionClip | null, t: number, each: (m: ClipMark, clip: MotionClip) => void): void {
    const was = clip === this.clip ? this.t : -1
    this.clip = clip
    this.t = t
    if (!clip || !clip.fx.length) return
    // a new clip starts with the marks of its first frames; one that is cut into further on has left them behind
    const from = was < 0 ? Math.max(-1, t - 0.1) : was
    if (t >= from) {
      for (const m of clip.fx) if (m.t > from && m.t <= t) each(m, clip)
      return
    }
    // a held pose sways back and forth in its clip, a guard comes up again after a blow: nothing new in that
    if (!clip.clip.loop && t > 0.1) return
    // round again: the rest of the last round (not after a jump back in the middle: that is a new start)
    const end = clip.clip.duration
    if (clip.clip.loop && from > end * 0.7) for (const m of clip.fx) if (m.t > from) each(m, clip)
    for (const m of clip.fx) if (m.t <= t) each(m, clip)
  }

  reset(): void {
    this.clip = null
    this.t = 0
  }
}

// ---- feel ----------------------------------------------------------------------------------------------------

export interface MoveFeel {
  /** of 100 */
  stamina: number
  /** seconds */
  cooldown: number
  /** camera shake at the blow, 0..1 */
  shake: number
  /** hit-stop (s) */
  stop: number
}

const f = (stamina: number, cooldown: number, shake: number, stop: number): MoveFeel => ({ stamina, cooldown, shake, stop })

/** What each move of the library costs and how hard it is felt, before an export says otherwise. */
export const MOVE_FEEL: Partial<Record<RoleId, MoveFeel>> = {
  // earth and stone
  'earth.splitstone': f(16, 1.6, 0.4, 0.05), 'earth.wall': f(20, 4, 0.35, 0.04), 'earth.slab': f(12, 1.2, 0.35, 0.06), 'earth.slab.charged': f(22, 3, 0.6, 0.09),
  'earth.gauntlets': f(8, 3, 0.15, 0.03), 'earth.gauntlets.uppercut': f(8, 0.8, 0.35, 0.06), 'earth.gauntlets.hook': f(8, 0.8, 0.4, 0.06), 'earth.gauntlets.hammer': f(12, 1.6, 0.7, 0.1),
  'stone.block': f(12, 3, 0.35, 0.05), 'stone.spikes': f(24, 5, 0.6, 0.06), 'stone.spikes.line': f(24, 5, 0.55, 0.06), 'stone.ride.mount': f(22, 6, 0.3, 0.05),
  'earth.stomp': f(8, 1.5, 0.6, 0.06), 'earth.boulder': f(22, 3, 0.6, 0.09), 'earth.fissure': f(12, 3, 0.5, 0.06), 'earth.pillar': f(14, 3, 0.5, 0.06),
  'earth.shield': f(10, 3, 0.45, 0.05), 'earth.finisher': f(45, 14, 1, 0.14),
  // water and ice
  'water.jet': f(12, 1.6, 0.15, 0.02), 'water.jet.sweep': f(9, 3, 0.2, 0.03), 'ice.wall': f(20, 5, 0.25, 0.04), 'ice.spikes': f(20, 2.4, 0.3, 0.05),
  'ice.spikes.barrage': f(13, 4, 0.35, 0.05), 'water.tide.sphere': f(10, 4, 0.15, 0.03), 'water.tide.surge': f(20, 6, 0.65, 0.08), 'water.whip.1': f(4, 0.4, 0.1, 0.03),
  'water.whip.2': f(4, 0.4, 0.1, 0.03), 'water.whip.3': f(5, 0.4, 0.15, 0.03), 'water.whip.4': f(8, 0.8, 0.3, 0.05), 'ice.nova': f(7, 5, 0.4, 0.05),
  'water.surf': f(14, 5, 0.1, 0.03), 'water.ring': f(16, 5, 0.1, 0.03), 'water.heal': f(24, 10, 0, 0), 'water.mist': f(10, 2, 0, 0),
  'ice.prison': f(24, 8, 0.3, 0.06), 'water.finisher': f(20, 14, 1, 0.12),
  // fire
  'fire.jab.l': f(4, 0.3, 0.1, 0.03), 'fire.jab.r': f(4, 0.3, 0.1, 0.03), 'fire.kick': f(9, 0.9, 0.3, 0.06), 'fire.arc.l': f(10, 1.2, 0.2, 0.04),
  'fire.arc.r': f(10, 1.2, 0.2, 0.04), 'fire.dash': f(12, 2, 0.1, 0.03), 'fire.ball': f(14, 1.8, 0.4, 0.06), 'fire.lightning': f(30, 8, 0.6, 0.1), 'fire.finisher': f(45, 14, 1, 0.14),
  // air
  'air.push': f(8, 1, 0.15, 0.03), 'air.cyclone': f(18, 4, 0.25, 0.04), 'air.scooter': f(12, 5, 0, 0), 'air.leap': f(8, 1.6, 0.1, 0.03),
  'air.slam': f(16, 3, 0.6, 0.08), 'air.blade': f(10, 1.2, 0.15, 0.04), 'air.vacuum': f(18, 5, 0.2, 0.03), 'air.deflect': f(8, 1.4, 0.05, 0.03),
  // everyone
  breakfree: f(0, 0.5, 0.5, 0.06), 'dodge.spin': f(9, 1.2, 0, 0),
}

/** How far an export's own numbers may move a move: never free, never out of reach, never sickening. */
export const FEEL_SANE = { cost: [0.5, 2], shake: [0, 2], stop: [0, 2.5] } as const

/** An export's numbers against the usual ones (all 1 = as it was). */
export interface FeelK {
  cost: number
  cooldown: number
  shake: number
  stop: number
}
export const SAME_FEEL: Readonly<FeelK> = { cost: 1, cooldown: 1, shake: 1, stop: 1 }

type Told = Pick<MotionClip, 'role' | 'stamina' | 'cooldown' | 'shake' | 'hitStop'>

const ratio = (told: number | null | undefined, usual: number, [lo, hi]: readonly [number, number]): number =>
  told == null || !(told >= 0) ? 1 : usual > 0 ? Math.min(hi, Math.max(lo, told / usual)) : 1

/** What an exported clip changes about its move. */
export function feelK(c: Told | null): FeelK {
  const usual = c?.role ? MOVE_FEEL[c.role] : undefined
  if (!c || !usual || (c.stamina == null && c.cooldown == null && c.shake == null && c.hitStop == null)) return SAME_FEEL
  const S = FEEL_SANE
  return { cost: ratio(c.stamina, usual.stamina, S.cost), cooldown: ratio(c.cooldown, usual.cooldown, S.cost), shake: ratio(c.shake, usual.shake, S.shake), stop: ratio(c.hitStop, usual.stop, S.stop) }
}

